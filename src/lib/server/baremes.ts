// Barèmes des feuilles de score : lecture, validation, écriture et copie.
// Un barème appartient soit à un template, soit à une partie (copie figée du template).
import { and, asc, count, eq, inArray, notInArray } from 'drizzle-orm';
import { db, schema, type Db } from './db/index.ts';
import { attributionParDefaut, type Attribution, type ModeSection, type SectionBareme, type TypeCritere } from '../scores.ts';
import type { Membre } from './db/schema.ts';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Base = Db | Tx;
export type Cible = { templateId: number } | { partieId: number };

export const MAX_SECTIONS = 20;
export const MAX_CRITERES = 100;
/** ±1000 points, en quarts. */
export const MAX_QUARTS = 4000;

const filtreCible = (c: Cible) =>
	'templateId' in c ? eq(schema.sectionsScore.templateId, c.templateId) : eq(schema.sectionsScore.partieId, c.partieId);

/** Sections et critères d'un barème, dans l'ordre. */
export function lireBareme(cible: Cible, base: Base = db()): SectionBareme[] {
	const sections = base.select().from(schema.sectionsScore).where(filtreCible(cible)).orderBy(asc(schema.sectionsScore.ordre), asc(schema.sectionsScore.id)).all();
	if (!sections.length) return [];
	const criteres = base
		.select()
		.from(schema.criteresScore)
		.where(inArray(schema.criteresScore.sectionId, sections.map((s) => s.id)))
		.orderBy(asc(schema.criteresScore.ordre), asc(schema.criteresScore.id))
		.all();
	return sections.map((s) => ({
		id: s.id,
		nom: s.nom,
		mode: s.mode,
		criteres: criteres
			.filter((c) => c.sectionId === s.id)
			.map((c) => ({ id: c.id, libelle: c.libelle, type: c.type, pointsQuarts: c.pointsQuarts, attribution: c.attribution }))
	}));
}

/** Barème tel que l'éditeur l'envoie : ids des lignes existantes (à garder), ou absents pour les nouvelles. */
export interface SectionSaisie {
	id?: number;
	nom: string;
	mode: ModeSection;
	criteres: { id?: number; libelle: string; type: TypeCritere; pointsQuarts: number; attribution: Attribution | null }[];
}

const idOuRien = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : undefined);

/** Lit et vérifie le barème envoyé (JSON). Les titres sans attribution prennent celle par défaut. */
export function validerBareme(json: string): { sections: SectionSaisie[] } | { erreur: string } {
	let brut: unknown;
	try {
		brut = JSON.parse(json || '[]');
	} catch {
		return { erreur: 'Barème illisible.' };
	}
	if (!Array.isArray(brut)) return { erreur: 'Barème illisible.' };
	if (brut.length > MAX_SECTIONS) return { erreur: `${MAX_SECTIONS} sections au maximum.` };
	const sections: SectionSaisie[] = [];
	for (const [i, s] of brut.entries()) {
		const nom = String(s?.nom ?? '').trim().slice(0, 80);
		if (!nom) return { erreur: `Donne un nom à la section ${i + 1}.` };
		const mode = s?.mode === 'unique' ? 'unique' : s?.mode === 'solo' ? 'solo' : null;
		if (!mode) return { erreur: `Choisis qui marque dans « ${nom} ».` };
		const liste = Array.isArray(s?.criteres) ? s.criteres : [];
		if (liste.length > MAX_CRITERES) return { erreur: `${MAX_CRITERES} critères au maximum par section.` };
		const criteres: SectionSaisie['criteres'] = [];
		for (const [j, c] of liste.entries()) {
			const libelle = String(c?.libelle ?? '').trim().slice(0, 120);
			if (!libelle) return { erreur: `Donne un nom au critère ${j + 1} de « ${nom} ».` };
			const q = c?.pointsQuarts;
			if (!Number.isInteger(q)) return { erreur: `Points invalides pour « ${libelle} » (pas de 0,25).` };
			if (Math.abs(q) > MAX_QUARTS) return { erreur: `Trop de points pour « ${libelle} ».` };
			const type: TypeCritere = mode === 'solo' && c?.type === 'oui_non' ? 'oui_non' : 'compteur';
			const attribution: Attribution | null =
				mode === 'unique' ? (c?.attribution === 'admin' || c?.attribution === 'reclamation' ? c.attribution : attributionParDefaut(q)) : null;
			criteres.push({ id: idOuRien(c?.id), libelle, type, pointsQuarts: q, attribution });
		}
		sections.push({ id: idOuRien(s?.id), nom, mode, criteres });
	}
	return { sections };
}

/**
 * Remplace le barème d'un template ou d'une partie. Les sections et critères qui gardent
 * leur id sont mis à jour (les valeurs et titres d'une partie restent attachés) ; les autres
 * sont créés ; ceux qui ont disparu sont supprimés. Un id qui n'appartient pas à la cible est ignoré.
 */
export function ecrireBareme(tx: Base, cible: Cible, sections: SectionSaisie[]) {
	const existantes = tx.select({ id: schema.sectionsScore.id }).from(schema.sectionsScore).where(filtreCible(cible)).all().map((s) => s.id);
	const criteresExistants = existantes.length
		? tx
				.select({ id: schema.criteresScore.id, sectionId: schema.criteresScore.sectionId })
				.from(schema.criteresScore)
				.where(inArray(schema.criteresScore.sectionId, existantes))
				.all()
		: [];
	const gardees: number[] = [];
	const gardes: number[] = [];
	const ref = 'templateId' in cible ? { templateId: cible.templateId, partieId: null } : { templateId: null, partieId: cible.partieId };
	sections.forEach((s, ordre) => {
		let sectionId = s.id && existantes.includes(s.id) ? s.id : undefined;
		if (sectionId) tx.update(schema.sectionsScore).set({ nom: s.nom, mode: s.mode, ordre }).where(eq(schema.sectionsScore.id, sectionId)).run();
		else sectionId = tx.insert(schema.sectionsScore).values({ ...ref, nom: s.nom, mode: s.mode, ordre }).returning({ id: schema.sectionsScore.id }).get().id;
		gardees.push(sectionId);
		s.criteres.forEach((c, ordreC) => {
			const valeurs = { sectionId: sectionId!, ordre: ordreC, libelle: c.libelle, type: c.type, pointsQuarts: c.pointsQuarts, attribution: c.attribution };
			const existe = c.id && criteresExistants.some((x) => x.id === c.id);
			if (existe) {
				tx.update(schema.criteresScore).set(valeurs).where(eq(schema.criteresScore.id, c.id!)).run();
				gardes.push(c.id!);
			} else gardes.push(tx.insert(schema.criteresScore).values(valeurs).returning({ id: schema.criteresScore.id }).get().id);
		});
	});
	const aSupprimer = criteresExistants.map((c) => c.id).filter((id) => !gardes.includes(id));
	if (aSupprimer.length) tx.delete(schema.criteresScore).where(inArray(schema.criteresScore.id, aSupprimer)).run();
	if (existantes.length)
		tx.delete(schema.sectionsScore)
			.where(and(filtreCible(cible), gardees.length ? notInArray(schema.sectionsScore.id, gardees) : undefined))
			.run();
}

/** Copie un barème (sans ids) : template → partie, template → template (dupliquer). */
export function copierBareme(tx: Base, source: Cible, cible: Cible) {
	const sections = lireBareme(source, tx).map((s) => ({
		nom: s.nom,
		mode: s.mode,
		criteres: s.criteres.map(({ libelle, type, pointsQuarts, attribution }) => ({ libelle, type, pointsQuarts, attribution: attribution ?? null }))
	}));
	ecrireBareme(tx, cible, sections);
}

// --- Templates ---

/** Nombre de parties créées depuis chaque template (un template utilisé ne se supprime pas). */
export function utilisations(base: Base = db()) {
	const n = new Map<number, number>();
	for (const r of base
		.select({ id: schema.parties.templateSourceId, n: count() })
		.from(schema.parties)
		.groupBy(schema.parties.templateSourceId)
		.all())
		if (r.id) n.set(r.id, r.n);
	return n;
}

export const peutSupprimerTemplate = (t: { creeParId: number | null }, moi: Membre | null) =>
	!!moi && (moi.role === 'admin' || t.creeParId === moi.id);

export type ResultatTemplate = { id: number } | { erreur: string; statut: number };

export function enregistrerTemplate(moi: Membre, id: number | null, nom: string, jeu: string, baremeJson: string): ResultatTemplate {
	if (!nom) return { erreur: 'Donne un nom au template.', statut: 400 };
	if (!jeu) return { erreur: 'Indique le jeu.', statut: 400 };
	const lu = validerBareme(baremeJson);
	if ('erreur' in lu) return { erreur: lu.erreur, statut: 400 };
	const base = db();
	if (id && !base.select({ id: schema.templatesScore.id }).from(schema.templatesScore).where(eq(schema.templatesScore.id, id)).get())
		return { erreur: 'Ce template n’existe plus.', statut: 404 };
	return base.transaction((tx) => {
		let templateId = id;
		if (templateId) tx.update(schema.templatesScore).set({ nom, jeu, modifieLe: Date.now() }).where(eq(schema.templatesScore.id, templateId)).run();
		else templateId = tx.insert(schema.templatesScore).values({ nom, jeu, creeParId: moi.id }).returning({ id: schema.templatesScore.id }).get().id;
		ecrireBareme(tx, { templateId }, lu.sections);
		return { id: templateId };
	});
}

export function dupliquerTemplate(moi: Membre, id: number): ResultatTemplate {
	const base = db();
	const t = base.select().from(schema.templatesScore).where(eq(schema.templatesScore.id, id)).get();
	if (!t) return { erreur: 'Ce template n’existe plus.', statut: 404 };
	return base.transaction((tx) => {
		const copie = tx
			.insert(schema.templatesScore)
			.values({ nom: `Copie de ${t.nom}`.slice(0, 120), jeu: t.jeu, creeParId: moi.id })
			.returning({ id: schema.templatesScore.id })
			.get().id;
		copierBareme(tx, { templateId: id }, { templateId: copie });
		return { id: copie };
	});
}

export function supprimerTemplate(moi: Membre, id: number): { ok: true } | { erreur: string; statut: number } {
	const base = db();
	return base.transaction((tx) => {
		const t = tx.select().from(schema.templatesScore).where(eq(schema.templatesScore.id, id)).get();
		if (!t) return { erreur: 'Ce template n’existe plus.', statut: 404 };
		if (!peutSupprimerTemplate(t, moi)) return { erreur: 'Seul son auteur ou un admin peut supprimer ce template.', statut: 403 };
		const n = utilisations(tx).get(id) ?? 0;
		if (n) return { erreur: `Utilisé par ${n} partie${n > 1 ? 's' : ''} : impossible de le supprimer.`, statut: 409 };
		tx.delete(schema.templatesScore).where(eq(schema.templatesScore.id, id)).run();
		return { ok: true as const };
	});
}
