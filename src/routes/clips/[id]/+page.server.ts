import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db, schema } from '#lib/server/db/index.ts';
import { exigerMembre } from '#lib/server/garde.ts';
import { clipParId, lireChamps, lireClips, peutGererClip, supprimerClip } from '#lib/server/clips.ts';
import { progression } from '#lib/server/clips-traitement.ts';

// Un clip ou une capture : lecture, infos, et pour son auteur ou un admin, modifier et supprimer.
export const load = ({ params, locals }) => {
	const moi = exigerMembre(locals);
	const tous = lireClips();
	const i = tous.findIndex((c) => c.id === Number(params.id));
	if (i < 0) error(404, 'Clip introuvable');
	const clip = tous[i];
	const brut = clipParId(clip.id)!;
	return {
		clip: { ...clip, progression: progression(clip.id) },
		peutGerer: peutGererClip(brut, moi),
		// Navigation dans la galerie : plus récent / plus ancien.
		precedent: tous[i - 1]?.id ?? null,
		suivant: tous[i + 1]?.id ?? null,
		jeux: [...new Set(tous.map((c) => c.jeu).filter((j): j is string => !!j))].sort((a, b) => a.localeCompare(b, 'fr'))
	};
};

function gerable(params: { id: string }, locals: App.Locals) {
	const moi = exigerMembre(locals);
	const c = clipParId(Number(params.id));
	if (!c) error(404, 'Clip introuvable');
	if (!peutGererClip(c, moi)) error(403, 'Seuls son auteur et les admins peuvent le modifier');
	return c;
}

export const actions = {
	modifier: async ({ params, request, locals }) => {
		const c = gerable(params, locals);
		const f = await request.formData();
		const champs = lireChamps(f.get('titre') as string | null, f.get('jeu') as string | null);
		if ('erreur' in champs) return fail(400, { erreur: champs.erreur });
		db().update(schema.clips).set({ titre: champs.titre, jeu: champs.jeu }).where(eq(schema.clips.id, c.id)).run();
		return { ok: 'Enregistré' };
	},
	supprimer: async ({ params, locals }) => {
		const c = gerable(params, locals);
		supprimerClip(c);
		redirect(303, '/clips');
	}
};
