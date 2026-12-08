// Feuille de score à la création d'une partie, « Ajouter une feuille », vainqueurs tirés du classement, jaquettes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ouvrirBase, remplacerBase, db, schema } from '../db/index.ts';
import type { Membre } from '../db/schema.ts';
import { lireBareme } from '../baremes.ts';
import { lireJaquette } from '../jaquettes.ts';
import { ouvertAuxVisiteurs } from '../acces.ts';
import { actions, load } from '../../../routes/jeux/parties/+page.server.ts';
import { POST as envoyerJaquette } from '../../../routes/jeux/parties/jaquettes/+server.ts';
import { GET as lireJaquetteRoute } from '../../../routes/jeux/parties/jaquettes/[nom]/+server.ts';

let lea: Membre;
let tom: Membre;
let sika: Membre;
let shrimpy: number;
let dossier: string;

const requete = (membre: Membre | null, champs: Record<string, string | string[]>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(champs)) for (const x of [v].flat()) f.append(k, x);
	return { request: new Request('http://test/', { method: 'POST', body: f }), locals: { membre } } as never;
};
const creer = async (champs: Record<string, string | string[]>, membre: Membre = lea) =>
	(await actions.enregistrer(requete(membre, { nom: 'Partie', jeu: 'Civilization VI', joueurs: [String(lea.id), String(tom.id), String(sika.id)], statut: 'en_cours', ...champs }))) as {
		id?: number;
		status?: number;
		data?: { erreur: string };
	};
const partie = (id: number) => db().select().from(schema.parties).where(eq(schema.parties.id, id)).get()!;
const gagnantsDe = (id: number) => db().select().from(schema.gagnantsPartie).where(eq(schema.gagnantsPartie.partieId, id)).all().map((g) => g.membreId).sort();
async function statut(promesse: unknown) {
	try {
		await (typeof promesse === 'function' ? promesse() : promesse);
		return 200;
	} catch (e) {
		return (e as { status?: number }).status;
	}
}

beforeAll(() => {
	dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-jaquettes-'));
	process.env.FICHIERS_PATH = dossier;
	remplacerBase(ouvrirBase(':memory:'));
	const m = (authentikId: string, nom: string) => db().insert(schema.membres).values({ authentikId, pseudo: nom.toLowerCase(), nom }).returning().get();
	lea = m('a', 'Léa');
	tom = m('b', 'Tom');
	sika = m('c', 'Sika');
	shrimpy = db().select().from(schema.templatesScore).get()!.id;
});

afterAll(() => {
	delete process.env.FICHIERS_PATH;
	fs.rmSync(dossier, { recursive: true, force: true });
});

describe('feuille à la création', () => {
	it('depuis un template : copie figée du barème et template noté', async () => {
		const r = await creer({ feuille: 'template', templateId: String(shrimpy) });
		expect(partie(r.id!)).toMatchObject({ aFeuille: true, templateSourceId: shrimpy, creeParId: lea.id });
		const copie = lireBareme({ partieId: r.id! });
		expect(copie.map((s) => [s.nom, s.mode, s.criteres.length])).toEqual([
			['Solo', 'solo', 15],
			['Titres', 'unique', 17],
			['Malus', 'solo', 4]
		]);
		// Ce sont de nouvelles lignes, pas celles du template.
		expect(copie[0].id).not.toBe(lireBareme({ templateId: shrimpy })[0].id);
	});

	it('feuille vide : une feuille sans section ; sans feuille : rien', async () => {
		const vide = await creer({ feuille: 'vide' });
		expect(partie(vide.id!)).toMatchObject({ aFeuille: true, templateSourceId: null });
		expect(lireBareme({ partieId: vide.id! })).toEqual([]);
		const sans = await creer({ feuille: 'aucune' });
		expect(partie(sans.id!)).toMatchObject({ aFeuille: false, templateSourceId: null });
		const parDefaut = await creer({});
		expect(partie(parDefaut.id!).aFeuille).toBe(false);
	});

	it('refuse un template inconnu sans rien créer', async () => {
		const avant = db().select().from(schema.parties).all().length;
		const r = await creer({ feuille: 'template', templateId: '999' });
		expect(r.status).toBe(400);
		expect(db().select().from(schema.parties).all()).toHaveLength(avant);
	});

	it('modifier une partie ne touche pas à sa feuille', async () => {
		const r = await creer({ feuille: 'template', templateId: String(shrimpy) });
		const champs = { id: String(r.id), nom: 'Renommée', jeu: 'Civilization VI', joueurs: [String(lea.id)], statut: 'en_cours', feuille: 'aucune' };
		// Tom n'est ni le créateur ni admin : refusé.
		expect(await actions.enregistrer(requete(tom, champs))).toMatchObject({ status: 403 });
		await actions.enregistrer(requete(lea, champs));
		expect(partie(r.id!)).toMatchObject({ nom: 'Renommée', aFeuille: true, templateSourceId: shrimpy, creeParId: lea.id });
		expect(lireBareme({ partieId: r.id! })).toHaveLength(3);
	});
});

describe('ajouter une feuille', () => {
	it('donne une feuille à une partie qui n’en a pas, une seule fois', async () => {
		const r = await creer({});
		expect(await actions.ajouterFeuille(requete(lea, { id: String(r.id), feuille: 'template', templateId: String(shrimpy) }))).toEqual({ ok: 'Feuille de score ajoutée' });
		expect(partie(r.id!)).toMatchObject({ aFeuille: true, templateSourceId: shrimpy });
		const deux = (await actions.ajouterFeuille(requete(lea, { id: String(r.id), feuille: 'vide' }))) as { status: number };
		expect(deux.status).toBe(409);
		expect(lireBareme({ partieId: r.id! })).toHaveLength(3);
	});

	it('refuse un visiteur, même en appelant l’action', async () => {
		const r = await creer({});
		expect(await statut(actions.ajouterFeuille(requete(null, { id: String(r.id), feuille: 'vide' })))).toBe(401);
		expect(partie(r.id!).aFeuille).toBe(false);
	});
});

describe('vainqueurs d’une partie à feuille', () => {
	async function partieAvecScores() {
		const r = await creer({ feuille: 'template', templateId: String(shrimpy) });
		const c = (libelle: string) => lireBareme({ partieId: r.id! }).flatMap((s) => s.criteres).find((x) => x.libelle === libelle)!.id;
		const v = (membreId: number, critereId: number, valeur: number) => db().insert(schema.valeursFeuille).values({ partieId: r.id!, membreId, critereId, valeur }).run();
		v(lea.id, c('Merveilles construites'), 3); // 3 pts
		v(tom.id, c('Âges héroïques'), 1); // 3 pts
		v(sika.id, c('Merveilles construites'), 1); // 1 pt
		return r.id!;
	}

	it('passer en Terminée donne la victoire aux premiers du classement (égalité comprise)', async () => {
		const id = await partieAvecScores();
		await actions.statut(requete(lea, { id: String(id), statut: 'terminee' }));
		expect(gagnantsDe(id)).toEqual([lea.id, tom.id].sort());
		// Reprendre efface les vainqueurs, comme avant.
		await actions.statut(requete(lea, { id: String(id), statut: 'en_cours' }));
		expect(gagnantsDe(id)).toEqual([]);
	});

	it('dans le formulaire, des vainqueurs cochés à la main l’emportent', async () => {
		const id = await partieAvecScores();
		const base = { id: String(id), nom: 'Partie', jeu: 'Civilization VI', joueurs: [String(lea.id), String(tom.id), String(sika.id)], statut: 'terminee' };
		await actions.enregistrer(requete(lea, { ...base, gagnants: String(sika.id) }));
		expect(gagnantsDe(id)).toEqual([sika.id]);
		await actions.enregistrer(requete(lea, base));
		expect(gagnantsDe(id)).toEqual([lea.id, tom.id].sort());
	});

	it('la page résume la feuille : template et meneurs', async () => {
		const id = await partieAvecScores();
		const data = load({ locals: { membre: lea } } as never) as unknown as { parties: { id: number; feuille: unknown }[]; templates: unknown[] };
		expect(data.parties.find((p) => p.id === id)!.feuille).toEqual({ template: 'Civ VI · barème Shrimpy', criteres: 36, commence: true, meneurs: [lea.id, tom.id], total: 12 });
		expect(data.templates.length).toBeGreaterThan(0);
		const visiteur = load({ locals: { membre: null } } as never) as unknown as { templates: unknown[] };
		expect(visiteur.templates).toEqual([]);
	});
});

describe('jaquettes', () => {
	const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
	const envoi = (membre: Membre | null, octets: Uint8Array<ArrayBuffer>) => {
		const f = new FormData();
		f.append('image', new File([octets], 'jaquette.png'));
		return envoyerJaquette({ request: new Request('http://test/', { method: 'POST', body: f }), locals: { membre } } as never);
	};

	it('accepte un lien http(s) ou une image du hub, rien d’autre', () => {
		expect(lireJaquette('https://exemple.fr/a.jpg')).toBe('https://exemple.fr/a.jpg');
		expect(lireJaquette('/jeux/parties/jaquettes/0f0e0d0c-0b0a-4908-8706-050403020100.png')).toBe('/jeux/parties/jaquettes/0f0e0d0c-0b0a-4908-8706-050403020100.png');
		expect(lireJaquette('/fichiers/images/x.png')).toBeNull();
		expect(lireJaquette('javascript:alert(1)')).toBeNull();
	});

	it('envoi réservé aux membres, image vérifiée ; visible sans connexion seulement une fois utilisée ; effacée avec la partie', async () => {
		expect(await statut(() => envoi(null, PNG))).toBe(401);
		expect(await statut(() => envoi(lea, new Uint8Array([1, 2, 3])))).toBe(400);
		const { url } = (await (await envoi(lea, PNG)).json()) as { url: string };
		expect(url).toMatch(/^\/jeux\/parties\/jaquettes\/[0-9a-f-]{36}\.png$/);
		const nom = url.split('/').pop()!;
		expect(ouvertAuxVisiteurs('GET', url)).toBe(true);
		const lire = (membre: Membre | null) => lireJaquetteRoute({ params: { nom }, locals: { membre } } as never);
		expect(await statut(() => lire(null))).toBe(404);
		expect((await lire(lea)).status).toBe(200);

		const r = await creer({ jaquette: url });
		expect(partie(r.id!).jaquette).toBe(url);
		expect((await lire(null)).headers.get('Content-Type')).toBe('image/png');

		const fichier = path.join(dossier, 'images', nom);
		expect(fs.existsSync(fichier)).toBe(true);
		await actions.supprimer(requete(lea, { id: String(r.id) }));
		expect(fs.existsSync(fichier)).toBe(false);
	});

	it('une jaquette remplacée efface l’ancien fichier', async () => {
		const { url } = (await (await envoi(lea, PNG)).json()) as { url: string };
		const r = await creer({ jaquette: url });
		const fichier = path.join(dossier, 'images', url.split('/').pop()!);
		await actions.enregistrer(requete(lea, { id: String(r.id), nom: 'Partie', jeu: 'Civilization VI', joueurs: [String(lea.id)], statut: 'en_cours', jaquette: 'https://exemple.fr/b.jpg' }));
		expect(fs.existsSync(fichier)).toBe(false);
		expect(partie(r.id!).jaquette).toBe('https://exemple.fr/b.jpg');
	});
});
