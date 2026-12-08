// Historique d'une partie : phrases affichées sur la page Admin.
import { STATUTS_PARTIE, type StatutPartie } from './libelles.ts';

export const ACTIONS_HISTORIQUE = [
	'titre_reclame',
	'titre_rendu',
	'titre_donne',
	'titre_retire',
	'statut',
	'joueur_ajoute',
	'joueur_retire',
	'bareme',
	'feuille_ajoutee',
	'partie_modifiee'
] as const;
export type ActionHistorique = (typeof ACTIONS_HISTORIQUE)[number];

export interface LigneHistorique {
	id: number;
	date: number;
	auteurId: number | null;
	action: ActionHistorique;
	donnees: Record<string, unknown>;
}

/** Actions d'un joueur pour lui-même ; toutes les autres viennent de la gestion de la partie. */
export const estActionJoueur = (a: ActionHistorique) => a === 'titre_reclame' || a === 'titre_rendu';

const nombre = (v: unknown) => (typeof v === 'number' ? v : null);
const chaine = (v: unknown) => (typeof v === 'string' ? v : '');
const statut = (v: unknown) => (typeof v === 'string' && v in STATUTS_PARTIE ? STATUTS_PARTIE[v as StatutPartie].l.toLowerCase() : '?');

/**
 * La phrase d'une ligne. `nom(id)` donne le prénom d'un membre (null = membre supprimé).
 * Ex. « Tudu a réclamé « Le plus de score » », « « A produit le plus de CO₂ » donné à Toy ».
 */
export function texteHistorique(h: LigneHistorique, nom: (id: number | null) => string): string {
	const d = h.donnees;
	const titre = `« ${chaine(d.titre) || 'un titre'} »`;
	const auteur = nom(h.auteurId);
	switch (h.action) {
		case 'titre_reclame':
			return `${auteur} a réclamé ${titre}`;
		case 'titre_rendu':
			return `${auteur} a rendu ${titre}`;
		case 'titre_donne': {
			const ancien = nombre(d.ancienId);
			return ancien !== null ? `${titre} passé de ${nom(ancien)} à ${nom(nombre(d.joueurId))}` : `${titre} donné à ${nom(nombre(d.joueurId))}`;
		}
		case 'titre_retire':
			return `${titre} retiré à ${nom(nombre(d.ancienId))}`;
		case 'statut':
			return `Partie passée de « ${statut(d.ancien)} » à « ${statut(d.nouveau)} »`;
		case 'joueur_ajoute':
			return `${nom(nombre(d.joueurId))} a rejoint la partie`;
		case 'joueur_retire':
			return `${nom(nombre(d.joueurId))} a été retiré de la partie`;
		case 'bareme':
			return d.commencee ? 'Barème modifié en cours de partie' : 'Barème modifié';
		case 'feuille_ajoutee':
			return 'Feuille de score ajoutée';
		case 'partie_modifiee':
			return 'Infos de la partie modifiées';
		default:
			return 'Changement';
	}
}
