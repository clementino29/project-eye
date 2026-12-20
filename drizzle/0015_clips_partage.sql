CREATE TABLE `commentaires_clip` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`clip_id` integer NOT NULL,
	`auteur_id` integer,
	`texte` text NOT NULL,
	`cree_le` integer NOT NULL,
	FOREIGN KEY (`clip_id`) REFERENCES `clips`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`auteur_id`) REFERENCES `membres`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `commentaires_clip_clip` ON `commentaires_clip` (`clip_id`,`cree_le`);--> statement-breakpoint
CREATE TABLE `tops_clip` (
	`clip_id` integer NOT NULL,
	`membre_id` integer NOT NULL,
	`cree_le` integer NOT NULL,
	PRIMARY KEY(`clip_id`, `membre_id`),
	FOREIGN KEY (`clip_id`) REFERENCES `clips`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`membre_id`) REFERENCES `membres`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `clips` ADD `annoncer` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `clips` ADD `discord_le` integer;--> statement-breakpoint
ALTER TABLE `clips` ADD `discord_par_id` integer REFERENCES membres(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `clips` ADD `partages_coupes_le` integer;