CREATE TABLE `vacances` (
	`membre_id` integer NOT NULL,
	`semaine` text NOT NULL,
	`etat` text NOT NULL,
	`modifie_le` integer NOT NULL,
	PRIMARY KEY(`membre_id`, `semaine`),
	FOREIGN KEY (`membre_id`) REFERENCES `membres`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `vacances_semaine` ON `vacances` (`semaine`);