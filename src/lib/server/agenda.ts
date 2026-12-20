// Agenda commun : soirées de la Watch list commune, sessions de parties et vacances,
// réunies pour la page Agenda et pour l'abonnement iCal de chaque membre.
import crypto from 'node:crypto';
import { and, eq, gte, inArray, isNotNull, lte, ne } from 'drizzle-orm';
import { config } from './config.ts';
import { db, schema } from './db/index.ts';
import { lireVacances } from './vacances.ts';
import { calendrierIcal, type EvenementIcal } from './ical.ts';
import { cleJour, dateDe, enumerer } from '../commune.ts';
import { libelleSemaine, lundiDe, semaineIso } from '../vacances.ts';

export type TypeEvenement = 'soiree' | 'session';

export interface EvenementAgenda {
	type: TypeEvenement;
	/** Identifiant de la soirée ou de la partie. */
	id: number;
	jour: string;
	heure: string | null;
	titre: string;
	/** Jeu de la partie, ou lieu de la soirée. */
	detail: string;
	note: string | null;
	lien: string;
	/** Prénoms des joueurs (session) ou de ceux qui viennent (soirée). */
	avec: { id: number; prenom: string }[];
}

export interface SemaineVacances {
	semaine: string;
	oui: { id: number; prenom: string }[];
	peutEtre: { id: number; prenom: string }[];
}

const prenom = (nom: string) => nom.trim().split(/\s+/)[0] || nom;

/** Soirées et sessions prévues entre deux jours (AAAA-MM-JJ, bornes comprises), dans l'ordre. */
export function evenementsAgenda(du: string, au: string): EvenementAgenda[] {
	const base = db();
	const evenements: EvenementAgenda[] = [];

	const soirees = base
		.select({ id: schema.soirees.id, date: schema.soirees.date, heure: schema.soirees.heure, lieu: schema.soirees.lieu, note: schema.soirees.note, titre: schema.titres.titre })
		.from(schema.soirees)
		.leftJoin(schema.titres, eq(schema.titres.id, schema.soirees.titreId))
		.where(and(gte(schema.soirees.date, du), lte(schema.soirees.date, au)))
		.all();
	const venus = soirees.length
		? base
				.select({ soireeId: schema.presencesSoiree.soireeId, id: schema.membres.id, nom: schema.membres.nom })
				.from(schema.presencesSoiree)
				.innerJoin(schema.membres, eq(schema.membres.id, schema.presencesSoiree.membreId))
				.where(inArray(schema.presencesSoiree.soireeId, soirees.map((s) => s.id)))
				.all()
		: [];
	for (const s of soirees) {
		evenements.push({
			type: 'soiree',
			id: s.id,
			jour: s.date,
			heure: s.heure,
			titre: s.titre ? `Soirée : ${s.titre}` : 'Soirée film',
			detail: s.lieu,
			note: s.note,
			lien: `/films?soiree=${s.id}`,
			avec: venus.filter((v) => v.soireeId === s.id).map((v) => ({ id: v.id, prenom: prenom(v.nom) }))
		});
	}

	const parties = base
		.select()
		.from(schema.parties)
		.where(and(isNotNull(schema.parties.prochaineSession), gte(schema.parties.prochaineSession, du), lte(schema.parties.prochaineSession, au), ne(schema.parties.statut, 'terminee')))
		.all();
	const joueurs = parties.length
		? base
				.select({ partieId: schema.participations.partieId, id: schema.membres.id, nom: schema.membres.nom })
				.from(schema.participations)
				.innerJoin(schema.membres, eq(schema.membres.id, schema.participations.membreId))
				.where(inArray(schema.participations.partieId, parties.map((p) => p.id)))
				.all()
		: [];
	for (const p of parties) {
		evenements.push({
			type: 'session',
			id: p.id,
			jour: p.prochaineSession!,
			heure: p.heureSession,
			titre: `Session : ${p.nom}`,
			detail: p.jeuNom,
			note: null,
			lien: `/jeux/parties/${p.id}`,
			avec: joueurs.filter((j) => j.partieId === p.id).map((j) => ({ id: j.id, prenom: prenom(j.nom) }))
		});
	}

	// Par jour, puis les journées entières avant les heures, puis par heure.
	return evenements.sort((a, b) => a.jour.localeCompare(b.jour) || (a.heure ?? '').localeCompare(b.heure ?? '') || a.titre.localeCompare(b.titre));
}

/** Qui est en vacances, semaine par semaine (seulement les semaines où quelqu'un l'est). */
export function vacancesAgenda(semaines: string[]): SemaineVacances[] {
	const parMembre = lireVacances(semaines);
	if (!parMembre.size) return [];
	const noms = new Map(
		db()
			.select({ id: schema.membres.id, nom: schema.membres.nom })
			.from(schema.membres)
			.where(inArray(schema.membres.id, [...parMembre.keys()]))
			.all()
			.map((m) => [m.id, prenom(m.nom)])
	);
	return semaines
		.map((semaine) => {
			const s: SemaineVacances = { semaine, oui: [], peutEtre: [] };
			for (const [id, etats] of parMembre) {
				const nom = noms.get(id);
				if (!nom) continue;
				if (etats[semaine] === 'oui') s.oui.push({ id, prenom: nom });
				else if (etats[semaine] === 'peut_etre') s.peutEtre.push({ id, prenom: nom });
			}
			s.oui.sort((a, b) => a.prenom.localeCompare(b.prenom));
			s.peutEtre.sort((a, b) => a.prenom.localeCompare(b.prenom));
			return s;
		})
		.filter((s) => s.oui.length || s.peutEtre.length);
}

/** Semaines ISO qui touchent la période (du lundi de `du` au dimanche de `au`). */
export function semainesEntre(du: string, au: string) {
	const semaines: string[] = [];
	const fin = dateDe(au);
	for (let d = dateDe(du); d <= fin; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) {
		const s = semaineIso(d);
		if (!semaines.includes(s)) semaines.push(s);
	}
	const derniere = semaineIso(fin);
	if (!semaines.includes(derniere)) semaines.push(derniere);
	return semaines;
}

// --- Abonnement iCal ---------------------------------------------------------

function cle() {
	const base = config.cleChiffrement ?? config.betterAuthSecret;
	if (!base && process.env.NODE_ENV === 'production') throw new Error('Renseigne HUB_ENCRYPTION_KEY pour les abonnements à l’Agenda.');
	return crypto.createHmac('sha256', base ?? 'cle-de-developpement-nohriancons').update('nohriancons/agenda-ical').digest();
}
const signer = (id: number, version: number) => crypto.createHmac('sha256', cle()).update(`agenda:${id}:${version}`).digest('base64url').slice(0, 32);

/** Jeton « <membre>.<version>.<signature> » de l'adresse d'abonnement. */
export const jetonAgenda = (id: number, version: number) => `${id}.${version}.${signer(id, version)}`;
export const urlAgenda = (jeton: string) => `${config.origine}/agenda/ical/${jeton}.ics`;

/** Adresse d'abonnement du membre, ou null s'il n'en a pas. */
export function abonnementAgenda(membreId: number) {
	const a = db().select().from(schema.abonnementsAgenda).where(eq(schema.abonnementsAgenda.membreId, membreId)).get();
	return a?.actif ? { url: urlAgenda(jetonAgenda(membreId, a.version)), creeLe: a.creeLe, luLe: a.luLe } : null;
}

/** Crée l'adresse, ou en donne une nouvelle (l'ancienne cesse de marcher). */
export function creerAbonnementAgenda(membreId: number, maintenant = Date.now()) {
	const base = db();
	const a = base.select().from(schema.abonnementsAgenda).where(eq(schema.abonnementsAgenda.membreId, membreId)).get();
	if (a) base.update(schema.abonnementsAgenda).set({ version: a.version + 1, actif: true, creeLe: maintenant, luLe: null }).where(eq(schema.abonnementsAgenda.membreId, membreId)).run();
	else base.insert(schema.abonnementsAgenda).values({ membreId, creeLe: maintenant }).run();
	return abonnementAgenda(membreId)!;
}

/** Coupe l'abonnement : l'adresse ne marche plus, et la prochaine sera différente. */
export function couperAbonnementAgenda(membreId: number) {
	const base = db();
	const a = base.select().from(schema.abonnementsAgenda).where(eq(schema.abonnementsAgenda.membreId, membreId)).get();
	if (a) base.update(schema.abonnementsAgenda).set({ version: a.version + 1, actif: false }).where(eq(schema.abonnementsAgenda.membreId, membreId)).run();
}

/** Membre derrière un jeton d'abonnement valable, ou null. Note la date de lecture. */
export function membreParJetonAgenda(jeton: string, maintenant = Date.now()) {
	const m = /^(\d{1,9})\.(\d{1,9})\.([\w-]{32})$/.exec(jeton);
	if (!m) return null;
	const id = Number(m[1]);
	const version = Number(m[2]);
	const attendu = Buffer.from(signer(id, version));
	const recu = Buffer.from(m[3]);
	if (attendu.length !== recu.length || !crypto.timingSafeEqual(attendu, recu)) return null;
	const base = db();
	const a = base.select().from(schema.abonnementsAgenda).where(eq(schema.abonnementsAgenda.membreId, id)).get();
	if (!a?.actif || a.version !== version) return null;
	const membre = base.select().from(schema.membres).where(eq(schema.membres.id, id)).get();
	if (!membre) return null;
	base.update(schema.abonnementsAgenda).set({ luLe: maintenant }).where(eq(schema.abonnementsAgenda.membreId, id)).run();
	return membre;
}

const plusJours = (jour: string, n: number) => {
	const d = dateDe(jour);
	return cleJour(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};

/** Flux iCal : de deux mois en arrière à un an devant. */
export function fluxAgenda(maintenant = new Date()) {
	const aujourdhui = cleJour(maintenant);
	const du = plusJours(aujourdhui, -60);
	const au = plusJours(aujourdhui, 366);
	const origine = config.origine;
	const evenements: EvenementIcal[] = evenementsAgenda(du, au).map((e) => ({
		uid: e.type === 'soiree' ? `soiree-${e.id}@nohriancons` : `session-${e.id}-${e.jour}@nohriancons`,
		jour: e.jour,
		heure: e.heure,
		titre: `${e.type === 'soiree' ? '🍿' : '🎲'} ${e.titre}`,
		description: [
			e.type === 'session' ? e.detail : null,
			e.note,
			e.avec.length ? `${e.type === 'soiree' ? 'Viennent' : 'Avec'} : ${enumerer(e.avec.map((a) => a.prenom))}` : null,
			`${origine}${e.lien}`
		]
			.filter(Boolean)
			.join('\n'),
		lieu: e.type === 'soiree' ? e.detail : null,
		url: `${origine}${e.lien}`
	}));
	for (const s of vacancesAgenda(semainesEntre(du, au))) {
		const lundi = lundiDe(s.semaine)!;
		const qui = [s.oui.length ? enumerer(s.oui.map((m) => m.prenom)) : null, s.peutEtre.length ? `peut-être ${enumerer(s.peutEtre.map((m) => m.prenom))}` : null].filter(Boolean).join(', ');
		evenements.push({
			uid: `vacances-${s.semaine}@nohriancons`,
			jour: cleJour(lundi),
			jours: 7,
			titre: `🏖️ En vacances : ${qui}`,
			description: `Semaine du ${libelleSemaine(s.semaine)}.\n${origine}/agenda/vacances`,
			url: `${origine}/agenda/vacances`
		});
	}
	return calendrierIcal('Nohriancons', evenements, maintenant.getTime());
}

