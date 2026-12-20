import { fail } from '@sveltejs/kit';
import { exigerMembre } from '#lib/server/garde.ts';
import { tousLesMembres } from '#lib/server/membres.ts';
import { ecrireVacances, lireVacances } from '#lib/server/vacances.ts';
import { dateDe, estJour, pluriel } from '#lib/commune.ts';
import {
	ETATS,
	feriesDeLaSemaine,
	libelleSemaine,
	lundiDe,
	meilleuresSemaines,
	semainesAVenir,
	semainesDePlage,
	type EtatVacances
} from '#lib/vacances.ts';

// Vacances : une ligne par membre, une colonne par semaine sur les 12 mois à venir.
// Réservé aux membres : les vacances disent quand un logement est vide.
export const load = ({ locals }) => {
	const moi = exigerMembre(locals);
	const semaines = semainesAVenir(new Date());
	const vacances = lireVacances(semaines);
	const membres = tousLesMembres().sort((a, b) => Number(b.id === moi.id) - Number(a.id === moi.id));
	const lignes = membres.map((m) => ({ id: m.id, nom: m.nom, photo: m.photo, etats: vacances.get(m.id) ?? {} }));

	const colonnes = semaines.map((semaine) => {
		const lundi = lundiDe(semaine)!;
		const etats = lignes.map((l) => l.etats[semaine]);
		return {
			semaine,
			libelle: libelleSemaine(semaine),
			jourLundi: lundi.getDate(),
			mois: lundi.getMonth(),
			annee: lundi.getFullYear(),
			feries: feriesDeLaSemaine(semaine),
			oui: etats.filter((e) => e === 'oui').length,
			peutEtre: etats.filter((e) => e === 'peut_etre').length
		};
	});
	const meilleures = meilleuresSemaines(colonnes).map((c) => ({
		...c,
		qui: lignes.filter((l) => l.etats[c.semaine]).map((l) => ({ nom: l.nom, photo: l.photo, etat: l.etats[c.semaine] }))
	}));
	return { moiId: moi.id, colonnes, lignes, meilleures };
};

const lireEtat = (v: FormDataEntryValue | null): EtatVacances | null | undefined =>
	v === '' || v === 'effacer' ? null : ETATS.includes(v as EtatVacances) ? (v as EtatVacances) : undefined;

export const actions = {
	/** Une case de sa ligne. */
	semaine: async ({ request, locals }) => {
		const moi = exigerMembre(locals);
		const f = await request.formData();
		const semaine = String(f.get('semaine') ?? '');
		const etat = lireEtat(f.get('etat'));
		if (etat === undefined) return fail(400, { erreur: 'État inconnu.' });
		if (!semainesAVenir(new Date()).includes(semaine)) return fail(400, { erreur: 'Cette semaine n’est pas dans les 12 mois à venir.' });
		ecrireVacances(moi.id, [semaine], etat);
		return { ok: null };
	},

	/** Une plage « du 12 au 25 avril », convertie en semaines. */
	plage: async ({ request, locals }) => {
		const moi = exigerMembre(locals);
		const f = await request.formData();
		const du = String(f.get('du') ?? '');
		const au = String(f.get('au') ?? '') || du;
		const etat = lireEtat(f.get('etat'));
		if (etat === undefined) return fail(400, { erreur: 'État inconnu.' });
		if (!estJour(du) || !estJour(au)) return fail(400, { erreur: 'Indique deux dates valides.' });
		if (au < du) return fail(400, { erreur: 'La date de fin est avant la date de début.' });
		if (dateDe(au).getTime() - dateDe(du).getTime() > 400 * 864e5) return fail(400, { erreur: 'La plage dépasse un an.' });
		const visibles = new Set(semainesAVenir(new Date()));
		const semaines = semainesDePlage(du, au).filter((s) => visibles.has(s));
		if (!semaines.length) return fail(400, { erreur: 'Choisis des dates dans les 12 mois à venir.' });
		ecrireVacances(moi.id, semaines, etat);
		const n = pluriel(semaines.length, 'semaine');
		return { ok: etat === null ? `${n} effacée${semaines.length > 1 ? 's' : ''}` : `${n} notée${semaines.length > 1 ? 's' : ''}` };
	}
};
