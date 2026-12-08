// Page Admin d'une partie : droits (créateur et admins), titres, statut, joueurs, barème, historique.
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ouvrirBase, remplacerBase, db, schema } from '../db/index.ts';
import type { Membre } from '../db/schema.ts';
import { creerFeuille, ecrireValeur, reclamerTitre } from '../feuilles.ts';
import { lireBareme } from '../baremes.ts';
import { ajouterJoueur, changerStatut, donnerTitre, lireHistorique, modifierBareme, partieCommencee, retirerJoueur, supprimerPartie } from '../gestion-partie.ts';
import { ouvertAuxVisiteurs } from '../acces.ts';
import { actions, load } from '../../../routes/jeux/parties/[id]/admin/+page.server.ts';
import { actions as actionsBareme } from '../../../routes/jeux/parties/[id]/bareme/+page.server.ts';

let lea: Membre;
let tom: Membre;
let sika: Membre;
let admin: Membre;
let partieId: number;
let titre: number;
let titreAdmin: number;
let solo: number;

const detenteur = (critereId: number) => db().select().from(schema.detenteursTitre).where(eq(schema.detenteursTitre.critereId, critereId)).get();
const actionsHisto = () => lireHistorique(partieId).map((h) => h.action).reverse();
const joueurs = () => db().select().from(schema.participations).where(eq(schema.participations.partieId, partieId)).all().map((p) => p.membreId).sort();
const requete = (membre: Membre | null, champs: Record<string, string> = {}) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(champs)) f.append(k, v);
	return { request: new Request('http://test/', { method: 'POST', body: f }), locals: { membre }, params: { id: String(partieId) } } as never;
};
const baremeJson = () =>
	JSON.stringify(lireBareme({ partieId }).map((s) => ({ id: s.id, nom: s.nom, mode: s.mode, criteres: s.criteres.map((c) => ({ ...c, attribution: c.attribution ?? null })) })));

beforeEach(() => {
	remplacerBase(ouvrirBase(':memory:'));
	const m = (authentikId: string, nom: string, role: 'membre' | 'admin' = 'membre') =>
		db().insert(schema.membres).values({ authentikId, pseudo: nom.toLowerCase(), nom, role }).returning().get();
	lea = m('a', 'Léa');
	tom = m('b', 'Tom');
	sika = m('s', 'Sika');
	admin = m('c', 'Clément', 'admin');
	const shrimpy = db().select().from(schema.templatesScore).get()!.id;
	// Partie créée par Léa, jouée par Léa et Tom.
	partieId = db().insert(schema.parties).values({ nom: 'Shrimpy', jeuNom: 'Civilization VI', creeParId: lea.id }).returning().get().id;
	for (const membreId of [lea.id, tom.id]) db().insert(schema.participations).values({ partieId, membreId }).run();
	creerFeuille(db(), partieId, 'template', shrimpy);
	const criteres = lireBareme({ partieId }).flatMap((s) => s.criteres.map((c) => ({ ...c, mode: s.mode })));
	titre = criteres.find((c) => c.mode === 'unique' && c.attribution === 'reclamation')!.id;
	titreAdmin = criteres.find((c) => c.mode === 'unique' && c.attribution === 'admin')!.id;
	solo = criteres.find((c) => c.mode === 'solo' && c.type === 'compteur')!.id;
});

describe('droits', () => {
	it('le créateur et les admins gèrent ; un autre joueur, un membre ou un visiteur non', () => {
		expect(donnerTitre(tom, partieId, titre, tom.id)).toMatchObject({ statut: 403 });
		expect(donnerTitre(sika, partieId, titre, tom.id)).toMatchObject({ statut: 403 });
		expect(donnerTitre(null, partieId, titre, tom.id)).toMatchObject({ statut: 401 });
		expect(changerStatut(tom, partieId, 'terminee')).toMatchObject({ statut: 403 });
		expect(supprimerPartie(tom, partieId)).toMatchObject({ statut: 403 });
		expect(ajouterJoueur(tom, partieId, sika.id)).toMatchObject({ statut: 403 });
		expect(donnerTitre(lea, partieId, titre, tom.id)).toMatchObject({ ok: 'Titre donné.' });
		expect(donnerTitre(admin, partieId, titre, lea.id)).toMatchObject({ ok: 'Titre transféré.' });
	});

	it('une ancienne partie sans créateur : admins seulement', () => {
		db().update(schema.parties).set({ creeParId: null }).where(eq(schema.parties.id, partieId)).run();
		expect(changerStatut(lea, partieId, 'en_pause')).toMatchObject({ statut: 403 });
		expect(changerStatut(admin, partieId, 'en_pause')).toEqual({ ok: null });
	});

	it('la page Admin : 403 pour un autre joueur, 401 sans connexion, jamais ouverte aux visiteurs', async () => {
		const appel = (membre: Membre | null) => load({ params: { id: String(partieId) }, locals: { membre }, parent: async () => ({}) } as never);
		await expect(appel(tom)).rejects.toMatchObject({ status: 403 });
		await expect(appel(null)).rejects.toMatchObject({ status: 401 });
		expect(await appel(lea)).toMatchObject({ commencee: false, historique: [] });
		expect(ouvertAuxVisiteurs('GET', `/jeux/parties/${partieId}/admin`)).toBe(false);
		expect(ouvertAuxVisiteurs('GET', `/jeux/parties/${partieId}/bareme`)).toBe(false);
		expect(await actions.titre(requete(tom, { critereId: String(titre), membreId: String(tom.id) }))).toMatchObject({ status: 403 });
		await expect(actions.titre(requete(null, { critereId: String(titre) }))).rejects.toMatchObject({ status: 401 });
	});
});

describe('titres', () => {
	it('donner, transférer un titre verrouillé, retirer : tout est noté', () => {
		expect(reclamerTitre(tom, partieId, titre)).toEqual({ ok: true });
		expect(donnerTitre(lea, partieId, titre, lea.id)).toEqual({ ok: 'Titre transféré.' });
		expect(detenteur(titre)).toMatchObject({ membreId: lea.id, par: 'admin' });
		expect(donnerTitre(lea, partieId, titre, null)).toEqual({ ok: 'Titre retiré, il est de nouveau libre.' });
		expect(detenteur(titre)).toBeUndefined();
		expect(actionsHisto()).toEqual(['titre_reclame', 'titre_donne', 'titre_retire']);
		expect(lireHistorique(partieId)[1].donnees).toMatchObject({ joueurId: lea.id, ancienId: tom.id });
	});

	it('les titres de l’admin se donnent, même partie terminée ; jamais à un non-joueur ni hors partie', () => {
		changerStatut(admin, partieId, 'terminee');
		expect(donnerTitre(admin, partieId, titreAdmin, tom.id)).toEqual({ ok: 'Titre donné.' });
		expect(donnerTitre(admin, partieId, titreAdmin, sika.id)).toMatchObject({ statut: 400 });
		expect(donnerTitre(admin, partieId, solo, tom.id)).toMatchObject({ statut: 404 });
		expect(donnerTitre(admin, partieId + 1, titre, tom.id)).toMatchObject({ statut: 404 });
		expect(donnerTitre(admin, partieId, titreAdmin, tom.id)).toEqual({ ok: 'Rien à changer.' });
	});
});

describe('statut', () => {
	it('terminée : les premiers du classement gagnent ; reprise : plus de vainqueur ; noté', () => {
		ecrireValeur(tom, partieId, tom.id, solo, 4);
		changerStatut(lea, partieId, 'terminee');
		const gagnants = () => db().select().from(schema.gagnantsPartie).all().map((g) => g.membreId);
		expect(gagnants()).toEqual([tom.id]);
		expect(db().select().from(schema.parties).get()).toMatchObject({ statut: 'terminee', prochaineSession: null });
		changerStatut(lea, partieId, 'en_cours');
		expect(gagnants()).toEqual([]);
		expect(lireHistorique(partieId)[0].donnees).toEqual({ ancien: 'terminee', nouveau: 'en_cours' });
	});
});

describe('joueurs', () => {
	it('ajouter un pote, puis le retirer : sa feuille et ses titres partent', () => {
		expect(ajouterJoueur(lea, partieId, sika.id)).toEqual({ ok: 'Pote ajouté à la partie.' });
		expect(ajouterJoueur(lea, partieId, sika.id)).toMatchObject({ statut: 409 });
		expect(joueurs()).toEqual([lea.id, tom.id, sika.id].sort());
		ecrireValeur(sika, partieId, sika.id, solo, 3);
		reclamerTitre(sika, partieId, titre);
		expect(retirerJoueur(lea, partieId, sika.id)).toEqual({ ok: 'Pote retiré de la partie.' });
		expect(joueurs()).toEqual([lea.id, tom.id].sort());
		expect(detenteur(titre)).toBeUndefined();
		expect(db().select().from(schema.valeursFeuille).where(eq(schema.valeursFeuille.membreId, sika.id)).all()).toEqual([]);
		expect(actionsHisto()).toEqual(['joueur_ajoute', 'titre_reclame', 'joueur_retire']);
	});

	it('on garde au moins un joueur', () => {
		retirerJoueur(admin, partieId, tom.id);
		expect(retirerJoueur(admin, partieId, lea.id)).toMatchObject({ statut: 400 });
	});
});

describe('suppression', () => {
	it('par la page Admin : la partie part, retour à la liste', async () => {
		await expect(actions.supprimer(requete(lea))).rejects.toMatchObject({ status: 303, location: '/jeux/parties' });
		expect(db().select().from(schema.parties).all()).toEqual([]);
	});
});

describe('barème d’une partie', () => {
	it('pas encore commencée : le créateur le modifie librement', () => {
		expect(partieCommencee(partieId)).toBe(false);
		const sections = JSON.parse(baremeJson());
		sections[0].criteres[0].libelle = 'Renommé';
		expect(modifierBareme(lea, partieId, JSON.stringify(sections), false)).toEqual({ ok: 'Barème enregistré.' });
		expect(lireBareme({ partieId })[0].criteres[0].libelle).toBe('Renommé');
		expect(modifierBareme(tom, partieId, baremeJson(), false)).toMatchObject({ statut: 403 });
	});

	it('commencée : admins seulement, avec confirmation ; les valeurs des critères gardés restent', async () => {
		ecrireValeur(tom, partieId, tom.id, solo, 2);
		reclamerTitre(tom, partieId, titre);
		expect(partieCommencee(partieId)).toBe(true);
		expect(modifierBareme(lea, partieId, baremeJson(), true)).toMatchObject({ statut: 403 });
		expect(modifierBareme(admin, partieId, baremeJson(), false)).toMatchObject({ statut: 409, aConfirmer: true });
		// On supprime la section des titres.
		const sections = JSON.parse(baremeJson()).filter((s: { mode: string }) => s.mode === 'solo');
		expect(await actionsBareme.enregistrer(requete(admin, { bareme: JSON.stringify(sections), confirme: '1' }))).toEqual({ ok: 'Barème enregistré.' });
		expect(db().select().from(schema.valeursFeuille).where(eq(schema.valeursFeuille.critereId, solo)).get()?.valeur).toBe(2);
		expect(detenteur(titre)).toBeUndefined();
		expect(lireHistorique(partieId)[0]).toMatchObject({ action: 'bareme', auteurId: admin.id, donnees: { commencee: true } });
	});

	it('un barème invalide est refusé', () => {
		expect(modifierBareme(admin, partieId, '[{"nom":""}]', true)).toMatchObject({ statut: 400 });
	});
});
