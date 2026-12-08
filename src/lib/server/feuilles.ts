// Feuilles de score des parties : création (depuis un template, vide ou sans feuille), état, classement, valeurs et titres.
import { and, eq } from 'drizzle-orm';
import { db, schema, type Db } from './db/index.ts';
import { copierBareme, lireBareme } from './baremes.ts';
import { calculerScores, classer, gagnants, type SectionBareme } from '../scores.ts';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Base = Db | Tx;

export const MODES_FEUILLE = ['template', 'vide', 'aucune'] as const;
export type ModeFeuille = (typeof MODES_FEUILLE)[number];

/**
 * Donne une feuille à une partie qui n'en a pas : copie figée d'un template, ou feuille vide
 * (barème à remplir plus tard). Renvoie une erreur si le template n'existe pas.
 */
export function creerFeuille(tx: Base, partieId: number, mode: ModeFeuille, templateId: number | null): { erreur: string } | null {
	if (mode === 'aucune') return null;
	if (mode === 'template') {
		const t = templateId ? tx.select({ id: schema.templatesScore.id }).from(schema.templatesScore).where(eq(schema.templatesScore.id, templateId)).get() : undefined;
		if (!t) return { erreur: 'Choisis un template de score.' };
		copierBareme(tx, { templateId: t.id }, { partieId });
	}
	tx.update(schema.parties)
		.set({ aFeuille: true, templateSourceId: mode === 'template' ? templateId : null })
		.where(eq(schema.parties.id, partieId))
		.run();
	return null;
}

/** Barème, valeurs et titres d'une partie. */
export function etatFeuille(partieId: number, base: Base = db()) {
	return {
		sections: lireBareme({ partieId }, base),
		valeurs: base
			.select({ membreId: schema.valeursFeuille.membreId, critereId: schema.valeursFeuille.critereId, valeur: schema.valeursFeuille.valeur })
			.from(schema.valeursFeuille)
			.where(eq(schema.valeursFeuille.partieId, partieId))
			.all(),
		detenteurs: base
			.select({ critereId: schema.detenteursTitre.critereId, membreId: schema.detenteursTitre.membreId, par: schema.detenteursTitre.par })
			.from(schema.detenteursTitre)
			.where(eq(schema.detenteursTitre.partieId, partieId))
			.all()
	};
}

/** Classement d'une partie (source de vérité : calculé ici, côté serveur). */
export function classementPartie(partieId: number, joueurs: number[], base: Base = db()) {
	const e = etatFeuille(partieId, base);
	return { ...e, classement: classer(calculerScores(e.sections, joueurs, e.valeurs, e.detenteurs)) };
}

/** Joueurs à la première place : les vainqueurs d'une partie à feuille qui se termine. */
export function gagnantsFeuille(partieId: number, joueurs: number[], base: Base = db()) {
	return gagnants(classementPartie(partieId, joueurs, base).classement);
}

const compterCriteres = (s: SectionBareme[]) => s.reduce((n, x) => n + x.criteres.length, 0);

/** Résumé pour la carte d'une partie : template d'origine, meneurs (ou gagnants) et leur total. */
export function resumeFeuille(partieId: number, joueurs: number[], nomTemplate: string | null, base: Base = db()) {
	const { classement, sections, valeurs, detenteurs } = classementPartie(partieId, joueurs, base);
	const commence = valeurs.some((v) => v.valeur > 0) || detenteurs.length > 0;
	const premiers = classement.filter((l) => l.place === 1);
	return {
		template: nomTemplate,
		criteres: compterCriteres(sections),
		commence,
		meneurs: commence ? premiers.map((l) => l.membreId) : [],
		total: commence && premiers.length ? premiers[0].total : 0
	};
}

// --- Droits ---

type PartieDroits = { statut: 'en_cours' | 'en_pause' | 'terminee'; creeParId: number | null };
type Qui = { id: number; role: 'membre' | 'admin' } | null;

/** Page Admin d'une partie : son créateur et les admins. */
export const peutGererPartie = (p: Pick<PartieDroits, 'creeParId'>, moi: Qui) => !!moi && (moi.role === 'admin' || p.creeParId === moi.id);

/**
 * Peut-on modifier la feuille de `joueurId` ? Un joueur remplit la sienne tant que la partie est en cours ;
 * un admin peut corriger n'importe quelle feuille, même en pause ou terminée.
 */
export function peutRemplir(p: PartieDroits, joueurs: number[], moi: Qui, joueurId: number) {
	if (!moi || !joueurs.includes(joueurId)) return false;
	if (moi.role === 'admin') return true;
	return moi.id === joueurId && p.statut === 'en_cours';
}

/** Écrit une valeur de la feuille d'un joueur (compteur ≥ 0, oui/non 0 ou 1). */
export function ecrireValeur(moi: Qui, partieId: number, joueurId: number, critereId: number, valeur: number): { erreur: string; statut: number } | { valeur: number } {
	const base = db();
	const p = base.select().from(schema.parties).where(eq(schema.parties.id, partieId)).get();
	if (!p) return { erreur: 'Partie introuvable.', statut: 404 };
	const joueurs = base.select().from(schema.participations).where(eq(schema.participations.partieId, partieId)).all().map((x) => x.membreId);
	if (!peutRemplir(p, joueurs, moi, joueurId))
		return {
			erreur: p.statut !== 'en_cours' && joueurs.includes(joueurId) && moi?.id === joueurId ? 'La partie n’est pas en cours : la feuille est en lecture seule.' : 'Tu ne peux remplir que ta propre feuille.',
			statut: 403
		};
	const c = base
		.select({ type: schema.criteresScore.type, mode: schema.sectionsScore.mode, partieId: schema.sectionsScore.partieId })
		.from(schema.criteresScore)
		.innerJoin(schema.sectionsScore, eq(schema.sectionsScore.id, schema.criteresScore.sectionId))
		.where(eq(schema.criteresScore.id, critereId))
		.get();
	if (!c || c.partieId !== partieId || c.mode !== 'solo') return { erreur: 'Critère inconnu.', statut: 404 };
	const v = c.type === 'oui_non' ? (valeur > 0 ? 1 : 0) : Math.min(9999, Math.max(0, Math.trunc(valeur)));
	base
		.insert(schema.valeursFeuille)
		.values({ partieId, membreId: joueurId, critereId, valeur: v, majLe: Date.now() })
		.onConflictDoUpdate({ target: [schema.valeursFeuille.critereId, schema.valeursFeuille.membreId], set: { valeur: v, majLe: Date.now() } })
		.run();
	return { valeur: v };
}

// --- Titres : réclamer et rendre ---

type Refus = { erreur: string; statut: number; detenteur?: string };

/** Le critère est-il un titre de cette partie ? Renvoie son libellé et son mode d'attribution. */
function titreDe(base: Db, partieId: number, critereId: number) {
	const c = base
		.select({ libelle: schema.criteresScore.libelle, attribution: schema.criteresScore.attribution, mode: schema.sectionsScore.mode, partieId: schema.sectionsScore.partieId })
		.from(schema.criteresScore)
		.innerJoin(schema.sectionsScore, eq(schema.sectionsScore.id, schema.criteresScore.sectionId))
		.where(eq(schema.criteresScore.id, critereId))
		.get();
	return c && c.partieId === partieId && c.mode === 'unique' ? c : null;
}

/** Contrôles communs : partie connue, en cours, et j'en suis joueur. */
function controlerJoueur(base: Db, moi: Qui, partieId: number): Refus | null {
	if (!moi) return { erreur: 'Connecte-toi pour réclamer un titre.', statut: 401 };
	const p = base.select({ statut: schema.parties.statut }).from(schema.parties).where(eq(schema.parties.id, partieId)).get();
	if (!p) return { erreur: 'Partie introuvable.', statut: 404 };
	const joue = base
		.select()
		.from(schema.participations)
		.where(and(eq(schema.participations.partieId, partieId), eq(schema.participations.membreId, moi.id)))
		.get();
	if (!joue) return { erreur: 'Tu ne joues pas dans cette partie.', statut: 403 };
	if (p.statut !== 'en_cours') return { erreur: 'La partie n’est pas en cours : les titres sont figés.', statut: 403 };
	return null;
}

const prenomDe = (base: Db, membreId: number) =>
	base.select({ nom: schema.membres.nom }).from(schema.membres).where(eq(schema.membres.id, membreId)).get()?.nom.split(' ')[0] ?? 'quelqu’un';

/**
 * Réclame un titre pour soi. L'attribution est une seule insertion conditionnelle : la clé primaire
 * (critere_id) garantit qu'un titre n'a qu'un détenteur, même si deux réclamations arrivent en même temps.
 * Si quelqu'un l'a déjà : 409 avec son prénom.
 */
export function reclamerTitre(moi: Qui, partieId: number, critereId: number, base: Db = db()): Refus | { ok: true } {
	const refus = controlerJoueur(base, moi, partieId);
	if (refus) return refus;
	const t = titreDe(base, partieId, critereId);
	if (!t) return { erreur: 'Titre inconnu.', statut: 404 };
	if (t.attribution === 'admin') return { erreur: 'Ce titre ne se réclame pas : seul un admin le donne.', statut: 403 };
	const moiId = moi!.id;
	const pris = base.transaction((tx) => {
		const r = tx
			.insert(schema.detenteursTitre)
			.values({ critereId, partieId, membreId: moiId, reclameLe: Date.now(), par: 'joueur' })
			.onConflictDoNothing()
			.run();
		if (r.changes !== 1) return false;
		tx.insert(schema.historiquePartie)
			.values({ partieId, auteurId: moiId, date: Date.now(), action: 'titre_reclame', donnees: JSON.stringify({ critereId, titre: t.libelle, joueurId: moiId }) })
			.run();
		return true;
	});
	if (pris) return { ok: true };
	const d = base.select({ membreId: schema.detenteursTitre.membreId }).from(schema.detenteursTitre).where(eq(schema.detenteursTitre.critereId, critereId)).get();
	if (d?.membreId === moiId) return { ok: true };
	const nom = d ? prenomDe(base, d.membreId) : 'quelqu’un';
	return { erreur: `Trop tard, ${nom} l’a pris.`, statut: 409, detenteur: nom };
}

/** Rend un titre qu'on tient : il redevient libre. Les titres donnés par l'admin (malus) ne se rendent pas. */
export function rendreTitre(moi: Qui, partieId: number, critereId: number, base: Db = db()): Refus | { ok: true } {
	const refus = controlerJoueur(base, moi, partieId);
	if (refus) return refus;
	const t = titreDe(base, partieId, critereId);
	if (!t) return { erreur: 'Titre inconnu.', statut: 404 };
	if (t.attribution === 'admin') return { erreur: 'Ce titre est géré par un admin.', statut: 403 };
	const moiId = moi!.id;
	const rendu = base.transaction((tx) => {
		const r = tx
			.delete(schema.detenteursTitre)
			.where(and(eq(schema.detenteursTitre.critereId, critereId), eq(schema.detenteursTitre.membreId, moiId)))
			.run();
		if (r.changes !== 1) return false;
		tx.insert(schema.historiquePartie)
			.values({ partieId, auteurId: moiId, date: Date.now(), action: 'titre_rendu', donnees: JSON.stringify({ critereId, titre: t.libelle, joueurId: moiId }) })
			.run();
		return true;
	});
	return rendu ? { ok: true } : { erreur: 'Ce titre n’est pas à toi.', statut: 409 };
}
