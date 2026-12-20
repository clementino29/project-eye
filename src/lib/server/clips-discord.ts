// Clips sur Discord, dans le salon dédié (DISCORD_CLIPS_WEBHOOK_URL) :
// - l'annonce d'un nouveau clip quand il est prêt (vignette, lien vers le hub) ;
// - le bouton « Envoyer sur Discord » : le fichier lui-même s'il tient dans la limite de
//   Discord sans boost (10 Mo), sinon un lien de partage de 7 jours avec aperçu.
// Aucune mention ne peut partir d'un titre ou d'un nom saisi sur le hub.
import fs from 'node:fs';
import { eq } from 'drizzle-orm';
import { config } from './config.ts';
import { db, schema } from './db/index.ts';
import type { Clip } from './db/schema.ts';
import { annoncer, COULEURS, envoiDiscord, sansMiseEnForme } from './discord.ts';
import { cheminClip } from './clips.ts';
import { creerJeton, urlPartage } from './partage.ts';
import { slugifier } from '../fichiers.ts';

/** Limite d'un fichier sur Discord sans boost (10 Mo), moins une marge pour le reste du message. */
export const DISCORD_FICHIER_MAX = 10 * 1024 * 1024 - 256 * 1024;

const prenom = (nom: string | null | undefined) => (nom ?? '').trim().split(/\s+/)[0] || 'Quelqu’un';
const auteurDe = (c: Clip) => (c.auteurId ? db().select({ nom: schema.membres.nom }).from(schema.membres).where(eq(schema.membres.id, c.auteurId)).get()?.nom : null);

/** Annonce d'un nouveau clip (appelée à la fin du traitement). Ne lève jamais. */
export async function annoncerClip(c: Clip) {
	const webhook = config.discord.webhookClips;
	if (!webhook || !c.annoncer) return 0;
	const { jeton } = creerJeton(c.id);
	const video = c.type === 'video';
	return annoncer(
		{
			titre: `${video ? '🎬 Nouveau clip' : '📸 Nouvelle capture'} : ${sansMiseEnForme(c.titre)}`,
			texte: [`Par ${sansMiseEnForme(prenom(auteurDe(c)))}`, c.jeu ? sansMiseEnForme(c.jeu) : null].filter(Boolean).join(' · '),
			lien: `/clips/${c.id}`,
			couleur: COULEURS.clip,
			// La vignette passe par le lien de partage : Discord n'a pas de compte sur le hub.
			image: c.vignette ? urlPartage(jeton, 'vignette') : undefined
		},
		{ webhook }
	);
}

export class ErreurDiscord extends Error {}

/**
 * Envoie le clip dans le salon des clips. Renvoie la façon dont il est parti.
 * Lève ErreurDiscord si le salon n'est pas réglé ou si Discord refuse.
 */
export async function envoyerClipDiscord(c: Clip, par: { id: number; nom: string }) {
	const webhook = config.discord.webhookClips;
	if (!webhook) throw new ErreurDiscord('Le salon Discord des clips n’est pas réglé (DISCORD_CLIPS_WEBHOOK_URL).');
	if (c.etat !== 'pret' || !c.fichier) throw new ErreurDiscord('Le clip n’est pas encore prêt.');
	const chemin = cheminClip(c.fichier);
	const taille = chemin && fs.existsSync(chemin) ? fs.statSync(chemin).size : 0;
	if (!taille) throw new ErreurDiscord('Ce clip n’est plus sur le hub.');

	const auteur = prenom(auteurDe(c));
	const expediteur = prenom(par.nom);
	const entete = [
		`${c.type === 'video' ? '🎬' : '📸'} **${sansMiseEnForme(c.titre)}**${c.jeu ? ` · ${sansMiseEnForme(c.jeu)}` : ''}`,
		auteur === expediteur ? `De ${sansMiseEnForme(auteur)}` : `De ${sansMiseEnForme(auteur)}, partagé par ${sansMiseEnForme(expediteur)}`
	].join('\n');
	const base = { username: 'Nohriancons', allowed_mentions: { parse: [] } };

	let mode: 'fichier' | 'lien';
	let corps: BodyInit;
	const entetes: Record<string, string> = {};
	if (taille <= DISCORD_FICHIER_MAX) {
		mode = 'fichier';
		const ext = c.fichier.split('.').pop()!;
		const nom = `${slugifier(c.titre) || 'clip'}.${ext}`;
		const f = new FormData();
		f.append('payload_json', JSON.stringify({ ...base, content: entete, attachments: [{ id: 0, filename: nom }] }));
		f.append('files[0]', new Blob([fs.readFileSync(chemin!)], { type: c.typeMime }), nom);
		corps = f;
	} else {
		// Trop gros pour Discord : un lien de partage, dont la page donne l'aperçu vidéo.
		mode = 'lien';
		const { jeton } = creerJeton(c.id);
		corps = JSON.stringify({ ...base, content: `${entete}\n${urlPartage(jeton)}` });
		entetes['content-type'] = 'application/json';
	}

	let rep: Response;
	try {
		rep = await envoiDiscord(`${webhook}?wait=true`, { method: 'POST', headers: entetes, body: corps, signal: AbortSignal.timeout(60_000) });
	} catch {
		throw new ErreurDiscord('Discord ne répond pas. Réessaie dans un moment.');
	}
	if (!rep.ok) throw new ErreurDiscord(rep.status === 413 ? 'Discord refuse le fichier : trop gros.' : `Discord a refusé l’envoi (${rep.status}).`);
	db().update(schema.clips).set({ discordLe: Date.now(), discordParId: par.id }).where(eq(schema.clips.id, c.id)).run();
	return mode;
}

/**
 * Clip qui vient d'être prêt : envoyé tel quel dans le salon s'il le demande
 * (envoi depuis le PC), sinon annoncé. Si l'envoi échoue, on se rabat sur l'annonce.
 */
export async function publierPret(c: Clip) {
	if (!config.discord.webhookClips) return;
	if (c.publierDiscord && c.auteurId) {
		const auteur = db().select({ id: schema.membres.id, nom: schema.membres.nom }).from(schema.membres).where(eq(schema.membres.id, c.auteurId)).get();
		if (auteur) {
			try {
				await envoyerClipDiscord(c, auteur);
				return;
			} catch (e) {
				console.error('[clips] envoi Discord', c.id, e instanceof Error ? e.message : e);
			}
		}
	}
	await annoncerClip(c);
}
