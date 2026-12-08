import { describe, expect, it } from 'vitest';
import { aideCritere, descriptionSection, groupesParPoints } from './feuille-vue.ts';

describe('mise en forme des feuilles', () => {
	it('regroupe les critères qui se suivent et valent autant', () => {
		const g = groupesParPoints([{ pointsQuarts: 2 }, { pointsQuarts: 2 }, { pointsQuarts: 4 }, { pointsQuarts: 1 }, { pointsQuarts: 2 }]);
		expect(g.map((x) => [x.libelle, x.criteres.length])).toEqual([
			['0,5 pt', 2],
			['1 pt', 1],
			['0,25 pt', 1],
			['0,5 pt', 1]
		]);
	});
	it('décrit chaque sorte de section', () => {
		const c = (pointsQuarts: number) => ({ id: 1, libelle: 'x', type: 'compteur' as const, pointsQuarts });
		expect(descriptionSection({ id: 1, nom: 'Titres', mode: 'unique', criteres: [c(4), c(20), c(-8)] })).toContain('De 1 à 5 pts');
		expect(descriptionSection({ id: 2, nom: 'Malus', mode: 'solo', criteres: [c(-2), c(-6)] })).toBe('Ces points se retirent du total.');
		expect(descriptionSection({ id: 3, nom: 'Solo', mode: 'solo', criteres: [c(2)] })).toContain('Chacun remplit sa feuille');
	});
	it('aide sous chaque critère', () => {
		expect(aideCritere({ type: 'compteur', pointsQuarts: 2 }, 'solo')).toBe('+0,5 pt chacun');
		expect(aideCritere({ type: 'oui_non', pointsQuarts: 8 }, 'solo')).toBe('+2 pts si oui');
		expect(aideCritere({ type: 'compteur', pointsQuarts: -8 }, 'unique')).toBe('−2 pts');
	});
});
