import { fail } from '@sveltejs/kit';
import { exigerMembre } from '#lib/server/garde.ts';
import { entier } from '#lib/server/formulaires.ts';
import { ecrireValeur, reclamerTitre, rendreTitre } from '#lib/server/feuilles.ts';

export const actions = {
	/** Une case de la feuille : compteur (nombre ≥ 0) ou oui/non (0 ou 1). Les droits sont vérifiés ici. */
	valeur: async ({ params, request, locals }) => {
		const moi = exigerMembre(locals);
		const f = await request.formData();
		const joueurId = entier(f, 'joueurId');
		const critereId = entier(f, 'critereId');
		const valeur = entier(f, 'valeur');
		if (!joueurId || !critereId || valeur === null) return fail(400, { erreur: 'Valeur invalide.' });
		const r = ecrireValeur(moi, Number(params.id), joueurId, critereId, valeur);
		if ('erreur' in r) return fail(r.statut, { erreur: r.erreur });
		return { ok: null, valeur: r.valeur };
	},

	/** Réclamer un titre pour soi. 409 « Trop tard, X l'a pris » si quelqu'un a été plus rapide. */
	reclamer: async ({ params, request, locals }) => {
		const moi = exigerMembre(locals);
		const critereId = entier(await request.formData(), 'critereId');
		if (!critereId) return fail(400, { erreur: 'Titre invalide.' });
		const r = reclamerTitre(moi, Number(params.id), critereId);
		if ('erreur' in r) return fail(r.statut, { erreur: r.erreur, detenteur: r.detenteur ?? null });
		return { ok: 'Titre réclamé, il est à toi.' };
	},

	/** Rendre un titre qu'on tient : il redevient libre. */
	rendre: async ({ params, request, locals }) => {
		const moi = exigerMembre(locals);
		const critereId = entier(await request.formData(), 'critereId');
		if (!critereId) return fail(400, { erreur: 'Titre invalide.' });
		const r = rendreTitre(moi, Number(params.id), critereId);
		if ('erreur' in r) return fail(r.statut, { erreur: r.erreur });
		return { ok: 'Titre rendu, il est de nouveau libre.' };
	}
};
