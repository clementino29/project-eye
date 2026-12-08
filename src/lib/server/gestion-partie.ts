// Gestion d'une partie (page Admin) : réservée à son créateur et aux admins, tout est vérifié ici.
// Titres donnés ou retirés, statut, joueurs, suppression, barème. Chaque action est notée dans l'historique.
import { and, desc, eq, gt, inArray, notInArray } from 'drizzle-orm';
import { db, schema, type Db } from './db/index.ts';
import { ecrireBareme, validerBareme } from './baremes.ts';
import { gagnantsFeuille, peutGererPartie } from './feuilles.ts';
import { supprimerJaquette } from './jaquettes.ts';
import type { StatutPartie } from '../libelles.ts';
import type { ActionHistorique } from '../historique.ts';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Base = Db | Tx;
type Qui = { id: number; role: 'membre' | 'admin' } | null;
export type Refus = { erreur: string; statut: number };
type Partie = typeof schema.parties.$inferSelect;

/** Écrit une ligne d'historique. */
export function noter(base: Base, partieId: number, auteurId: number | null, action: ActionHistorique, donnees: Record<string, unknown> = {}) {
	base.insert(schema.historiquePartie).values({ partieId, auteurId, action, donnees: JSON.stringify(donnees), date: Date.now() }).run();
}

/** La partie, si `moi` peut la gérer (créateur ou admin) ; sinon le refus à renvoyer. */
export function gerer(moi: Qui, partieId: number, base: Base = db()): { partie: Partie } | Refus {
	if (!moi) return { erreur: 'Connexion requise.', statut: 401 };
	const partie = base.select().from(schema.parties).where(eq(schema.parties.id, partieId)).get();
	if (!partie) return { erreur: 'Partie introuvable.', statut: 404 };
	if (!peutGererPartie(partie, moi)) return { erreur: 'Seuls le créateur de la partie et les admins peuvent la gérer.', statut: 403 };
	return { partie };
}

const joueursDe = (base: Base, partieId: number) =>
	base.select({ id: schema.participations.membreId }).from(schema.participations).where(eq(schema.participations.partieId, partieId)).all().map((x) => x.id);

/** Efface les valeurs et titres des membres qui ne jouent plus dans la partie. */
export function nettoyerRetires(tx: Base, partieId: number) {
	const joueurs = joueursDe(tx, partieId);
	const v = schema.valeursFeuille;
	const d = schema.detenteursTitre;
	tx.delete(v).where(and(eq(v.partieId, partieId), joueurs.length ? notInArray(v.membreId, joueurs) : undefined)).run();
	tx.delete(d).where(and(eq(d.partieId, partieId), joueurs.length ? notInArray(d.membreId, joueurs) : undefined)).run();
}

// --- Titres ---

/**
 * Donne un titre à un joueur (même s'il est déjà pris : c'est un transfert), ou le retire (`membreId` null).
 * Marche aussi pour les titres « donnés par l'admin » et quel que soit le statut de la partie.
 */
export function donnerTitre(moi: Qui, partieId: number, critereId: number, membreId: number | null, base: Db = db()): Refus | { ok: string } {
	const g = gerer(moi, partieId, base);
	if ('erreur' in g) return g;
	const t = base
		.select({ libelle: schema.criteresScore.libelle, mode: schema.sectionsScore.mode, partieId: schema.sectionsScore.partieId })
		.from(schema.criteresScore)
		.innerJoin(schema.sectionsScore, eq(schema.sectionsScore.id, schema.criteresScore.sectionId))
		.where(eq(schema.criteresScore.id, critereId))
		.get();
	if (!t || t.partieId !== partieId || t.mode !== 'unique') return { erreur: 'Titre inconnu.', statut: 404 };
	if (membreId !== null && !joueursDe(base, partieId).includes(membreId)) return { erreur: 'Ce membre ne joue pas dans la partie.', statut: 400 };
	return base.transaction((tx) => {
		const ancien = tx.select().from(schema.detenteursTitre).where(eq(schema.detenteursTitre.critereId, critereId)).get();
		const ancienId = ancien?.membreId ?? null;
		if (ancienId === membreId) return { ok: 'Rien à changer.' };
		if (membreId === null) {
			tx.delete(schema.detenteursTitre).where(eq(schema.detenteursTitre.critereId, critereId)).run();
			noter(tx, partieId, moi!.id, 'titre_retire', { critereId, titre: t.libelle, ancienId });
			return { ok: 'Titre retiré, il est de nouveau libre.' };
		}
		const ligne = { critereId, partieId, membreId, reclameLe: Date.now(), par: 'admin' as const };
		tx.insert(schema.detenteursTitre)
			.values(ligne)
			.onConflictDoUpdate({ target: schema.detenteursTitre.critereId, set: { membreId, reclameLe: ligne.reclameLe, par: 'admin' } })
			.run();
		noter(tx, partieId, moi!.id, 'titre_donne', { critereId, titre: t.libelle, joueurId: membreId, ancienId });
		return { ok: ancienId ? 'Titre transféré.' : 'Titre donné.' };
	});
}

// --- Statut ---

/**
 * Change le statut. Une partie à feuille (chacun pour soi) qui se termine : les premiers du classement
 * gagnent. Une partie qui reprend n'a plus de vainqueur.
 */
export function changerStatut(moi: Qui, partieId: number, statut: StatutPartie, base: Db = db()): Refus | { ok: null } {
	const g = gerer(moi, partieId, base);
	if ('erreur' in g) return g;
	const ancien = g.partie.statut;
	if (ancien === statut) return { ok: null };
	base.transaction((tx) => {
		tx.update(schema.parties)
			.set(statut === 'terminee' ? { statut, prochaineSession: null, heureSession: null } : { statut })
			.where(eq(schema.parties.id, partieId))
			.run();
		if (statut === 'terminee' && g.partie.aFeuille) {
			const aEquipes = tx.select().from(schema.equipes).where(eq(schema.equipes.partieId, partieId)).all().length > 0;
			if (!aEquipes) {
				tx.delete(schema.gagnantsPartie).where(eq(schema.gagnantsPartie.partieId, partieId)).run();
				for (const membreId of gagnantsFeuille(partieId, joueursDe(tx, partieId), tx)) tx.insert(schema.gagnantsPartie).values({ partieId, membreId }).run();
			}
		}
		if (statut !== 'terminee') {
			tx.delete(schema.gagnantsPartie).where(eq(schema.gagnantsPartie.partieId, partieId)).run();
			tx.update(schema.equipes).set({ gagnante: false }).where(eq(schema.equipes.partieId, partieId)).run();
		}
		noter(tx, partieId, moi!.id, 'statut', { ancien, nouveau: statut });
	});
	return { ok: null };
}

// --- Joueurs ---

export function ajouterJoueur(moi: Qui, partieId: number, membreId: number, base: Db = db()): Refus | { ok: string } {
	const g = gerer(moi, partieId, base);
	if ('erreur' in g) return g;
	if (!base.select({ id: schema.membres.id }).from(schema.membres).where(eq(schema.membres.id, membreId)).get()) return { erreur: 'Membre introuvable.', statut: 404 };
	if (joueursDe(base, partieId).includes(membreId)) return { erreur: 'Ce pote joue déjà dans la partie.', statut: 409 };
	base.transaction((tx) => {
		tx.insert(schema.participations).values({ partieId, membreId }).run();
		noter(tx, partieId, moi!.id, 'joueur_ajoute', { joueurId: membreId });
	});
	return { ok: 'Pote ajouté à la partie.' };
}

/** Retire un joueur : sa feuille et ses titres sont effacés. Il reste toujours au moins un joueur. */
export function retirerJoueur(moi: Qui, partieId: number, membreId: number, base: Db = db()): Refus | { ok: string } {
	const g = gerer(moi, partieId, base);
	if ('erreur' in g) return g;
	const joueurs = joueursDe(base, partieId);
	if (!joueurs.includes(membreId)) return { erreur: 'Ce membre ne joue pas dans la partie.', statut: 404 };
	if (joueurs.length === 1) return { erreur: 'Une partie garde au moins un joueur.', statut: 400 };
	base.transaction((tx) => {
		tx.delete(schema.participations).where(and(eq(schema.participations.partieId, partieId), eq(schema.participations.membreId, membreId))).run();
		tx.delete(schema.gagnantsPartie).where(and(eq(schema.gagnantsPartie.partieId, partieId), eq(schema.gagnantsPartie.membreId, membreId))).run();
		nettoyerRetires(tx, partieId);
		noter(tx, partieId, moi!.id, 'joueur_retire', { joueurId: membreId });
	});
	return { ok: 'Pote retiré de la partie.' };
}

// --- Suppression ---

export function supprimerPartie(moi: Qui, partieId: number, base: Db = db()): Refus | { ok: string } {
	const g = gerer(moi, partieId, base);
	if ('erreur' in g) return g;
	base.delete(schema.parties).where(eq(schema.parties.id, partieId)).run();
	supprimerJaquette(g.partie.jaquette);
	return { ok: 'Partie supprimée' };
}

// --- Barème ---

/** La partie a-t-elle commencé ? (une valeur saisie ou un titre tenu) */
export function partieCommencee(partieId: number, base: Base = db()) {
	const valeur = base
		.select({ v: schema.valeursFeuille.valeur })
		.from(schema.valeursFeuille)
		.where(and(eq(schema.valeursFeuille.partieId, partieId), gt(schema.valeursFeuille.valeur, 0)))
		.get();
	return !!valeur || !!base.select().from(schema.detenteursTitre).where(eq(schema.detenteursTitre.partieId, partieId)).get();
}

/**
 * Remplace le barème d'une partie. Une partie déjà commencée : admins seulement, et il faut confirmer
 * (`confirme`). Les valeurs et titres des critères gardés restent ; ceux des critères supprimés partent.
 */
export function modifierBareme(moi: Qui, partieId: number, json: string, confirme: boolean, base: Db = db()): (Refus & { aConfirmer?: true }) | { ok: string } {
	const g = gerer(moi, partieId, base);
	if ('erreur' in g) return g;
	if (!g.partie.aFeuille) return { erreur: 'Cette partie n’a pas de feuille de score.', statut: 409 };
	const commencee = partieCommencee(partieId, base);
	if (commencee && moi!.role !== 'admin') return { erreur: 'La partie a commencé : seul un admin peut modifier son barème.', statut: 403 };
	if (commencee && !confirme) return { erreur: 'La partie a commencé : confirme la modification du barème.', statut: 409, aConfirmer: true };
	const v = validerBareme(json);
	if ('erreur' in v) return { erreur: v.erreur, statut: 400 };
	base.transaction((tx) => {
		ecrireBareme(tx, { partieId }, v.sections);
		// Une section qui change de mode : on retire ce qui n'a plus de sens (valeurs d'un titre, titre d'un critère solo).
		const criteres = tx
			.select({ id: schema.criteresScore.id, mode: schema.sectionsScore.mode })
			.from(schema.criteresScore)
			.innerJoin(schema.sectionsScore, eq(schema.sectionsScore.id, schema.criteresScore.sectionId))
			.where(eq(schema.sectionsScore.partieId, partieId))
			.all();
		const titres = criteres.filter((c) => c.mode === 'unique').map((c) => c.id);
		const solos = criteres.filter((c) => c.mode === 'solo').map((c) => c.id);
		if (titres.length) tx.delete(schema.valeursFeuille).where(inArray(schema.valeursFeuille.critereId, titres)).run();
		if (solos.length) tx.delete(schema.detenteursTitre).where(inArray(schema.detenteursTitre.critereId, solos)).run();
		noter(tx, partieId, moi!.id, 'bareme', { commencee });
	});
	return { ok: 'Barème enregistré.' };
}

// --- Historique ---

/** Les dernières lignes de l'historique, des plus récentes aux plus anciennes. */
export function lireHistorique(partieId: number, limite = 100, base: Base = db()) {
	return base
		.select({ id: schema.historiquePartie.id, date: schema.historiquePartie.date, auteurId: schema.historiquePartie.auteurId, action: schema.historiquePartie.action, donnees: schema.historiquePartie.donnees })
		.from(schema.historiquePartie)
		.where(eq(schema.historiquePartie.partieId, partieId))
		.orderBy(desc(schema.historiquePartie.id))
		.limit(limite)
		.all()
		.map((h) => ({ ...h, action: h.action as ActionHistorique, donnees: lireJson(h.donnees) }));
}

function lireJson(s: string): Record<string, unknown> {
	try {
		const v = JSON.parse(s);
		return v && typeof v === 'object' ? v : {};
	} catch {
		return {};
	}
}
