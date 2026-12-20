CREATE TABLE `jetons_clips` (
	`membre_id` integer PRIMARY KEY NOT NULL,
	`empreinte` text NOT NULL,
	`debut` text NOT NULL,
	`discord` integer DEFAULT false NOT NULL,
	`cree_le` integer NOT NULL,
	`utilise_le` integer,
	FOREIGN KEY (`membre_id`) REFERENCES `membres`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `jetons_clips_empreinte_unique` ON `jetons_clips` (`empreinte`);--> statement-breakpoint
ALTER TABLE `clips` ADD `publier_discord` integer DEFAULT false NOT NULL;