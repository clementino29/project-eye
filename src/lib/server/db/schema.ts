// Modèle de données du hub (voir le cahier des charges, section « Modèle de données »).
// Les données Steam (jeux_steam, possessions, envies) restent séparées des jeux
// que le groupe suit à la main (jeux).
import { sql } from 'drizzle-orm';
import { integer, primaryKey, real, sqliteTable, text, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

const maintenant = sql`(unixepoch() * 1000)`;

export const membres = sqliteTable('membres', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	/** Identifiant OIDC « sub » donné par Authentik (aussi dans auth_comptes). */
	authentikId: text('authentik_id').notNull().unique(),
	pseudo: text('pseudo').notNull(),
	/** Nom affiché (champ « name » de Better Auth). */
	nom: text('nom').notNull(),
	email: text('email'),
	/** Champ « emailVerified » de Better Auth (repris d'Authentik). */
	emailVerifie: integer('email_verifie', { mode: 'boolean' }).notNull().default(false),
	/** Image envoyée par Authentik (champ « image » de Better Auth), distincte de la photo du hub. */
	imageAuthentik: text('image_authentik'),
	/** Photo recadrée, en data URL JPEG (320 × 320). */
	photo: text('photo'),
	photoMaj: integer('photo_maj'),
	pseudoDiscord: text('pseudo_discord'),
	steamId: text('steam_id'),
	steamNom: text('steam_nom'),
	etatSteam: text('etat_steam', { enum: ['liee', 'privee', 'non_liee'] })
		.notNull()
		.default('non_liee'),
	derniereSyncSteam: integer('derniere_sync_steam'),
	clePelicanChiffree: text('cle_pelican_chiffree'),
	clePelicanAjouteeLe: integer('cle_pelican_ajoutee_le'),
	role: text('role', { enum: ['membre', 'admin'] }).notNull().default('membre'),
	/** Membre du groupe Authentik des fichiers (AUTHENTIK_FILES_GROUP) : peut ajouter des fichiers. */
	deposeFichiers: integer('depose_fichiers', { mode: 'boolean' }).notNull().default(false),
	/** Membre du groupe Authentik des clips (AUTHENTIK_CLIPS_GROUP) : peut déposer des clips et des captures. */
	deposeClips: integer('depose_clips', { mode: 'boolean' }).notNull().default(false),
	/** En millisecondes, comme avant : seul le type TypeScript change (Date). */
	creeLe: integer('cree_le', { mode: 'timestamp_ms' }).notNull().default(maintenant),
	majLe: integer('maj_le', { mode: 'timestamp_ms' }),
	derniereConnexion: integer('derniere_connexion')
});

// Tables de Better Auth (session, account, verification). Les identifiants sont
// des entiers auto-incrémentés, comme ceux des membres (generateId: "serial").
// Les clés TypeScript suivent les noms de champs de Better Auth.

/** Sessions de connexion au hub. */
export const authSessions = sqliteTable(
	'auth_sessions',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		token: text('token').notNull().unique(),
		userId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		expiresAt: integer('expire_le', { mode: 'timestamp_ms' }).notNull(),
		ipAddress: text('adresse_ip'),
		userAgent: text('navigateur'),
		createdAt: integer('cree_le', { mode: 'timestamp_ms' }).notNull(),
		updatedAt: integer('maj_le', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [index('auth_sessions_membre').on(t.userId)]
);

/** Comptes liés à un membre : ici, son compte Authentik. */
export const authComptes = sqliteTable(
	'auth_comptes',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		/** « sub » chez le fournisseur. */
		accountId: text('compte_id').notNull(),
		providerId: text('fournisseur').notNull(),
		userId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		accessToken: text('access_token'),
		refreshToken: text('refresh_token'),
		idToken: text('id_token'),
		accessTokenExpiresAt: integer('access_token_expire_le', { mode: 'timestamp_ms' }),
		refreshTokenExpiresAt: integer('refresh_token_expire_le', { mode: 'timestamp_ms' }),
		scope: text('scope'),
		password: text('mot_de_passe'),
		createdAt: integer('cree_le', { mode: 'timestamp_ms' }).notNull(),
		updatedAt: integer('maj_le', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [
		uniqueIndex('auth_comptes_fournisseur').on(t.providerId, t.accountId),
		index('auth_comptes_membre').on(t.userId)
	]
);

/** Valeurs temporaires de Better Auth (état OAuth, etc.). */
export const authVerifications = sqliteTable(
	'auth_verifications',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		identifier: text('identifiant').notNull(),
		value: text('valeur').notNull(),
		expiresAt: integer('expire_le', { mode: 'timestamp_ms' }).notNull(),
		createdAt: integer('cree_le', { mode: 'timestamp_ms' }).notNull(),
		updatedAt: integer('maj_le', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [index('auth_verifications_identifiant').on(t.identifier)]
);

export const jeux = sqliteTable('jeux', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	titre: text('titre').notNull(),
	serie: text('serie'),
	image: text('image'),
	statut: text('statut', { enum: ['a_faire', 'en_cours', 'en_pause', 'termine'] })
		.notNull()
		.default('a_faire'),
	steamAppId: integer('steam_app_id'),
	/** Fiche IGDB d'où viennent le titre, la série et l'image (vide = saisi à la main). */
	igdbId: integer('igdb_id'),
	ajouteLe: integer('ajoute_le').notNull().default(maintenant)
});

export const joueursJeu = sqliteTable(
	'joueurs_jeu',
	{
		jeuId: integer('jeu_id')
			.notNull()
			.references(() => jeux.id, { onDelete: 'cascade' }),
		membreId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' })
	},
	(t) => [primaryKey({ columns: [t.jeuId, t.membreId] })]
);

export const parties = sqliteTable('parties', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	/** Nom du jeu, propre à la partie : pas de lien avec la liste des jeux (choix de Clément). */
	jeuNom: text('jeu_nom').notNull(),
	nom: text('nom').notNull(),
	statut: text('statut', { enum: ['en_cours', 'en_pause', 'terminee'] })
		.notNull()
		.default('en_cours'),
	/** Vide = sans limite de tours. */
	toursMax: integer('tours_max'),
	serveurId: integer('serveur_id').references(() => serveurs.id, { onDelete: 'set null' }),
	/** Prochaine session prévue (AAAA-MM-JJ, heure de Paris), annoncée sur Discord la veille. */
	prochaineSession: text('prochaine_session'),
	/** Heure de la prochaine session (HH:MM), facultative. */
	heureSession: text('heure_session'),
	/** Jaquette propre à la partie (lien d'image), sans lien avec la liste des jeux. */
	jaquette: text('jaquette'),
	/** Créateur de la partie : il gère sa page Admin, comme les admins. Vide pour les anciennes parties. */
	creeParId: integer('cree_par_id').references(() => membres.id, { onDelete: 'set null' }),
	/** La partie a-t-elle une feuille de score ? (Une feuille vide n'a encore aucune section.) */
	aFeuille: integer('a_feuille', { mode: 'boolean' }).notNull().default(false),
	/** Template d'où vient la feuille (pour info : la feuille en est une copie figée). */
	templateSourceId: integer('template_source_id').references(() => templatesScore.id, { onDelete: 'set null' }),
	creeeLe: integer('creee_le').notNull().default(maintenant)
});

/** Équipes d'une partie « en équipes ». Une partie sans équipe se joue chacun pour soi. */
export const equipes = sqliteTable(
	'equipes',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		partieId: integer('partie_id')
			.notNull()
			.references(() => parties.id, { onDelete: 'cascade' }),
		nom: text('nom').notNull(),
		/** Clé de couleur (voir COULEURS_EQUIPE). */
		couleur: text('couleur').notNull(),
		ordre: integer('ordre').notNull().default(0),
		/** Équipe victorieuse (plusieurs possibles : égalité). */
		gagnante: integer('gagnante', { mode: 'boolean' }).notNull().default(false)
	},
	(t) => [index('equipes_partie').on(t.partieId)]
);

export const participations = sqliteTable(
	'participations',
	{
		partieId: integer('partie_id')
			.notNull()
			.references(() => parties.id, { onDelete: 'cascade' }),
		membreId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		equipeId: integer('equipe_id').references(() => equipes.id, { onDelete: 'set null' })
	},
	(t) => [primaryKey({ columns: [t.partieId, t.membreId] })]
);

/** Vainqueurs d'une partie chacun pour soi (plusieurs possibles : égalité). */
export const gagnantsPartie = sqliteTable(
	'gagnants_partie',
	{
		partieId: integer('partie_id')
			.notNull()
			.references(() => parties.id, { onDelete: 'cascade' }),
		membreId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' })
	},
	(t) => [primaryKey({ columns: [t.partieId, t.membreId] })]
);

export const sessionsPartie = sqliteTable(
	'sessions_partie',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		partieId: integer('partie_id')
			.notNull()
			.references(() => parties.id, { onDelete: 'cascade' }),
		/** Date au format AAAA-MM-JJ. */
		date: text('date').notNull(),
		tourAtteint: integer('tour_atteint').notNull(),
		note: text('note')
	},
	(t) => [index('sessions_partie_partie').on(t.partieId)]
);

// --- Feuilles de score ---
// Un barème (sections et critères) appartient soit à un template, soit à une partie.
// Créer une partie depuis un template copie le barème : modifier le template ensuite
// ne change pas la partie. Les points sont stockés en quarts de point (0,25 pt = 1).

/** Template de barème réutilisable. */
export const templatesScore = sqliteTable('templates_score', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	nom: text('nom').notNull(),
	/** Nom du jeu, libre (pas de lien avec la liste des jeux). */
	jeu: text('jeu').notNull(),
	creeParId: integer('cree_par_id').references(() => membres.id, { onDelete: 'set null' }),
	creeLe: integer('cree_le').notNull().default(maintenant),
	modifieLe: integer('modifie_le').notNull().default(maintenant)
});

/** Section d'un barème : « solo » (chacun marque sur sa feuille) ou « unique » (titres, un seul détenteur). */
export const sectionsScore = sqliteTable(
	'sections_score',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		/** Rempli pour un template, vide pour la feuille d'une partie (et inversement). */
		templateId: integer('template_id').references(() => templatesScore.id, { onDelete: 'cascade' }),
		partieId: integer('partie_id').references(() => parties.id, { onDelete: 'cascade' }),
		ordre: integer('ordre').notNull().default(0),
		nom: text('nom').notNull(),
		mode: text('mode', { enum: ['solo', 'unique'] }).notNull()
	},
	(t) => [index('sections_score_template').on(t.templateId), index('sections_score_partie').on(t.partieId)]
);

/** Critère d'une section. Dans une section « unique », chaque critère est un titre. */
export const criteresScore = sqliteTable(
	'criteres_score',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		sectionId: integer('section_id')
			.notNull()
			.references(() => sectionsScore.id, { onDelete: 'cascade' }),
		ordre: integer('ordre').notNull().default(0),
		libelle: text('libelle').notNull(),
		/** Ignoré pour un titre (tenu ou non). */
		type: text('type', { enum: ['compteur', 'oui_non'] })
			.notNull()
			.default('compteur'),
		/** Points en quarts de point (ex. 0,5 pt = 2, −2 pts = −8). Négatif = malus. */
		pointsQuarts: integer('points_quarts').notNull(),
		/** Titres seulement : réclamé par le joueur, ou donné par l'admin (par défaut pour un malus). */
		attribution: text('attribution', { enum: ['reclamation', 'admin'] })
	},
	(t) => [index('criteres_score_section').on(t.sectionId)]
);

/** Ce qu'un joueur a marqué sur sa feuille : nombre (compteur) ou 0/1 (oui/non). */
export const valeursFeuille = sqliteTable(
	'valeurs_feuille',
	{
		partieId: integer('partie_id')
			.notNull()
			.references(() => parties.id, { onDelete: 'cascade' }),
		membreId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		critereId: integer('critere_id')
			.notNull()
			.references(() => criteresScore.id, { onDelete: 'cascade' }),
		valeur: integer('valeur').notNull().default(0),
		majLe: integer('maj_le').notNull().default(maintenant)
	},
	(t) => [primaryKey({ columns: [t.critereId, t.membreId] }), index('valeurs_feuille_partie').on(t.partieId)]
);

/**
 * Détenteur d'un titre. Pas de ligne = titre libre. La clé primaire (un critère
 * appartient à une seule partie) garantit qu'un titre n'a jamais deux détenteurs.
 */
export const detenteursTitre = sqliteTable(
	'detenteurs_titre',
	{
		critereId: integer('critere_id')
			.primaryKey()
			.references(() => criteresScore.id, { onDelete: 'cascade' }),
		partieId: integer('partie_id')
			.notNull()
			.references(() => parties.id, { onDelete: 'cascade' }),
		membreId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		reclameLe: integer('reclame_le').notNull().default(maintenant),
		par: text('par', { enum: ['joueur', 'admin'] }).notNull()
	},
	(t) => [index('detenteurs_titre_partie').on(t.partieId)]
);

/** Historique d'une partie : réclamations, titres rendus, actions de l'admin, changements de barème. */
export const historiquePartie = sqliteTable(
	'historique_partie',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		partieId: integer('partie_id')
			.notNull()
			.references(() => parties.id, { onDelete: 'cascade' }),
		date: integer('date').notNull().default(maintenant),
		auteurId: integer('auteur_id').references(() => membres.id, { onDelete: 'set null' }),
		/** Type d'action (ex. « titre_reclame », « titre_donne », « statut », « bareme »). */
		action: text('action').notNull(),
		/** Détails en JSON (titre, joueur, ancien et nouveau statut…). */
		donnees: text('donnees').notNull().default('{}')
	},
	(t) => [index('historique_partie_partie').on(t.partieId, t.date)]
);

/** Fiche Steam en cache, commune à tous. */
export const jeuxSteam = sqliteTable('jeux_steam', {
	steamAppId: integer('steam_app_id').primaryKey(),
	nom: text('nom').notNull(),
	nomCourt: text('nom_court'),
	mode: text('mode', { enum: ['coop', 'versus', 'solo'] }),
	multijoueur: integer('multijoueur', { mode: 'boolean' }),
	/** Vide = inconnu (Steam ne le donne pas, il se règle à la main). */
	joueursMax: integer('joueurs_max'),
	/** Genres séparés par « · ». */
	genres: text('genres'),
	gratuit: integer('gratuit', { mode: 'boolean' }).notNull().default(false),
	/** Date de la dernière lecture de la fiche sur le Steam Store (vide = jamais). */
	detailsLe: integer('details_le')
});

export const possessions = sqliteTable(
	'possessions',
	{
		membreId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		steamAppId: integer('steam_app_id').notNull(),
		importeLe: integer('importe_le').notNull()
	},
	(t) => [primaryKey({ columns: [t.membreId, t.steamAppId] }), index('possessions_app').on(t.steamAppId)]
);

/**
 * Relevé du temps de jeu Steam, fait à chaque synchro (la nuit). Steam ne donne que le
 * total depuis toujours : on garde ce total, et seulement les jours où il a bougé.
 * Le temps joué un jour donné = son total moins le relevé précédent du même jeu.
 * Le premier relevé d'un membre sert de point de départ : il note tous ses jeux, même
 * à 0 minute. Ensuite, un jeu sans relevé précédent est un jeu nouveau, parti de 0.
 */
export const relevesTempsJeu = sqliteTable(
	'releves_temps_jeu',
	{
		membreId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		steamAppId: integer('steam_app_id').notNull(),
		/** Jour du relevé, AAAA-MM-JJ (heure de Paris). */
		jour: text('jour').notNull(),
		/** Total depuis toujours, en minutes (playtime_forever de Steam). */
		minutesTotal: integer('minutes_total').notNull()
	},
	(t) => [primaryKey({ columns: [t.membreId, t.steamAppId, t.jour] }), index('releves_temps_jeu_jour').on(t.jour)]
);

/**
 * Semaines de vacances de chacun (page Vacances, membres seulement). Une ligne par semaine
 * marquée ; pas de ligne = rien d'indiqué. Les semaines passées restent pour l'historique.
 */
export const vacances = sqliteTable(
	'vacances',
	{
		membreId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		/** Semaine ISO, « 2027-W15 » (du lundi au dimanche). */
		semaine: text('semaine').notNull(),
		etat: text('etat', { enum: ['oui', 'peut_etre'] }).notNull(),
		modifieLe: integer('modifie_le').notNull()
	},
	(t) => [primaryKey({ columns: [t.membreId, t.semaine] }), index('vacances_semaine').on(t.semaine)]
);

/**
 * Clips de jeux et captures d'écran (rubrique Clips, membres seulement).
 * Un envoi garde d'abord le fichier d'origine (`original`) ; la file de traitement le compresse
 * (vidéo H.264, image WebP), remplit `fichier` et efface l'original.
 */
export const clips = sqliteTable(
	'clips',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		type: text('type', { enum: ['video', 'image'] }).notNull(),
		titre: text('titre').notNull(),
		/** Jeu, en texte libre (pour filtrer la galerie). */
		jeu: text('jeu'),
		/** Vide si le membre a été supprimé : le clip reste. */
		auteurId: integer('auteur_id').references(() => membres.id, { onDelete: 'set null' }),
		etat: text('etat', { enum: ['attente', 'traitement', 'pret', 'erreur'] }).notNull().default('attente'),
		erreur: text('erreur'),
		/** Fichier d'origine, gardé jusqu'à la fin du traitement. */
		original: text('original'),
		/** Fichier servi une fois traité. */
		fichier: text('fichier'),
		vignette: text('vignette'),
		typeMime: text('type_mime').notNull(),
		nomOriginal: text('nom_original').notNull(),
		/** Place prise sur le disque (original, fichier traité et vignette), pour le quota. */
		taille: integer('taille').notNull(),
		tailleOriginale: integer('taille_originale').notNull(),
		/** Durée en secondes (vidéos). */
		duree: real('duree'),
		largeur: integer('largeur'),
		hauteur: integer('hauteur'),
		creeLe: integer('cree_le').notNull(),
		pretLe: integer('pret_le'),
		/** Annoncer le clip dans le salon Discord des clips quand il est prêt. */
		annoncer: integer('annoncer', { mode: 'boolean' }).notNull().default(true),
		/** Dernier envoi du clip lui-même sur Discord (bouton « Envoyer sur Discord »). */
		discordLe: integer('discord_le'),
		discordParId: integer('discord_par_id').references(() => membres.id, { onDelete: 'set null' }),
		/** Les liens de partage créés avant cette date ne marchent plus. */
		partagesCoupesLe: integer('partages_coupes_le'),
		/** Publier le clip lui-même dans le salon Discord quand il est prêt (envoi depuis le PC). */
		publierDiscord: integer('publier_discord', { mode: 'boolean' }).notNull().default(false)
	},
	(t) => [index('clips_cree').on(t.creeLe), index('clips_etat').on(t.etat)]
);

/**
 * Jeton personnel d'envoi de clips depuis le PC (ShareX, script) : un par membre.
 * Seule son empreinte SHA-256 est gardée ; le jeton n'est montré qu'à sa création.
 */
export const jetonsClips = sqliteTable('jetons_clips', {
	membreId: integer('membre_id')
		.primaryKey()
		.references(() => membres.id, { onDelete: 'cascade' }),
	empreinte: text('empreinte').notNull().unique(),
	/** Début du jeton (« nhc_AbCd »), pour le reconnaître sur la page Compte. */
	debut: text('debut').notNull(),
	/** Publier aussi le clip lui-même dans le salon Discord, et pas seulement l'annonce. */
	discord: integer('discord', { mode: 'boolean' }).notNull().default(false),
	creeLe: integer('cree_le').notNull(),
	utiliseLe: integer('utilise_le')
});

/**
 * Abonnement iCal à l'Agenda, un par membre. L'adresse est signée avec la clé du hub :
 * changer de lien augmente la version, et l'ancienne adresse ne marche plus.
 */
export const abonnementsAgenda = sqliteTable('abonnements_agenda', {
	membreId: integer('membre_id')
		.primaryKey()
		.references(() => membres.id, { onDelete: 'cascade' }),
	version: integer('version').notNull().default(1),
	/** Vide = abonnement coupé (on garde la version pour que les anciens liens restent morts). */
	actif: integer('actif', { mode: 'boolean' }).notNull().default(true),
	creeLe: integer('cree_le').notNull(),
	/** Dernière lecture du flux par l'application d'agenda. */
	luLe: integer('lu_le')
});

/** « Top » d'un membre sur un clip (un par membre). */
export const topsClip = sqliteTable(
	'tops_clip',
	{
		clipId: integer('clip_id')
			.notNull()
			.references(() => clips.id, { onDelete: 'cascade' }),
		membreId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		creeLe: integer('cree_le').notNull()
	},
	(t) => [primaryKey({ columns: [t.clipId, t.membreId] })]
);

/** Commentaires courts sous un clip. */
export const commentairesClip = sqliteTable(
	'commentaires_clip',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		clipId: integer('clip_id')
			.notNull()
			.references(() => clips.id, { onDelete: 'cascade' }),
		auteurId: integer('auteur_id').references(() => membres.id, { onDelete: 'set null' }),
		texte: text('texte').notNull(),
		creeLe: integer('cree_le').notNull()
	},
	(t) => [index('commentaires_clip_clip').on(t.clipId, t.creeLe)]
);

export const envies = sqliteTable(
	'envies',
	{
		membreId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		steamAppId: integer('steam_app_id').notNull(),
		date: integer('date').notNull()
	},
	(t) => [primaryKey({ columns: [t.membreId, t.steamAppId] })]
);

export const tirages = sqliteTable('tirages', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	date: integer('date').notNull(),
	lancePar: integer('lance_par').references(() => membres.id, { onDelete: 'set null' }),
	/** Identifiants des membres présents, en JSON. */
	joueursPresents: text('joueurs_presents').notNull(),
	steamAppIdTire: integer('steam_app_id_tire').notNull(),
	valide: integer('valide', { mode: 'boolean' }).notNull().default(false)
});

/**
 * Réglages locaux d'un serveur Pelican. Les droits viennent de Pelican :
 * cette table ne sert qu'à l'affichage (jeu lié, adresse, sonde GameDig).
 */
export const serveurs = sqliteTable('serveurs', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	identifiantPelican: text('identifiant_pelican').notNull().unique(),
	nom: text('nom'),
	jeuId: integer('jeu_id').references(() => jeux.id, { onDelete: 'set null' }),
	adresseConnexion: text('adresse_connexion'),
	/** Type de jeu GameDig (ex. « minecraft », « valheim ») pour lister les joueurs connectés. */
	gamedigType: text('gamedig_type'),
	/** Arrêt automatique après tant de minutes sans joueur (vide = jamais). Demande un type GameDig. */
	arretAutoMinutes: integer('arret_auto_minutes'),
	/** Admin dont la clé Sakura Panel sert à l'arrêt automatique (celui qui l'a réglé). */
	arretAutoParId: integer('arret_auto_par_id').references(() => membres.id, { onDelete: 'set null' }),
	/** Depuis quand le serveur tourne sans personne (vide = quelqu'un est connecté, ou il est arrêté). */
	videDepuis: integer('vide_depuis')
});

/** Journal d'audit des actions serveur faites depuis le hub. Jamais modifié. */
export const actionsServeur = sqliteTable(
	'actions_serveur',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		identifiantPelican: text('identifiant_pelican').notNull(),
		nomServeur: text('nom_serveur').notNull(),
		membreId: integer('membre_id').references(() => membres.id, { onDelete: 'set null' }),
		action: text('action', {
			enum: ['demarrer', 'arreter', 'redemarrer', 'commande', 'sauvegarde', 'arret_auto']
		}).notNull(),
		resultat: text('resultat', { enum: ['ok', 'erreur'] }).notNull(),
		message: text('message'),
		date: integer('date').notNull()
	},
	(t) => [index('actions_serveur_date').on(t.date)]
);

// --- Films & séries ---

/** Fiche d'un film ou d'une série, recopiée de TMDB (cache local, relu de temps en temps). */
export const titres = sqliteTable(
	'titres',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		tmdbId: integer('tmdb_id').notNull(),
		type: text('type', { enum: ['film', 'serie'] }).notNull(),
		titre: text('titre').notNull(),
		titreOriginal: text('titre_original'),
		annee: integer('annee'),
		/** Chemin de l'affiche chez TMDB (ex. « /abc.jpg »). */
		affiche: text('affiche'),
		resume: text('resume'),
		/** Genres, en JSON (liste de libellés). */
		genres: text('genres').notNull().default('[]'),
		/** Durée en minutes : celle du film, ou celle d'un épisode pour une série. */
		duree: integer('duree'),
		/** Saisons d'une série, en JSON : [{ numero, nom, episodes }] (saisons spéciales exclues). */
		saisons: text('saisons').notNull().default('[]'),
		majLe: integer('maj_le').notNull().default(maintenant)
	},
	(t) => [uniqueIndex('titres_tmdb').on(t.type, t.tmdbId)]
);

/** Épisodes d'une saison (noms et durées), lus chez TMDB à la première ouverture. */
export const saisonsTitre = sqliteTable(
	'saisons_titre',
	{
		titreId: integer('titre_id')
			.notNull()
			.references(() => titres.id, { onDelete: 'cascade' }),
		numero: integer('numero').notNull(),
		/** En JSON : [{ numero, nom, duree }]. */
		episodes: text('episodes').notNull(),
		majLe: integer('maj_le').notNull().default(maintenant)
	},
	(t) => [primaryKey({ columns: [t.titreId, t.numero] })]
);

/** La watchlist de chaque membre : statut, note et avis. */
export const watchlist = sqliteTable(
	'watchlist',
	{
		membreId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		titreId: integer('titre_id')
			.notNull()
			.references(() => titres.id, { onDelete: 'cascade' }),
		statut: text('statut', { enum: ['avoir', 'cours', 'vu'] }).notNull().default('avoir'),
		/** Note de 1 à 5, vide sans note. */
		note: integer('note'),
		/** Un mot pour la bande, visible sur la fiche. */
		avis: text('avis'),
		ajouteLe: integer('ajoute_le').notNull().default(maintenant),
		/** Date du passage à « Vu ». */
		finiLe: integer('fini_le'),
		majLe: integer('maj_le').notNull().default(maintenant)
	},
	(t) => [primaryKey({ columns: [t.membreId, t.titreId] }), index('watchlist_titre').on(t.titreId)]
);

/** Épisodes vus par un membre. */
export const episodesVus = sqliteTable(
	'episodes_vus',
	{
		membreId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		titreId: integer('titre_id')
			.notNull()
			.references(() => titres.id, { onDelete: 'cascade' }),
		saison: integer('saison').notNull(),
		episode: integer('episode').notNull(),
		vuLe: integer('vu_le').notNull().default(maintenant)
	},
	(t) => [primaryKey({ columns: [t.membreId, t.titreId, t.saison, t.episode] })]
);

/** « Conseiller à un pote » : un titre envoyé par un membre à un autre. */
export const conseils = sqliteTable(
	'conseils',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		deId: integer('de_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		aId: integer('a_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		titreId: integer('titre_id')
			.notNull()
			.references(() => titres.id, { onDelete: 'cascade' }),
		message: text('message'),
		creeLe: integer('cree_le').notNull().default(maintenant)
	},
	(t) => [index('conseils_destinataire').on(t.aId)]
);

/** Watch list commune : les titres que la bande veut regarder ensemble (un par titre). */
export const listeCommune = sqliteTable(
	'liste_commune',
	{
		titreId: integer('titre_id')
			.primaryKey()
			.references(() => titres.id, { onDelete: 'cascade' }),
		proposeParId: integer('propose_par_id').references(() => membres.id, { onDelete: 'set null' }),
		statut: text('statut', { enum: ['avoir', 'cours', 'vu'] }).notNull().default('avoir'),
		ajouteLe: integer('ajoute_le').notNull().default(maintenant),
		/** Date du passage à « Vu ensemble ». */
		finiLe: integer('fini_le')
	},
	(t) => [index('liste_commune_statut').on(t.statut)]
);

/** Votes pour la prochaine soirée : 3 par membre parmi les titres pas encore vus. */
export const votesTitre = sqliteTable(
	'votes_titre',
	{
		membreId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		titreId: integer('titre_id')
			.notNull()
			.references(() => listeCommune.titreId, { onDelete: 'cascade' }),
		creeLe: integer('cree_le').notNull().default(maintenant)
	},
	(t) => [primaryKey({ columns: [t.membreId, t.titreId] }), index('votes_titre_titre').on(t.titreId)]
);

/** « Je l'ai déjà vu » sur un titre de la liste commune. */
export const dejaVus = sqliteTable(
	'deja_vus',
	{
		membreId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		titreId: integer('titre_id')
			.notNull()
			.references(() => listeCommune.titreId, { onDelete: 'cascade' })
	},
	(t) => [primaryKey({ columns: [t.membreId, t.titreId] })]
);

/** Soirées programmées : une par date, avec ou sans titre choisi. */
export const soirees = sqliteTable(
	'soirees',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		/** Jour, au format AAAA-MM-JJ (heure de Paris). */
		date: text('date').notNull(),
		/** Heure, au format HH:MM. */
		heure: text('heure').notNull().default('21:00'),
		/** « En ligne », « Chez Inès »… */
		lieu: text('lieu').notNull().default('En ligne'),
		titreId: integer('titre_id').references(() => titres.id, { onDelete: 'set null' }),
		/** Précision libre, ex. « Épisodes 3 et 4 ». */
		note: text('note'),
		creeParId: integer('cree_par_id').references(() => membres.id, { onDelete: 'set null' }),
		creeLe: integer('cree_le').notNull().default(maintenant)
	},
	(t) => [uniqueIndex('soirees_date').on(t.date)]
);

/** « Je viens » à une soirée. */
export const presencesSoiree = sqliteTable(
	'presences_soiree',
	{
		soireeId: integer('soiree_id')
			.notNull()
			.references(() => soirees.id, { onDelete: 'cascade' }),
		membreId: integer('membre_id')
			.notNull()
			.references(() => membres.id, { onDelete: 'cascade' }),
		creeLe: integer('cree_le').notNull().default(maintenant)
	},
	(t) => [primaryKey({ columns: [t.soireeId, t.membreId] })]
);

/** Épisodes d'une série de la liste commune vus ensemble. */
export const episodesVusEnsemble = sqliteTable(
	'episodes_vus_ensemble',
	{
		titreId: integer('titre_id')
			.notNull()
			.references(() => listeCommune.titreId, { onDelete: 'cascade' }),
		saison: integer('saison').notNull(),
		episode: integer('episode').notNull(),
		vuLe: integer('vu_le').notNull().default(maintenant)
	},
	(t) => [primaryKey({ columns: [t.titreId, t.saison, t.episode] })]
);

/** Fichiers & applis : un projet par jeu (ou « Essentiels »), avec ses étapes d'installation. */
export const projets = sqliteTable('projets', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	/** Morceau d'adresse : /fichiers/<slug>. */
	slug: text('slug').notNull().unique(),
	nom: text('nom').notNull(),
	sousTitre: text('sous_titre'),
	/** En-tête de la page : logo et titre, logo seul ou titre seul. */
	affichage: text('affichage', { enum: ['logo_titre', 'logo', 'titre'] }).notNull().default('logo_titre'),
	/** Étapes d'installation, en JSON (liste de textes). */
	etapes: text('etapes').notNull().default('[]'),
	/** Images envoyées sur le hub (noms dans le dossier des fichiers, sous images/). */
	banniere: text('banniere'),
	logo: text('logo'),
	vignette: text('vignette'),
	creeParId: integer('cree_par_id').references(() => membres.id, { onDelete: 'set null' }),
	creeLe: integer('cree_le').notNull().default(maintenant),
	majLe: integer('maj_le').notNull().default(maintenant)
});

/** Un fichier d'un projet : envoyé sur le hub, ou lien vers le site officiel. */
export const fichiers = sqliteTable(
	'fichiers',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		projetId: integer('projet_id')
			.notNull()
			.references(() => projets.id, { onDelete: 'cascade' }),
		nom: text('nom').notNull(),
		type: text('type', { enum: ['appli', 'mod', 'config'] }).notNull().default('appli'),
		version: text('version'),
		/** Plateformes, en JSON : win, mac, linux, android. */
		plateformes: text('plateformes').notNull().default('[]'),
		/** Note d'installation, ex. « Dézippe dans le dossier mods ». */
		note: text('note'),
		/** Lien externe (sinon fichier hébergé). */
		lien: text('lien'),
		/** Fichier hébergé : nom sur le disque, nom d'origine, taille en octets et type. */
		stockage: text('stockage'),
		nomOriginal: text('nom_original'),
		taille: integer('taille'),
		typeMime: text('type_mime'),
		ajouteParId: integer('ajoute_par_id').references(() => membres.id, { onDelete: 'set null' }),
		ajouteLe: integer('ajoute_le').notNull().default(maintenant),
		majLe: integer('maj_le').notNull().default(maintenant)
	},
	(t) => [index('fichiers_projet').on(t.projetId)]
);

export type Membre = typeof membres.$inferSelect;
export type Clip = typeof clips.$inferSelect;
export type JeuSteam = typeof jeuxSteam.$inferSelect;
export type Titre = typeof titres.$inferSelect;
export type Soiree = typeof soirees.$inferSelect;
export type Projet = typeof projets.$inferSelect;
export type Fichier = typeof fichiers.$inferSelect;
export type TemplateScore = typeof templatesScore.$inferSelect;
export type SectionScore = typeof sectionsScore.$inferSelect;
export type CritereScore = typeof criteresScore.$inferSelect;

// --- Automatisations ---

/** Tâches planifiées du hub : dernier jour où chacune a tourné, pour ne la lancer qu'une fois par jour. */
export const tachesPlanifiees = sqliteTable('taches_planifiees', {
	nom: text('nom').primaryKey(),
	/** Jour (AAAA-MM-JJ, heure de Paris) du dernier passage. */
	dernierJour: text('dernier_jour').notNull(),
	derniereExecution: integer('derniere_execution').notNull(),
	/** Résumé lisible du dernier passage (« 5 membres à jour », « erreur : … »). */
	resultat: text('resultat')
});
