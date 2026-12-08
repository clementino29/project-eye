import { error, fail } from '@sveltejs/kit';
import { exigerMembre } from '#lib/server/garde.ts';
import { lireBareme } from '#lib/server/baremes.ts';
import { gerer, modifierBareme, partieCommencee } from '#lib/server/gestion-partie.ts';

// Barème d'une partie (feuille vide ou copie d'un template). Créateur et admins ;
// une partie déjà commencée : admins seulement, avec confirmation.
export const load = ({ params, locals }) => {
	const moi = exigerMembre(locals);
	const id = Number(params.id);
	const g = gerer(moi, id);
	if ('erreur' in g) error(g.statut, g.erreur);
	if (!g.partie.aFeuille) error(404, 'Cette partie n’a pas de feuille de score');
	const commencee = partieCommencee(id);
	return { sections: lireBareme({ partieId: id }), commencee, verrouille: commencee && moi.role !== 'admin' };
};

export const actions = {
	enregistrer: async ({ params, request, locals }) => {
		const moi = exigerMembre(locals);
		const f = await request.formData();
		const r = modifierBareme(moi, Number(params.id), String(f.get('bareme') ?? ''), f.get('confirme') === '1');
		if ('erreur' in r) return fail(r.statut, { erreur: r.erreur, aConfirmer: r.aConfirmer ?? false });
		return { ok: r.ok };
	}
};
