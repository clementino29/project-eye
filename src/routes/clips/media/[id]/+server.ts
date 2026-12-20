// Lecture d'un clip ou d'une capture (membres seulement) : le fichier traité, sinon l'original
// pendant le traitement. ?telecharger=1 l'enregistre sous son nom d'origine.
import { error } from '@sveltejs/kit';
import { exigerMembre } from '#lib/server/garde.ts';
import { cheminClip, clipParId } from '#lib/server/clips.ts';
import { pieceJointe, servirFichier } from '#lib/server/servir.ts';

const EXT_MIME: Record<string, string> = { mp4: 'video/mp4', webp: 'image/webp' };

export const GET = ({ params, request, locals, url }) => {
	exigerMembre(locals);
	const c = clipParId(Number(params.id));
	if (!c) error(404, 'Clip introuvable');
	const nom = c.fichier ?? c.original;
	const chemin = cheminClip(nom);
	if (!nom || !chemin) error(404, 'Ce clip n’est plus sur le hub');
	const ext = nom.split('.').pop()!;
	const type = c.fichier ? c.typeMime : (EXT_MIME[ext] ?? c.typeMime);
	const base = c.nomOriginal.replace(/\.[^.]+$/, '') || c.titre;
	return servirFichier(request, chemin, {
		type,
		// Le fichier traité ne change plus ; l'original disparaît après le traitement.
		cache: c.fichier ? 'private, max-age=86400' : 'private, no-store',
		disposition: url.searchParams.has('telecharger') ? pieceJointe(`${base}.${ext}`) : undefined
	});
};
