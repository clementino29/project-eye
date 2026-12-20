// Clips, partage : « top », commentaires, liens de partage signés, envoi et annonce sur Discord.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { ouvrirBase, remplacerBase, db, schema } from '../db/index.ts';
import type { Membre } from '../db/schema.ts';
import { clipParId, lireClips, nouveauNom, cheminClip } from '../clips.ts';
import { lancerFile, outilsFfmpeg, remplacerOutils, type OutilsMedia } from '../clips-traitement.ts';
import { DISCORD_FICHIER_MAX } from '../clips-discord.ts';
import { remplacerEnvoiDiscord } from '../discord.ts';
import { creerJeton, DUREE_PARTAGE, lireJeton } from '../partage.ts';
import { ouvertAuxVisiteurs } from '../acces.ts';
import { actions, load as chargerFiche } from '../../../routes/clips/[id]/+page.server.ts';
import { load as chargerPartage } from '../../../routes/partage/c/[jeton]/+page.server.ts';
import { GET as mediaPartage } from '../../../routes/partage/c/[jeton]/media/+server.ts';
import { GET as vignettePartage } from '../../../routes/partage/c/[jeton]/vignette/+server.ts';

const WEBHOOK = 'https://discord.com/api/webhooks/42/clips-XYZ';
let dossier: string;
let lea: Membre;
let tom: Membre;
let admin: Membre;
let envois: { url: string; corps: BodyInit | null | undefined }[] = [];
let reponse = 200;

const faux: OutilsMedia = {
	sonder: async () => ({ duree: 10, largeur: 1920, hauteur: 1080, video: 'h264', audio: 'aac' }),
	compresserVideo: async (e, s) => fs.copyFileSync(e, s),
	vignetteVideo: async (_e, s) => fs.writeFileSync(s, 'vignette'),
	convertirImage: async (_e, s) => fs.writeFileSync(s, 'webp')
};

/** Crée un clip prêt, avec un fichier de `taille` octets. */
function clipPret(auteur: Membre, titre: string, taille = 1000, valeurs: Partial<typeof schema.clips.$inferInsert> = {}) {
	const fichier = nouveauNom('mp4');
	const vignette = nouveauNom('webp');
	fs.writeFileSync(cheminClip(fichier)!, Buffer.alloc(taille, 1));
	fs.writeFileSync(cheminClip(vignette, 'vignettes')!, 'vignette');
	return db()
		.insert(schema.clips)
		.values({ type: 'video', titre, auteurId: auteur.id, etat: 'pret', fichier, vignette, typeMime: 'video/mp4', nomOriginal: `${titre}.mp4`, taille, tailleOriginale: taille, creeLe: Date.now(), duree: 10, largeur: 1920, hauteur: 1080, ...valeurs })
		.returning()
		.get();
}

const action = (m: Membre | null, id: number, champs: Record<string, string | number> = {}) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(champs)) f.append(k, String(v));
	return { request: new Request('http://test/', { method: 'POST', body: f }), locals: { membre: m }, params: { id: String(id) } } as never;
};
async function statut(f: () => unknown) {
	try {
		const r = (await f()) as { status?: number } | undefined;
		return r?.status ?? 200;
	} catch (e) {
		return (e as { status?: number }).status;
	}
}
const fiche = async (m: Membre, id: number) => (await chargerFiche({ params: { id: String(id) }, locals: { membre: m } } as never)) as Awaited<ReturnType<typeof chargerFiche>>;

beforeAll(() => {
	dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'clips-partage-'));
	process.env.CLIPS_PATH = dossier;
	process.env.ORIGIN = 'https://hub.exemple.fr';
	remplacerBase(ouvrirBase(':memory:'));
	remplacerOutils(faux);
	remplacerEnvoiDiscord(async (url, init) => {
		envois.push({ url: String(url), corps: init?.body });
		return new Response('{}', { status: reponse });
	});
	lea = db().insert(schema.membres).values({ authentikId: 'l', pseudo: 'lea', nom: 'Léa Martin', deposeClips: true }).returning().get();
	tom = db().insert(schema.membres).values({ authentikId: 't', pseudo: 'tom', nom: 'Tom Durand' }).returning().get();
	admin = db().insert(schema.membres).values({ authentikId: 'a', pseudo: 'admin', nom: 'Alex', role: 'admin' }).returning().get();
});
afterEach(() => {
	envois = [];
	reponse = 200;
	delete process.env.DISCORD_CLIPS_WEBHOOK_URL;
});
afterAll(() => {
	remplacerOutils(outilsFfmpeg);
	delete process.env.CLIPS_PATH;
	delete process.env.ORIGIN;
	fs.rmSync(dossier, { recursive: true, force: true });
});

describe('top et commentaires', () => {
	it('met et retire un top, un par membre', async () => {
		const c = clipPret(lea, 'Ace');
		expect(await actions.top(action(tom, c.id))).toMatchObject({ top: true });
		await actions.top(action(lea, c.id));
		expect((await fiche(tom, c.id)).clip).toMatchObject({ tops: 2, monTop: true });
		expect(await actions.top(action(tom, c.id))).toMatchObject({ top: false });
		expect((await fiche(tom, c.id)).clip).toMatchObject({ tops: 1, monTop: false });
		expect(lireClips(lea.id).find((x) => x.id === c.id)).toMatchObject({ tops: 1, monTop: true });
	});

	it('publie des commentaires courts, supprimables par leur auteur et les admins', async () => {
		const c = clipPret(lea, 'Clutch');
		await actions.commenter(action(tom, c.id, { texte: '  Énorme !\r\n\r\n\r\n\r\nGG  ' }));
		await actions.commenter(action(lea, c.id, { texte: 'Merci' }));
		expect(await statut(() => actions.commenter(action(tom, c.id, { texte: '   ' })))).toBe(400);
		expect(await statut(() => actions.commenter(action(tom, c.id, { texte: 'x'.repeat(501) })))).toBe(400);
		const d = await fiche(tom, c.id);
		expect(d.commentaires.map((m) => [m.texte, m.peutSupprimer])).toEqual([
			['Énorme !\n\nGG', true],
			['Merci', false]
		]);
		expect(d.clip.commentaires).toBe(2);
		const deLea = d.commentaires[1].id;
		expect(await statut(() => actions.supprimerCommentaire(action(tom, c.id, { id: deLea })))).toBe(403);
		await actions.supprimerCommentaire(action(admin, c.id, { id: deLea }));
		expect((await fiche(tom, c.id)).commentaires).toHaveLength(1);
	});

	it('refuse tout aux visiteurs', async () => {
		const c = clipPret(lea, 'Privé');
		for (const nom of ['top', 'commenter', 'partager', 'discord'] as const) {
			expect(await statut(() => actions[nom](action(null, c.id, { texte: 'x' }))), nom).toBe(401);
		}
	});
});

describe('liens de partage', () => {
	it('signe un jeton valable 7 jours, et refuse un jeton modifié ou expiré', () => {
		const t = Date.now();
		const { jeton, expire } = creerJeton(12, t);
		expect(expire).toBeGreaterThan(t + DUREE_PARTAGE - 1000);
		expect(lireJeton(jeton, t)).toMatchObject({ id: 12 });
		expect(lireJeton(jeton.replace(/^12\./, '13.'), t)).toBeNull();
		const [id, exp, sig] = jeton.split('.');
		expect(lireJeton(`${id}.${Number(exp) + 86400}.${sig}`, t)).toBeNull();
		expect(lireJeton(jeton, t + DUREE_PARTAGE + 1000)).toBeNull();
		expect(lireJeton('n.importe.quoi', t)).toBeNull();
	});

	it('ouvre aux visiteurs la page, la vidéo et la vignette d’un lien valable', async () => {
		const c = clipPret(lea, 'Partagé', 2000, { jeu: 'Valorant' });
		const r = (await actions.partager(action(tom, c.id))) as { lien: string; expire: number };
		expect(r.lien).toMatch(/^https:\/\/hub\.exemple\.fr\/partage\/c\/\d+\.\d+\.[\w-]{27}$/);
		const jeton = r.lien.split('/').pop()!;
		expect(ouvertAuxVisiteurs('GET', `/partage/c/${jeton}`)).toBe(true);
		expect(ouvertAuxVisiteurs('GET', `/partage/c/${jeton}/media`)).toBe(true);
		expect(ouvertAuxVisiteurs('POST', `/partage/c/${jeton}`)).toBe(false);

		const page = (await chargerPartage({ params: { jeton } } as never)) as Awaited<ReturnType<typeof chargerPartage>>;
		expect(page.clip).toMatchObject({ titre: 'Partagé', jeu: 'Valorant', auteur: 'Léa', typeMime: 'video/mp4' });
		expect(page.media).toBe(`https://hub.exemple.fr/partage/c/${jeton}/media`);
		const m = await mediaPartage({ params: { jeton }, request: new Request('http://t/', { headers: { range: 'bytes=0-99' } }) } as never);
		expect(m.status).toBe(206);
		expect((await vignettePartage({ params: { jeton }, request: new Request('http://t/') } as never)).headers.get('content-type')).toBe('image/webp');
	});

	it('coupe les liens déjà donnés (auteur et admins), et ferme ceux d’un clip supprimé', async () => {
		const c = clipPret(lea, 'À couper');
		const ancien = ((await actions.partager(action(tom, c.id))) as { lien: string }).lien.split('/').pop()!;
		expect(await statut(() => actions.couperLiens(action(tom, c.id)))).toBe(403);
		await actions.couperLiens(action(lea, c.id));
		expect(await statut(() => chargerPartage({ params: { jeton: ancien } } as never))).toBe(410);
		// Un lien créé après la coupure marche (la coupure se fait à la seconde près).
		await new Promise((r) => setTimeout(r, 1100));
		const nouveau = ((await actions.partager(action(tom, c.id))) as { lien: string }).lien.split('/').pop()!;
		expect(await statut(() => chargerPartage({ params: { jeton: nouveau } } as never))).toBe(200);
		await actions.supprimer(action(admin, c.id)).catch(() => undefined);
		expect(await statut(() => mediaPartage({ params: { jeton: nouveau }, request: new Request('http://t/') } as never))).toBe(410);
	});
});

describe('Discord', () => {
	it('explique que le salon n’est pas réglé', async () => {
		const c = clipPret(lea, 'Sans salon');
		const r = (await actions.discord(action(tom, c.id))) as { status: number; data: { erreur: string } };
		expect(r.status).toBe(502);
		expect(r.data.erreur).toContain('DISCORD_CLIPS_WEBHOOK_URL');
		expect((await fiche(tom, c.id)).discord.configure).toBe(false);
	});

	it('envoie le fichier lui-même jusqu’à 10 Mo, sans mention possible', async () => {
		process.env.DISCORD_CLIPS_WEBHOOK_URL = WEBHOOK;
		const c = clipPret(lea, '@everyone regardez', 5000, { jeu: 'Rocket League' });
		expect(await actions.discord(action(tom, c.id))).toEqual({ ok: 'Envoyé sur Discord' });
		expect(envois).toHaveLength(1);
		expect(envois[0].url).toBe(`${WEBHOOK}?wait=true`);
		const f = envois[0].corps as FormData;
		const payload = JSON.parse(String(f.get('payload_json')));
		expect(payload).toMatchObject({ username: 'Nohriancons', allowed_mentions: { parse: [] }, attachments: [{ id: 0, filename: 'everyone-regardez.mp4' }] });
		expect(payload.content).toBe('🎬 **@\u200beveryone regardez** · Rocket League\nDe Léa, partagé par Tom');
		expect((f.get('files[0]') as File).size).toBe(5000);
		const d = await fiche(tom, c.id);
		expect(d.discord).toMatchObject({ configure: true, fichier: true, envoyePar: 'Tom Durand' });
		expect(d.discord.envoyeLe).toBeTypeOf('number');
	});

	it('envoie un lien de partage au-delà de 10 Mo', async () => {
		process.env.DISCORD_CLIPS_WEBHOOK_URL = WEBHOOK;
		const c = clipPret(lea, 'Long', DISCORD_FICHIER_MAX + 1);
		expect((await fiche(lea, c.id)).discord.fichier).toBe(false);
		expect(await actions.discord(action(lea, c.id))).toEqual({ ok: 'Envoyé sur Discord (lien de partage : le fichier dépasse 10 Mo)' });
		const corps = JSON.parse(String(envois[0].corps));
		expect(corps.content).toMatch(/^🎬 \*\*Long\*\*\nDe Léa\nhttps:\/\/hub\.exemple\.fr\/partage\/c\/\d+\.\d+\.[\w-]{27}$/);
		expect(corps.allowed_mentions).toEqual({ parse: [] });
	});

	it('dit quand Discord refuse', async () => {
		process.env.DISCORD_CLIPS_WEBHOOK_URL = WEBHOOK;
		reponse = 413;
		const c = clipPret(lea, 'Refusé');
		const r = (await actions.discord(action(tom, c.id))) as { status: number; data: { erreur: string } };
		expect(r.data.erreur).toBe('Discord refuse le fichier : trop gros.');
		expect(clipParId(c.id)?.discordLe).toBeNull();
	});

	it('annonce un nouveau clip quand il est prêt, si la case est cochée', async () => {
		process.env.DISCORD_CLIPS_WEBHOOK_URL = WEBHOOK;
		const ajouter = (titre: string, annoncer: boolean) => {
			const original = nouveauNom('mkv');
			fs.writeFileSync(cheminClip(original)!, 'mkv');
			return db()
				.insert(schema.clips)
				.values({ type: 'video', titre, jeu: 'Valorant', auteurId: lea.id, etat: 'attente', original, typeMime: 'video/x-matroska', nomOriginal: 'a.mkv', taille: 3, tailleOriginale: 3, creeLe: Date.now(), annoncer })
				.returning()
				.get();
		};
		const oui = ajouter('Annoncé', true);
		ajouter('Discret', false);
		await lancerFile();
		await new Promise((r) => setTimeout(r, 20));
		expect(envois).toHaveLength(1);
		const corps = JSON.parse(String(envois[0].corps));
		expect(envois[0].url).toBe(WEBHOOK);
		expect(corps.embeds[0]).toMatchObject({ title: '🎬 Nouveau clip : Annoncé', description: 'Par Léa · Valorant', url: `https://hub.exemple.fr/clips/${oui.id}` });
		expect(corps.embeds[0].image.url).toMatch(/^https:\/\/hub\.exemple\.fr\/partage\/c\/.+\/vignette$/);
	});

	it('garde les clips d’un membre supprimé qui les avait envoyés sur Discord', async () => {
		process.env.DISCORD_CLIPS_WEBHOOK_URL = WEBHOOK;
		const parti = db().insert(schema.membres).values({ authentikId: 'p', pseudo: 'p', nom: 'Parti' }).returning().get();
		const c = clipPret(lea, 'Envoyé par un parti');
		await actions.discord(action(parti, c.id));
		db().delete(schema.membres).where(eq(schema.membres.id, parti.id)).run();
		expect(clipParId(c.id)).toMatchObject({ discordParId: null });
	});
});
