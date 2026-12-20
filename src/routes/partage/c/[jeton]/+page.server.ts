import { eq } from 'drizzle-orm';
import { db, schema } from '#lib/server/db/index.ts';
import { clipPartage } from '#lib/server/clips-partage.ts';
import { urlPartage } from '#lib/server/partage.ts';

// Page publique d'un clip partagé (7 jours) : lecteur, titre, et les balises qui donnent
// l'aperçu vidéo dans Discord. Seul le prénom de l'auteur apparaît.
export const load = ({ params }) => {
	const { clip: c, expire } = clipPartage(params.jeton);
	const auteur = c.auteurId ? db().select({ nom: schema.membres.nom }).from(schema.membres).where(eq(schema.membres.id, c.auteurId)).get() : null;
	return {
		clip: {
			type: c.type,
			titre: c.titre,
			jeu: c.jeu,
			auteur: auteur ? auteur.nom.trim().split(/\s+/)[0] : null,
			duree: c.duree,
			largeur: c.largeur,
			hauteur: c.hauteur,
			typeMime: c.typeMime
		},
		expire,
		media: urlPartage(params.jeton, 'media'),
		vignette: c.vignette ? urlPartage(params.jeton, 'vignette') : null,
		page: urlPartage(params.jeton)
	};
};
