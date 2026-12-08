import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db, schema } from '#lib/server/db/index.ts';
import { lecteur } from '#lib/server/garde.ts';
import { versPublic, versVisiteur } from '#lib/server/membres.ts';
import { classementPartie, peutGererPartie } from '#lib/server/feuilles.ts';

// Une partie et sa feuille : classement, barème, valeurs et titres. Lisible sans connexion.
export const load = ({ params, locals, depends }) => {
	depends('hub:partie');
	const moi = lecteur(locals);
	const id = /^\d+$/.test(params.id) ? Number(params.id) : 0;
	const base = db();
	const p = id ? base.select().from(schema.parties).where(eq(schema.parties.id, id)).get() : undefined;
	if (!p) error(404, 'Partie introuvable');
	const joueurs = base
		.select()
		.from(schema.participations)
		.innerJoin(schema.membres, eq(schema.membres.id, schema.participations.membreId))
		.where(eq(schema.participations.partieId, id))
		.all()
		.map((r) => (moi ? versPublic : versVisiteur)(r.membres))
		.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
	const template = p.templateSourceId
		? base.select({ nom: schema.templatesScore.nom }).from(schema.templatesScore).where(eq(schema.templatesScore.id, p.templateSourceId)).get()?.nom
		: undefined;
	const feuille = p.aFeuille ? classementPartie(id, joueurs.map((j) => j.id), base) : null;
	return {
		partie: { id: p.id, nom: p.nom, jeu: p.jeuNom, statut: p.statut, jaquette: p.jaquette, aFeuille: p.aFeuille, template: template ?? null },
		joueurs,
		feuille,
		peutGerer: peutGererPartie(p, moi)
	};
};
