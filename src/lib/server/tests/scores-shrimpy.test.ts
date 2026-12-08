// Critère d'acceptation : avec le barème Shrimpy créé par la migration, le total d'un joueur
// est celui du tableur (=SUM(E2:E16, E19:E34, K2:K6), soit la somme de toutes les lignes).
import { asc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { ouvrirBase, schema } from '../db/index.ts';
import { calculerScores, classer, formatPts, type SectionBareme, type ValeurFeuille } from '../../scores.ts';

function baremeShrimpy(): SectionBareme[] {
	const base = ouvrirBase(':memory:');
	const t = base.select().from(schema.templatesScore).get()!;
	const sections = base.select().from(schema.sectionsScore).where(eq(schema.sectionsScore.templateId, t.id)).orderBy(asc(schema.sectionsScore.ordre)).all();
	return sections.map((s) => ({
		id: s.id,
		nom: s.nom,
		mode: s.mode,
		criteres: base.select().from(schema.criteresScore).where(eq(schema.criteresScore.sectionId, s.id)).orderBy(asc(schema.criteresScore.ordre)).all()
	}));
}

const bareme = baremeShrimpy();
const critere = (libelle: string) => bareme.flatMap((s) => s.criteres).find((c) => c.libelle === libelle)!.id;
const feuille = (membreId: number, lignes: Record<string, number>): ValeurFeuille[] =>
	Object.entries(lignes).map(([libelle, valeur]) => ({ membreId, critereId: critere(libelle), valeur }));

/** Ce que ferait le tableur : chaque ligne vaut valeur × points (oui = 1), un titre vaut ses points pour son détenteur. */
function totalTableur(membreId: number, valeurs: ValeurFeuille[], titres: { critereId: number; membreId: number }[]) {
	let total = 0;
	for (const s of bareme)
		for (const c of s.criteres) {
			if (s.mode === 'unique') total += titres.some((t) => t.critereId === c.id && t.membreId === membreId) ? c.pointsQuarts / 4 : 0;
			else total += (valeurs.find((v) => v.membreId === membreId && v.critereId === c.id)?.valeur ?? 0) * (c.pointsQuarts / 4);
		}
	return total;
}

describe('barème Shrimpy', () => {
	const valeurs = [
		...feuille(1, {
			'Villes converties à ta religion': 3,
			'Camps barbares dissous': 4,
			'Cités-états dont tu es suzerain': 2,
			'Cités-états annexées': 1,
			'Merveilles construites': 3,
			"Âges d'or": 2,
			"Merveilles naturelles dans l'empire": 1,
			'Coloniser le Nouveau Monde': 1,
			'1re unité aérienne': 1,
			'Âges héroïques': 1,
			'Alliances niveau 1': 3,
			'Alliances niveau 2': 1,
			'Villes malheureuses (min. −2)': 3,
			'Villes capturées (hors cités-états)': 1
		}),
		...feuille(2, { 'Merveilles construites': 1, 'Civilisation aléatoire': 1, 'Ogives nucléaires ou robots produits': 2 }),
		...feuille(4, { 'Villes converties à ta religion': 14 })
	];
	const titres = [
		{ critereId: critere('1re merveille de la partie'), membreId: 1 },
		{ critereId: critere('Le plus de science'), membreId: 1 },
		{ critereId: critere('A produit le plus de CO₂'), membreId: 1 },
		{ critereId: critere('Le moins de villes'), membreId: 2 },
		{ critereId: critere("Le plus d'or"), membreId: 2 }
	];
	const scores = calculerScores(bareme, [1, 2, 3, 4], valeurs, titres);

	it('donne le même total que le tableur pour chaque joueur', () => {
		for (const s of scores) expect(s.total / 4).toBe(totalTableur(s.membreId, valeurs, titres));
	});

	it('détaille Solo, Titres et Malus', () => {
		// Joueur 1 : Solo 21,25 ; Titres 5 + 3 ; Malus −1,5 − 1,5 − 2 (CO₂).
		expect(scores[0]).toMatchObject({ solo: 85, titres: 32, malus: -20, total: 97 });
		expect(formatPts(scores[0].total)).toBe('24,25 pts');
		// Joueur 2 : Solo 1 + 3 ; Titres 5 + 3 ; Malus −2,5 × 2.
		expect(scores[1]).toMatchObject({ solo: 16, titres: 32, malus: -20, total: 28 });
	});

	it('classe avec égalités : 1er, 2e ex æquo, 4e', () => {
		const c = classer(scores);
		expect(c.map((l) => [l.membreId, l.place, l.medaille])).toEqual([
			[1, 1, 'or'],
			[2, 2, 'argent'],
			[4, 2, 'argent'],
			[3, 4, null]
		]);
	});
});
