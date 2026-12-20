// Envoi d'un fichier du disque, avec les requêtes partielles (Range) dont les lecteurs vidéo
// ont besoin pour avancer dans un clip sans tout télécharger.
import fs from 'node:fs';
import { Readable } from 'node:stream';

export function servirFichier(
	request: Request,
	chemin: string,
	{ type, cache = 'private, max-age=3600', disposition }: { type: string; cache?: string; disposition?: string }
) {
	let taille: number;
	try {
		taille = fs.statSync(chemin).size;
	} catch {
		return new Response('Fichier introuvable', { status: 404 });
	}
	const entetes: Record<string, string> = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': cache };
	if (disposition) entetes['Content-Disposition'] = disposition;
	const flux = (debut: number, fin: number) => Readable.toWeb(fs.createReadStream(chemin, { start: debut, end: fin })) as ReadableStream<Uint8Array>;

	const plage = request.headers.get('range');
	const m = plage ? /^bytes=(\d*)-(\d*)$/.exec(plage.trim()) : null;
	if (plage && m && (m[1] || m[2])) {
		let debut: number;
		let fin: number;
		if (m[1]) {
			debut = Number(m[1]);
			fin = m[2] ? Math.min(Number(m[2]), taille - 1) : taille - 1;
		} else {
			// « bytes=-500 » : les 500 derniers octets.
			debut = Math.max(0, taille - Number(m[2]));
			fin = taille - 1;
		}
		if (debut > fin || debut >= taille) {
			return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${taille}` } });
		}
		return new Response(request.method === 'HEAD' ? null : flux(debut, fin), {
			status: 206,
			headers: { ...entetes, 'Content-Range': `bytes ${debut}-${fin}/${taille}`, 'Content-Length': String(fin - debut + 1) }
		});
	}
	if (!taille) return new Response(null, { headers: { ...entetes, 'Content-Length': '0' } });
	return new Response(request.method === 'HEAD' ? null : flux(0, taille - 1), { headers: { ...entetes, 'Content-Length': String(taille) } });
}

/** Nom de fichier pour l'en-tête Content-Disposition (ASCII de secours + UTF-8). */
export const pieceJointe = (nom: string) => {
	const ascii = nom.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '_') || 'fichier';
	return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nom)}`;
};
