// Lecture de la configuration. Tous les secrets viennent de variables
// d'environnement (voir .env.example), jamais du code.
import fs from 'node:fs';
import path from 'node:path';

let charge = false;

function chargerFichierEnv() {
	if (charge) return;
	charge = true;
	// En développement, on lit le fichier .env s'il existe. En production
	// (Docker), les variables sont fournies par docker compose.
	if (fs.existsSync('.env') && typeof process.loadEnvFile === 'function') {
		try {
			process.loadEnvFile('.env');
		} catch {
			// fichier illisible : on garde l'environnement tel quel
		}
	}
}

function lire(nom: string): string | undefined {
	chargerFichierEnv();
	const v = process.env[nom];
	return v === undefined || v.trim() === '' ? undefined : v.trim();
}

/** « 2G », « 500M », « 1048576 » → octets (undefined si illisible). */
export function lireTaille(v: string | undefined) {
	const m = v?.trim().match(/^(\d+(?:[.,]\d+)?)\s*([kmgt]?)o?b?$/i);
	if (!m) return undefined;
	const facteur = { '': 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3, t: 1024 ** 4 }[m[2].toLowerCase() as '' | 'k' | 'm' | 'g' | 't'];
	return Math.round(Number(m[1].replace(',', '.')) * facteur);
}

function lireHeure(v: string | undefined, defaut: number) {
	const n = Number(v);
	return v !== undefined && Number.isInteger(n) && n >= 0 && n <= 23 ? n : defaut;
}

function sansSlashFinal(url: string | undefined) {
	return url?.replace(/\/+$/, '');
}

export const config = {
	get origine() {
		return sansSlashFinal(lire('ORIGIN')) ?? 'http://localhost:5173';
	},
	get cheminBase() {
		return lire('DATABASE_PATH') ?? './data/hub.db';
	},
	get cleChiffrement() {
		return lire('HUB_ENCRYPTION_KEY');
	},
	/** Facultatif : sans lui, le secret de Better Auth est dérivé de HUB_ENCRYPTION_KEY. */
	get betterAuthSecret() {
		return lire('BETTER_AUTH_SECRET');
	},
	/** Connexion de test sans Authentik, seulement en développement. */
	get connexionDev() {
		return lire('DEV_LOGIN') === '1';
	},
	authentik: {
		get issuer() {
			return lire('AUTHENTIK_ISSUER');
		},
		get clientId() {
			return lire('AUTHENTIK_CLIENT_ID');
		},
		get clientSecret() {
			return lire('AUTHENTIK_CLIENT_SECRET');
		},
		get groupeMembres() {
			return lire('AUTHENTIK_MEMBER_GROUP') ?? 'hub-membres';
		},
		get groupeAdmins() {
			return lire('AUTHENTIK_ADMIN_GROUP') ?? 'hub-admins';
		},
		/** Groupe qui peut ajouter des fichiers (en plus des admins). */
		get groupeFichiers() {
			return lire('AUTHENTIK_FILES_GROUP') ?? 'hub.files';
		},
		/** Groupe qui peut déposer des clips et des captures (en plus des admins). */
		get groupeClips() {
			return lire('AUTHENTIK_CLIPS_GROUP') ?? 'hub.clips';
		},
		/** Page où chacun modifie son nom, son e-mail et son pseudo. */
		get urlProfil() {
			const explicite = lire('AUTHENTIK_PROFILE_URL');
			if (explicite) return explicite;
			const issuer = lire('AUTHENTIK_ISSUER');
			if (!issuer) return undefined;
			try {
				return new URL('/if/user/#/settings', issuer).toString();
			} catch {
				return undefined;
			}
		},
		get configure() {
			return !!(lire('AUTHENTIK_ISSUER') && lire('AUTHENTIK_CLIENT_ID') && lire('AUTHENTIK_CLIENT_SECRET'));
		}
	},
	steam: {
		get cleApi() {
			return lire('STEAM_API_KEY');
		}
	},
	/** Annonces sur le serveur Discord du groupe, par un webhook (vide = pas d'annonce). */
	discord: {
		get webhook() {
			const v = lire('DISCORD_WEBHOOK_URL');
			return v && /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(v) ? v : undefined;
		},
		/** Salon dédié aux clips : annonces des nouveaux clips et bouton « Envoyer sur Discord ». */
		get webhookClips() {
			const v = lire('DISCORD_CLIPS_WEBHOOK_URL');
			return v && /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(v) ? v : undefined;
		},
		/** Rôle mentionné dans les annonces de la veille (vide = aucune mention). */
		get roleJoueurs() {
			const v = lire('DISCORD_ROLE_JOUEURS');
			return v && /^\d{17,20}$/.test(v) ? v : undefined;
		}
	},
	/** Tâches planifiées (heure de Paris) : synchro Steam de la nuit et annonces de la veille. */
	taches: {
		/** TACHES=0 les coupe ; en développement, elles ne tournent qu'avec TACHES=1. */
		actives(dev: boolean) {
			const v = lire('TACHES');
			return dev ? v === '1' : v !== '0';
		},
		get heureSteam() {
			return lireHeure(lire('HEURE_SYNCHRO_STEAM'), 5);
		},
		get heureAnnonces() {
			return lireHeure(lire('HEURE_ANNONCES'), 18);
		}
	},
	/** IGDB passe par une application Twitch (https://dev.twitch.tv/console/apps). */
	igdb: {
		get clientId() {
			return lire('IGDB_CLIENT_ID');
		},
		get secret() {
			return lire('IGDB_CLIENT_SECRET');
		},
		get configure() {
			return !!(lire('IGDB_CLIENT_ID') && lire('IGDB_CLIENT_SECRET'));
		}
	},
	/** TMDB (films et séries) : clé d'API v3 ou jeton de lecture v4, gratuits sur themoviedb.org. */
	tmdb: {
		get cle() {
			return lire('TMDB_API_KEY');
		},
		get configure() {
			return !!lire('TMDB_API_KEY');
		}
	},
	/** Fichiers & applis : dossier des fichiers envoyés et taille maximale d'un fichier. */
	fichiers: {
		/** Par défaut à côté de la base (/data/fichiers dans Docker). */
		get dossier() {
			return lire('FICHIERS_PATH') ?? path.join(path.dirname(lire('DATABASE_PATH') ?? './data/hub.db'), 'fichiers');
		},
		/** FICHIERS_TAILLE_MAX : en octets, ou avec une unité (500M, 2G). Par défaut 2 Go. */
		get tailleMax() {
			return lireTaille(lire('FICHIERS_TAILLE_MAX')) ?? 2 * 1024 ** 3;
		}
	},
	/** Clips & captures : dossier, taille maximale d'un envoi, place totale et compression. */
	clips: {
		/** Par défaut à côté de la base (/data/clips dans Docker). */
		get dossier() {
			return lire('CLIPS_PATH') ?? path.join(path.dirname(lire('DATABASE_PATH') ?? './data/hub.db'), 'clips');
		},
		/** CLIPS_TAILLE_MAX : un envoi, 1 Go par défaut. */
		get tailleMax() {
			return lireTaille(lire('CLIPS_TAILLE_MAX')) ?? 1024 ** 3;
		},
		/** CLIPS_QUOTA : place totale des clips et captures, 50 Go par défaut. */
		get quota() {
			return lireTaille(lire('CLIPS_QUOTA')) ?? 50 * 1024 ** 3;
		},
		/** Cœurs donnés à FFmpeg (CLIPS_FFMPEG_THREADS, 2 par défaut). */
		get threads() {
			const n = Number(lire('CLIPS_FFMPEG_THREADS'));
			return Number.isInteger(n) && n >= 1 && n <= 16 ? n : 2;
		}
	},
	pelican: {
		get url() {
			return sansSlashFinal(lire('PELICAN_URL'));
		},
		/** Page « Clés API » de Sakura Panel, pour le lien direct de la page Compte. */
		get urlClesApi() {
			const explicite = lire('PELICAN_API_KEYS_URL');
			if (explicite) return explicite;
			const base = sansSlashFinal(lire('PELICAN_URL'));
			return base ? `${base}/profile?tab=api-keys` : undefined;
		},
		/** Modèle d'adresse d'un serveur dans Pelican ; {id} est remplacé par l'identifiant court. */
		get modeleUrlServeur() {
			const explicite = lire('PELICAN_SERVER_URL_TEMPLATE');
			if (explicite) return explicite;
			const base = sansSlashFinal(lire('PELICAN_URL'));
			return base ? `${base}/server/{id}` : undefined;
		}
	},
	/** Lien « Planning » du menu (agenda partagé). Mettre PLANNING_URL=aucun pour le masquer. */
	get planningUrl() {
		const v = lire('PLANNING_URL');
		if (v === 'aucun') return null;
		return v ?? 'https://calendar.la-sikaverne.fr/';
	},
	kuma: {
		get url() {
			return sansSlashFinal(lire('KUMA_URL'));
		},
		get slug() {
			return lire('KUMA_STATUS_SLUG');
		}
	}
};
