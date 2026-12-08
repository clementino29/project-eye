// Feuilles de score : calcul des totaux, classement et formats français.
// Fonctions pures, partagées par le serveur (source de vérité) et les pages.
// Tous les points sont en quarts de point (0,25 pt = 1) : les sommes tombent juste.

export type ModeSection = 'solo' | 'unique';
export type TypeCritere = 'compteur' | 'oui_non';
export type Attribution = 'reclamation' | 'admin';

export interface CritereBareme {
	id: number;
	libelle: string;
	/** Ignoré pour un titre (section « unique »). */
	type: TypeCritere;
	pointsQuarts: number;
	/** Titres seulement. */
	attribution?: Attribution | null;
}

export interface SectionBareme {
	id: number;
	nom: string;
	mode: ModeSection;
	criteres: CritereBareme[];
}

/** Ce qu'un joueur a marqué : nombre pour un compteur, 0 ou 1 pour un oui/non. */
export interface ValeurFeuille {
	membreId: number;
	critereId: number;
	valeur: number;
}

export interface DetenteurTitre {
	critereId: number;
	membreId: number;
}

export interface ScoreJoueur {
	membreId: number;
	/** Critères solo à points positifs. */
	solo: number;
	/** Titres à points positifs tenus. */
	titres: number;
	/** Critères à points négatifs (solo et titres). Négatif ou nul. */
	malus: number;
	total: number;
	/** Sous-total de chaque section (par id de section). */
	parSection: Record<number, number>;
	/** Titres tenus (ids de critères), malus compris. */
	titresTenus: number[];
}

/** Points rapportés par un critère solo pour une valeur donnée (compteur jamais sous 0). */
export function pointsCritere(c: Pick<CritereBareme, 'type' | 'pointsQuarts'>, valeur: number) {
	if (c.type === 'oui_non') return valeur > 0 ? c.pointsQuarts : 0;
	return Math.max(0, Math.trunc(valeur)) * c.pointsQuarts;
}

/** Scores de chaque joueur, dans l'ordre de `joueurs`. Reproduit le tableur : Total = Solo + Titres + Malus. */
export function calculerScores(
	sections: SectionBareme[],
	joueurs: number[],
	valeurs: ValeurFeuille[],
	detenteurs: DetenteurTitre[]
): ScoreJoueur[] {
	const valeurDe = new Map<string, number>();
	for (const v of valeurs) valeurDe.set(`${v.membreId}:${v.critereId}`, v.valeur);
	const detenteurDe = new Map<number, number>();
	for (const d of detenteurs) detenteurDe.set(d.critereId, d.membreId);

	return joueurs.map((membreId) => {
		const s: ScoreJoueur = { membreId, solo: 0, titres: 0, malus: 0, total: 0, parSection: {}, titresTenus: [] };
		for (const section of sections) {
			let sousTotal = 0;
			for (const c of section.criteres) {
				let p = 0;
				if (section.mode === 'unique') {
					if (detenteurDe.get(c.id) !== membreId) continue;
					s.titresTenus.push(c.id);
					p = c.pointsQuarts;
					if (p > 0) s.titres += p;
				} else {
					p = pointsCritere(c, valeurDe.get(`${membreId}:${c.id}`) ?? 0);
					if (p > 0) s.solo += p;
				}
				if (p < 0) s.malus += p;
				sousTotal += p;
			}
			s.parSection[section.id] = sousTotal;
		}
		s.total = s.solo + s.titres + s.malus;
		return s;
	});
}

export type Medaille = 'or' | 'argent' | 'bronze';

export interface Place {
	/** Comme RANK d'Excel : 1, 2, 2, 4… */
	place: number;
	exAequo: boolean;
	medaille: Medaille | null;
}

const MEDAILLES: Medaille[] = ['or', 'argent', 'bronze'];

/** Trie par total décroissant ; les égalités partagent la place (et la médaille). L'ordre d'entrée départage l'affichage. */
export function classer<T extends { total: number }>(scores: T[]): (T & Place)[] {
	const tries = scores.map((s, i) => ({ s, i })).sort((a, b) => b.s.total - a.s.total || a.i - b.i);
	return tries.map(({ s }) => {
		const place = 1 + tries.filter((x) => x.s.total > s.total).length;
		const exAequo = tries.filter((x) => x.s.total === s.total).length > 1;
		return { ...s, place, exAequo, medaille: MEDAILLES[place - 1] ?? null };
	});
}

/** Gagnants : tous les joueurs à la première place (vide sans joueur). */
export const gagnants = <T extends { membreId: number; place: number }>(classement: T[]) =>
	classement.filter((l) => l.place === 1).map((l) => l.membreId);

// --- Formats français ---

const MOINS = '−';

/** Quarts → points affichés : « 27,25 », « −2,5 », « 0 ». `signe` ajoute « + » devant un positif. */
export function formatPoints(quarts: number, { signe = false } = {}) {
	const absolu = Math.abs(quarts) / 4;
	const texte = absolu.toLocaleString('fr-FR', { maximumFractionDigits: 2, useGrouping: false });
	if (quarts < 0) return `${MOINS}${texte}`;
	return signe && quarts > 0 ? `+${texte}` : texte;
}

/** « 1 pt », « 0,5 pt », « 2 pts », « −2,5 pts » (singulier sous 2, comme en français). */
export function formatPts(quarts: number, options: { signe?: boolean } = {}) {
	return `${formatPoints(quarts, options)} ${Math.abs(quarts) >= 8 ? 'pts' : 'pt'}`;
}

/** « 1er », « 2e », « 3e »… */
export const formatPlace = (place: number) => (place === 1 ? '1er' : `${place}e`);

/** Points saisis (« 0,25 », « -2.5 », « −1 ») → quarts, ou null si ce n'est pas un multiple de 0,25. */
export function lirePoints(texte: string): number | null {
	const t = texte.trim().replace(MOINS, '-').replace(',', '.');
	if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
	const quarts = Number(t) * 4;
	return Number.isInteger(quarts) ? quarts : null;
}

/** Couleurs du podium (classement et carte du total sur la feuille). */
export const PODIUM = {
	or: { principal: '#f2c94c', clair: '#fbe7a1', encre: '#2b2006', fond: ['#3b2f0f', '#171206'] },
	argent: { principal: '#c9d3da', clair: '#f1f5f8', encre: '#1b2228', fond: ['#2c3640', '#12171b'] },
	bronze: { principal: '#c98a55', clair: '#ecbd92', encre: '#2a1608', fond: ['#3a2414', '#170e07'] }
} as const satisfies Record<Medaille, { principal: string; clair: string; encre: string; fond: readonly [string, string] }>;

/** Attribution par défaut d'un titre : l'admin donne les malus, les autres se réclament. */
export const attributionParDefaut = (pointsQuarts: number): Attribution => (pointsQuarts < 0 ? 'admin' : 'reclamation');
