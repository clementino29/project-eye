// Flux iCal de l'Agenda : /agenda/ical/<jeton>.ics, lu par Google Agenda, Apple Calendrier,
// Outlook… sans session. Le jeton signé (page Agenda) suffit ; un jeton coupé renvoie 404.
import { error } from '@sveltejs/kit';
import { fluxAgenda, membreParJetonAgenda } from '#lib/server/agenda.ts';

export const GET = ({ params }) => {
	const jeton = params.fichier.replace(/\.ics$/, '');
	if (jeton === params.fichier || !membreParJetonAgenda(jeton)) error(404, 'Abonnement introuvable : crée un nouveau lien sur la page Agenda du hub.');
	return new Response(fluxAgenda(), {
		headers: {
			'Content-Type': 'text/calendar; charset=utf-8',
			'Content-Disposition': 'inline; filename="nohriancons.ics"',
			'Cache-Control': 'private, no-store',
			'X-Robots-Tag': 'noindex'
		}
	});
};
