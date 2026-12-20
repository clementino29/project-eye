// Lecture d'un clip par son lien de partage (sans compte).
import { error } from '@sveltejs/kit';
import { clipParId } from './clips.ts';
import { jetonValablePour, lireJeton } from './partage.ts';

/** Le clip d'un lien de partage encore valable ; sinon 410 (expiré, coupé ou clip supprimé). */
export function clipPartage(jeton: string) {
	const j = lireJeton(jeton);
	const c = j ? clipParId(j.id) : undefined;
	if (!j || !c || !jetonValablePour(j, c) || !c.fichier) error(410, 'Ce lien de partage a expiré ou a été coupé.');
	return { clip: c, expire: j.expire };
}
