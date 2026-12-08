// Critère d'acceptation : un invité ne peut rien modifier, même en appelant les actions directement.
import { beforeAll, describe, expect, it } from 'vitest';
import { ouvrirBase, remplacerBase, db, schema } from '../db/index.ts';
import { creerFeuille } from '../feuilles.ts';
import { ouvertAuxVisiteurs } from '../acces.ts';
import { actions as parties } from '../../../routes/jeux/parties/+page.server.ts';
import { actions as feuilles } from '../../../routes/jeux/parties/[id]/feuilles/+page.server.ts';
import { actions as admin } from '../../../routes/jeux/parties/[id]/admin/+page.server.ts';
import { actions as bareme } from '../../../routes/jeux/parties/[id]/bareme/+page.server.ts';
import { actions as templates } from '../../../routes/jeux/parties/templates/+page.server.ts';
import { actions as template } from '../../../routes/jeux/parties/templates/[id]/+page.server.ts';
import { POST as envoyerJaquette } from '../../../routes/jeux/parties/jaquettes/+server.ts';

let partieId: number;
const instantane = () =>
	JSON.stringify(
		['parties', 'participations', 'valeursFeuille', 'detenteursTitre', 'historiquePartie', 'templatesScore', 'criteresScore', 'sessionsPartie'].map((t) =>
			db().select().from(schema[t as keyof typeof schema] as never).all()
		)
	);

const invite = (champs: Record<string, string> = {}, id: string = String(partieId)) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(champs)) f.append(k, v);
	return { request: new Request('http://test/', { method: 'POST', body: f }), locals: { membre: null }, params: { id } } as never;
};

beforeAll(() => {
	remplacerBase(ouvrirBase(':memory:'));
	const lea = db().insert(schema.membres).values({ authentikId: 'a', pseudo: 'lea', nom: 'Léa' }).returning().get();
	partieId = db().insert(schema.parties).values({ nom: 'Shrimpy', jeuNom: 'Civilization VI', creeParId: lea.id }).returning().get().id;
	db().insert(schema.participations).values({ partieId, membreId: lea.id }).run();
	creerFeuille(db(), partieId, 'template', db().select().from(schema.templatesScore).get()!.id);
});

describe('un invité ne modifie rien', () => {
	const appels: [string, () => Promise<unknown>][] = [
		['parties.enregistrer', () => parties.enregistrer(invite({ nom: 'X', jeu: 'Y', joueurs: '1' }))],
		['parties.statut', () => parties.statut(invite({ id: String(partieId), statut: 'terminee' }))],
		['parties.supprimer', () => parties.supprimer(invite({ id: String(partieId) }))],
		['parties.ajouterFeuille', () => parties.ajouterFeuille(invite({ id: String(partieId), feuille: 'vide' }))],
		['parties.ajouterSession', () => parties.ajouterSession(invite({ partieId: String(partieId), date: '2026-12-01', tourAtteint: '10' }))],
		['feuilles.valeur', () => feuilles.valeur(invite({ joueurId: '1', critereId: '1', valeur: '5' }))],
		['feuilles.reclamer', () => feuilles.reclamer(invite({ critereId: '20' }))],
		['feuilles.rendre', () => feuilles.rendre(invite({ critereId: '20' }))],
		['admin.titre', () => admin.titre(invite({ critereId: '20', membreId: '1' }))],
		['admin.statut', () => admin.statut(invite({ statut: 'terminee' }))],
		['admin.ajouterJoueur', () => admin.ajouterJoueur(invite({ membreId: '1' }))],
		['admin.retirerJoueur', () => admin.retirerJoueur(invite({ membreId: '1' }))],
		['admin.supprimer', () => admin.supprimer(invite())],
		['bareme.enregistrer', () => bareme.enregistrer(invite({ bareme: '[]', confirme: '1' }))],
		['templates.dupliquer', () => templates.dupliquer(invite({ id: '1' }))],
		['templates.supprimer', () => templates.supprimer(invite({ id: '1' }))],
		['template.enregistrer', () => template.enregistrer(invite({ nom: 'X', jeu: 'Y', bareme: '[]' }, '1'))],
		['jaquette', () => envoyerJaquette(invite())]
	];

	it.each(appels)('%s : 401, base intacte', async (_, appel) => {
		const avant = instantane();
		await expect(appel()).rejects.toMatchObject({ status: 401 });
		expect(instantane()).toBe(avant);
	});

	it('aucune requête d’écriture ni page de gestion n’est ouverte aux invités', () => {
		for (const chemin of [`/jeux/parties/${partieId}`, `/jeux/parties/${partieId}/feuilles`, '/jeux/parties', '/jeux/parties/templates'])
			expect(ouvertAuxVisiteurs('POST', chemin)).toBe(false);
		for (const chemin of [`/jeux/parties/${partieId}/admin`, `/jeux/parties/${partieId}/bareme`, '/jeux/parties/templates/1', '/jeux/parties/templates/nouveau'])
			expect(ouvertAuxVisiteurs('GET', chemin)).toBe(false);
		expect(ouvertAuxVisiteurs('GET', `/jeux/parties/${partieId}`)).toBe(true);
		expect(ouvertAuxVisiteurs('GET', `/jeux/parties/${partieId}/feuilles`)).toBe(true);
	});
});
