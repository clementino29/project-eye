// Feuilles de score des parties : création (depuis un template, vide ou sans feuille), état et classement.
import { eq } from 'drizzle-orm';
import { db, schema, type Db } from './db/index.ts';
import { copierBareme, lireBareme } from './baremes.ts';
import { calculerScores, classer, gagnants, type SectionBareme } from '../scores.ts';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Base = Db | Tx;

export const MODES_FEUILLE = ['template', 'vide', 'aucune'] as const;
export type ModeFeuille = (typeof MODES_FEUILLE)[number];

/**
 * Donne une feuille à une partie qui n'en a pas : copie figée d'un template, ou feuille vide
 * (barème à remplir plus tard). Renvoie une erreur si le template n'existe pas.
 */
export function creerFeuille(tx: Base, partieId: number, mode: ModeFeuille, templateId: number | null): { erreur: string } | null {
	if (mode === 'aucune') return null;
	if (mode === 'template') {
		const t = templateId ? tx.select({ id: schema.templatesScore.id }).from(schema.templatesScore).where(eq(schema.templatesScore.id, templateId)).get() : undefined;
		if (!t) return { erreur: 'Choisis un template de score.' };
		copierBareme(tx, { templateId: t.id }, { partieId });
	}
	tx.update(schema.parties)
		.set({ aFeuille: true, templateSourceId: mode === 'template' ? templateId : null })
		.where(eq(schema.parties.id, partieId))
		.run();
	return null;
}

/** Barème, valeurs et titres d'une partie. */
export function etatFeuille(partieId: number, base: Base = db()) {
	return {
		sections: lireBareme({ partieId }, base),
		valeurs: base
			.select({ membreId: schema.valeursFeuille.membreId, critereId: schema.valeursFeuille.critereId, valeur: schema.valeursFeuille.valeur })
			.from(schema.valeursFeuille)
			.where(eq(schema.valeursFeuille.partieId, partieId))
			.all(),
		detenteurs: base
			.select({ critereId: schema.detenteursTitre.critereId, membreId: schema.detenteursTitre.membreId })
			.from(schema.detenteursTitre)
			.where(eq(schema.detenteursTitre.partieId, partieId))
			.all()
	};
}

/** Classement d'une partie (source de vérité : calculé ici, côté serveur). */
export function classementPartie(partieId: number, joueurs: number[], base: Base = db()) {
	const e = etatFeuille(partieId, base);
	return { ...e, classement: classer(calculerScores(e.sections, joueurs, e.valeurs, e.detenteurs)) };
}

/** Joueurs à la première place : les vainqueurs d'une partie à feuille qui se termine. */
export function gagnantsFeuille(partieId: number, joueurs: number[], base: Base = db()) {
	return gagnants(classementPartie(partieId, joueurs, base).classement);
}

const compterCriteres = (s: SectionBareme[]) => s.reduce((n, x) => n + x.criteres.length, 0);

/** Résumé pour la carte d'une partie : template d'origine, meneurs (ou gagnants) et leur total. */
export function resumeFeuille(partieId: number, joueurs: number[], nomTemplate: string | null, base: Base = db()) {
	const { classement, sections, valeurs, detenteurs } = classementPartie(partieId, joueurs, base);
	const commence = valeurs.some((v) => v.valeur > 0) || detenteurs.length > 0;
	const premiers = classement.filter((l) => l.place === 1);
	return {
		template: nomTemplate,
		criteres: compterCriteres(sections),
		commence,
		meneurs: commence ? premiers.map((l) => l.membreId) : [],
		total: commence && premiers.length ? premiers[0].total : 0
	};
}
