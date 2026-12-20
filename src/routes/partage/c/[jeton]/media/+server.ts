// Fichier d'un clip partagé (lecture partielle pour le lecteur vidéo et l'aperçu Discord).
import { cheminClip } from '#lib/server/clips.ts';
import { clipPartage } from '#lib/server/clips-partage.ts';
import { servirFichier } from '#lib/server/servir.ts';

export const GET = ({ params, request }) => {
	const { clip } = clipPartage(params.jeton);
	return servirFichier(request, cheminClip(clip.fichier)!, { type: clip.typeMime, cache: 'private, max-age=3600' });
};
