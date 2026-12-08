// Feuille d'un joueur : qui peut écrire quoi, bornes des valeurs, et données du classement.
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { ouvrirBase, remplacerBase, db, schema } from '../db/index.ts';
import type { Membre } from '../db/schema.ts';
import { creerFeuille, ecrireValeur, peutGererPartie } from '../feuilles.ts';
import { lireBareme } from '../baremes.ts';
import { ouvertAuxVisiteurs } from '../acces.ts';
import { actions } from '../../../routes/jeux/parties/[id]/feuilles/+page.server.ts';
import { load } from '../../../routes/jeux/parties/[id]/+layout.server.ts';

let lea: Membre;
let tom: Membre;
let admin: Membre;
let horsJeu: Membre;
let partieId: number;
let compteur: number;
let ouiNon: number;
let titre: number;

const requete = (membre: Membre | null, champs: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(champs)) f.append(k, v);
	return { request: new Request('http://test/', { method: 'POST', body: f }), locals: { membre }, params: { id: String(partieId) } } as never;
};
const valeur = (membreId: number, critereId: number) =>
	db().select().from(schema.valeursFeuille).all().find((v) => v.membreId === membreId && v.critereId === critereId)?.valeur;
const statutPartie = (statut: 'en_cours' | 'en_pause' | 'terminee') => db().update(schema.parties).set({ statut }).where(eq(schema.parties.id, partieId)).run();

beforeAll(() => {
	remplacerBase(ouvrirBase(':memory:'));
	const m = (authentikId: string, nom: string, role: 'membre' | 'admin' = 'membre') =>
		db().insert(schema.membres).values({ authentikId, pseudo: nom.toLowerCase(), nom, role }).returning().get();
	lea = m('a', 'Léa Martin');
	tom = m('b', 'Tom');
	admin = m('c', 'Clément', 'admin');
	horsJeu = m('d', 'Sika');
	const shrimpy = db().select().from(schema.templatesScore).get()!.id;
	partieId = db().insert(schema.parties).values({ nom: 'Shrimpy', jeuNom: 'Civilization VI', creeParId: tom.id }).returning().get().id;
	for (const membreId of [lea.id, tom.id]) db().insert(schema.participations).values({ partieId, membreId }).run();
	creerFeuille(db(), partieId, 'template', shrimpy);
	const criteres = lireBareme({ partieId }).flatMap((s) => s.criteres.map((c) => ({ ...c, mode: s.mode })));
	compteur = criteres.find((c) => c.libelle === 'Merveilles construites')!.id;
	ouiNon = criteres.find((c) => c.libelle === 'Coloniser le Nouveau Monde')!.id;
	titre = criteres.find((c) => c.mode === 'unique')!.id;
});

describe('écrire sur une feuille', () => {
	it('un joueur remplit sa feuille ; compteur jamais sous 0, oui/non ramené à 0 ou 1', () => {
		expect(ecrireValeur(lea, partieId, lea.id, compteur, 3)).toEqual({ valeur: 3 });
		expect(ecrireValeur(lea, partieId, lea.id, compteur, -2)).toEqual({ valeur: 0 });
		expect(ecrireValeur(lea, partieId, lea.id, ouiNon, 7)).toEqual({ valeur: 1 });
		expect(valeur(lea.id, ouiNon)).toBe(1);
	});

	it('pas la feuille d’un autre, ni sans jouer, ni un visiteur', () => {
		expect(ecrireValeur(lea, partieId, tom.id, compteur, 2)).toMatchObject({ statut: 403 });
		expect(ecrireValeur(horsJeu, partieId, horsJeu.id, compteur, 2)).toMatchObject({ statut: 403 });
		expect(ecrireValeur(null, partieId, lea.id, compteur, 2)).toMatchObject({ statut: 403 });
		expect(valeur(tom.id, compteur)).toBeUndefined();
	});

	it('un titre ou le critère d’une autre partie ne s’écrivent pas ici', () => {
		expect(ecrireValeur(lea, partieId, lea.id, titre, 1)).toMatchObject({ statut: 404 });
		const autre = db().insert(schema.parties).values({ nom: 'Autre', jeuNom: 'X' }).returning().get().id;
		db().insert(schema.participations).values({ partieId: autre, membreId: lea.id }).run();
		expect(ecrireValeur(lea, autre, lea.id, compteur, 1)).toMatchObject({ statut: 404 });
	});

	it('partie en pause ou terminée : lecture seule, sauf pour un admin', () => {
		statutPartie('en_pause');
		expect(ecrireValeur(lea, partieId, lea.id, compteur, 5)).toMatchObject({ statut: 403, erreur: expect.stringContaining('pas en cours') });
		expect(ecrireValeur(admin, partieId, lea.id, compteur, 5)).toEqual({ valeur: 5 });
		statutPartie('terminee');
		expect(ecrireValeur(tom, partieId, tom.id, compteur, 1)).toMatchObject({ statut: 403 });
		statutPartie('en_cours');
	});

	it('l’action de la page exige une connexion et renvoie 403 sur la feuille d’un autre', async () => {
		await expect(actions.valeur(requete(null, { joueurId: String(lea.id), critereId: String(compteur), valeur: '1' }))).rejects.toMatchObject({ status: 401 });
		const ko = (await actions.valeur(requete(tom, { joueurId: String(lea.id), critereId: String(compteur), valeur: '1' }))) as { status: number };
		expect(ko.status).toBe(403);
		expect(await actions.valeur(requete(tom, { joueurId: String(tom.id), critereId: String(compteur), valeur: '2' }))).toEqual({ ok: null, valeur: 2 });
	});
});

describe('pages d’une partie', () => {
	it('classement et feuilles ouverts aux visiteurs, Admin non', () => {
		expect(ouvertAuxVisiteurs('GET', `/jeux/parties/${partieId}`)).toBe(true);
		expect(ouvertAuxVisiteurs('GET', `/jeux/parties/${partieId}/feuilles`)).toBe(true);
		expect(ouvertAuxVisiteurs('POST', `/jeux/parties/${partieId}/feuilles`)).toBe(false);
		expect(ouvertAuxVisiteurs('GET', `/jeux/parties/${partieId}/admin`)).toBe(false);
	});

	it('le classement est calculé côté serveur ; un visiteur ne voit que les prénoms', () => {
		const data = load({ params: { id: String(partieId) }, locals: { membre: null }, depends: () => {} } as never) as unknown as {
			joueurs: { nom: string }[];
			feuille: { classement: { membreId: number; total: number; place: number; medaille: string | null }[] };
			peutGerer: boolean;
		};
		// Léa : 5 merveilles (5 pts) + Nouveau Monde (2 pts) ; Tom : 2 merveilles.
		expect(data.feuille.classement.map((l) => [l.membreId, l.total, l.place, l.medaille])).toEqual([
			[lea.id, 28, 1, 'or'],
			[tom.id, 8, 2, 'argent']
		]);
		expect(data.joueurs.map((j) => j.nom)).toEqual(['Léa', 'Tom']);
		expect(data.peutGerer).toBe(false);
	});

	it('404 pour une partie inconnue', () => {
		expect(() => load({ params: { id: '999' }, locals: { membre: lea }, depends: () => {} } as never)).toThrow();
	});

	it('la page Admin est pour le créateur et les admins', () => {
		const p = { creeParId: tom.id };
		expect(peutGererPartie(p, tom)).toBe(true);
		expect(peutGererPartie(p, admin)).toBe(true);
		expect(peutGererPartie(p, lea)).toBe(false);
		expect(peutGererPartie({ creeParId: null }, lea)).toBe(false);
		expect(peutGererPartie(p, null)).toBe(false);
	});
});
