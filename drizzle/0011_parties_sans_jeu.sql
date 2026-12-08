PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_parties` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`jeu_nom` text NOT NULL,
	`nom` text NOT NULL,
	`statut` text DEFAULT 'en_cours' NOT NULL,
	`tours_max` integer,
	`serveur_id` integer,
	`prochaine_session` text,
	`heure_session` text,
	`jaquette` text,
	`cree_par_id` integer,
	`a_feuille` integer DEFAULT false NOT NULL,
	`template_source_id` integer,
	`creee_le` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`serveur_id`) REFERENCES `serveurs`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`cree_par_id`) REFERENCES `membres`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`template_source_id`) REFERENCES `templates_score`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_parties`("id", "jeu_nom", "nom", "statut", "tours_max", "serveur_id", "prochaine_session", "heure_session", "jaquette", "cree_par_id", "a_feuille", "template_source_id", "creee_le") SELECT "id", "jeu_nom", "nom", "statut", "tours_max", "serveur_id", "prochaine_session", "heure_session", "jaquette", "cree_par_id", "a_feuille", "template_source_id", "creee_le" FROM `parties`;--> statement-breakpoint
DROP TABLE `parties`;--> statement-breakpoint
ALTER TABLE `__new_parties` RENAME TO `parties`;--> statement-breakpoint
PRAGMA foreign_keys=ON;