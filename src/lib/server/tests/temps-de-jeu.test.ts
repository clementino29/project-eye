// Relevé du temps de jeu Steam, fait à chaque synchro : un total par jeu, seulement quand il bouge.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { ouvrirBase, remplacerBase, db, schema } from '../db/index.ts';
import { ClientSteam, synchroniserMembre, type JeuPossede } from '../steam.ts';
import type { Membre } from '../db/schema.ts';

let lea: Membre;
let bibliotheque: JeuPossede[] | null = [];

/** Faux Steam : renvoie la bibliothèque du moment. */
const steam = { jeuxPossedes: async () => bibliotheque } as unknown as ClientSteam;

async function synchroLe(jour: string, jeux: JeuPossede[] | null) {
	vi.setSystemTime(new Date(`${jour}T05:00:00`));
	bibliotheque = jeux;
	return synchroniserMembre(lea.id, steam);
}

const releves = () =>
	db()
		.select({ app: schema.relevesTempsJeu.steamAppId, jour: schema.relevesTempsJeu.jour, minutes: schema.relevesTempsJeu.minutesTotal })
		.from(schema.relevesTempsJeu)
		.where(eq(schema.relevesTempsJeu.membreId, lea.id))
		.orderBy(asc(schema.relevesTempsJeu.jour), asc(schema.relevesTempsJeu.steamAppId))
		.all();

const hades = (minutes?: number): JeuPossede => ({ appid: 1145360, name: 'Hades', playtime_forever: minutes });
const civ = (minutes?: number): JeuPossede => ({ appid: 289070, name: 'Sid Meier’s Civilization VI', playtime_forever: minutes });
const portal = (minutes?: number): JeuPossede => ({ appid: 620, name: 'Portal 2', playtime_forever: minutes });

beforeAll(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	remplacerBase(ouvrirBase(':memory:'));
	lea = db().insert(schema.membres).values({ authentikId: 'a', pseudo: 'lea', nom: 'Léa', steamId: '76561197960287930', etatSteam: 'liee' }).returning().get();
});
afterAll(() => {
	vi.useRealTimers();
});

describe('relevé du temps de jeu', () => {
	it('note tous les jeux au premier relevé, même à 0 minute', async () => {
		expect(await synchroLe('2026-12-01', [hades(600), civ(0)])).toEqual({ etat: 'liee', total: 2 });
		expect(releves()).toEqual([
			{ app: 289070, jour: '2026-12-01', minutes: 0 },
			{ app: 1145360, jour: '2026-12-01', minutes: 600 }
		]);
	});

	it('ne note ensuite que les jeux dont le total a bougé, et les jeux nouveaux', async () => {
		await synchroLe('2026-12-02', [hades(600), civ(0)]);
		await synchroLe('2026-12-03', [hades(690), civ(0), portal(0)]);
		expect(releves().filter((r) => r.jour > '2026-12-01')).toEqual([
			{ app: 620, jour: '2026-12-03', minutes: 0 },
			{ app: 1145360, jour: '2026-12-03', minutes: 690 }
		]);
	});

	it('remplace le relevé du jour quand on resynchronise le même jour', async () => {
		await synchroLe('2026-12-04', [hades(690), civ(120), portal(0)]);
		await synchroLe('2026-12-04', [hades(690), civ(180), portal(0)]);
		expect(releves().filter((r) => r.jour === '2026-12-04')).toEqual([{ app: 289070, jour: '2026-12-04', minutes: 180 }]);
	});

	it('ignore un temps absent ou invalide, et ne note rien pour une bibliothèque privée', async () => {
		const avant = releves().length;
		await synchroLe('2026-12-05', [hades(undefined), civ(-5), portal(Number.NaN)]);
		expect(await synchroLe('2026-12-06', null)).toEqual({ etat: 'privee', total: 0 });
		expect(releves()).toHaveLength(avant);
	});

	it('efface les relevés avec le membre', () => {
		db().delete(schema.membres).where(eq(schema.membres.id, lea.id)).run();
		expect(releves()).toEqual([]);
	});
});
