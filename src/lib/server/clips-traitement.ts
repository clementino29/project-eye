// File de traitement des clips : un envoi à la fois, en tâche de fond, avec FFmpeg en basse priorité.
// - vidéo : H.264 (CRF 26), 1080 lignes au plus (1080 de large pour une vidéo verticale),
//   60 images/s au plus, son AAC 128 kb/s, lecture rapide sur le web (faststart) ;
// - capture : WebP qualité 85 (les GIF restent tels quels) ;
// - une vignette WebP de 640 px de large pour la galerie.
// L'original reste lisible pendant le traitement, puis il est effacé. Si la compression
// ne fait rien gagner sur un MP4 déjà lisible partout, l'original est gardé à la place.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { eq } from 'drizzle-orm';
import { config } from './config.ts';
import { db, schema } from './db/index.ts';
import type { Clip } from './db/schema.ts';
import { cheminClip, clipParId, nouveauNom, supprimerFichierClip, tailleSurDisque } from './clips.ts';
import { publierPret } from './clips-discord.ts';

export interface InfoMedia {
	duree: number | null;
	largeur: number | null;
	hauteur: number | null;
	/** Codec de la première piste vidéo (null : pas de vidéo). */
	video: string | null;
	/** Codec de la première piste son (null : muet). */
	audio: string | null;
}

export interface OutilsMedia {
	sonder(chemin: string): Promise<InfoMedia>;
	compresserVideo(entree: string, sortie: string, progres: (secondes: number) => void): Promise<void>;
	vignetteVideo(entree: string, sortie: string, instant: number): Promise<void>;
	convertirImage(entree: string, sortie: string, options: { qualite: number; largeurMax?: number }): Promise<void>;
}

/** Lance une commande et renvoie sa sortie ; rejette avec la fin de stderr si elle échoue. */
function lancer(commande: string, args: string[], surLigne?: (ligne: string) => void) {
	return new Promise<string>((ok, ko) => {
		const p = spawn(commande, args, { stdio: ['ignore', 'pipe', 'pipe'] });
		let sortie = '';
		let erreurs = '';
		let reste = '';
		p.stdout.on('data', (d: Buffer) => {
			const t = d.toString();
			sortie += t;
			if (sortie.length > 1_000_000) sortie = sortie.slice(-500_000);
			if (surLigne) {
				const lignes = (reste + t).split('\n');
				reste = lignes.pop() ?? '';
				lignes.forEach(surLigne);
			}
		});
		p.stderr.on('data', (d: Buffer) => {
			erreurs = (erreurs + d.toString()).slice(-4000);
		});
		p.on('error', ko);
		p.on('close', (code) => (code === 0 ? ok(sortie) : ko(new Error(`${commande} a échoué (${code}) : ${erreurs.trim().split('\n').slice(-3).join(' / ')}`))));
	});
}

/** FFmpeg en priorité minimale (nice 19), pour ne pas gêner les serveurs de jeu. */
const ffmpeg = (args: string[], surLigne?: (l: string) => void) => lancer('nice', ['-n', '19', 'ffmpeg', '-hide_banner', '-nostdin', '-y', ...args], surLigne);

// Le petit côté limité à 1080 px, dimensions paires (exigées par H.264 en 4:2:0).
const ECHELLE = "scale='if(gte(iw,ih),-2,trunc(min(1080,iw)/2)*2)':'if(gte(iw,ih),trunc(min(1080,ih)/2)*2,-2)'";

export const outilsFfmpeg: OutilsMedia = {
	async sonder(chemin) {
		const brut = await lancer('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', chemin]);
		const j = JSON.parse(brut) as {
			format?: { duration?: string };
			streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number }[];
		};
		const v = j.streams?.find((s) => s.codec_type === 'video');
		const a = j.streams?.find((s) => s.codec_type === 'audio');
		const duree = Number(j.format?.duration);
		return {
			duree: Number.isFinite(duree) && duree > 0 ? duree : null,
			largeur: v?.width ?? null,
			hauteur: v?.height ?? null,
			video: v?.codec_name ?? null,
			audio: a?.codec_name ?? null
		};
	},
	async compresserVideo(entree, sortie, progres) {
		const threads = String(config.clips.threads);
		await ffmpeg(
			[
				'-i', entree,
				'-map', '0:v:0', '-map', '0:a:0?',
				'-vf', ECHELLE, '-fpsmax', '60',
				'-c:v', 'libx264', '-preset', 'medium', '-crf', '26', '-pix_fmt', 'yuv420p', '-threads', threads,
				'-c:a', 'aac', '-b:a', '128k', '-ac', '2',
				'-movflags', '+faststart',
				'-progress', 'pipe:1', '-nostats',
				sortie
			],
			(ligne) => {
				const m = /^out_time_us=(\d+)/.exec(ligne);
				if (m) progres(Number(m[1]) / 1e6);
			}
		);
	},
	async vignetteVideo(entree, sortie, instant) {
		await ffmpeg(['-ss', instant.toFixed(2), '-i', entree, '-frames:v', '1', '-vf', "scale='min(640,iw)':-2", '-c:v', 'libwebp', '-quality', '80', sortie]);
	},
	async convertirImage(entree, sortie, { qualite, largeurMax }) {
		await ffmpeg([
			'-i', entree,
			'-frames:v', '1',
			...(largeurMax ? ['-vf', `scale='min(${largeurMax},iw)':-2`] : []),
			'-c:v', 'libwebp', '-quality', String(qualite),
			sortie
		]);
	}
};

let outils: OutilsMedia = outilsFfmpeg;
/** Pour les tests : remplace FFmpeg. */
export function remplacerOutils(o: OutilsMedia) {
	outils = o;
}

const progressions = new Map<number, number>();
/** Avancement de la compression d'un clip (0 à 1), ou null. */
export const progression = (id: number) => progressions.get(id) ?? null;

const maj = (id: number, valeurs: Partial<Clip>) => db().update(schema.clips).set(valeurs).where(eq(schema.clips.id, id)).run();

const MP4_LISIBLE = (i: InfoMedia) => i.video === 'h264' && (i.audio === null || i.audio === 'aac');

async function traiterVideo(c: Clip, entree: string) {
	const info = await outils.sonder(entree);
	if (!info.video) throw new Error('Aucune piste vidéo lisible dans ce fichier.');
	const vignette = nouveauNom('webp');
	const sortie = nouveauNom('mp4');
	const cheminVignette = cheminClip(vignette, 'vignettes')!;
	const cheminSortie = cheminClip(sortie)!;
	try {
		await outils.vignetteVideo(entree, cheminVignette, info.duree ? Math.min(1, info.duree / 3) : 0);
		maj(c.id, { vignette, duree: info.duree, largeur: info.largeur, hauteur: info.hauteur });
		await outils.compresserVideo(entree, cheminSortie, (s) => {
			if (info.duree) progressions.set(c.id, Math.min(1, s / info.duree));
		});
		const apres = await outils.sonder(cheminSortie);
		const garderOriginal = c.typeMime === 'video/mp4' && MP4_LISIBLE(info) && tailleSurDisque(sortie) >= c.tailleOriginale;
		return garderOriginal
			? { fichier: c.original!, typeMime: c.typeMime, info, jeter: sortie, vignette }
			: { fichier: sortie, typeMime: 'video/mp4', info: { ...apres, duree: apres.duree ?? info.duree }, jeter: c.original, vignette };
	} catch (e) {
		supprimerFichierClip(sortie);
		throw e;
	}
}

async function traiterImage(c: Clip, entree: string) {
	const vignette = nouveauNom('webp');
	await outils.convertirImage(entree, cheminClip(vignette, 'vignettes')!, { qualite: 80, largeurMax: 640 });
	const info = await outils.sonder(entree);
	// Les GIF animés restent tels quels.
	if (c.typeMime === 'image/gif') return { fichier: c.original!, typeMime: c.typeMime, info, jeter: null, vignette };
	const sortie = nouveauNom('webp');
	await outils.convertirImage(entree, cheminClip(sortie)!, { qualite: 85 });
	// Une capture déjà légère (WebP, JPEG compressé) peut grossir : on garde alors l'originale.
	if (tailleSurDisque(sortie) >= c.tailleOriginale) return { fichier: c.original!, typeMime: c.typeMime, info, jeter: sortie, vignette };
	return { fichier: sortie, typeMime: 'image/webp', info, jeter: c.original, vignette };
}

async function traiter(c: Clip) {
	maj(c.id, { etat: 'traitement', erreur: null });
	const entree = cheminClip(c.original);
	try {
		if (!entree || !fs.existsSync(entree)) throw new Error('Le fichier envoyé a disparu.');
		const r = c.type === 'video' ? await traiterVideo(c, entree) : await traiterImage(c, entree);
		// Supprimé pendant le traitement : on range derrière lui.
		if (!clipParId(c.id)) {
			for (const n of [r.fichier, r.jeter, c.original]) supprimerFichierClip(n);
			supprimerFichierClip(r.vignette, 'vignettes');
			return;
		}
		maj(c.id, {
			etat: 'pret',
			fichier: r.fichier,
			original: null,
			typeMime: r.typeMime,
			duree: c.type === 'video' ? r.info.duree : null,
			largeur: r.info.largeur,
			hauteur: r.info.hauteur,
			vignette: r.vignette,
			taille: tailleSurDisque(r.fichier) + tailleSurDisque(r.vignette, 'vignettes'),
			pretLe: Date.now()
		});
		if (r.jeter && r.jeter !== r.fichier) supprimerFichierClip(r.jeter);
		// Salon des clips (si réglé), sans attendre Discord : le clip lui-même s'il a été envoyé
		// avec « publier sur Discord », sinon l'annonce (si demandée à l'envoi).
		const pret = clipParId(c.id);
		if (pret) publierPret(pret).catch((e) => console.error('[clips] discord', c.id, e));
	} catch (e) {
		const message = e instanceof Error ? e.message : String(e);
		console.error('[clips] traitement', c.id, message);
		if (clipParId(c.id)) maj(c.id, { etat: 'erreur', erreur: message.slice(0, 300) });
	} finally {
		progressions.delete(c.id);
	}
}

let enCours: Promise<void> | null = null;

const prochain = () =>
	db().select().from(schema.clips).where(eq(schema.clips.etat, 'attente')).orderBy(schema.clips.creeLe, schema.clips.id).limit(1).get();

/** Traite les clips en attente, un à la fois. Sans effet si la file tourne déjà. */
export function lancerFile(): Promise<void> {
	// La remise à zéro passe par .finally, qui s'exécute toujours après cette affectation
	// (même quand la file est vide et que la boucle finit sans rien attendre).
	enCours ??= (async () => {
		for (let c = prochain(); c; c = prochain()) await traiter(c);
	})().finally(() => {
		enCours = null;
	});
	return enCours;
}

/** Au démarrage du hub : un traitement coupé par un redémarrage repart de zéro. */
export function reprendreFile() {
	db().update(schema.clips).set({ etat: 'attente' }).where(eq(schema.clips.etat, 'traitement')).run();
	void lancerFile();
}
