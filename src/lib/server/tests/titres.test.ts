// Réclamation des titres : un seul détenteur, même quand plusieurs joueurs cliquent en même temps.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ouvrirBase, remplacerBase, db, schema, type Db } from '../db/index.ts';
import type { Membre } from '../db/schema.ts';
import { creerFeuille, reclamerTitre, rendreTitre } from '../feuilles.ts';
import { lireBareme } from '../baremes.ts';
import { actions } from '../../../routes/jeux/parties/[id]/feuilles/+page.server.ts';

const lancer = promisify(execFile);
const OUTIL = path.join(import.meta.dirname, 'outils', 'reclamer-en-parallele.ts');

let joueurs: Membre[];
let admin: Membre;
let horsJeu: Membre;
let partieId: number;
let titre: number;
let autreTitre: number;
let titreAdmin: number;
let critereSolo: number;

/** Une partie Shrimpy à 5 joueurs dans la base donnée. */
function preparer(base: Db) {
	const m = (authentikId: string, nom: string, role: 'membre' | 'admin' = 'membre') =>
		base.insert(schema.membres).values({ authentikId, pseudo: nom.toLowerCase(), nom, role }).returning().get();
	joueurs = ['Léa Martin', 'Tom', 'Sika', 'Toy', 'Micka'].map((n, i) => m(`j${i}`, n));
	admin = m('adm', 'Clément', 'admin');
	horsJeu = m('hj', 'Nina');
	const shrimpy = base.select().from(schema.templatesScore).get()!.id;
	partieId = base.insert(schema.parties).values({ nom: 'Shrimpy', jeuNom: 'Civilization VI', creeParId: joueurs[1].id }).returning().get().id;
	for (const j of joueurs) base.insert(schema.participations).values({ partieId, membreId: j.id }).run();
	creerFeuille(base, partieId, 'template', shrimpy);
	const criteres = lireBareme({ partieId }, base).flatMap((s) => s.criteres.map((c) => ({ ...c, mode: s.mode })));
	const reclamables = criteres.filter((c) => c.mode === 'unique' && c.attribution === 'reclamation');
	titre = reclamables[0].id;
	autreTitre = reclamables[1].id;
	titreAdmin = criteres.find((c) => c.mode === 'unique' && c.attribution === 'admin')!.id;
	critereSolo = criteres.find((c) => c.mode === 'solo')!.id;
}

const requete = (membre: Membre | null, critereId: number) => {
	const f = new FormData();
	f.append('critereId', String(critereId));
	return { request: new Request('http://test/', { method: 'POST', body: f }), locals: { membre }, params: { id: String(partieId) } } as never;
};
const detenteur = (critereId: number) => db().select().from(schema.detenteursTitre).where(eq(schema.detenteursTitre.critereId, critereId)).get();
const historique = () => db().select().from(schema.historiquePartie).where(eq(schema.historiquePartie.partieId, partieId)).all();
const statutPartie = (statut: 'en_cours' | 'en_pause' | 'terminee') => db().update(schema.parties).set({ statut }).where(eq(schema.parties.id, partieId)).run();

describe('réclamer et rendre un titre', () => {
	beforeEach(() => {
		remplacerBase(ouvrirBase(':memory:'));
		preparer(db());
	});

	it('un titre libre devient le mien, et c’est noté dans l’historique', () => {
		const [lea] = joueurs;
		expect(reclamerTitre(lea, partieId, titre)).toEqual({ ok: true });
		expect(detenteur(titre)).toMatchObject({ membreId: lea.id, par: 'joueur', partieId });
		expect(historique()).toEqual([expect.objectContaining({ action: 'titre_reclame', auteurId: lea.id })]);
		expect(JSON.parse(historique()[0].donnees)).toMatchObject({ critereId: titre, joueurId: lea.id });
	});

	it('déjà pris : 409 avec le prénom du détenteur, et le titre ne change pas de main', () => {
		const [lea, tom] = joueurs;
		reclamerTitre(lea, partieId, titre);
		expect(reclamerTitre(tom, partieId, titre)).toEqual({ erreur: 'Trop tard, Léa l’a pris.', statut: 409, detenteur: 'Léa' });
		expect(detenteur(titre)?.membreId).toBe(lea.id);
		expect(historique()).toHaveLength(1);
	});

	it('réclamer deux fois le même titre ne fait rien de plus', () => {
		const [lea] = joueurs;
		reclamerTitre(lea, partieId, titre);
		expect(reclamerTitre(lea, partieId, titre)).toEqual({ ok: true });
		expect(historique()).toHaveLength(1);
	});

	it('rendre : le titre redevient libre, seul son détenteur peut le rendre', () => {
		const [lea, tom] = joueurs;
		reclamerTitre(lea, partieId, titre);
		expect(rendreTitre(tom, partieId, titre)).toMatchObject({ statut: 409 });
		expect(rendreTitre(lea, partieId, titre)).toEqual({ ok: true });
		expect(detenteur(titre)).toBeUndefined();
		expect(historique().map((h) => h.action)).toEqual(['titre_reclame', 'titre_rendu']);
		expect(reclamerTitre(tom, partieId, titre)).toEqual({ ok: true });
	});

	it('les titres donnés par l’admin ne se réclament ni ne se rendent', () => {
		const [lea] = joueurs;
		expect(reclamerTitre(lea, partieId, titreAdmin)).toMatchObject({ statut: 403 });
		db().insert(schema.detenteursTitre).values({ critereId: titreAdmin, partieId, membreId: lea.id, par: 'admin' }).run();
		expect(rendreTitre(lea, partieId, titreAdmin)).toMatchObject({ statut: 403 });
		expect(detenteur(titreAdmin)?.membreId).toBe(lea.id);
	});

	it('seulement pour un joueur de la partie, partie en cours, et un vrai titre de cette partie', () => {
		const [lea] = joueurs;
		expect(reclamerTitre(null, partieId, titre)).toMatchObject({ statut: 401 });
		expect(reclamerTitre(horsJeu, partieId, titre)).toMatchObject({ statut: 403 });
		expect(reclamerTitre(admin, partieId, titre)).toMatchObject({ statut: 403 });
		expect(reclamerTitre(lea, partieId, critereSolo)).toMatchObject({ statut: 404 });
		expect(reclamerTitre(lea, partieId + 99, titre)).toMatchObject({ statut: 404 });
		reclamerTitre(lea, partieId, autreTitre);
		for (const statut of ['en_pause', 'terminee'] as const) {
			statutPartie(statut);
			expect(reclamerTitre(lea, partieId, titre)).toMatchObject({ statut: 403 });
			expect(rendreTitre(lea, partieId, autreTitre)).toMatchObject({ statut: 403 });
		}
		expect(detenteur(titre)).toBeUndefined();
		expect(detenteur(autreTitre)?.membreId).toBe(lea.id);
	});

	it('actions de la page : 401 sans connexion, 409 « Trop tard » avec le détenteur', async () => {
		const [lea, tom] = joueurs;
		await expect(actions.reclamer(requete(null, titre))).rejects.toMatchObject({ status: 401 });
		expect(await actions.reclamer(requete(lea, titre))).toEqual({ ok: 'Titre réclamé, il est à toi.' });
		expect(await actions.reclamer(requete(tom, titre))).toMatchObject({ status: 409, data: { erreur: 'Trop tard, Léa l’a pris.', detenteur: 'Léa' } });
		expect(await actions.rendre(requete(tom, titre))).toMatchObject({ status: 409 });
		expect(await actions.rendre(requete(lea, titre))).toEqual({ ok: 'Titre rendu, il est de nouveau libre.' });
	});

	it('cinq réclamations lancées ensemble par la page : une seule réussit, les autres reçoivent 409', async () => {
		const resultats = await Promise.all(joueurs.map((j) => actions.reclamer(requete(j, titre))));
		const gagnes = resultats.filter((r) => (r as { ok?: string }).ok);
		const refuses = resultats.filter((r) => (r as { status?: number }).status === 409);
		expect(gagnes).toHaveLength(1);
		expect(refuses).toHaveLength(4);
		const nom = joueurs.find((j) => j.id === detenteur(titre)!.membreId)!.nom.split(' ')[0];
		for (const r of refuses) expect(r).toMatchObject({ data: { detenteur: nom } });
	});
});

describe('concurrence entre processus', () => {
	it('cinq processus, chacun avec sa connexion, réclament au même instant : un seul détenteur', async () => {
		const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'titres-'));
		const fichier = path.join(dossier, 'hub.db');
		const base = ouvrirBase(fichier);
		preparer(base);
		const depart = Date.now() + 1500;
		const sorties = await Promise.all(
			joueurs.map((j) =>
				lancer(process.execPath, ['--experimental-strip-types', '--no-warnings', OUTIL, fichier, String(partieId), String(titre), String(j.id), String(depart)])
			)
		);
		const resultats = sorties.map((s) => JSON.parse(s.stdout) as { membreId: number; retard: number; ok?: true; statut?: number; detenteur?: string });
		const gagnant = resultats.filter((r) => r.ok);
		expect(gagnant).toHaveLength(1);
		const refuses = resultats.filter((r) => r.statut === 409);
		expect(refuses).toHaveLength(4);
		const lignes = base.select().from(schema.detenteursTitre).where(eq(schema.detenteursTitre.critereId, titre)).all();
		expect(lignes).toEqual([expect.objectContaining({ membreId: gagnant[0].membreId })]);
		const nom = joueurs.find((j) => j.id === gagnant[0].membreId)!.nom.split(' ')[0];
		for (const r of refuses) expect(r.detenteur).toBe(nom);
		expect(base.select().from(schema.historiquePartie).all().filter((h) => h.action === 'titre_reclame')).toHaveLength(1);
		fs.rmSync(dossier, { recursive: true, force: true });
	}, 30_000);
});
