// Vacances : semaines ISO, jours fériés, plages de dates, meilleures semaines et actions de la page.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { ouvrirBase, remplacerBase, db, schema } from '../db/index.ts';
import type { Membre } from '../db/schema.ts';
import { lireVacances } from '../vacances.ts';
import {
	estSemaine,
	etatSuivant,
	feriesDeLaSemaine,
	joursFeries,
	libelleSemaine,
	meilleuresSemaines,
	paques,
	semaineIso,
	semainesAVenir,
	semainesDePlage
} from '../../vacances.ts';
import { cleJour } from '../../commune.ts';
import { actions, load } from '../../../routes/agenda/vacances/+page.server.ts';

describe('semaines ISO', () => {
	it('numérote les semaines du lundi au dimanche, l’année ISO étant celle du jeudi', () => {
		expect(semaineIso(new Date(2026, 11, 14))).toBe('2026-W51');
		expect(semaineIso(new Date(2026, 11, 20))).toBe('2026-W51');
		expect(semaineIso(new Date(2027, 0, 1))).toBe('2026-W53');
		expect(semaineIso(new Date(2027, 0, 4))).toBe('2027-W01');
		expect(semaineIso(new Date(2024, 11, 30))).toBe('2025-W01');
	});

	it('refuse une semaine qui n’existe pas', () => {
		expect(estSemaine('2026-W53')).toBe(true);
		expect(estSemaine('2027-W53')).toBe(false);
		expect(estSemaine('2027-W00')).toBe(false);
		expect(estSemaine('2027-15')).toBe(false);
	});

	it('montre les 12 mois à venir, semaine en cours comprise', () => {
		const s = semainesAVenir(new Date(2026, 11, 20));
		expect(s[0]).toBe('2026-W51');
		expect(s.at(-1)).toBe('2027-W51');
		expect(s).toHaveLength(54);
	});

	it('écrit les dates d’une semaine lisiblement', () => {
		expect(libelleSemaine('2027-W15')).toBe('12 – 18 avr.');
		expect(libelleSemaine('2027-W13')).toBe('29 mars – 4 avr.');
		expect(libelleSemaine('2026-W53')).toBe('28 déc. 2026 – 3 janv. 2027');
	});
});

describe('plages de dates', () => {
	it('convertit « du 12 au 25 avril » en deux semaines', () => {
		expect(semainesDePlage('2027-04-12', '2027-04-25')).toEqual(['2027-W15', '2027-W16']);
	});

	it('ne coche pas une semaine dont la plage ne prend que le week-end', () => {
		expect(semainesDePlage('2027-04-10', '2027-04-25')).toEqual(['2027-W15', '2027-W16']);
		expect(semainesDePlage('2027-04-12', '2027-04-24')).toEqual(['2027-W15', '2027-W16']);
	});

	it('coche le week-end quand la plage n’est faite que de lui', () => {
		expect(semainesDePlage('2027-04-17', '2027-04-18')).toEqual(['2027-W15']);
		expect(semainesDePlage('2027-04-18', '2027-04-17')).toEqual([]);
	});
});

describe('jours fériés', () => {
	it('calcule Pâques', () => {
		expect(cleJour(paques(2025))).toBe('2025-04-20');
		expect(cleJour(paques(2026))).toBe('2026-04-05');
		expect(cleJour(paques(2027))).toBe('2027-03-28');
	});

	it('donne les 11 jours fériés de l’année', () => {
		const f = joursFeries(2027);
		expect(f).toHaveLength(11);
		expect(f.map((j) => j.jour)).toContain('2027-05-06');
		expect(f.find((j) => j.nom === 'Lundi de Pentecôte')?.jour).toBe('2027-05-17');
	});

	it('repère les ponts (mardi ou jeudi férié) et les fériés tombés un week-end', () => {
		expect(feriesDeLaSemaine('2027-W18')).toMatchObject([
			{ nom: 'Ascension', libelle: 'jeudi 6 mai', pont: true, weekEnd: false },
			{ nom: 'Victoire 1945', libelle: 'samedi 8 mai', pont: false, weekEnd: true }
		]);
		expect(feriesDeLaSemaine('2027-W17')).toMatchObject([{ nom: 'Fête du Travail', weekEnd: true, pont: false }]);
		expect(feriesDeLaSemaine('2026-W53').map((f) => f.nom)).toEqual(['Jour de l’an']);
		expect(feriesDeLaSemaine('2027-W15')).toEqual([]);
	});
});

describe('meilleures semaines', () => {
	it('classe par « en vacances », puis « peut-être », puis la plus proche, à deux personnes au moins', () => {
		const m = meilleuresSemaines([
			{ semaine: '2027-W10', oui: 1, peutEtre: 0 },
			{ semaine: '2027-W20', oui: 2, peutEtre: 0 },
			{ semaine: '2027-W12', oui: 2, peutEtre: 1 },
			{ semaine: '2027-W30', oui: 3, peutEtre: 0 },
			{ semaine: '2027-W31', oui: 2, peutEtre: 0 },
			{ semaine: '2027-W40', oui: 0, peutEtre: 4 }
		]);
		expect(m.map((c) => c.semaine)).toEqual(['2027-W30', '2027-W12', '2027-W20']);
	});

	it('fait tourner une case : vide, en vacances, peut-être, vide', () => {
		expect([etatSuivant(null), etatSuivant('oui'), etatSuivant('peut_etre')]).toEqual(['oui', 'peut_etre', null]);
	});
});

describe('page Vacances', () => {
	let lea: Membre;
	let tom: Membre;
	const requete = (m: Membre | null, champs: Record<string, string>) => {
		const f = new FormData();
		for (const [k, v] of Object.entries(champs)) f.append(k, v);
		return { request: new Request('http://test/', { method: 'POST', body: f }), locals: { membre: m } } as never;
	};
	async function statut(f: () => unknown) {
		try {
			const r = (await f()) as { status?: number } | undefined;
			return r?.status ?? 200;
		} catch (e) {
			return (e as { status?: number }).status;
		}
	}
	const etats = (m: Membre) => lireVacances(semainesAVenir(new Date())).get(m.id) ?? {};

	beforeAll(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date(2026, 11, 20, 15));
		remplacerBase(ouvrirBase(':memory:'));
		lea = db().insert(schema.membres).values({ authentikId: 'a', pseudo: 'lea', nom: 'Léa Martin' }).returning().get();
		tom = db().insert(schema.membres).values({ authentikId: 'b', pseudo: 'tom', nom: 'Tom Durand' }).returning().get();
	});
	afterAll(() => {
		vi.useRealTimers();
	});

	it('est fermée aux visiteurs, pour la page comme pour les actions', async () => {
		expect(await statut(() => load({ locals: { membre: null } } as never))).toBe(401);
		expect(await statut(() => actions.semaine(requete(null, { semaine: '2027-W15', etat: 'oui' })))).toBe(401);
		expect(await statut(() => actions.plage(requete(null, { du: '2027-04-12', au: '2027-04-25', etat: 'oui' })))).toBe(401);
	});

	it('règle une case de sa propre ligne, et l’efface', async () => {
		await actions.semaine(requete(lea, { semaine: '2027-W15', etat: 'oui' }));
		await actions.semaine(requete(lea, { semaine: '2027-W16', etat: 'peut_etre' }));
		expect(etats(lea)).toEqual({ '2027-W15': 'oui', '2027-W16': 'peut_etre' });
		await actions.semaine(requete(lea, { semaine: '2027-W16', etat: '' }));
		expect(etats(lea)).toEqual({ '2027-W15': 'oui' });
		expect(etats(tom)).toEqual({});
	});

	it('refuse une semaine passée ou trop lointaine, et un état inconnu', async () => {
		expect(await statut(() => actions.semaine(requete(lea, { semaine: '2026-W50', etat: 'oui' })))).toBe(400);
		expect(await statut(() => actions.semaine(requete(lea, { semaine: '2028-W10', etat: 'oui' })))).toBe(400);
		expect(await statut(() => actions.semaine(requete(lea, { semaine: '2027-W15', etat: 'sur' })))).toBe(400);
	});

	it('convertit une plage en semaines, et peut l’effacer', async () => {
		const r = (await actions.plage(requete(tom, { du: '2027-04-10', au: '2027-04-25', etat: 'oui' }))) as { ok: string };
		expect(r.ok).toBe('2 semaines notées');
		expect(etats(tom)).toEqual({ '2027-W15': 'oui', '2027-W16': 'oui' });
		await actions.plage(requete(tom, { du: '2027-04-19', au: '2027-04-23', etat: 'effacer' }));
		expect(etats(tom)).toEqual({ '2027-W15': 'oui' });
	});

	it('refuse une plage à l’envers, hors des 12 mois ou de plus d’un an', async () => {
		expect(await statut(() => actions.plage(requete(tom, { du: '2027-04-25', au: '2027-04-12', etat: 'oui' })))).toBe(400);
		expect(await statut(() => actions.plage(requete(tom, { du: '2026-11-02', au: '2026-11-06', etat: 'oui' })))).toBe(400);
		expect(await statut(() => actions.plage(requete(tom, { du: '2027-01-01', au: '2029-01-01', etat: 'oui' })))).toBe(400);
		expect(await statut(() => actions.plage(requete(tom, { du: 'demain', au: '', etat: 'oui' })))).toBe(400);
	});

	it('montre sa ligne en premier, la ligne Ensemble et les meilleures semaines', async () => {
		const d = (await load({ locals: { membre: tom } } as never)) as Awaited<ReturnType<typeof load>>;
		expect(d.lignes.map((l) => l.id)).toEqual([tom.id, lea.id]);
		expect(d.colonnes[0]).toMatchObject({ semaine: '2026-W51', jourLundi: 14 });
		expect(d.colonnes.find((c) => c.semaine === '2027-W15')).toMatchObject({ oui: 2, peutEtre: 0 });
		expect(d.meilleures).toHaveLength(1);
		expect(d.meilleures[0]).toMatchObject({ semaine: '2027-W15', libelle: '12 – 18 avr.' });
		expect(d.meilleures[0].qui.map((q) => q.nom).sort()).toEqual(['Léa Martin', 'Tom Durand']);
	});

	it('efface les vacances avec le membre', () => {
		db().delete(schema.membres).where(eq(schema.membres.id, lea.id)).run();
		expect(etats(lea)).toEqual({});
	});
});
