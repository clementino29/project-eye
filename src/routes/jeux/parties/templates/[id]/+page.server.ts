import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db, schema } from '#lib/server/db/index.ts';
import { exigerMembre } from '#lib/server/garde.ts';
import { texte } from '#lib/server/formulaires.ts';
import { enregistrerTemplate, lireBareme, utilisations } from '#lib/server/baremes.ts';

// Éditeur de template (« nouveau » ou un id). Réservé aux membres.
const idDe = (p: string) => (p === 'nouveau' ? null : /^\d+$/.test(p) ? Number(p) : undefined);

export const load = ({ params, locals }) => {
	exigerMembre(locals);
	const id = idDe(params.id);
	if (id === undefined) error(404, 'Template introuvable');
	if (id === null) return { template: null, sections: null, utilisations: 0 };
	const t = db().select().from(schema.templatesScore).where(eq(schema.templatesScore.id, id)).get();
	if (!t) error(404, 'Template introuvable');
	return { template: { id: t.id, nom: t.nom, jeu: t.jeu }, sections: lireBareme({ templateId: id }), utilisations: utilisations().get(id) ?? 0 };
};

export const actions = {
	enregistrer: async ({ params, request, locals }) => {
		const moi = exigerMembre(locals);
		const id = idDe(params.id);
		if (id === undefined) return fail(404, { erreur: 'Template introuvable.' });
		const f = await request.formData();
		const r = enregistrerTemplate(moi, id, texte(f, 'nom', 120), texte(f, 'jeu', 120), String(f.get('bareme') ?? ''));
		if ('erreur' in r) return fail(r.statut, { erreur: r.erreur });
		redirect(303, '/jeux/parties/templates');
	}
};
