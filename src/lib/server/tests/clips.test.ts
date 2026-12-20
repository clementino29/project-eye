// Clips & captures : droits, envoi en flux, formats, quota, file de traitement, lecture partielle,
// modification et suppression. Un dernier test passe par le vrai FFmpeg s'il est installé.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { ouvrirBase, remplacerBase, db, schema } from '../db/index.ts';
import type { Membre } from '../db/schema.ts';
import { cheminClip, clipParId, lireChamps, peutDeposerClips, peutGererClip, quota, reconnaitreFormat, titreDepuisNom } from '../clips.ts';
import { lancerFile, outilsFfmpeg, remplacerOutils, reprendreFile, type InfoMedia, type OutilsMedia } from '../clips-traitement.ts';
import { servirFichier } from '../servir.ts';
import { dureeLisible, libelleEtat } from '../../clips.ts';
import { POST as envoyer } from '../../../routes/clips/envoi/+server.ts';
import { GET as media } from '../../../routes/clips/media/[id]/+server.ts';
import { load as galerie } from '../../../routes/clips/+page.server.ts';
import { actions as fiche, load as chargerFiche } from '../../../routes/clips/[id]/+page.server.ts';

let dossier: string;
let admin: Membre;
let deposant: Membre;
let membre: Membre;

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(200).fill(7)]);
const MP4 = new Uint8Array([0, 0, 0, 0x18, ...new TextEncoder().encode('ftypisom'), ...new Array(300).fill(1)]);
const MKV = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...new TextEncoder().encode('....matroska'), ...new Array(300).fill(2)]);

async function statut(f: () => unknown) {
	try {
		await f();
		return 200;
	} catch (e) {
		return (e as { status?: number }).status;
	}
}

/** POST /clips/envoi avec le fichier en corps, en flux. */
const envoi = (m: Membre | null, contenu: Uint8Array, q: Record<string, string> = {}, longueur = contenu.length) => {
	const url = new URL('http://test/clips/envoi');
	for (const [k, v] of Object.entries(q)) url.searchParams.set(k, v);
	const corps = new ReadableStream<Uint8Array>({
		start(c) {
			for (let i = 0; i < contenu.length; i += 64) c.enqueue(contenu.slice(i, i + 64));
			c.close();
		}
	});
	const request = new Request(url, { method: 'POST', body: corps, headers: { 'content-length': String(longueur) }, duplex: 'half' } as RequestInit);
	return envoyer({ request, url, locals: { membre: m } } as never);
};
const envoyerOk = async (m: Membre, contenu: Uint8Array, q: Record<string, string> = {}) => (await (await envoi(m, contenu, q)).json()) as { id: number; ok: string };

/** Faux FFmpeg : copie le fichier (avec un facteur de taille) et décrit une vidéo 1080p de 30 s. */
let facteur = 0.5;
let info: InfoMedia = { duree: 30, largeur: 1920, hauteur: 1080, video: 'hevc', audio: 'aac' };
const copier = (entree: string, sortie: string, f: number) => fs.writeFileSync(sortie, fs.readFileSync(entree).subarray(0, Math.max(1, Math.round(fs.statSync(entree).size * f))));
const faux: OutilsMedia = {
	sonder: async (c) => (c.endsWith('.mp4') && !c.includes('.envois') && info.video ? { ...info, video: 'h264', largeur: 1920 } : info),
	compresserVideo: async (e, s, progres) => {
		progres(15);
		copier(e, s, facteur);
	},
	vignetteVideo: async (_e, s) => fs.writeFileSync(s, 'vignette'),
	convertirImage: async (e, s, o) => (o.largeurMax ? fs.writeFileSync(s, 'vignette') : copier(e, s, facteur))
};

const fichiersDuDossier = () => fs.readdirSync(dossier).filter((n) => !n.startsWith('.') && n !== 'vignettes');

beforeAll(() => {
	dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'clips-'));
	process.env.CLIPS_PATH = dossier;
	remplacerBase(ouvrirBase(':memory:'));
	remplacerOutils(faux);
	admin = db().insert(schema.membres).values({ authentikId: 'a', pseudo: 'admin', nom: 'Alex Admin', role: 'admin' }).returning().get();
	deposant = db().insert(schema.membres).values({ authentikId: 'd', pseudo: 'lea', nom: 'Léa Martin', deposeClips: true }).returning().get();
	membre = db().insert(schema.membres).values({ authentikId: 'm', pseudo: 'tom', nom: 'Tom Durand' }).returning().get();
});
beforeEach(() => {
	facteur = 0.5;
	info = { duree: 30, largeur: 1920, hauteur: 1080, video: 'hevc', audio: 'aac' };
	delete process.env.CLIPS_QUOTA;
	delete process.env.CLIPS_TAILLE_MAX;
});
afterAll(() => {
	remplacerOutils(outilsFfmpeg);
	delete process.env.CLIPS_PATH;
	fs.rmSync(dossier, { recursive: true, force: true });
});

describe('formats et champs', () => {
	it('reconnaît les formats à leurs premiers octets', () => {
		expect(reconnaitreFormat(PNG)).toMatchObject({ type: 'image', ext: 'png' });
		expect(reconnaitreFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toMatchObject({ type: 'image', ext: 'jpg' });
		expect(reconnaitreFormat(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toMatchObject({ type: 'image', ext: 'webp' });
		expect(reconnaitreFormat(new TextEncoder().encode('GIF89a'))).toMatchObject({ type: 'image', ext: 'gif' });
		expect(reconnaitreFormat(MP4)).toMatchObject({ type: 'video', ext: 'mp4', mime: 'video/mp4' });
		expect(reconnaitreFormat(new Uint8Array([0, 0, 0, 0x14, ...new TextEncoder().encode('ftypqt  ')]))).toMatchObject({ ext: 'mov' });
		expect(reconnaitreFormat(MKV)).toMatchObject({ type: 'video', ext: 'mkv' });
		expect(reconnaitreFormat(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...new TextEncoder().encode('B\x82webm')]))).toMatchObject({ ext: 'webm' });
		expect(reconnaitreFormat(new TextEncoder().encode('RIFF\0\0\0\0AVI LIST'))).toMatchObject({ ext: 'avi' });
		expect(reconnaitreFormat(new TextEncoder().encode('MZ\x90\0 un .exe'))).toBeNull();
	});

	it('lit le titre et le jeu', () => {
		expect(lireChamps('  Le   clutch ', ' Valorant ')).toEqual({ titre: 'Le clutch', jeu: 'Valorant' });
		expect(lireChamps('Clip', '')).toEqual({ titre: 'Clip', jeu: null });
		expect(lireChamps(' ', 'x')).toHaveProperty('erreur');
		expect(lireChamps('x'.repeat(121), null)).toHaveProperty('erreur');
		expect(titreDepuisNom('Valorant_2026.12.20_-_21.03.15.mp4')).toBe('Valorant 2026.12.20 - 21.03.15');
	});

	it('écrit les durées et les états', () => {
		expect([dureeLisible(5), dureeLisible(65.4), dureeLisible(3723), dureeLisible(null)]).toEqual(['0:05', '1:05', '1:02:03', '']);
		expect(libelleEtat('video', 'traitement', 0.42)).toBe('Compression : 42 %');
		expect(libelleEtat('image', 'traitement')).toBe('Conversion en cours');
		expect(libelleEtat('video', 'pret')).toBe('');
	});

	it('réserve le dépôt aux admins et au groupe des clips, la gestion à l’auteur et aux admins', () => {
		expect([peutDeposerClips(admin), peutDeposerClips(deposant), peutDeposerClips(membre), peutDeposerClips(null)]).toEqual([true, true, false, false]);
		expect(peutGererClip({ auteurId: deposant.id }, deposant)).toBe(true);
		expect(peutGererClip({ auteurId: deposant.id }, admin)).toBe(true);
		expect(peutGererClip({ auteurId: deposant.id }, membre)).toBe(false);
		expect(peutGererClip({ auteurId: null }, membre)).toBe(false);
	});
});

describe('envoi', () => {
	it('refuse les visiteurs et les membres hors du groupe des clips', async () => {
		expect(await statut(() => envoi(null, PNG))).toBe(401);
		expect(await statut(() => envoi(membre, PNG))).toBe(403);
	});

	it('enregistre une capture, la convertit en WebP et efface l’original', async () => {
		const r = await envoyerOk(deposant, PNG, { titre: 'Victoire', jeu: 'Valorant', nomFichier: 'capture.png' });
		expect(r.ok).toBe('Victoire est envoyée.');
		// Le traitement démarre tout seul après l'envoi.
		const avant = clipParId(r.id)!;
		expect(avant).toMatchObject({ type: 'image', tailleOriginale: PNG.length, auteurId: deposant.id, nomOriginal: 'capture.png' });
		await lancerFile();
		const apres = clipParId(r.id)!;
		expect(fichiersDuDossier().filter((n) => n.endsWith('.png'))).toEqual([]);
		expect(apres).toMatchObject({ etat: 'pret', original: null, typeMime: 'image/webp', largeur: 1920, hauteur: 1080, duree: null });
		expect(apres.fichier).toMatch(/\.webp$/);
		expect(fs.existsSync(cheminClip(apres.vignette, 'vignettes')!)).toBe(true);
		expect(apres.taille).toBe(Math.round(PNG.length / 2) + 'vignette'.length);
	});

	it('garde la capture d’origine quand le WebP ne fait rien gagner', async () => {
		facteur = 1.2;
		const { id } = await envoyerOk(deposant, PNG, { nomFichier: 'deja-legere.png' });
		await lancerFile();
		expect(clipParId(id)).toMatchObject({ etat: 'pret', typeMime: 'image/png', titre: 'deja-legere' });
		expect(clipParId(id)!.fichier).toMatch(/\.png$/);
	});

	it('compresse une vidéo en MP4 et note sa durée', async () => {
		const { id, ok } = await envoyerOk(deposant, MKV, { titre: 'Ace', nomFichier: 'ace.mkv' });
		expect(ok).toBe('Ace est envoyé : la compression commence.');
		await lancerFile();
		const c = clipParId(id)!;
		expect(c).toMatchObject({ type: 'video', etat: 'pret', typeMime: 'video/mp4', duree: 30, original: null });
		expect(c.fichier).toMatch(/\.mp4$/);
	});

	it('garde un MP4 déjà lisible partout si la compression le grossit', async () => {
		facteur = 1.5;
		info = { duree: 12, largeur: 1280, hauteur: 720, video: 'h264', audio: 'aac' };
		const { id } = await envoyerOk(deposant, MP4, { titre: 'Déjà léger' });
		await lancerFile();
		// Taille de l'original (et non 1,5 fois plus) : c'est lui qui est gardé.
		expect(clipParId(id)).toMatchObject({ etat: 'pret', typeMime: 'video/mp4', taille: MP4.length + 'vignette'.length });
	});

	it('note l’échec d’un fichier sans vidéo lisible', async () => {
		info = { duree: null, largeur: null, hauteur: null, video: null, audio: null };
		const { id } = await envoyerOk(deposant, MKV, { titre: 'Cassé' });
		await lancerFile();
		expect(clipParId(id)).toMatchObject({ etat: 'erreur', erreur: 'Aucune piste vidéo lisible dans ce fichier.' });
	});

	it('refuse un format inconnu sans rien laisser sur le disque', async () => {
		const avant = fichiersDuDossier().length;
		expect(await statut(() => envoi(deposant, new TextEncoder().encode('MZ un programme'), { titre: 'Virus' }))).toBe(415);
		expect(fichiersDuDossier()).toHaveLength(avant);
		expect(fs.readdirSync(path.join(dossier, '.envois'))).toEqual([]);
	});

	it('refuse un fichier trop gros, et au-delà du quota', async () => {
		process.env.CLIPS_TAILLE_MAX = '100';
		expect(await statut(() => envoi(deposant, PNG))).toBe(413);
		delete process.env.CLIPS_TAILLE_MAX;
		process.env.CLIPS_QUOTA = String(quota().utilise + 50);
		expect(await statut(() => envoi(deposant, PNG))).toBe(507);
		// Taille non annoncée : coupé en route.
		expect(await statut(() => envoi(deposant, PNG, {}, 0))).toBe(507);
		expect(fs.readdirSync(path.join(dossier, '.envois'))).toEqual([]);
	});

	it('reprend au démarrage un traitement coupé', async () => {
		// Un envoi resté « en traitement » quand le hub s'est arrêté.
		await lancerFile();
		const original = `${crypto.randomUUID()}.png`;
		fs.writeFileSync(path.join(dossier, original), PNG);
		const { id } = db()
			.insert(schema.clips)
			.values({ type: 'image', titre: 'Coupé', etat: 'traitement', original, typeMime: 'image/png', nomOriginal: 'c.png', taille: PNG.length, tailleOriginale: PNG.length, creeLe: Date.now() })
			.returning()
			.get();
		reprendreFile();
		await lancerFile();
		expect(clipParId(id)?.etat).toBe('pret');
	});
});

describe('lecture', () => {
	it('sert un clip en entier ou par morceaux, aux membres seulement', async () => {
		const { id } = await envoyerOk(deposant, MKV, { titre: 'Lecture' });
		await lancerFile();
		const c = clipParId(id)!;
		const get = (range?: string, m: Membre | null = membre) =>
			media({ params: { id: String(id) }, request: new Request('http://test/', { headers: range ? { range } : {} }), locals: { membre: m }, url: new URL('http://test/') } as never);
		expect(await statut(() => get(undefined, null))).toBe(401);
		const entier = await get();
		expect(entier.status).toBe(200);
		expect(entier.headers.get('accept-ranges')).toBe('bytes');
		expect(entier.headers.get('content-type')).toBe('video/mp4');
		const taille = fs.statSync(cheminClip(c.fichier)!).size;
		const partiel = await get('bytes=10-19');
		expect(partiel.status).toBe(206);
		expect(partiel.headers.get('content-range')).toBe(`bytes 10-19/${taille}`);
		expect((await partiel.arrayBuffer()).byteLength).toBe(10);
		expect((await get('bytes=-5')).headers.get('content-length')).toBe('5');
		expect((await get(`bytes=${taille}-`)).status).toBe(416);
	});

	it('propose un téléchargement sous le nom d’origine', async () => {
		const { id } = await envoyerOk(deposant, MKV, { titre: 'Nom', nomFichier: 'Mon clip.mkv' });
		await lancerFile();
		const r = await media({ params: { id: String(id) }, request: new Request('http://test/'), locals: { membre }, url: new URL('http://test/?telecharger=1') } as never);
		expect(r.headers.get('content-disposition')).toContain('filename="Mon clip.mp4"');
	});

	it('répond 404 sans fichier sur le disque', () => {
		const vide = fs.mkdtempSync(path.join(os.tmpdir(), 'servir-'));
		expect(servirFichier(new Request('http://test/'), path.join(vide, 'absent'), { type: 'video/mp4' }).status).toBe(404);
		fs.rmSync(vide, { recursive: true });
	});

	it('montre la galerie à tous les membres, et la place prise à ceux qui déposent', async () => {
		const pourMembre = (await galerie({ locals: { membre } } as never)) as Awaited<ReturnType<typeof galerie>>;
		expect(pourMembre.clips.length).toBeGreaterThan(3);
		expect(pourMembre.peutDeposer).toBe(false);
		expect(pourMembre.place).toBeNull();
		expect(pourMembre.jeux).toEqual(['Valorant']);
		const pourDeposant = (await galerie({ locals: { membre: deposant } } as never)) as Awaited<ReturnType<typeof galerie>>;
		expect(pourDeposant.place).toMatchObject({ total: 50 * 1024 ** 3, tailleMax: 1024 ** 3 });
		expect(await statut(() => galerie({ locals: { membre: null } } as never))).toBe(401);
	});
});

describe('modifier et supprimer', () => {
	const action = (m: Membre | null, id: number, champs: Record<string, string> = {}) => {
		const f = new FormData();
		for (const [k, v] of Object.entries(champs)) f.append(k, v);
		return { request: new Request('http://test/', { method: 'POST', body: f }), locals: { membre: m }, params: { id: String(id) } } as never;
	};

	it('laisse l’auteur et les admins modifier, pas les autres', async () => {
		const { id } = await envoyerOk(deposant, PNG, { titre: 'Avant' });
		await lancerFile();
		expect(await statut(() => fiche.modifier(action(membre, id, { titre: 'Pirate' })))).toBe(403);
		await fiche.modifier(action(deposant, id, { titre: 'Après', jeu: 'Rocket League' }));
		expect(clipParId(id)).toMatchObject({ titre: 'Après', jeu: 'Rocket League' });
		await fiche.modifier(action(admin, id, { titre: 'Par l’admin', jeu: '' }));
		expect(clipParId(id)).toMatchObject({ titre: 'Par l’admin', jeu: null });
		const d = (await chargerFiche({ params: { id: String(id) }, locals: { membre } } as never)) as Awaited<ReturnType<typeof chargerFiche>>;
		expect(d.peutGerer).toBe(false);
	});

	it('supprime le clip et ses fichiers', async () => {
		const { id } = await envoyerOk(deposant, MKV, { titre: 'À jeter' });
		await lancerFile();
		const c = clipParId(id)!;
		expect(await statut(() => fiche.supprimer(action(membre, id)))).toBe(403);
		expect(await statut(() => fiche.supprimer(action(deposant, id)))).toBe(303);
		expect(clipParId(id)).toBeUndefined();
		expect(fs.existsSync(cheminClip(c.fichier)!)).toBe(false);
		expect(fs.existsSync(cheminClip(c.vignette, 'vignettes')!)).toBe(false);
	});

	it('garde les clips d’un membre supprimé', async () => {
		const parti = db().insert(schema.membres).values({ authentikId: 'p', pseudo: 'parti', nom: 'Parti', deposeClips: true }).returning().get();
		const { id } = await envoyerOk(parti, PNG, { titre: 'Souvenir' });
		db().delete(schema.membres).where(eq(schema.membres.id, parti.id)).run();
		expect(clipParId(id)).toMatchObject({ auteurId: null, titre: 'Souvenir' });
		await lancerFile();
	});
});

// Avec le vrai FFmpeg (installé dans l'image Docker du hub).
const ffmpegPresent = (() => {
	try {
		execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
		return true;
	} catch {
		return false;
	}
})();

describe.skipIf(!ffmpegPresent)('avec FFmpeg', () => {
	it('compresse un MKV 1440p en MP4 H.264 de 1080 lignes, avec vignette', async () => {
		remplacerOutils(outilsFfmpeg);
		try {
			const source = path.join(dossier, 'source-essai.mkv');
			execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=2560x1440:rate=30:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'mpeg4', '-q:v', '2', '-c:a', 'pcm_s16le', '-shortest', source]);
			const contenu = new Uint8Array(fs.readFileSync(source));
			fs.rmSync(source);
			const { id } = await envoyerOk(deposant, contenu, { titre: 'Vrai clip', nomFichier: 'vrai.mkv' });
			await lancerFile();
			const c = clipParId(id)!;
			expect(c).toMatchObject({ etat: 'pret', typeMime: 'video/mp4', largeur: 1920, hauteur: 1080 });
			expect(c.duree).toBeGreaterThan(1.5);
			expect(c.taille).toBeLessThan(contenu.length);
			const probe = await outilsFfmpeg.sonder(cheminClip(c.fichier)!);
			expect(probe).toMatchObject({ video: 'h264', audio: 'aac' });
			expect(fs.statSync(cheminClip(c.vignette, 'vignettes')!).size).toBeGreaterThan(100);
		} finally {
			remplacerOutils(faux);
		}
	}, 120_000);

	it('convertit une capture PNG en WebP', async () => {
		remplacerOutils(outilsFfmpeg);
		try {
			const source = path.join(dossier, 'capture-essai.png');
			execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080', '-frames:v', '1', source]);
			const contenu = new Uint8Array(fs.readFileSync(source));
			fs.rmSync(source);
			const { id } = await envoyerOk(deposant, contenu, { titre: 'Vraie capture' });
			await lancerFile();
			expect(clipParId(id)).toMatchObject({ etat: 'pret', typeMime: 'image/webp', largeur: 1920, hauteur: 1080 });
		} finally {
			remplacerOutils(faux);
		}
	}, 60_000);
});
