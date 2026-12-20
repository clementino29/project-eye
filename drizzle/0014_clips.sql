CREATE TABLE `clips` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`type` text NOT NULL,
	`titre` text NOT NULL,
	`jeu` text,
	`auteur_id` integer,
	`etat` text DEFAULT 'attente' NOT NULL,
	`erreur` text,
	`original` text,
	`fichier` text,
	`vignette` text,
	`type_mime` text NOT NULL,
	`nom_original` text NOT NULL,
	`taille` integer NOT NULL,
	`taille_originale` integer NOT NULL,
	`duree` real,
	`largeur` integer,
	`hauteur` integer,
	`cree_le` integer NOT NULL,
	`pret_le` integer,
	FOREIGN KEY (`auteur_id`) REFERENCES `membres`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `clips_cree` ON `clips` (`cree_le`);--> statement-breakpoint
CREATE INDEX `clips_etat` ON `clips` (`etat`);--> statement-breakpoint
ALTER TABLE `membres` ADD `depose_clips` integer DEFAULT false NOT NULL;