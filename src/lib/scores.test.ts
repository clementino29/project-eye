import { describe, expect, it } from 'vitest';
import {
	attributionParDefaut,
	calculerScores,
	classer,
	formatPlace,
	formatPoints,
	formatPts,
	gagnants,
	lirePoints,
	pointsCritere,
	type SectionBareme
} from './scores.ts';

// Petit barème : une section solo, une section de titres (dont un malus).
const bareme: SectionBareme[] = [
	{
		id: 1,
		nom: 'Solo',
		mode: 'solo',
		criteres: [
			{ id: 11, libelle: 'Merveilles', type: 'compteur', pointsQuarts: 4 },
			{ id: 12, libelle: 'Alliances niveau 1', type: 'compteur', pointsQuarts: 1 },
			{ id: 13, libelle: '1re unité aérienne', type: 'oui_non', pointsQuarts: 12 },
			{ id: 14, libelle: 'Villes capturées', type: 'compteur', pointsQuarts: -6 }
		]
	},
	{
		id: 2,
		nom: 'Titres',
		mode: 'unique',
		criteres: [
			{ id: 21, libelle: 'Le plus de science', type: 'compteur', pointsQuarts: 12, attribution: 'reclamation' },
			{ id: 22, libelle: 'A produit le plus de CO₂', type: 'compteur', pointsQuarts: -8, attribution: 'admin' }
		]
	}
];

describe('pointsCritere', () => {
	it('compteur : valeur × points, jamais sous 0', () => {
		expect(pointsCritere({ type: 'compteur', pointsQuarts: 2 }, 3)).toBe(6);
		expect(pointsCritere({ type: 'compteur', pointsQuarts: -2 }, 3)).toBe(-6);
		expect(pointsCritere({ type: 'compteur', pointsQuarts: 2 }, -4)).toBe(0);
	});
	it('oui/non : les points si oui, sinon 0', () => {
		expect(pointsCritere({ type: 'oui_non', pointsQuarts: 8 }, 1)).toBe(8);
		expect(pointsCritere({ type: 'oui_non', pointsQuarts: 8 }, 0)).toBe(0);
		// Une valeur de compteur sur un oui/non ne multiplie pas.
		expect(pointsCritere({ type: 'oui_non', pointsQuarts: 8 }, 5)).toBe(8);
	});
});

describe('calculerScores', () => {
	it('sépare Solo, Titres et Malus, et Total = Solo + Titres + Malus', () => {
		const [lea, tom] = calculerScores(
			bareme,
			[1, 2],
			[
				{ membreId: 1, critereId: 11, valeur: 2 }, // +2
				{ membreId: 1, critereId: 12, valeur: 3 }, // +0,75
				{ membreId: 1, critereId: 13, valeur: 1 }, // +3
				{ membreId: 1, critereId: 14, valeur: 1 }, // −1,5
				{ membreId: 2, critereId: 11, valeur: 1 } // +1
			],
			[
				{ critereId: 21, membreId: 1 }, // +3
				{ critereId: 22, membreId: 2 } // −2
			]
		);
		expect(lea).toMatchObject({ solo: 23, titres: 12, malus: -6, total: 29, titresTenus: [21], parSection: { 1: 17, 2: 12 } });
		expect(tom).toMatchObject({ solo: 4, titres: 0, malus: -8, total: -4, titresTenus: [22], parSection: { 1: 4, 2: -8 } });
	});

	it('un titre libre ne compte pour personne, et un joueur sans rien a 0', () => {
		const [x] = calculerScores(bareme, [3], [], []);
		expect(x).toMatchObject({ solo: 0, titres: 0, malus: 0, total: 0, titresTenus: [] });
	});

	it('ignore les valeurs d’un joueur qui ne joue pas', () => {
		const scores = calculerScores(bareme, [1], [{ membreId: 9, critereId: 11, valeur: 5 }], [{ critereId: 21, membreId: 9 }]);
		expect(scores).toHaveLength(1);
		expect(scores[0].total).toBe(0);
	});

	it('une feuille vide (sans section) donne 0 à tout le monde', () => {
		expect(calculerScores([], [1, 2], [], []).map((s) => s.total)).toEqual([0, 0]);
	});
});

describe('classer', () => {
	const lignes = (totaux: number[]) => totaux.map((total, i) => ({ membreId: i + 1, total }));

	it('trie par total et partage les places comme RANK (1, 2, 2, 4)', () => {
		const c = classer(lignes([28, 40, 28, 10]));
		expect(c.map((l) => [l.membreId, l.place, l.exAequo, l.medaille])).toEqual([
			[2, 1, false, 'or'],
			[1, 2, true, 'argent'],
			[3, 2, true, 'argent'],
			[4, 4, false, null]
		]);
	});

	it('deux premiers ex æquo : or, or, puis bronze', () => {
		const c = classer(lignes([5, 5, 3]));
		expect(c.map((l) => [l.place, l.medaille])).toEqual([[1, 'or'], [1, 'or'], [3, 'bronze']]);
		expect(gagnants(c)).toEqual([1, 2]);
	});

	it('gère les totaux négatifs et un seul joueur', () => {
		expect(classer(lignes([-3, -1])).map((l) => l.membreId)).toEqual([2, 1]);
		expect(classer(lignes([0]))[0]).toMatchObject({ place: 1, exAequo: false, medaille: 'or' });
		expect(gagnants(classer([]))).toEqual([]);
	});
});

describe('formats français', () => {
	it('virgule décimale, vrai signe moins, + devant un sous-total positif', () => {
		expect(formatPoints(109)).toBe('27,25');
		expect(formatPoints(-10)).toBe('−2,5');
		expect(formatPoints(0)).toBe('0');
		expect(formatPoints(12, { signe: true })).toBe('+3');
		expect(formatPoints(0, { signe: true })).toBe('0');
		expect(formatPoints(-2, { signe: true })).toBe('−0,5');
		expect(formatPoints(4000)).toBe('1000');
	});
	it('pt ou pts', () => {
		expect(formatPts(4)).toBe('1 pt');
		expect(formatPts(2)).toBe('0,5 pt');
		expect(formatPts(8)).toBe('2 pts');
		expect(formatPts(109)).toBe('27,25 pts');
		expect(formatPts(-10)).toBe('−2,5 pts');
		expect(formatPts(0)).toBe('0 pt');
	});
	it('1er, 2e', () => {
		expect([1, 2, 3, 11].map(formatPlace)).toEqual(['1er', '2e', '3e', '11e']);
	});
	it('lit des points saisis au pas de 0,25', () => {
		expect(lirePoints('0,25')).toBe(1);
		expect(lirePoints('-2.5')).toBe(-10);
		expect(lirePoints('−1,5')).toBe(-6);
		expect(lirePoints('3')).toBe(12);
		expect(lirePoints('0,3')).toBeNull();
		expect(lirePoints('abc')).toBeNull();
		expect(lirePoints('')).toBeNull();
	});
	it('les titres à points négatifs sont donnés par l’admin par défaut', () => {
		expect(attributionParDefaut(-8)).toBe('admin');
		expect(attributionParDefaut(12)).toBe('reclamation');
	});
});
