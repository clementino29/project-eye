CREATE TABLE `abonnements_agenda` (
	`membre_id` integer PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`actif` integer DEFAULT true NOT NULL,
	`cree_le` integer NOT NULL,
	`lu_le` integer,
	FOREIGN KEY (`membre_id`) REFERENCES `membres`(`id`) ON UPDATE no action ON DELETE cascade
);
