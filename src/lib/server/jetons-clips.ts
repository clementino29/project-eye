// Jeton personnel d'envoi de clips depuis le PC (ShareX, script PowerShell, curl).
// Il ne sert qu'à POST /clips/envoi, passé dans l'en-tête « Authorization: Bearer … ».
// Le hub n'en garde que l'empreinte : on le montre une seule fois, à sa création.
import { createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, schema } from './db/index.ts';
import type { Membre } from './db/schema.ts';

const PREFIXE = 'nhc_';
const FORME = /^nhc_[A-Za-z0-9_-]{32}$/;

const empreinte = (jeton: string) => createHash('sha256').update(jeton).digest('hex');

export interface InfoJeton {
	debut: string;
	discord: boolean;
	creeLe: number;
	utiliseLe: number | null;
}

/** Jeton du membre, sans le secret. */
export function lireJetonClips(membreId: number): InfoJeton | null {
	const j = db().select().from(schema.jetonsClips).where(eq(schema.jetonsClips.membreId, membreId)).get();
	return j ? { debut: j.debut, discord: j.discord, creeLe: j.creeLe, utiliseLe: j.utiliseLe } : null;
}

/** Crée (ou remplace) le jeton du membre et le renvoie en clair, pour l'afficher une fois. */
export function creerJetonClips(membreId: number): string {
	const jeton = PREFIXE + randomBytes(24).toString('base64url');
	const valeurs = { empreinte: empreinte(jeton), debut: jeton.slice(0, 8), creeLe: Date.now(), utiliseLe: null };
	db()
		.insert(schema.jetonsClips)
		.values({ membreId, ...valeurs })
		// On garde le réglage Discord quand on régénère.
		.onConflictDoUpdate({ target: schema.jetonsClips.membreId, set: valeurs })
		.run();
	return jeton;
}

export function supprimerJetonClips(membreId: number) {
	db().delete(schema.jetonsClips).where(eq(schema.jetonsClips.membreId, membreId)).run();
}

export function reglerDiscordJeton(membreId: number, discord: boolean) {
	return db().update(schema.jetonsClips).set({ discord }).where(eq(schema.jetonsClips.membreId, membreId)).run().changes > 0;
}

/** Membre derrière un en-tête « Authorization: Bearer nhc_… », ou null. Note la date d'usage. */
export function membreParJetonClips(entete: string | null): { membre: Membre; discord: boolean } | null {
	const jeton = /^Bearer\s+(\S+)$/i.exec(entete?.trim() ?? '')?.[1];
	if (!jeton || !FORME.test(jeton)) return null;
	const base = db();
	const ligne = base
		.select({ membre: schema.membres, discord: schema.jetonsClips.discord })
		.from(schema.jetonsClips)
		.innerJoin(schema.membres, eq(schema.membres.id, schema.jetonsClips.membreId))
		.where(eq(schema.jetonsClips.empreinte, empreinte(jeton)))
		.get();
	if (!ligne) return null;
	base.update(schema.jetonsClips).set({ utiliseLe: Date.now() }).where(eq(schema.jetonsClips.membreId, ligne.membre.id)).run();
	return ligne;
}
