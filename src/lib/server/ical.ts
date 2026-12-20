// Fichier iCalendar (RFC 5545) pour l'abonnement à l'Agenda depuis Google Agenda,
// Apple Calendrier, Outlook ou le téléphone. Les heures sont celles de Paris (TZID).

export interface EvenementIcal {
	/** Identifiant stable : l'application met à jour l'événement au lieu d'en créer un autre. */
	uid: string;
	/** Jour AAAA-MM-JJ. */
	jour: string;
	/** Heure HH:MM ; sans heure, l'événement prend la journée. */
	heure?: string | null;
	/** Durée en minutes pour un événement à l'heure (3 h par défaut). */
	duree?: number;
	/** Pour un événement sur plusieurs jours : nombre de jours (1 par défaut). */
	jours?: number;
	titre: string;
	description?: string | null;
	lieu?: string | null;
	url?: string | null;
}

/** Fuseau de Paris, décrit pour les applications qui ne le connaissent pas. */
const FUSEAU_PARIS = [
	'BEGIN:VTIMEZONE',
	'TZID:Europe/Paris',
	'BEGIN:DAYLIGHT',
	'TZOFFSETFROM:+0100',
	'TZOFFSETTO:+0200',
	'TZNAME:CEST',
	'DTSTART:19700329T020000',
	'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
	'END:DAYLIGHT',
	'BEGIN:STANDARD',
	'TZOFFSETFROM:+0200',
	'TZOFFSETTO:+0100',
	'TZNAME:CET',
	'DTSTART:19701025T030000',
	'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
	'END:STANDARD',
	'END:VTIMEZONE'
];

/** Échappe un texte (virgules, points-virgules, barres obliques, retours à la ligne). */
export const echapper = (t: string) =>
	t
		.replace(/\\/g, '\\\\')
		.replace(/;/g, '\\;')
		.replace(/,/g, '\\,')
		.replace(/\r?\n/g, '\\n')
		// Aucun caractère de contrôle ne doit passer.
		// eslint-disable-next-line no-control-regex
		.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');

/** Plie une ligne en morceaux de 75 octets au plus, sans couper un caractère. */
export function plier(ligne: string) {
	const morceaux: string[] = [];
	let courant = '';
	let octets = 0;
	for (const c of ligne) {
		const n = Buffer.byteLength(c);
		const max = morceaux.length ? 74 : 75; // la suite commence par une espace
		if (octets + n > max) {
			morceaux.push(courant);
			courant = '';
			octets = 0;
		}
		courant += c;
		octets += n;
	}
	morceaux.push(courant);
	return morceaux.join('\r\n ');
}

const compact = (jour: string) => jour.replace(/-/g, '');
function plusJours(jour: string, n: number) {
	const [a, m, j] = jour.split('-').map(Number);
	const d = new Date(Date.UTC(a, m - 1, j + n));
	return d.toISOString().slice(0, 10);
}
function heureFin(jour: string, heure: string, minutes: number) {
	const [a, m, j] = jour.split('-').map(Number);
	const [h, mi] = heure.split(':').map(Number);
	const d = new Date(Date.UTC(a, m - 1, j, h, mi + minutes));
	return `${d.toISOString().slice(0, 10).replace(/-/g, '')}T${d.toISOString().slice(11, 16).replace(':', '')}00`;
}
const horodatage = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function calendrierIcal(nom: string, evenements: EvenementIcal[], maintenant = Date.now()) {
	const lignes = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//Nohriancons//Agenda//FR',
		'CALSCALE:GREGORIAN',
		'METHOD:PUBLISH',
		`X-WR-CALNAME:${echapper(nom)}`,
		'X-WR-TIMEZONE:Europe/Paris',
		// Rafraîchir toutes les heures (Apple, Outlook ; Google choisit seul son rythme).
		'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
		'X-PUBLISHED-TTL:PT1H',
		...FUSEAU_PARIS
	];
	for (const e of evenements) {
		lignes.push('BEGIN:VEVENT', `UID:${echapper(e.uid)}`, `DTSTAMP:${horodatage(maintenant)}`);
		if (e.heure) {
			lignes.push(
				`DTSTART;TZID=Europe/Paris:${compact(e.jour)}T${e.heure.replace(':', '')}00`,
				`DTEND;TZID=Europe/Paris:${heureFin(e.jour, e.heure, e.duree ?? 180)}`
			);
		} else {
			lignes.push(`DTSTART;VALUE=DATE:${compact(e.jour)}`, `DTEND;VALUE=DATE:${compact(plusJours(e.jour, e.jours ?? 1))}`, 'TRANSP:TRANSPARENT');
		}
		lignes.push(`SUMMARY:${echapper(e.titre)}`);
		if (e.description) lignes.push(`DESCRIPTION:${echapper(e.description)}`);
		if (e.lieu) lignes.push(`LOCATION:${echapper(e.lieu)}`);
		if (e.url) lignes.push(`URL:${e.url}`);
		lignes.push('END:VEVENT');
	}
	lignes.push('END:VCALENDAR');
	return lignes.map(plier).join('\r\n') + '\r\n';
}
