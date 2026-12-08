// Envoi d'une jaquette de partie (membres). Renvoie l'adresse à mettre dans le champ Jaquette.
import { error, json } from '@sveltejs/kit';
import { exigerMembre } from '#lib/server/garde.ts';
import { enregistrerImage, ErreurTaille } from '#lib/server/stockage.ts';
import { PREFIXE_JAQUETTE } from '#lib/server/jaquettes.ts';

export const POST = async ({ request, locals }) => {
	exigerMembre(locals);
	const f = (await request.formData()).get('image');
	if (!(f instanceof File) || !f.size) error(400, 'Choisis une image.');
	try {
		return json({ url: PREFIXE_JAQUETTE + (await enregistrerImage(f)) });
	} catch (e) {
		if (e instanceof ErreurTaille || e instanceof TypeError) error(400, e.message);
		throw e;
	}
};
