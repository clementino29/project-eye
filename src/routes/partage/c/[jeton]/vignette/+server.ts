// Vignette d'un clip partagé (aperçu dans Discord).
import { error } from '@sveltejs/kit';
import { cheminClip } from '#lib/server/clips.ts';
import { clipPartage } from '#lib/server/clips-partage.ts';
import { servirFichier } from '#lib/server/servir.ts';

export const GET = ({ params, request }) => {
	const { clip } = clipPartage(params.jeton);
	const chemin = cheminClip(clip.vignette, 'vignettes');
	if (!chemin) error(404, 'Pas de vignette');
	return servirFichier(request, chemin, { type: 'image/webp', cache: 'public, max-age=86400' });
};
