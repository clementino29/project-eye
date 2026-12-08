// Mise en forme des feuilles de score pour les pages (regroupements, phrases, médailles).
import { formatPoints, formatPts, PODIUM, type CritereBareme, type Medaille, type SectionBareme } from './scores.ts';

/** Critères à la suite qui valent autant de points : « 0,5 pt », « 2 pts »… (dans l'ordre du barème). */
export function groupesParPoints<T extends Pick<CritereBareme, 'pointsQuarts'>>(criteres: T[]) {
	const groupes: { libelle: string; criteres: T[] }[] = [];
	for (const c of criteres) {
		const dernier = groupes.at(-1);
		if (dernier && dernier.criteres[0].pointsQuarts === c.pointsQuarts) dernier.criteres.push(c);
		else groupes.push({ libelle: formatPts(c.pointsQuarts), criteres: [c] });
	}
	return groupes;
}

/** Une section dont tous les critères sont négatifs se lit comme « Malus ». */
export const estSectionMalus = (s: SectionBareme) => s.criteres.length > 0 && s.criteres.every((c) => c.pointsQuarts < 0);

/** Phrase sous le nom d'une section. */
export function descriptionSection(s: SectionBareme) {
	if (s.mode === 'unique') {
		const positifs = s.criteres.map((c) => c.pointsQuarts).filter((q) => q > 0);
		const plage = positifs.length ? ` De ${formatPoints(Math.min(...positifs))} à ${formatPts(Math.max(...positifs))}.` : '';
		return `Un seul pote par titre : le premier qui le réclame l’emporte.${plage}`;
	}
	if (estSectionMalus(s)) return 'Ces points se retirent du total.';
	return 'Tout le monde peut marquer ces points. Chacun remplit sa feuille.';
}

/** « 0,5 pt chacun », « 2 pts si oui », « −2 pts ». */
export const aideCritere = (c: Pick<CritereBareme, 'type' | 'pointsQuarts'>, mode: 'solo' | 'unique') =>
	mode === 'unique' ? formatPts(c.pointsQuarts, { signe: true }) : `${formatPts(c.pointsQuarts, { signe: true })} ${c.type === 'oui_non' ? 'si oui' : 'chacun'}`;

export const NOMS_MEDAILLE: Record<Medaille, string> = { or: 'Or', argent: 'Argent', bronze: 'Bronze' };

/** Variables CSS d'une médaille (pastille de place, total, carte du total). */
export function styleMedaille(m: Medaille | null) {
	if (!m) return '';
	const c = PODIUM[m];
	return `--m-principal:${c.principal};--m-clair:${c.clair};--m-encre:${c.encre};--m-fond1:${c.fond[0]};--m-fond2:${c.fond[1]}`;
}

export const pluriel = (n: number, mot: string, motPluriel = `${mot}s`) => `${n} ${n > 1 ? motPluriel : mot}`;
