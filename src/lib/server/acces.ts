// Mode lecture seule : ce qu'un visiteur non connecté peut ouvrir.
// Les pages ouvertes masquent aussi leurs boutons, et chaque action exige un membre côté serveur.

/** Pages ouvertes aux visiteurs non connectés, en lecture seule (GET seulement). */
const LECTURE_SEULE = [
	/^\/$/,
	/^\/sante$/,
	/^\/status$/,
	/^\/jeux(\/(liste|parties|quoi-faire))?\/?$/,
	// Templates de score : la liste seulement (l'éditeur est réservé aux membres).
	/^\/jeux\/parties\/templates\/?$/,
	// Une partie : classement et feuilles de score (la page Admin reste fermée).
	/^\/jeux\/parties\/\d+(\/feuilles)?\/?$/,
	// Jaquettes envoyées sur le hub (la route vérifie qu'une partie les utilise).
	/^\/jeux\/parties\/jaquettes\/[0-9a-f-]{36}\.(png|jpg|webp|gif)$/,
	// Watch list commune, son calendrier et ses fiches (Ma watchlist et Les potes restent fermés).
	/^\/films(\/(calendrier|commune\/\d+))?\/?$/,
	/^\/membres\/\d+\/photo$/,
	// Clip partagé par un lien signé de 7 jours (la route vérifie la signature et l'expiration).
	/^\/partage\/c\/[\w.-]{1,80}(\/(media|vignette))?$/,
	// Abonnement iCal à l'Agenda : l'application d'agenda n'a pas de session (la route vérifie la signature).
	/^\/agenda\/ical\/[\w.-]{1,80}\.ics$/
];
/** La connexion est la seule page où un visiteur peut aussi envoyer un formulaire. */
const CONNEXION = /^\/connexion(\/|$)/;

/** Un visiteur peut-il ouvrir cette adresse ? (Le Panel, le Compte, etc. restent fermés.) */
export function ouvertAuxVisiteurs(methode: string, chemin: string) {
	if (CONNEXION.test(chemin)) return true;
	const lecture = methode === 'GET' || methode === 'HEAD';
	return lecture && LECTURE_SEULE.some((r) => r.test(chemin));
}
