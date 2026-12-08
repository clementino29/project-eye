import { fail } from '@sveltejs/kit';
import { asc } from 'drizzle-orm';
import { db, schema } from '#lib/server/db/index.ts';
import { exigerMembre, lecteur } from '#lib/server/garde.ts';
import { entier } from '#lib/server/formulaires.ts';
import { dupliquerTemplate, lireBareme, peutSupprimerTemplate, supprimerTemplate, utilisations } from '#lib/server/baremes.ts';

// Liste des templates de score. Lisible sans connexion ; les actions demandent un membre.
export const load = ({ locals }) => {
	const moi = lecteur(locals);
	const n = utilisations();
	const templates = db()
		.select()
		.from(schema.templatesScore)
		.orderBy(asc(schema.templatesScore.jeu), asc(schema.templatesScore.nom))
		.all()
		.map((t) => {
			const sections = lireBareme({ templateId: t.id });
			return {
				id: t.id,
				nom: t.nom,
				jeu: t.jeu,
				sections: sections.map((s) => ({ nom: s.nom, mode: s.mode, n: s.criteres.length })),
				criteres: sections.reduce((a, s) => a + s.criteres.length, 0),
				utilisations: n.get(t.id) ?? 0,
				peutSupprimer: peutSupprimerTemplate(t, moi)
			};
		});
	return { templates };
};

export const actions = {
	dupliquer: async ({ request, locals }) => {
		const moi = exigerMembre(locals);
		const id = entier(await request.formData(), 'id');
		if (!id) return fail(400, { erreur: 'Template inconnu.' });
		const r = dupliquerTemplate(moi, id);
		if ('erreur' in r) return fail(r.statut, { erreur: r.erreur });
		return { ok: 'Template dupliqué', id: r.id };
	},
	supprimer: async ({ request, locals }) => {
		const moi = exigerMembre(locals);
		const id = entier(await request.formData(), 'id');
		if (!id) return fail(400, { erreur: 'Template inconnu.' });
		const r = supprimerTemplate(moi, id);
		if ('erreur' in r) return fail(r.statut, { erreur: r.erreur });
		return { ok: 'Template supprimé' };
	}
};
