import { describe, expect, it } from 'vitest';
import { estActionJoueur, texteHistorique, type ActionHistorique } from './historique.ts';

const noms: Record<number, string> = { 1: 'Tudu', 2: 'Toy', 3: 'Clément' };
const nom = (id: number | null) => (id !== null && noms[id]) || 'un ancien membre';
const ligne = (action: ActionHistorique, donnees: Record<string, unknown>, auteurId: number | null = 3) => ({ id: 1, date: 0, auteurId, action, donnees });

describe('phrases de l’historique', () => {
	it('réclamations et titres rendus, au nom du joueur', () => {
		expect(texteHistorique(ligne('titre_reclame', { titre: 'Le plus de score' }, 1), nom)).toBe('Tudu a réclamé « Le plus de score »');
		expect(texteHistorique(ligne('titre_rendu', { titre: 'Le plus d’or' }, 2), nom)).toBe('Toy a rendu « Le plus d’or »');
		expect(estActionJoueur('titre_reclame')).toBe(true);
		expect(estActionJoueur('titre_donne')).toBe(false);
	});

	it('titres donnés, transférés, retirés', () => {
		expect(texteHistorique(ligne('titre_donne', { titre: 'A produit le plus de CO₂', joueurId: 2, ancienId: null }), nom)).toBe('« A produit le plus de CO₂ » donné à Toy');
		expect(texteHistorique(ligne('titre_donne', { titre: 'Le plus de foi', joueurId: 2, ancienId: 1 }), nom)).toBe('« Le plus de foi » passé de Tudu à Toy');
		expect(texteHistorique(ligne('titre_retire', { titre: 'Le plus de foi', ancienId: 2 }), nom)).toBe('« Le plus de foi » retiré à Toy');
	});

	it('statut, joueurs, barème ; données abîmées sans planter', () => {
		expect(texteHistorique(ligne('statut', { ancien: 'en_cours', nouveau: 'terminee' }), nom)).toBe('Partie passée de « en cours » à « terminée »');
		expect(texteHistorique(ligne('joueur_ajoute', { joueurId: 1 }), nom)).toBe('Tudu a rejoint la partie');
		expect(texteHistorique(ligne('joueur_retire', { joueurId: 9 }), nom)).toBe('un ancien membre a été retiré de la partie');
		expect(texteHistorique(ligne('bareme', { commencee: true }), nom)).toBe('Barème modifié en cours de partie');
		expect(texteHistorique(ligne('titre_donne', {}), nom)).toBe('« un titre » donné à un ancien membre');
		expect(texteHistorique(ligne('statut', { ancien: 'x' }), nom)).toBe('Partie passée de « ? » à « ? »');
	});
});
