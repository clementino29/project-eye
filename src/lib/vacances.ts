// Page Vacances : semaines ISO, jours fériés français et meilleures semaines (partagé entre serveur et page).
import { cleJour, dateDe } from './commune.ts';

export type EtatVacances = 'oui' | 'peut_etre';
export const ETATS: EtatVacances[] = ['oui', 'peut_etre'];
export const LIBELLES_ETAT: Record<EtatVacances, string> = { oui: 'En vacances', peut_etre: 'Peut-être' };

/** Nombre de semaines montrées : les 12 mois à venir, semaine en cours comprise. */
export const MOIS_AFFICHES = 12;

const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const deux = (n: number) => String(n).padStart(2, '0');

const plusJours = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Lundi de la semaine d'une date (à minuit, heure locale). */
const lundiDeLaDate = (d: Date) => plusJours(d, -((d.getDay() + 6) % 7));

/** Semaine ISO d'une date : « 2027-W15 ». L'année ISO est celle du jeudi de la semaine. */
export function semaineIso(d: Date) {
	const jeudi = plusJours(lundiDeLaDate(d), 3);
	const an = jeudi.getFullYear();
	const premierJeudi = plusJours(lundiDeLaDate(new Date(an, 0, 4)), 3);
	const n = Math.round((jeudi.getTime() - premierJeudi.getTime()) / (7 * 864e5)) + 1;
	return `${an}-W${deux(n)}`;
}

/** Lundi d'une semaine ISO (null si elle n'existe pas, ex. une semaine 53 d'une année qui n'en a que 52). */
export function lundiDe(semaine: string): Date | null {
	const m = /^(\d{4})-W(\d{2})$/.exec(semaine);
	if (!m) return null;
	const an = Number(m[1]);
	const n = Number(m[2]);
	if (n < 1 || n > 53) return null;
	const lundi = plusJours(lundiDeLaDate(new Date(an, 0, 4)), (n - 1) * 7);
	return semaineIso(lundi) === semaine ? lundi : null;
}

export const estSemaine = (v: string) => lundiDe(v) !== null;

/** Semaines affichées : de la semaine en cours jusqu'à la même date dans 12 mois. */
export function semainesAVenir(aujourdhui: Date, mois = MOIS_AFFICHES) {
	const fin = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth() + mois, aujourdhui.getDate());
	const semaines: string[] = [];
	for (let l = lundiDeLaDate(aujourdhui); l <= fin; l = plusJours(l, 7)) semaines.push(semaineIso(l));
	return semaines;
}

/**
 * Semaines couvertes par une plage de dates (AAAA-MM-JJ, bornes comprises). Une semaine compte
 * si la plage prend au moins un jour de semaine (lundi à vendredi) : partir le samedi 10 ne coche
 * pas la semaine du 5. Une plage faite seulement d'un week-end coche ce week-end.
 */
export function semainesDePlage(du: string, au: string) {
	const debut = dateDe(du);
	const fin = dateDe(au);
	if (fin < debut) return [];
	const avecSemaine = new Set<string>();
	const toutes = new Set<string>();
	for (let d = debut; d <= fin; d = plusJours(d, 1)) {
		const s = semaineIso(d);
		toutes.add(s);
		if (d.getDay() >= 1 && d.getDay() <= 5) avecSemaine.add(s);
	}
	return [...(avecSemaine.size ? avecSemaine : toutes)];
}

/** « 12 – 18 avr. », ou « 29 mars – 4 avr. », ou « 28 déc. 2026 – 3 janv. 2027 » à cheval sur deux années. */
export function libelleSemaine(semaine: string) {
	const l = lundiDe(semaine);
	if (!l) return semaine;
	const d = plusJours(l, 6);
	if (l.getFullYear() !== d.getFullYear())
		return `${l.getDate()} ${MOIS_COURTS[l.getMonth()]} ${l.getFullYear()} – ${d.getDate()} ${MOIS_COURTS[d.getMonth()]} ${d.getFullYear()}`;
	if (l.getMonth() !== d.getMonth()) return `${l.getDate()} ${MOIS_COURTS[l.getMonth()]} – ${d.getDate()} ${MOIS_COURTS[d.getMonth()]}`;
	return `${l.getDate()} – ${d.getDate()} ${MOIS_COURTS[d.getMonth()]}`;
}

/** Dimanche de Pâques (algorithme de Meeus, calendrier grégorien). */
export function paques(an: number) {
	const a = an % 19;
	const b = Math.floor(an / 100);
	const c = an % 100;
	const d = Math.floor(b / 4);
	const e = b % 4;
	const f = Math.floor((b + 8) / 25);
	const g = Math.floor((b - f + 1) / 3);
	const h = (19 * a + b - d - g + 15) % 30;
	const i = Math.floor(c / 4);
	const k = c % 4;
	const l = (32 + 2 * e + 2 * i - h - k) % 7;
	const m = Math.floor((a + 11 * h + 22 * l) / 451);
	const mois = Math.floor((h + l - 7 * m + 114) / 31);
	const jour = ((h + l - 7 * m + 114) % 31) + 1;
	return new Date(an, mois - 1, jour);
}

export interface JourFerie {
	jour: string;
	nom: string;
}

/** Les 11 jours fériés de métropole (sans ceux propres à l'Alsace-Moselle ou aux outre-mer). */
export function joursFeries(an: number): JourFerie[] {
	const p = paques(an);
	const fixes: [number, number, string][] = [
		[1, 1, 'Jour de l’an'],
		[5, 1, 'Fête du Travail'],
		[5, 8, 'Victoire 1945'],
		[7, 14, 'Fête nationale'],
		[8, 15, 'Assomption'],
		[11, 1, 'Toussaint'],
		[11, 11, 'Armistice'],
		[12, 25, 'Noël']
	];
	return [
		...fixes.map(([m, j, nom]) => ({ jour: cleJour(new Date(an, m - 1, j)), nom })),
		{ jour: cleJour(plusJours(p, 1)), nom: 'Lundi de Pâques' },
		{ jour: cleJour(plusJours(p, 39)), nom: 'Ascension' },
		{ jour: cleJour(plusJours(p, 50)), nom: 'Lundi de Pentecôte' }
	].sort((x, y) => x.jour.localeCompare(y.jour));
}

export interface FerieSemaine extends JourFerie {
	/** « jeudi 14 mai » */
	libelle: string;
	/** Un mardi ou un jeudi férié : un jour posé fait un pont de 4 jours. */
	pont: boolean;
	/** Férié tombé un week-end (rien de gagné). */
	weekEnd: boolean;
}

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS_LONGS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** Jours fériés tombant dans une semaine ISO. */
export function feriesDeLaSemaine(semaine: string): FerieSemaine[] {
	const l = lundiDe(semaine);
	if (!l) return [];
	const fin = cleJour(plusJours(l, 6));
	const debut = cleJour(l);
	const annees = new Set([l.getFullYear(), plusJours(l, 6).getFullYear()]);
	return [...annees]
		.flatMap(joursFeries)
		.filter((f) => f.jour >= debut && f.jour <= fin)
		.map((f) => {
			const d = dateDe(f.jour);
			const j = d.getDay();
			return { ...f, libelle: `${JOURS[j]} ${d.getDate()} ${MOIS_LONGS[d.getMonth()]}`, pont: j === 2 || j === 4, weekEnd: j === 0 || j === 6 };
		});
}

export interface CompteSemaine {
	semaine: string;
	oui: number;
	peutEtre: number;
}

/**
 * Les meilleures semaines pour partir ensemble : le plus de « en vacances », puis de « peut-être »,
 * puis la plus proche. Il faut au moins deux personnes, dont une sûre.
 */
export function meilleuresSemaines<T extends CompteSemaine>(comptes: T[], combien = 3): T[] {
	return comptes
		.filter((c) => c.oui >= 1 && c.oui + c.peutEtre >= 2)
		.sort((a, b) => b.oui - a.oui || b.peutEtre - a.peutEtre || a.semaine.localeCompare(b.semaine))
		.slice(0, combien);
}

/** État suivant d'une case quand on clique dessus : vide → en vacances → peut-être → vide. */
export const etatSuivant = (e: EtatVacances | null): EtatVacances | null => (e === null ? 'oui' : e === 'oui' ? 'peut_etre' : null);
