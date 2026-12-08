import { fail } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '#lib/server/db/index.ts';
import { exigerMembre, lecteur } from '#lib/server/garde.ts';
import { tousLesMembres } from '#lib/server/membres.ts';
import { entier, ids, parmi, texte } from '#lib/server/formulaires.ts';
import { ORDRE_PARTIE } from '#lib/libelles.ts';
import { tourActuel, type EquipePartie } from '#lib/parties.ts';
import { lireEquipes } from '#lib/server/equipes.ts';
import { estHeure, estJour } from '#lib/commune.ts';
import { creerFeuille, gagnantsFeuille, MODES_FEUILLE, resumeFeuille } from '#lib/server/feuilles.ts';
import { lireJaquette, supprimerJaquette } from '#lib/server/jaquettes.ts';

// Lisible sans connexion (lecture seule) ; toutes les actions demandent un membre.
export const load = ({ locals }) => {
	const moi = lecteur(locals);
	const base = db();
	const participations = base.select().from(schema.participations).all();
	const equipes = base.select().from(schema.equipes).orderBy(schema.equipes.ordre, schema.equipes.id).all();
	const gagnants = base.select().from(schema.gagnantsPartie).all();
	const sessions = base.select().from(schema.sessionsPartie).all();
	const templates = base
		.select({ id: schema.templatesScore.id, nom: schema.templatesScore.nom, jeu: schema.templatesScore.jeu })
		.from(schema.templatesScore)
		.orderBy(schema.templatesScore.jeu, schema.templatesScore.nom)
		.all();
	const nomTemplate = new Map(templates.map((t) => [t.id, t.nom]));
	const parties = base
		.select()
		.from(schema.parties)
		.all()
		.map((p) => {
			const joueurs = participations.filter((x) => x.partieId === p.id).map((x) => x.membreId);
			return {
			id: p.id,
			nom: p.nom,
			jeu: p.jeuNom,
			// Jaquette propre à la partie (vignettes et fond flou), sans lien avec la liste des jeux.
			image: p.jaquette,
			statut: p.statut,
			toursMax: p.toursMax,
			prochaineSession: p.prochaineSession,
			heureSession: p.heureSession,
			joueurs,
			// Feuille de score : template d'origine et meneurs (null = pas de feuille).
			feuille: p.aFeuille ? resumeFeuille(p.id, joueurs, p.templateSourceId ? (nomTemplate.get(p.templateSourceId) ?? null) : null, base) : null,
			equipes: equipes
				.filter((e) => e.partieId === p.id)
				.map(
					(e): EquipePartie => ({
						id: e.id,
						nom: e.nom,
						couleur: e.couleur as EquipePartie['couleur'],
						gagnante: e.gagnante,
						membres: participations.filter((x) => x.equipeId === e.id).map((x) => x.membreId)
					})
				),
			gagnants: gagnants.filter((g) => g.partieId === p.id).map((g) => g.membreId),
			sessions: sessions
				.filter((s) => s.partieId === p.id)
				.map((s) => ({ id: s.id, date: s.date, tourAtteint: s.tourAtteint, note: s.note }))
			};
		});
	// Suggestions pour le champ « Jeu » : les jeux des parties existantes (pas la liste des jeux).
	const nomsJeux = [...new Set(parties.map((p) => p.jeu))].sort((a, b) => a.localeCompare(b, 'fr'));
	return { parties, membres: tousLesMembres({ visiteur: !moi }), nomsJeux, templates: moi ? templates : [] };
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const actions = {
	enregistrer: async ({ request, locals }) => {
		const moi = exigerMembre(locals);
		const f = await request.formData();
		const nom = texte(f, 'nom', 120);
		const jeuNom = texte(f, 'jeu', 120);
		const joueurs = ids(f, 'joueurs');
		if (!nom || !jeuNom) return fail(400, { erreur: 'Donne un nom à la partie et choisis un jeu.' });
		if (!joueurs.length) return fail(400, { erreur: 'Choisis au moins un joueur.' });
		const statut = parmi(texte(f, 'statut'), ORDRE_PARTIE) ?? 'en_cours';
		const max = entier(f, 'toursMax');
		const lues = lireEquipes(texte(f, 'equipes', 20_000), joueurs);
		if ('erreur' in lues) return fail(400, { erreur: lues.erreur });
		const terminee = statut === 'terminee';
		// Vainqueurs : des équipes gagnantes en équipes, sinon des joueurs (plusieurs = égalité).
		const equipes = lues.equipes.map((e) => ({ ...e, gagnante: terminee && e.gagnante }));
		const gagnants = terminee && !equipes.length ? ids(f, 'gagnants').filter((g) => joueurs.includes(g)) : [];
		const id = entier(f, 'id');
		// Feuille de score, choisie à la création seulement (ensuite : « Ajouter une feuille »).
		const modeFeuille = id ? 'aucune' : (parmi(texte(f, 'feuille'), MODES_FEUILLE) ?? 'aucune');
		const base = db();
		const avant = id ? base.select().from(schema.parties).where(eq(schema.parties.id, id)).get() : undefined;
		if (id && !avant) return fail(404, { erreur: 'Partie introuvable.' });
		// Prochaine session (facultative), annoncée sur Discord la veille. Une partie terminée n'en a plus.
		const prochaine = texte(f, 'prochaineSession', 10);
		const heure = texte(f, 'heureSession', 5);
		if (prochaine && !estJour(prochaine)) return fail(400, { erreur: 'Date de la prochaine session invalide.' });
		if (heure && !estHeure(heure)) return fail(400, { erreur: 'Heure de la prochaine session invalide.' });
		const valeurs = {
			nom,
			jeuNom,
			jaquette: lireJaquette(texte(f, 'jaquette', 500)),
			statut,
			toursMax: max && max > 0 ? max : null,
			prochaineSession: terminee ? null : prochaine || null,
			heureSession: terminee || !prochaine ? null : heure || null
		};
		let partieId = id;
		const templateId = entier(f, 'templateId');
		if (modeFeuille === 'template' && !(templateId && base.select({ id: schema.templatesScore.id }).from(schema.templatesScore).where(eq(schema.templatesScore.id, templateId)).get()))
			return fail(400, { erreur: 'Choisis un template de score.' });
		base.transaction((tx) => {
			if (partieId) tx.update(schema.parties).set(valeurs).where(eq(schema.parties.id, partieId)).run();
			else partieId = tx.insert(schema.parties).values({ ...valeurs, creeParId: moi.id }).returning({ id: schema.parties.id }).get().id;
			tx.delete(schema.participations).where(eq(schema.participations.partieId, partieId)).run();
			tx.delete(schema.equipes).where(eq(schema.equipes.partieId, partieId)).run();
			tx.delete(schema.gagnantsPartie).where(eq(schema.gagnantsPartie.partieId, partieId)).run();
			const equipeDe = new Map<number, number>();
			equipes.forEach((e, ordre) => {
				const equipeId = tx
					.insert(schema.equipes)
					.values({ partieId: partieId!, nom: e.nom, couleur: e.couleur, ordre, gagnante: e.gagnante })
					.returning({ id: schema.equipes.id })
					.get().id;
				for (const m of e.membres) equipeDe.set(m, equipeId);
			});
			for (const membreId of joueurs)
				tx.insert(schema.participations).values({ partieId, membreId, equipeId: equipeDe.get(membreId) ?? null }).onConflictDoNothing().run();
			creerFeuille(tx, partieId, modeFeuille, templateId);
			// Partie à feuille terminée sans vainqueur coché : les premiers du classement gagnent.
			const aFeuille = avant?.aFeuille || modeFeuille !== 'aucune';
			const vainqueurs = terminee && !equipes.length && !gagnants.length && aFeuille ? gagnantsFeuille(partieId, joueurs, tx) : gagnants;
			for (const membreId of vainqueurs) tx.insert(schema.gagnantsPartie).values({ partieId, membreId }).run();
		});
		// Ancienne jaquette envoyée sur le hub, remplacée : le fichier part.
		if (avant?.jaquette && avant.jaquette !== valeurs.jaquette) supprimerJaquette(avant.jaquette);
		return { ok: id ? 'Partie modifiée' : 'Partie créée', id: partieId };
	},

	statut: async ({ request, locals }) => {
		exigerMembre(locals);
		const f = await request.formData();
		const id = entier(f, 'id');
		const statut = parmi(texte(f, 'statut'), ORDRE_PARTIE);
		if (!id || !statut) return fail(400, { erreur: 'Statut inconnu.' });
		db().transaction((tx) => {
			const ancien = tx.select({ statut: schema.parties.statut }).from(schema.parties).where(eq(schema.parties.id, id)).get();
			tx.update(schema.parties)
				.set(statut === 'terminee' ? { statut, prochaineSession: null, heureSession: null } : { statut })
				.where(eq(schema.parties.id, id))
				.run();
			const p = tx.select().from(schema.parties).where(eq(schema.parties.id, id)).get();
			// Partie à feuille qui se termine (chacun pour soi) : les premiers du classement gagnent.
			if (statut === 'terminee' && p?.aFeuille && ancien?.statut !== 'terminee') {
				const aEquipes = tx.select().from(schema.equipes).where(eq(schema.equipes.partieId, id)).all().length > 0;
				if (!aEquipes) {
					const joueurs = tx.select().from(schema.participations).where(eq(schema.participations.partieId, id)).all().map((x) => x.membreId);
					tx.delete(schema.gagnantsPartie).where(eq(schema.gagnantsPartie.partieId, id)).run();
					for (const membreId of gagnantsFeuille(id, joueurs, tx)) tx.insert(schema.gagnantsPartie).values({ partieId: id, membreId }).run();
				}
			}
			// Une partie qui reprend n'a plus de vainqueur.
			if (statut !== 'terminee') {
				tx.delete(schema.gagnantsPartie).where(eq(schema.gagnantsPartie.partieId, id)).run();
				tx.update(schema.equipes).set({ gagnante: false }).where(eq(schema.equipes.partieId, id)).run();
			}
		});
		return { ok: null };
	},

	supprimer: async ({ request, locals }) => {
		exigerMembre(locals);
		const id = entier(await request.formData(), 'id');
		if (!id) return fail(400, { erreur: 'Partie inconnue.' });
		const p = db().delete(schema.parties).where(eq(schema.parties.id, id)).returning({ jaquette: schema.parties.jaquette }).get();
		supprimerJaquette(p?.jaquette);
		return { ok: 'Partie supprimée' };
	},

	/** Donne une feuille de score à une partie qui n'en a pas (depuis un template, ou vide). */
	ajouterFeuille: async ({ request, locals }) => {
		exigerMembre(locals);
		const f = await request.formData();
		const id = entier(f, 'id');
		const mode = parmi(texte(f, 'feuille'), MODES_FEUILLE);
		if (!id || !mode || mode === 'aucune') return fail(400, { erreur: 'Choisis une feuille.' });
		const base = db();
		const p = base.select().from(schema.parties).where(eq(schema.parties.id, id)).get();
		if (!p) return fail(404, { erreur: 'Partie introuvable.' });
		if (p.aFeuille) return fail(409, { erreur: 'Cette partie a déjà une feuille de score.' });
		const erreur = base.transaction((tx) => creerFeuille(tx, id, mode, entier(f, 'templateId')));
		if (erreur) return fail(400, erreur);
		return { ok: 'Feuille de score ajoutée' };
	},

	ajouterSession: async ({ request, locals }) => {
		exigerMembre(locals);
		const f = await request.formData();
		const partieId = entier(f, 'partieId');
		const date = texte(f, 'date', 10);
		const tour = entier(f, 'tourAtteint');
		if (!partieId || !DATE.test(date) || !tour || tour < 1)
			return fail(400, { erreur: 'Indique une date et le tour atteint.' });
		const base = db();
		const partie = base.select().from(schema.parties).where(eq(schema.parties.id, partieId)).get();
		if (!partie) return fail(404, { erreur: 'Partie introuvable.' });
		const actuel = tourActuel(
			base.select().from(schema.sessionsPartie).where(eq(schema.sessionsPartie.partieId, partieId)).all()
		);
		if (tour <= actuel) return fail(400, { erreur: `La partie est déjà au tour ${actuel}.` });
		base
			.insert(schema.sessionsPartie)
			.values({ partieId, date, tourAtteint: tour, note: texte(f, 'note', 500) || null })
			.run();
		// La session prévue a eu lieu : on l'efface, la suivante se reprogramme dans « Modifier ».
		if (partie.prochaineSession && date >= partie.prochaineSession)
			base.update(schema.parties).set({ prochaineSession: null, heureSession: null }).where(eq(schema.parties.id, partieId)).run();
		return { ok: 'Session ajoutée' };
	},

	supprimerSession: async ({ request, locals }) => {
		exigerMembre(locals);
		const f = await request.formData();
		const id = entier(f, 'id');
		const partieId = entier(f, 'partieId');
		if (!id || !partieId) return fail(400, { erreur: 'Session inconnue.' });
		db()
			.delete(schema.sessionsPartie)
			.where(and(eq(schema.sessionsPartie.id, id), eq(schema.sessionsPartie.partieId, partieId)))
			.run();
		return { ok: 'Session supprimée' };
	}
};
