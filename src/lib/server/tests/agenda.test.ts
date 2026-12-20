// Agenda commun : soirées, sessions et vacances réunies, fichier iCal et abonnement signé.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ouvrirBase, remplacerBase, db, schema } from '../db/index.ts';
import type { Membre } from '../db/schema.ts';
import { abonnementAgenda, couperAbonnementAgenda, creerAbonnementAgenda, evenementsAgenda, fluxAgenda, jetonAgenda, membreParJetonAgenda, semainesEntre, vacancesAgenda } from '../agenda.ts';
import { calendrierIcal, echapper, plier } from '../ical.ts';
import { ouvertAuxVisiteurs } from '../acces.ts';
import { GET as flux } from '../../../routes/agenda/ical/[fichier]/+server.ts';
import { actions, load } from '../../../routes/agenda/+page.server.ts';
import { cleJour } from '../../commune.ts';
import { semaineIso } from '../../vacances.ts';

let lea: Membre;
let tom: Membre;
const plus = (n: number) => {
	const d = new Date();
	return cleJour(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};
async function statut(f: () => unknown) {
	try {
		const r = (await f()) as { status?: number } | undefined;
		return r?.status ?? 200;
	} catch (e) {
		return (e as { status?: number }).status;
	}
}
const lire = (fichier: string) => flux({ params: { fichier } } as never) as Response;

beforeAll(() => {
	process.env.ORIGIN = 'https://hub.exemple.fr';
	remplacerBase(ouvrirBase(':memory:'));
	const base = db();
	lea = base.insert(schema.membres).values({ authentikId: 'l', pseudo: 'lea', nom: 'Léa Martin' }).returning().get();
	tom = base.insert(schema.membres).values({ authentikId: 't', pseudo: 'tom', nom: 'Tom Durand' }).returning().get();
	const titre = base.insert(schema.titres).values({ tmdbId: 1, type: 'film', titre: 'Dune, deuxième partie' }).returning().get();
	const s = base.insert(schema.soirees).values({ date: plus(3), heure: '21:00', lieu: 'Chez Léa; salon', titreId: titre.id, note: 'Pop-corn' }).returning().get();
	base.insert(schema.presencesSoiree).values({ soireeId: s.id, membreId: tom.id }).run();
	base.insert(schema.soirees).values({ date: plus(10), heure: '23:00', lieu: 'En ligne' }).run();
	const p = base.insert(schema.parties).values({ jeuNom: 'Civilization VI', nom: 'Shrimpy', prochaineSession: plus(3), heureSession: null }).returning().get();
	base.insert(schema.participations).values([{ partieId: p.id, membreId: lea.id }, { partieId: p.id, membreId: tom.id }]).run();
	base.insert(schema.parties).values({ jeuNom: 'Terraria', nom: 'Finie', statut: 'terminee', prochaineSession: plus(4) }).run();
	base.insert(schema.parties).values({ jeuNom: 'Minecraft', nom: 'Loin', prochaineSession: plus(500) }).run();
	base.insert(schema.vacances).values([
		{ membreId: lea.id, semaine: semaineIso(new Date(Date.now() + 14 * 864e5)), etat: 'oui', modifieLe: 1 },
		{ membreId: tom.id, semaine: semaineIso(new Date(Date.now() + 14 * 864e5)), etat: 'peut_etre', modifieLe: 1 }
	]).run();
});
afterAll(() => {
	delete process.env.ORIGIN;
});

describe('événements', () => {
	it('réunit soirées et sessions de la période, sans les parties terminées, dans l’ordre', () => {
		const e = evenementsAgenda(plus(0), plus(30));
		expect(e.map((x) => [x.type, x.jour, x.heure])).toEqual([
			['session', plus(3), null],
			['soiree', plus(3), '21:00'],
			['soiree', plus(10), '23:00']
		]);
		expect(e[0]).toMatchObject({ titre: 'Session : Shrimpy', detail: 'Civilization VI', lien: expect.stringMatching(/^\/jeux\/parties\/\d+$/) });
		expect(e[0].avec.map((a) => a.prenom)).toEqual(['Léa', 'Tom']);
		expect(e[1]).toMatchObject({ titre: 'Soirée : Dune, deuxième partie', avec: [{ id: tom.id, prenom: 'Tom' }] });
		expect(e[2].titre).toBe('Soirée film');
	});

	it('donne les vacances semaine par semaine', () => {
		const s = semaineIso(new Date(Date.now() + 14 * 864e5));
		const v = vacancesAgenda(semainesEntre(plus(0), plus(30)));
		expect(v).toEqual([{ semaine: s, oui: [{ id: lea.id, prenom: 'Léa' }], peutEtre: [{ id: tom.id, prenom: 'Tom' }] }]);
	});
});

describe('fichier iCal', () => {
	it('échappe et plie les lignes à 75 octets sans couper un caractère', () => {
		expect(echapper('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
		const longue = `SUMMARY:${'é'.repeat(80)}`;
		const pliee = plier(longue);
		for (const l of pliee.split('\r\n')) expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75);
		expect(pliee.replace(/\r\n /g, '')).toBe(longue);
	});

	it('écrit les heures de Paris, les journées entières et une fin après minuit', () => {
		const ics = calendrierIcal('Test', [
			{ uid: 'a@x', jour: '2027-03-27', heure: '23:00', titre: 'Tard' },
			{ uid: 'b@x', jour: '2027-12-31', titre: 'Journée' },
			{ uid: 'c@x', jour: '2027-04-05', jours: 7, titre: 'Semaine' }
		], Date.UTC(2027, 0, 1));
		expect(ics.endsWith('\r\n')).toBe(true);
		expect(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
		expect(ics).toContain('BEGIN:VTIMEZONE\r\nTZID:Europe/Paris');
		expect(ics).toContain('DTSTART;TZID=Europe/Paris:20270327T230000\r\nDTEND;TZID=Europe/Paris:20270328T020000');
		expect(ics).toContain('DTSTART;VALUE=DATE:20271231\r\nDTEND;VALUE=DATE:20280101');
		expect(ics).toContain('DTSTART;VALUE=DATE:20270405\r\nDTEND;VALUE=DATE:20270412');
		expect(ics).toContain('DTSTAMP:20270101T000000Z');
	});

	it('contient soirées, sessions et vacances, avec des identifiants stables', () => {
		const ics = fluxAgenda().replace(/\r\n /g, '');
		expect(ics).toContain('SUMMARY:🍿 Soirée : Dune\\, deuxième partie');
		expect(ics).toContain('LOCATION:Chez Léa\\; salon');
		expect(ics).toContain('SUMMARY:🎲 Session : Shrimpy');
		expect(ics).toContain('SUMMARY:🏖️ En vacances : Léa\\, peut-être Tom');
		expect(ics).toMatch(/UID:soiree-\d+@nohriancons/);
		expect(ics).toContain('URL:https://hub.exemple.fr/jeux/parties/');
		expect(ics).not.toContain('Finie');
		expect(ics).not.toContain('Loin');
	});
});

describe('abonnement', () => {
	it('crée un lien signé que le flux accepte, sans session', async () => {
		expect(ouvertAuxVisiteurs('GET', '/agenda/ical/1.1.abc.ics')).toBe(true);
		expect(ouvertAuxVisiteurs('GET', '/agenda')).toBe(false);
		const a = creerAbonnementAgenda(lea.id);
		expect(a.url).toMatch(/^https:\/\/hub\.exemple\.fr\/agenda\/ical\/\d+\.1\.[\w-]{32}\.ics$/);
		const r = lire(a.url.split('/').at(-1)!);
		expect(r.status).toBe(200);
		expect(r.headers.get('content-type')).toBe('text/calendar; charset=utf-8');
		expect(await r.text()).toContain('BEGIN:VCALENDAR');
		expect(abonnementAgenda(lea.id)?.luLe).toBeTypeOf('number');
	});

	it('refuse un jeton faux, d’un autre membre, ou sans .ics', async () => {
		const bon = jetonAgenda(lea.id, 1);
		expect(await statut(() => lire(bon))).toBe(404);
		expect(await statut(() => lire(`${bon.slice(0, -1)}x.ics`))).toBe(404);
		expect(await statut(() => lire(`${tom.id}.1.${bon.split('.')[2]}.ics`))).toBe(404);
		expect(membreParJetonAgenda(jetonAgenda(tom.id, 1))).toBeNull(); // pas d'abonnement
	});

	it('un nouveau lien coupe l’ancien ; couper l’abonnement coupe tout', async () => {
		const ancien = abonnementAgenda(lea.id)!.url.split('/').at(-1)!;
		const nouveau = creerAbonnementAgenda(lea.id).url.split('/').at(-1)!;
		expect(nouveau).not.toBe(ancien);
		expect(await statut(() => lire(ancien))).toBe(404);
		expect(lire(nouveau).status).toBe(200);
		couperAbonnementAgenda(lea.id);
		expect(abonnementAgenda(lea.id)).toBeNull();
		expect(await statut(() => lire(nouveau))).toBe(404);
		// Recréer donne encore un autre lien : le coupé ne revient pas.
		const recree = creerAbonnementAgenda(lea.id).url.split('/').at(-1)!;
		expect(recree).not.toBe(nouveau);
		expect(await statut(() => lire(nouveau))).toBe(404);
	});
});

describe('page Agenda', () => {
	it('est réservée aux membres et aligne les semaines sur la grille', async () => {
		expect(await statut(() => load({ locals: { membre: null }, url: new URL('http://t/agenda') } as never))).toBe(401);
		const d = (await load({ locals: { membre: tom }, url: new URL('http://t/agenda?mois=2027-03') } as never)) as Awaited<ReturnType<typeof load>>;
		expect(d.mois).toBe('2027-03');
		expect(d.semaines).toEqual(['2027-W09', '2027-W10', '2027-W11', '2027-W12', '2027-W13']);
		// Pâques 2027 tombe le 28 mars : le lundi 29 est dans la dernière semaine de la grille.
		expect(d.feries).toEqual([{ jour: '2027-03-29', nom: 'Lundi de Pâques' }]);
		const avril = (await load({ locals: { membre: tom }, url: new URL('http://t/agenda?mois=2027-04') } as never)) as Awaited<ReturnType<typeof load>>;
		expect(avril.feries.map((f) => f.nom)).toEqual(['Lundi de Pâques', 'Fête du Travail']);
		expect(avril.abonnement).toBeNull();
	});

	it('crée et coupe l’abonnement depuis la page', async () => {
		const action = (m: Membre) => ({ locals: { membre: m } }) as never;
		expect(await actions.abonner(action(tom))).toMatchObject({ ok: 'Lien d’abonnement créé' });
		expect(await actions.abonner(action(tom))).toMatchObject({ ok: expect.stringContaining('Nouveau lien') });
		await actions.desabonner(action(tom));
		expect(abonnementAgenda(tom.id)).toBeNull();
	});
});
