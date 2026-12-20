// Envoi d'un clip ou d'une capture : POST /clips/envoi?titre=…&jeu=…&nomFichier=…&annoncer=0|1&discord=0|1
// Depuis le site (session) ou depuis le PC (en-tête « Authorization: Bearer nhc_… », voir hooks.server.ts).
// Le corps de la requête est le fichier lui-même, écrit sur le disque au fil de l'eau.
// Le format est lu dans ses premiers octets ; la compression se fait ensuite, en tâche de fond.
import fs from 'node:fs';
import path from 'node:path';
import { error, json } from '@sveltejs/kit';
import { config } from '#lib/server/config.ts';
import { db, schema } from '#lib/server/db/index.ts';
import { dossierClips, exigerDeposantClips, lireChamps, lireDebut, quota, reconnaitreFormat, titreDepuisNom } from '#lib/server/clips.ts';
import { lancerFile } from '#lib/server/clips-traitement.ts';
import { enregistrerFlux, ErreurTaille } from '#lib/server/stockage.ts';
import { tailleLisible } from '#lib/fichiers.ts';

export const POST = async ({ request, url, locals }) => {
	const moi = exigerDeposantClips(locals);
	const q = url.searchParams;
	const nomOriginal = (q.get('nomFichier') ?? '').replace(/[\\/\0]/g, '_').trim().slice(0, 200) || 'clip';
	const champs = lireChamps(q.get('titre') || titreDepuisNom(nomOriginal), q.get('jeu'));
	if ('erreur' in champs) error(400, champs.erreur);

	const tailleMax = config.clips.tailleMax;
	const { libre, total } = quota();
	const plein = `Plus assez de place pour les clips (${tailleLisible(total)} au total) : supprimes-en quelques-uns.`;
	const annoncee = Number(request.headers.get('content-length'));
	if (annoncee > tailleMax) error(413, `Fichier trop gros : ${tailleLisible(tailleMax)} au plus.`);
	if (annoncee > libre || libre <= 0) error(507, plein);
	if (!request.body) error(400, 'Fichier vide.');

	const dossier = dossierClips();
	let stocke;
	try {
		stocke = await enregistrerFlux(request.body, Math.min(tailleMax, libre), dossier);
	} catch (e) {
		if (e instanceof ErreurTaille) error(libre < tailleMax ? 507 : 413, libre < tailleMax ? plein : `Fichier trop gros : ${tailleLisible(tailleMax)} au plus.`);
		throw e;
	}
	const temporaire = path.join(dossier, stocke.nom);
	const format = stocke.taille ? reconnaitreFormat(lireDebut(temporaire)) : null;
	if (!format) {
		fs.rmSync(temporaire, { force: true });
		error(stocke.taille ? 415 : 400, stocke.taille ? 'Format non reconnu : vidéo (MP4, MOV, MKV, WebM, AVI) ou image (PNG, JPEG, WebP, GIF).' : 'Fichier vide.');
	}
	const original = `${stocke.nom}.${format.ext}`;
	fs.renameSync(temporaire, path.join(dossier, original));

	const clip = db()
		.insert(schema.clips)
		.values({
			type: format.type,
			titre: champs.titre,
			jeu: champs.jeu,
			auteurId: moi.id,
			etat: 'attente',
			original,
			typeMime: format.mime,
			nomOriginal,
			taille: stocke.taille,
			tailleOriginale: stocke.taille,
			creeLe: Date.now(),
			// Annonce dans le salon Discord des clips quand il est prêt (case cochée par défaut).
			annoncer: q.get('annoncer') !== '0',
			// Le clip lui-même dans le salon : réglage du jeton, sauf si l'envoi dit autre chose.
			publierDiscord: q.has('discord') ? q.get('discord') === '1' : (locals.jetonClips?.discord ?? false)
		})
		.returning()
		.get();
	void lancerFile();
	return json({ id: clip.id, url: `${config.origine}/clips/${clip.id}`, ok: format.type === 'video' ? `${clip.titre} est envoyé : la compression commence.` : `${clip.titre} est envoyée.` });
};
