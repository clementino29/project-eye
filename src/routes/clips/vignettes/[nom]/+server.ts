// Vignettes de la galerie des clips (membres seulement).
import { error } from '@sveltejs/kit';
import { exigerMembre } from '#lib/server/garde.ts';
import { cheminClip } from '#lib/server/clips.ts';
import { servirFichier } from '#lib/server/servir.ts';

export const GET = ({ params, request, locals }) => {
	exigerMembre(locals);
	const chemin = cheminClip(params.nom, 'vignettes');
	if (!chemin || !params.nom.endsWith('.webp')) error(404, 'Vignette introuvable');
	return servirFichier(request, chemin, { type: 'image/webp', cache: 'private, max-age=604800, immutable' });
};
