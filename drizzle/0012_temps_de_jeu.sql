CREATE TABLE `releves_temps_jeu` (
	`membre_id` integer NOT NULL,
	`steam_app_id` integer NOT NULL,
	`jour` text NOT NULL,
	`minutes_total` integer NOT NULL,
	PRIMARY KEY(`membre_id`, `steam_app_id`, `jour`),
	FOREIGN KEY (`membre_id`) REFERENCES `membres`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `releves_temps_jeu_jour` ON `releves_temps_jeu` (`jour`);