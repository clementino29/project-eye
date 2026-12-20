// Clips & captures côté serveur : droits, stockage, quota et lecture.
// Tous les membres connectés voient les clips ; seuls les admins et le groupe Authentik
// des clips (hub.clips) en déposent. L'auteur d'un clip et les admins le modifient ou le suppriment.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { desc, eq, sql } from 'drizzle-orm';
import { error } from '@sveltejs/kit';
import { config } from './config.ts';
import { db, schema } from './db/index.ts';
import type { Clip, Membre } from './db/schema.ts';
import { exigerMembre } from './garde.ts';
import { urlPhoto } from './membres.ts';
import { JEU_MAX, TITRE_MAX, type TypeClip } from '../clips.ts';

export const peutDeposerClips = (m: Pick<Membre, 'role' | 'deposeClips'> | null | undefined) => !!m && (m.role === 'admin' || m.deposeClips);

export function exigerDeposantClips(locals: App.Locals) {
	const m = exigerMembre(locals);
	if (!peutDeposerClips(m)) error(403, 'Réservé aux admins et au groupe des clips');
	return m;
}

/** Modifier ou supprimer un clip : son auteur et les admins. */
export const peutGererClip = (c: Pick<Clip, 'auteurId'>, m: Pick<Membre, 'id' | 'role'> | null | undefined) =>
	!!m && (m.role === 'admin' || c.auteurId === m.id);

// --- Stockage ---------------------------------------------------------------

const NOM_CLIP = /^[0-9a-f-]{36}\.(mp4|mov|mkv|webm|avi|png|jpg|webp|gif)$/;

export function dossierClips(sous: '' | 'vignettes' = '') {
	const d = path.join(path.resolve(config.clips.dossier), sous);
	fs.mkdirSync(d, { recursive: true });
	return d;
}

/** Chemin d'un fichier de clip (undefined si le nom n'est pas l'un des nôtres). */
export function cheminClip(nom: string | null | undefined, sous: '' | 'vignettes' = '') {
	if (!nom || !NOM_CLIP.test(nom)) return undefined;
	return path.join(dossierClips(sous), nom);
}

export const nouveauNom = (ext: string) => `${crypto.randomUUID()}.${ext}`;

export function supprimerFichierClip(nom: string | null | undefined, sous: '' | 'vignettes' = '') {
	const chemin = cheminClip(nom, sous);
	if (chemin) fs.rmSync(chemin, { force: true });
}

export const tailleSurDisque = (nom: string | null | undefined, sous: '' | 'vignettes' = '') => {
	const chemin = cheminClip(nom, sous);
	try {
		return chemin ? fs.statSync(chemin).size : 0;
	} catch {
		return 0;
	}
};

export interface Format {
	type: TypeClip;
	ext: string;
	mime: string;
}

/** Format reconnu dans les premiers octets du fichier (jamais d'après son nom). */
export function reconnaitreFormat(o: Uint8Array): Format | null {
	const txt = (a: number, b: number) => String.fromCharCode(...o.slice(a, b));
	if (o[0] === 0x89 && txt(1, 4) === 'PNG') return { type: 'image', ext: 'png', mime: 'image/png' };
	if (o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff) return { type: 'image', ext: 'jpg', mime: 'image/jpeg' };
	if (txt(0, 4) === 'RIFF' && txt(8, 12) === 'WEBP') return { type: 'image', ext: 'webp', mime: 'image/webp' };
	if (txt(0, 3) === 'GIF') return { type: 'image', ext: 'gif', mime: 'image/gif' };
	if (txt(4, 8) === 'ftyp') {
		const marque = txt(8, 12);
		return marque === 'qt  ' ? { type: 'video', ext: 'mov', mime: 'video/quicktime' } : { type: 'video', ext: 'mp4', mime: 'video/mp4' };
	}
	if (o[0] === 0x1a && o[1] === 0x45 && o[2] === 0xdf && o[3] === 0xa3) {
		// Matroska : WebM se déclare dans l'en-tête EBML.
		return txt(0, 64).includes('webm') ? { type: 'video', ext: 'webm', mime: 'video/webm' } : { type: 'video', ext: 'mkv', mime: 'video/x-matroska' };
	}
	if (txt(0, 4) === 'RIFF' && txt(8, 11) === 'AVI') return { type: 'video', ext: 'avi', mime: 'video/x-msvideo' };
	return null;
}

export function lireDebut(chemin: string, n = 64) {
	const fd = fs.openSync(chemin, 'r');
	try {
		const tampon = new Uint8Array(n);
		const lus = fs.readSync(fd, tampon, 0, n, 0);
		return tampon.slice(0, lus);
	} finally {
		fs.closeSync(fd);
	}
}

// --- Quota ------------------------------------------------------------------

/** Place prise par tous les clips (originaux en attente compris). */
export function placeUtilisee() {
	return db().select({ n: sql<number>`coalesce(sum(${schema.clips.taille}), 0)` }).from(schema.clips).get()?.n ?? 0;
}

export function quota() {
	const utilise = placeUtilisee();
	const total = config.clips.quota;
	return { utilise, total, libre: Math.max(0, total - utilise) };
}

// --- Champs -----------------------------------------------------------------

/** Titre et jeu saisis par le membre. */
export function lireChamps(titre: string | null, jeu: string | null) {
	const t = (titre ?? '').replace(/\s+/g, ' ').trim();
	const j = (jeu ?? '').replace(/\s+/g, ' ').trim();
	if (!t) return { erreur: 'Donne un titre au clip.' } as const;
	if (t.length > TITRE_MAX) return { erreur: `Titre trop long (${TITRE_MAX} caractères au plus).` } as const;
	if (j.length > JEU_MAX) return { erreur: `Nom du jeu trop long (${JEU_MAX} caractères au plus).` } as const;
	return { titre: t, jeu: j || null } as const;
}

/** Titre par défaut : le nom du fichier sans extension ni tirets. */
export const titreDepuisNom = (nom: string) =>
	nom
		.replace(/\.[^.]+$/, '')
		.replace(/[_]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, TITRE_MAX) || 'Sans titre';

// --- Lecture ----------------------------------------------------------------

export const clipParId = (id: number) => (Number.isSafeInteger(id) ? db().select().from(schema.clips).where(eq(schema.clips.id, id)).get() : undefined);

export function versVueClip(c: Clip, auteur: Pick<Membre, 'id' | 'nom' | 'photo' | 'photoMaj'> | null | undefined) {
	return {
		id: c.id,
		type: c.type,
		titre: c.titre,
		jeu: c.jeu,
		etat: c.etat,
		erreur: c.erreur,
		/** Lisible tout de suite : le fichier traité, sinon l'original. */
		media: c.fichier || c.original ? `/clips/media/${c.id}` : null,
		vignette: c.vignette ? `/clips/vignettes/${c.vignette}` : null,
		auteur: auteur ? { id: auteur.id, nom: auteur.nom, photo: urlPhoto(auteur) } : null,
		/** Place prise sur le hub (après compression, une fois le clip prêt). */
		taille: c.taille,
		tailleOriginale: c.tailleOriginale,
		duree: c.duree,
		largeur: c.largeur,
		hauteur: c.hauteur,
		creeLe: c.creeLe
	};
}
export type VueClip = ReturnType<typeof versVueClip>;

/** Tous les clips, du plus récent au plus ancien, avec leurs « top » et commentaires. */
export function lireClips(moiId: number | null = null) {
	const base = db();
	const lignes = base
		.select({ clip: schema.clips, auteur: schema.membres })
		.from(schema.clips)
		.leftJoin(schema.membres, eq(schema.membres.id, schema.clips.auteurId))
		.orderBy(desc(schema.clips.creeLe), desc(schema.clips.id))
		.all();
	const tops = new Map<number, number>();
	const mesTops = new Set<number>();
	for (const t of base.select({ clipId: schema.topsClip.clipId, membreId: schema.topsClip.membreId }).from(schema.topsClip).all()) {
		tops.set(t.clipId, (tops.get(t.clipId) ?? 0) + 1);
		if (t.membreId === moiId) mesTops.add(t.clipId);
	}
	const commentaires = new Map(
		base
			.select({ clipId: schema.commentairesClip.clipId, n: sql<number>`count(*)` })
			.from(schema.commentairesClip)
			.groupBy(schema.commentairesClip.clipId)
			.all()
			.map((r) => [r.clipId, r.n])
	);
	return lignes.map((l) => ({
		...versVueClip(l.clip, l.auteur),
		tops: tops.get(l.clip.id) ?? 0,
		monTop: mesTops.has(l.clip.id),
		commentaires: commentaires.get(l.clip.id) ?? 0
	}));
}

/** Commentaires d'un clip, du plus ancien au plus récent. */
export function lireCommentaires(clipId: number) {
	return db()
		.select({ c: schema.commentairesClip, auteur: schema.membres })
		.from(schema.commentairesClip)
		.leftJoin(schema.membres, eq(schema.membres.id, schema.commentairesClip.auteurId))
		.where(eq(schema.commentairesClip.clipId, clipId))
		.orderBy(schema.commentairesClip.creeLe, schema.commentairesClip.id)
		.all()
		.map(({ c, auteur }) => ({
			id: c.id,
			texte: c.texte,
			creeLe: c.creeLe,
			auteurId: c.auteurId,
			auteur: auteur ? { id: auteur.id, nom: auteur.nom, photo: urlPhoto(auteur) } : null
		}));
}

export const COMMENTAIRE_MAX = 500;

export function supprimerClip(c: Clip) {
	db().delete(schema.clips).where(eq(schema.clips.id, c.id)).run();
	supprimerFichierClip(c.original);
	supprimerFichierClip(c.fichier);
	supprimerFichierClip(c.vignette, 'vignettes');
}
