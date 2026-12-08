// Jaquette envoyée sur le hub. Visible sans connexion seulement si une partie l'utilise.
import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db, schema } from '#lib/server/db/index.ts';
import { lireStocke, typeImage } from '#lib/server/stockage.ts';
import { PREFIXE_JAQUETTE } from '#lib/server/jaquettes.ts';

export const GET = ({ params, locals }) => {
	const type = typeImage(params.nom);
	const stocke = type ? lireStocke(params.nom, 'images') : undefined;
	if (!type || !stocke) error(404, 'Image introuvable');
	if (!locals.membre) {
		const utilisee = db().select({ id: schema.parties.id }).from(schema.parties).where(eq(schema.parties.jaquette, PREFIXE_JAQUETTE + params.nom)).get();
		if (!utilisee) error(404, 'Image introuvable');
	}
	return new Response(stocke.flux(), {
		headers: { 'Content-Type': type, 'Content-Length': String(stocke.taille), 'Cache-Control': 'public, max-age=31536000, immutable' }
	});
};
