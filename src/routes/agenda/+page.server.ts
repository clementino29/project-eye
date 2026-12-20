import { exigerMembre } from '#lib/server/garde.ts';
import { abonnementAgenda, couperAbonnementAgenda, creerAbonnementAgenda, evenementsAgenda, vacancesAgenda } from '#lib/server/agenda.ts';
import { cleJour, cleMois, dateDe, estMois, joursDuMois } from '#lib/commune.ts';
import { feriesDeLaSemaine, semaineIso } from '#lib/vacances.ts';

// Agenda commun : le mois en grille (soirées, sessions, vacances, fériés), ce qui arrive,
// et l'adresse d'abonnement iCal du membre. Réservé aux membres, comme les vacances.
export const load = ({ locals, url }) => {
	const moi = exigerMembre(locals);
	const aujourdhui = cleJour(new Date());
	const demande = url.searchParams.get('mois') ?? '';
	const mois = estMois(demande) ? demande : cleMois(dateDe(aujourdhui));

	const jours = joursDuMois(mois);
	const semaines = Array.from({ length: jours.length / 7 }, (_, i) => semaineIso(dateDe(jours[i * 7].cle)));
	const d = dateDe(aujourdhui);
	const dans45 = cleJour(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 45));

	return {
		moiId: moi.id,
		aujourdhui,
		mois,
		semaines,
		evenements: evenementsAgenda(jours[0].cle, jours.at(-1)!.cle),
		vacances: vacancesAgenda(semaines),
		feries: semaines.flatMap(feriesDeLaSemaine).map((f) => ({ jour: f.jour, nom: f.nom })),
		aVenir: evenementsAgenda(aujourdhui, dans45).slice(0, 8),
		abonnement: abonnementAgenda(moi.id)
	};
};

export const actions = {
	/** Crée l'adresse d'abonnement, ou en donne une nouvelle (l'ancienne ne marche plus). */
	abonner: ({ locals }) => {
		const moi = exigerMembre(locals);
		const deja = !!abonnementAgenda(moi.id);
		creerAbonnementAgenda(moi.id);
		return { ok: deja ? 'Nouveau lien créé : l’ancien ne marche plus' : 'Lien d’abonnement créé' };
	},
	desabonner: ({ locals }) => {
		const moi = exigerMembre(locals);
		couperAbonnementAgenda(moi.id);
		return { ok: 'Abonnement coupé : ton agenda ne recevra plus rien' };
	}
};
