// Envoi des clips depuis le PC : jeton personnel (création, empreinte, révocation),
// passage par hooks.server.ts, option « publier aussi le clip sur Discord », fichiers générés.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { ouvrirBase, remplacerBase, db, schema } from '../db/index.ts';
import type { Membre } from '../db/schema.ts';
import { clipParId } from '../clips.ts';
import { lancerFile, outilsFfmpeg, remplacerOutils, type OutilsMedia } from '../clips-traitement.ts';
import { remplacerEnvoiDiscord } from '../discord.ts';
import { creerJetonClips, lireJetonClips, membreParJetonClips, reglerDiscordJeton, supprimerJetonClips } from '../jetons-clips.ts';
import { commandeCurl, configShareX, scriptPowerShell } from '../../envoi-pc.ts';
import { handle } from '../../../hooks.server.ts';
import { POST as envoyer } from '../../../routes/clips/envoi/+server.ts';
import { actions as actionsCompte, load as chargerCompte } from '../../../routes/compte/+page.server.ts';

const WEBHOOK = 'https://discord.com/api/webhooks/42/clips-XYZ';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
let dossier: string;
let lea: Membre;
let tom: Membre;
let envois: { url: string; corps: BodyInit | null | undefined }[] = [];

const faux: OutilsMedia = {
	sonder: async () => ({ duree: 10, largeur: 1920, hauteur: 1080, video: 'h264', audio: 'aac' }),
	compresserVideo: async (e, s) => fs.copyFileSync(e, s),
	vignetteVideo: async (_e, s) => fs.writeFileSync(s, 'vignette'),
	convertirImage: async (_e, s) => fs.writeFileSync(s, 'webp')
};

/** Requête POST /clips/envoi passée par le hook, comme depuis ShareX ou le script. */
async function envoiPc(autorisation: string | null, q: Record<string, string> = {}) {
	const url = new URL('http://test/clips/envoi');
	for (const [k, v] of Object.entries(q)) url.searchParams.set(k, v);
	const headers: Record<string, string> = { 'content-length': String(PNG.length), 'content-type': 'application/octet-stream' };
	if (autorisation) headers.authorization = autorisation;
	const event = { url, request: new Request(url, { method: 'POST', body: PNG, headers }), locals: {} as App.Locals, cookies: { get: () => undefined } };
	try {
		return await handle({ event, resolve: (e: typeof event) => envoyer(e as never) } as never);
	} catch (e) {
		return new Response(null, { status: (e as { status?: number }).status ?? 500 });
	}
}
const actionCompte = (m: Membre, champs: Record<string, string> = {}) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(champs)) f.append(k, v);
	return { request: new Request('http://test/', { method: 'POST', body: f }), locals: { membre: m } } as never;
};
async function attendreFile() {
	for (let i = 0; i < 50; i++) {
		await lancerFile();
		if (!db().select().from(schema.clips).all().some((c) => c.etat === 'attente' || c.etat === 'traitement')) return;
		await new Promise((r) => setTimeout(r, 10));
	}
}

beforeAll(() => {
	dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'envoi-pc-'));
	process.env.CLIPS_PATH = dossier;
	process.env.ORIGIN = 'https://hub.exemple.fr';
	remplacerBase(ouvrirBase(':memory:'));
	remplacerOutils(faux);
	remplacerEnvoiDiscord(async (url, init) => {
		envois.push({ url: String(url), corps: init?.body });
		return new Response('{}', { status: 200 });
	});
	lea = db().insert(schema.membres).values({ authentikId: 'l', pseudo: 'lea', nom: 'Léa Martin', deposeClips: true }).returning().get();
	tom = db().insert(schema.membres).values({ authentikId: 't', pseudo: 'tom', nom: 'Tom Durand' }).returning().get();
});
afterEach(() => {
	envois = [];
	delete process.env.DISCORD_CLIPS_WEBHOOK_URL;
});
afterAll(() => {
	remplacerOutils(outilsFfmpeg);
	delete process.env.CLIPS_PATH;
	delete process.env.ORIGIN;
	fs.rmSync(dossier, { recursive: true, force: true });
});

describe('jeton d’envoi', () => {
	it('ne garde que l’empreinte et se reconnaît à son début', () => {
		const jeton = creerJetonClips(lea.id);
		expect(jeton).toMatch(/^nhc_[A-Za-z0-9_-]{32}$/);
		const ligne = db().select().from(schema.jetonsClips).where(eq(schema.jetonsClips.membreId, lea.id)).get()!;
		expect(ligne.empreinte).not.toContain(jeton.slice(4));
		expect(ligne.empreinte).toMatch(/^[0-9a-f]{64}$/);
		expect(lireJetonClips(lea.id)).toMatchObject({ debut: jeton.slice(0, 8), discord: false, utiliseLe: null });
	});

	it('retrouve le membre, note l’usage et refuse le reste', () => {
		const jeton = creerJetonClips(lea.id);
		expect(membreParJetonClips(`Bearer ${jeton}`)?.membre.id).toBe(lea.id);
		expect(membreParJetonClips(`bearer   ${jeton}`)?.membre.id).toBe(lea.id);
		expect(lireJetonClips(lea.id)?.utiliseLe).toBeTypeOf('number');
		for (const faux of [null, '', jeton, `Basic ${jeton}`, `Bearer ${jeton}x`, `Bearer nhc_${'A'.repeat(32)}`, `Bearer ${jeton} ${jeton}`]) {
			expect(membreParJetonClips(faux)).toBeNull();
		}
	});

	it('régénérer coupe l’ancien jeton et garde le réglage Discord ; supprimer coupe tout', () => {
		const ancien = creerJetonClips(lea.id);
		reglerDiscordJeton(lea.id, true);
		const nouveau = creerJetonClips(lea.id);
		expect(membreParJetonClips(`Bearer ${ancien}`)).toBeNull();
		expect(membreParJetonClips(`Bearer ${nouveau}`)).toMatchObject({ discord: true });
		supprimerJetonClips(lea.id);
		expect(membreParJetonClips(`Bearer ${nouveau}`)).toBeNull();
		expect(reglerDiscordJeton(lea.id, true)).toBe(false);
	});
});

describe('page Compte', () => {
	it('réserve le jeton à ceux qui déposent des clips', async () => {
		const compteTom = (await chargerCompte({ locals: { membre: tom } } as never)) as { envoiPc: unknown };
		expect(compteTom.envoiPc).toBeNull();
		await expect(Promise.resolve().then(() => actionsCompte.creerJetonClips(actionCompte(tom)))).rejects.toMatchObject({ status: 403 });
	});

	it('montre le jeton une seule fois, puis seulement son début', async () => {
		supprimerJetonClips(lea.id);
		const r = (await actionsCompte.creerJetonClips(actionCompte(lea))) as { jeton: string };
		expect(r.jeton).toMatch(/^nhc_/);
		const page = (await chargerCompte({ locals: { membre: lea } } as never)) as { envoiPc: { jeton: { debut: string }; origine: string } };
		expect(page.envoiPc.jeton.debut).toBe(r.jeton.slice(0, 8));
		expect(JSON.stringify(page)).not.toContain(r.jeton);
		expect(page.envoiPc.origine).toBe('https://hub.exemple.fr');
		await actionsCompte.discordJetonClips(actionCompte(lea, { discord: '1' }));
		expect(lireJetonClips(lea.id)?.discord).toBe(true);
		await actionsCompte.discordJetonClips(actionCompte(lea));
		expect(lireJetonClips(lea.id)?.discord).toBe(false);
		await actionsCompte.supprimerJetonClips(actionCompte(lea));
		expect(lireJetonClips(lea.id)).toBeNull();
	});
});

describe('envoi par le hook', () => {
	it('accepte un bon jeton et renvoie l’adresse du clip (pour ShareX)', async () => {
		const jeton = creerJetonClips(lea.id);
		const r = await envoiPc(`Bearer ${jeton}`, { nomFichier: 'Capture 2026.png' });
		expect(r.status).toBe(200);
		const corps = (await r.json()) as { id: number; url: string };
		expect(corps.url).toBe(`https://hub.exemple.fr/clips/${corps.id}`);
		expect(clipParId(corps.id)).toMatchObject({ auteurId: lea.id, titre: 'Capture 2026', publierDiscord: false });
	});

	it('refuse un jeton faux (401) ou un membre qui a perdu le droit de déposer (403)', async () => {
		expect((await envoiPc('Bearer nhc_' + 'x'.repeat(32))).status).toBe(401);
		const jetonTom = creerJetonClips(tom.id);
		expect((await envoiPc(`Bearer ${jetonTom}`)).status).toBe(403);
		supprimerJetonClips(tom.id);
	});

	it('sans jeton ni session : connexion requise', async () => {
		expect((await envoiPc(null)).status).toBe(401);
	});

	it('suit le réglage Discord du jeton, sauf si l’envoi dit autre chose', async () => {
		const jeton = creerJetonClips(lea.id);
		reglerDiscordJeton(lea.id, true);
		const a = (await (await envoiPc(`Bearer ${jeton}`, { nomFichier: 'a.png' })).json()) as { id: number };
		const b = (await (await envoiPc(`Bearer ${jeton}`, { nomFichier: 'b.png', discord: '0' })).json()) as { id: number };
		expect(clipParId(a.id)?.publierDiscord).toBe(true);
		expect(clipParId(b.id)?.publierDiscord).toBe(false);
	});
});

describe('salon Discord quand le clip est prêt', () => {
	it('envoie le fichier lui-même si demandé, sinon l’annonce', async () => {
		process.env.DISCORD_CLIPS_WEBHOOK_URL = WEBHOOK;
		await attendreFile();
		envois = [];
		const jeton = creerJetonClips(lea.id);
		reglerDiscordJeton(lea.id, true);
		await envoiPc(`Bearer ${jeton}`, { nomFichier: 'fichier.png' });
		await attendreFile();
		await new Promise((r) => setTimeout(r, 20));
		expect(envois).toHaveLength(1);
		expect(envois[0].url).toBe(`${WEBHOOK}?wait=true`);
		expect(envois[0].corps).toBeInstanceOf(FormData);
		envois = [];
		reglerDiscordJeton(lea.id, false);
		await envoiPc(`Bearer ${jeton}`, { nomFichier: 'annonce.png' });
		await attendreFile();
		await new Promise((r) => setTimeout(r, 20));
		expect(envois).toHaveLength(1);
		expect(typeof envois[0].corps).toBe('string');
		expect(String(envois[0].corps)).toContain('Nouvelle capture');
	});
});

describe('fichiers pour le PC', () => {
	const jeton = 'nhc_' + 'a'.repeat(32);
	it('config ShareX : envoi binaire, adresse lue dans la réponse', () => {
		const c = JSON.parse(configShareX('https://hub.exemple.fr/', jeton));
		expect(c).toMatchObject({
			RequestMethod: 'POST',
			RequestURL: 'https://hub.exemple.fr/clips/envoi',
			Body: 'Binary',
			Parameters: { nomFichier: '{filename}' },
			Headers: { Authorization: `Bearer ${jeton}` },
			URL: '{json:url}'
		});
	});
	it('script PowerShell : jeton et adresse en chaînes sûres, BOM pour les accents', () => {
		const s = scriptPowerShell('https://hub.exemple.fr', jeton);
		expect(s.startsWith('\uFEFF')).toBe(true);
		expect(s).toContain(`$Jeton = '${jeton}'`);
		expect(s).toContain(`$Hub = 'https://hub.exemple.fr/clips/envoi'`);
		expect(scriptPowerShell("https://l'hub.fr", jeton)).toContain(`'https://l''hub.fr/clips/envoi'`);
		expect(commandeCurl('https://hub.exemple.fr', jeton)).toContain('-T mon-clip.mp4');
	});
});
