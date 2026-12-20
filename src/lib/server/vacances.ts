// Semaines de vacances : lecture et écriture (chacun ne touche qu'à sa ligne).
import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from './db/index.ts';
import type { EtatVacances } from '../vacances.ts';

/** États des semaines demandées : membre → semaine → état. */
export function lireVacances(semaines: string[]) {
	const parMembre = new Map<number, Record<string, EtatVacances>>();
	if (!semaines.length) return parMembre;
	const lignes = db()
		.select({ membreId: schema.vacances.membreId, semaine: schema.vacances.semaine, etat: schema.vacances.etat })
		.from(schema.vacances)
		.where(inArray(schema.vacances.semaine, semaines))
		.all();
	for (const l of lignes) {
		const m = parMembre.get(l.membreId) ?? {};
		m[l.semaine] = l.etat;
		parMembre.set(l.membreId, m);
	}
	return parMembre;
}

/** Règle des semaines d'un membre : un état, ou null pour effacer. */
export function ecrireVacances(membreId: number, semaines: string[], etat: EtatVacances | null, maintenant = Date.now()) {
	if (!semaines.length) return;
	const t = schema.vacances;
	db().transaction((tx) => {
		if (etat === null) {
			tx.delete(t).where(and(eq(t.membreId, membreId), inArray(t.semaine, semaines))).run();
			return;
		}
		for (const semaine of semaines) {
			tx.insert(t)
				.values({ membreId, semaine, etat, modifieLe: maintenant })
				.onConflictDoUpdate({ target: [t.membreId, t.semaine], set: { etat, modifieLe: maintenant } })
				.run();
		}
	});
}
