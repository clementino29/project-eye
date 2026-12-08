import { error, fail, redirect } from '@sveltejs/kit';
import { exigerMembre } from '#lib/server/garde.ts';
import { entier, parmi, texte } from '#lib/server/formulaires.ts';
import { tousLesMembres } from '#lib/server/membres.ts';
import { ORDRE_PARTIE } from '#lib/libelles.ts';
import { ajouterJoueur, changerStatut, donnerTitre, gerer, lireHistorique, partieCommencee, retirerJoueur, supprimerPartie } from '#lib/server/gestion-partie.ts';

// Page Admin d'une partie : son créateur et les admins. Les droits sont revérifiés dans chaque action.
export const load = async ({ params, locals, parent }) => {
	const moi = exigerMembre(locals);
	const id = Number(params.id);
	const g = gerer(moi, id);
	if ('erreur' in g) error(g.statut, g.erreur);
	await parent();
	return {
		historique: lireHistorique(id),
		// Tous les membres : noms de l'historique (y compris d'anciens joueurs) et « Ajouter un pote ».
		membres: tousLesMembres(),
		commencee: partieCommencee(id)
	};
};

const reponse = (r: { erreur: string; statut: number } | { ok: string | null }) => ('erreur' in r ? fail(r.statut, { erreur: r.erreur }) : { ok: r.ok });

export const actions = {
	/** Donner, transférer (membreId) ou retirer (membreId vide) un titre. */
	titre: async ({ params, request, locals }) => {
		const moi = exigerMembre(locals);
		const f = await request.formData();
		const critereId = entier(f, 'critereId');
		if (!critereId) return fail(400, { erreur: 'Titre invalide.' });
		return reponse(donnerTitre(moi, Number(params.id), critereId, entier(f, 'membreId')));
	},

	statut: async ({ params, request, locals }) => {
		const moi = exigerMembre(locals);
		const statut = parmi(texte(await request.formData(), 'statut'), ORDRE_PARTIE);
		if (!statut) return fail(400, { erreur: 'Statut inconnu.' });
		return reponse(changerStatut(moi, Number(params.id), statut));
	},

	ajouterJoueur: async ({ params, request, locals }) => {
		const moi = exigerMembre(locals);
		const membreId = entier(await request.formData(), 'membreId');
		if (!membreId) return fail(400, { erreur: 'Choisis un pote.' });
		return reponse(ajouterJoueur(moi, Number(params.id), membreId));
	},

	retirerJoueur: async ({ params, request, locals }) => {
		const moi = exigerMembre(locals);
		const membreId = entier(await request.formData(), 'membreId');
		if (!membreId) return fail(400, { erreur: 'Joueur invalide.' });
		return reponse(retirerJoueur(moi, Number(params.id), membreId));
	},

	supprimer: async ({ params, locals }) => {
		const moi = exigerMembre(locals);
		const r = supprimerPartie(moi, Number(params.id));
		if ('erreur' in r) return fail(r.statut, { erreur: r.erreur });
		redirect(303, '/jeux/parties');
	}
};
