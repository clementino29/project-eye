// Templates de score : validation, enregistrement, duplication, suppression bloquée, droits.
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { ouvrirBase, remplacerBase, db, schema } from '../db/index.ts';
import type { Membre } from '../db/schema.ts';
import { copierBareme, dupliquerTemplate, enregistrerTemplate, lireBareme, supprimerTemplate, validerBareme } from '../baremes.ts';
import { ouvertAuxVisiteurs } from '../acces.ts';
import { actions as actionsListe, load as chargerListe } from '../../../routes/jeux/parties/templates/+page.server.ts';
import { actions as actionsEditeur } from '../../../routes/jeux/parties/templates/[id]/+page.server.ts';

let lea: Membre;
let tom: Membre;
let admin: Membre;
let shrimpy: number;

const bareme = (sections: unknown[]) => JSON.stringify(sections);
const solo = (criteres: unknown[], extra = {}) => ({ nom: 'Solo', mode: 'solo', criteres, ...extra });
const requete = (membre: Membre | null, champs: Record<string, string>, params: Record<string, string> = {}) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(champs)) f.append(k, v);
	return { request: new Request('http://test/', { method: 'POST', body: f }), locals: { membre }, params } as never;
};

beforeAll(() => {
	remplacerBase(ouvrirBase(':memory:'));
	const m = (authentikId: string, nom: string, role: 'membre' | 'admin' = 'membre') =>
		db().insert(schema.membres).values({ authentikId, pseudo: nom.toLowerCase(), nom, role }).returning().get();
	lea = m('a', 'Léa');
	tom = m('b', 'Tom');
	admin = m('c', 'Clément', 'admin');
	shrimpy = db().select().from(schema.templatesScore).get()!.id;
});

describe('validerBareme', () => {
	it('refuse les noms vides, les points hors pas de 0,25 et le JSON illisible', () => {
		expect(validerBareme('pas du json')).toEqual({ erreur: 'Barème illisible.' });
		expect(validerBareme(bareme([{ nom: ' ', mode: 'solo', criteres: [] }]))).toMatchObject({ erreur: expect.stringContaining('nom') });
		expect(validerBareme(bareme([solo([{ libelle: 'X', type: 'compteur', pointsQuarts: 1.5 }])]))).toMatchObject({ erreur: expect.stringContaining('0,25') });
		expect(validerBareme(bareme([solo([{ libelle: '', type: 'compteur', pointsQuarts: 1 }])]))).toMatchObject({ erreur: expect.stringContaining('critère 1') });
		expect(validerBareme(bareme([{ nom: 'X', mode: 'autre', criteres: [] }]))).toMatchObject({ erreur: expect.any(String) });
	});

	it('donne aux titres leur attribution par défaut et ignore le type', () => {
		const r = validerBareme(
			bareme([
				{
					nom: 'Titres',
					mode: 'unique',
					criteres: [
						{ libelle: 'Science', type: 'oui_non', pointsQuarts: 12 },
						{ libelle: 'CO₂', pointsQuarts: -8 },
						{ libelle: 'Forcé', pointsQuarts: -4, attribution: 'reclamation' }
					]
				}
			])
		);
		expect('sections' in r && r.sections[0].criteres.map((c) => [c.type, c.attribution])).toEqual([
			['compteur', 'reclamation'],
			['compteur', 'admin'],
			['compteur', 'reclamation']
		]);
	});
});

describe('templates', () => {
	let id: number;

	it('crée un template avec son auteur', () => {
		const r = enregistrerTemplate(lea, null, 'Maison', 'Civ VI', bareme([solo([{ libelle: 'Merveilles', type: 'compteur', pointsQuarts: 4 }])]));
		id = (r as { id: number }).id;
		expect(db().select().from(schema.templatesScore).where(eq(schema.templatesScore.id, id)).get()).toMatchObject({ nom: 'Maison', jeu: 'Civ VI', creeParId: lea.id });
		expect(lireBareme({ templateId: id })).toMatchObject([{ nom: 'Solo', mode: 'solo', criteres: [{ libelle: 'Merveilles', pointsQuarts: 4 }] }]);
	});

	it('garde les ids des lignes conservées, crée les nouvelles et retire les autres', () => {
		const avant = lireBareme({ templateId: id });
		const critere = avant[0].criteres[0];
		enregistrerTemplate(
			tom,
			id,
			'Maison v2',
			'Civ VI',
			bareme([
				{ nom: 'Titres', mode: 'unique', criteres: [{ libelle: 'Science', pointsQuarts: 12 }] },
				{ id: avant[0].id, nom: 'Solo perso', mode: 'solo', criteres: [{ id: critere.id, libelle: 'Merveilles construites', type: 'compteur', pointsQuarts: 6 }] }
			])
		);
		const apres = lireBareme({ templateId: id });
		expect(apres.map((s) => s.nom)).toEqual(['Titres', 'Solo perso']);
		expect(apres[1]).toMatchObject({ id: avant[0].id, criteres: [{ id: critere.id, libelle: 'Merveilles construites', pointsQuarts: 6 }] });
		// Le créateur ne change pas quand un autre modifie.
		expect(db().select().from(schema.templatesScore).where(eq(schema.templatesScore.id, id)).get()!.creeParId).toBe(lea.id);

		enregistrerTemplate(tom, id, 'Maison v2', 'Civ VI', bareme([]));
		expect(lireBareme({ templateId: id })).toEqual([]);
		expect(db().select().from(schema.criteresScore).all().filter((c) => c.id === critere.id)).toEqual([]);
	});

	it('ignore un id qui appartient à un autre barème', () => {
		const autre = lireBareme({ templateId: shrimpy })[0];
		enregistrerTemplate(tom, id, 'Maison v2', 'Civ VI', bareme([{ id: autre.id, nom: 'Volé', mode: 'solo', criteres: [{ id: autre.criteres[0].id, libelle: 'Volé', type: 'compteur', pointsQuarts: 1 }] }]));
		expect(lireBareme({ templateId: shrimpy })[0]).toMatchObject({ nom: 'Solo', criteres: expect.arrayContaining([expect.objectContaining({ libelle: 'Villes converties à ta religion' })]) });
		expect(lireBareme({ templateId: id })[0].id).not.toBe(autre.id);
	});

	it('duplique en « Copie de … » avec un barème identique', () => {
		const r = dupliquerTemplate(tom, shrimpy) as { id: number };
		const t = db().select().from(schema.templatesScore).where(eq(schema.templatesScore.id, r.id)).get()!;
		expect(t).toMatchObject({ nom: 'Copie de Civ VI · barème Shrimpy', jeu: 'Civilization VI', creeParId: tom.id });
		const sansIds = (s: ReturnType<typeof lireBareme>) => s.map((x) => ({ ...x, id: 0, criteres: x.criteres.map((c) => ({ ...c, id: 0 })) }));
		expect(sansIds(lireBareme({ templateId: r.id }))).toEqual(sansIds(lireBareme({ templateId: shrimpy })));
		expect(lireBareme({ templateId: r.id })[0].id).not.toBe(lireBareme({ templateId: shrimpy })[0].id);
	});

	it('modifier un template ne change pas une partie créée depuis lui', () => {
		const partie = db().insert(schema.parties).values({ nom: 'Shrimpy', jeuNom: 'Civ VI', aFeuille: true, templateSourceId: id }).returning().get();
		enregistrerTemplate(lea, id, 'Maison', 'Civ VI', bareme([solo([{ libelle: 'Avant', type: 'compteur', pointsQuarts: 4 }])]));
		copierBareme(db(), { templateId: id }, { partieId: partie.id });
		enregistrerTemplate(lea, id, 'Maison', 'Civ VI', bareme([solo([{ libelle: 'Après', type: 'oui_non', pointsQuarts: 8 }])]));
		expect(lireBareme({ partieId: partie.id })).toMatchObject([{ nom: 'Solo', criteres: [{ libelle: 'Avant', type: 'compteur', pointsQuarts: 4 }] }]);
		expect(lireBareme({ templateId: id })[0].criteres[0].libelle).toBe('Après');
	});

	it('refuse de supprimer un template utilisé (409), même pour un admin', () => {
		expect(supprimerTemplate(admin, id)).toEqual({ erreur: 'Utilisé par 1 partie : impossible de le supprimer.', statut: 409 });
	});

	it('seul l’auteur ou un admin supprime un template libre', () => {
		const libre = (enregistrerTemplate(lea, null, 'Libre', 'Halo', bareme([])) as { id: number }).id;
		expect(supprimerTemplate(tom, libre)).toMatchObject({ statut: 403 });
		expect(supprimerTemplate(lea, libre)).toEqual({ ok: true });
		const autre = (enregistrerTemplate(lea, null, 'Autre', 'Halo', bareme([solo([{ libelle: 'X', type: 'compteur', pointsQuarts: 1 }])])) as { id: number }).id;
		expect(supprimerTemplate(admin, autre)).toEqual({ ok: true });
		// Ses sections et critères partent avec lui.
		expect(lireBareme({ templateId: autre })).toEqual([]);
	});
});

describe('pages des templates', () => {
	it('la liste est lisible sans connexion, l’éditeur et les actions non', () => {
		expect(ouvertAuxVisiteurs('GET', '/jeux/parties/templates')).toBe(true);
		expect(ouvertAuxVisiteurs('GET', '/jeux/parties/templates/nouveau')).toBe(false);
		expect(ouvertAuxVisiteurs('GET', `/jeux/parties/templates/${shrimpy}`)).toBe(false);
		expect(ouvertAuxVisiteurs('POST', '/jeux/parties/templates')).toBe(false);
	});

	it('un visiteur ne peut ni dupliquer, ni supprimer, ni enregistrer, même en appelant l’action', async () => {
		await expect(actionsListe.dupliquer(requete(null, { id: String(shrimpy) }))).rejects.toMatchObject({ status: 401 });
		await expect(actionsListe.supprimer(requete(null, { id: String(shrimpy) }))).rejects.toMatchObject({ status: 401 });
		await expect(actionsEditeur.enregistrer(requete(null, { nom: 'X', jeu: 'Y', bareme: '[]' }, { id: 'nouveau' }))).rejects.toMatchObject({ status: 401 });
	});

	it('la liste compte les utilisations et dit qui peut supprimer', () => {
		const voir = (membre: Membre | null) => (chargerListe({ locals: { membre } } as never) as { templates: { nom: string; utilisations: number; peutSupprimer: boolean }[] }).templates;
		const s = voir(lea).find((t) => t.nom === 'Civ VI · barème Shrimpy')!;
		expect(s).toMatchObject({ utilisations: 0, peutSupprimer: false });
		expect(voir(admin).find((t) => t.nom === 'Civ VI · barème Shrimpy')!.peutSupprimer).toBe(true);
		expect(voir(null).every((t) => !t.peutSupprimer)).toBe(true);
		expect(voir(lea).find((t) => t.nom === 'Maison')!.utilisations).toBe(1);
	});

	it('l’éditeur enregistre puis renvoie vers la liste, et répond 400 sur un barème invalide', async () => {
		await expect(
			actionsEditeur.enregistrer(requete(lea, { nom: 'Via la page', jeu: 'Civ VI', bareme: bareme([solo([{ libelle: 'X', type: 'compteur', pointsQuarts: 2 }])]) }, { id: 'nouveau' }))
		).rejects.toMatchObject({ status: 303, location: '/jeux/parties/templates' });
		const ko = (await actionsEditeur.enregistrer(requete(lea, { nom: 'Via la page', jeu: 'Civ VI', bareme: 'oups' }, { id: 'nouveau' }))) as { status: number };
		expect(ko.status).toBe(400);
	});
});
