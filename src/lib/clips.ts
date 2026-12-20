// Clips & captures : libellés et formats partagés entre serveur et pages.

export type TypeClip = 'video' | 'image';
export type EtatClip = 'attente' | 'traitement' | 'pret' | 'erreur';

/** « 1:05 », « 12:30 », « 1:02:03 ». */
export function dureeLisible(secondes: number | null | undefined) {
	if (secondes === null || secondes === undefined || !Number.isFinite(secondes)) return '';
	const s = Math.max(0, Math.round(secondes));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const r = String(s % 60).padStart(2, '0');
	return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** Ce que voit un membre pendant le traitement. */
export function libelleEtat(type: TypeClip, etat: EtatClip, progression: number | null = null) {
	if (etat === 'attente') return 'En attente de traitement';
	if (etat === 'traitement') {
		if (type === 'image') return 'Conversion en cours';
		return progression !== null ? `Compression : ${Math.round(progression * 100)} %` : 'Compression en cours';
	}
	if (etat === 'erreur') return 'Le traitement a échoué';
	return '';
}

export const TITRE_MAX = 120;
export const JEU_MAX = 80;
