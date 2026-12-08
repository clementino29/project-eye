CREATE TABLE `criteres_score` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`section_id` integer NOT NULL,
	`ordre` integer DEFAULT 0 NOT NULL,
	`libelle` text NOT NULL,
	`type` text DEFAULT 'compteur' NOT NULL,
	`points_quarts` integer NOT NULL,
	`attribution` text,
	FOREIGN KEY (`section_id`) REFERENCES `sections_score`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `criteres_score_section` ON `criteres_score` (`section_id`);--> statement-breakpoint
CREATE TABLE `detenteurs_titre` (
	`critere_id` integer PRIMARY KEY NOT NULL,
	`partie_id` integer NOT NULL,
	`membre_id` integer NOT NULL,
	`reclame_le` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`par` text NOT NULL,
	FOREIGN KEY (`critere_id`) REFERENCES `criteres_score`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`partie_id`) REFERENCES `parties`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`membre_id`) REFERENCES `membres`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `detenteurs_titre_partie` ON `detenteurs_titre` (`partie_id`);--> statement-breakpoint
CREATE TABLE `historique_partie` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`partie_id` integer NOT NULL,
	`date` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`auteur_id` integer,
	`action` text NOT NULL,
	`donnees` text DEFAULT '{}' NOT NULL,
	FOREIGN KEY (`partie_id`) REFERENCES `parties`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`auteur_id`) REFERENCES `membres`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `historique_partie_partie` ON `historique_partie` (`partie_id`,`date`);--> statement-breakpoint
CREATE TABLE `sections_score` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`template_id` integer,
	`partie_id` integer,
	`ordre` integer DEFAULT 0 NOT NULL,
	`nom` text NOT NULL,
	`mode` text NOT NULL,
	FOREIGN KEY (`template_id`) REFERENCES `templates_score`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`partie_id`) REFERENCES `parties`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sections_score_template` ON `sections_score` (`template_id`);--> statement-breakpoint
CREATE INDEX `sections_score_partie` ON `sections_score` (`partie_id`);--> statement-breakpoint
CREATE TABLE `templates_score` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nom` text NOT NULL,
	`jeu` text NOT NULL,
	`cree_par_id` integer,
	`cree_le` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`modifie_le` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`cree_par_id`) REFERENCES `membres`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `valeurs_feuille` (
	`partie_id` integer NOT NULL,
	`membre_id` integer NOT NULL,
	`critere_id` integer NOT NULL,
	`valeur` integer DEFAULT 0 NOT NULL,
	`maj_le` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	PRIMARY KEY(`critere_id`, `membre_id`),
	FOREIGN KEY (`partie_id`) REFERENCES `parties`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`membre_id`) REFERENCES `membres`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`critere_id`) REFERENCES `criteres_score`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `valeurs_feuille_partie` ON `valeurs_feuille` (`partie_id`);--> statement-breakpoint
ALTER TABLE `parties` ADD `jaquette` text;--> statement-breakpoint
ALTER TABLE `parties` ADD `cree_par_id` integer REFERENCES membres(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `parties` ADD `a_feuille` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `parties` ADD `template_source_id` integer REFERENCES templates_score(id) ON DELETE set null;--> statement-breakpoint

-- Jaquettes : copiées depuis la liste des jeux avant de couper le lien (migration suivante).
UPDATE `parties` SET `jaquette` = (SELECT `image` FROM `jeux` WHERE `jeux`.`id` = `parties`.`jeu_id`) WHERE `jeu_id` IS NOT NULL;--> statement-breakpoint
-- Template de départ : le barème du tableur « Shrimpy » (Civilization VI).
INSERT INTO `templates_score` (`nom`, `jeu`) VALUES ('Civ VI · barème Shrimpy', 'Civilization VI');--> statement-breakpoint
INSERT INTO `sections_score` (`template_id`, `ordre`, `nom`, `mode`) VALUES ((SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy'), 0, 'Solo', 'solo'), ((SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy'), 1, 'Titres', 'unique'), ((SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy'), 2, 'Malus', 'solo');--> statement-breakpoint
INSERT INTO `criteres_score` (`section_id`, `ordre`, `libelle`, `type`, `points_quarts`, `attribution`) VALUES
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Solo'), 0, 'Villes converties à ta religion', 'compteur', 2, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Solo'), 1, 'Camps barbares dissous', 'compteur', 2, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Solo'), 2, 'Cités-états dont tu es suzerain', 'compteur', 2, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Solo'), 3, 'Cités-états annexées', 'compteur', 2, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Solo'), 4, 'Merveilles construites', 'compteur', 4, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Solo'), 5, 'Âges d''or', 'compteur', 4, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Solo'), 6, 'Merveilles naturelles dans l''empire', 'compteur', 8, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Solo'), 7, 'Coloniser le Nouveau Monde', 'oui_non', 8, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Solo'), 8, '1re unité marine', 'oui_non', 8, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Solo'), 9, '1re unité aérienne', 'oui_non', 12, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Solo'), 10, 'Civilisation aléatoire', 'oui_non', 12, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Solo'), 11, 'Âges héroïques', 'compteur', 12, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Solo'), 12, 'Alliances niveau 1', 'compteur', 1, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Solo'), 13, 'Alliances niveau 2', 'compteur', 2, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Solo'), 14, 'Alliances niveau 3', 'compteur', 4, NULL);--> statement-breakpoint
INSERT INTO `criteres_score` (`section_id`, `ordre`, `libelle`, `type`, `points_quarts`, `attribution`) VALUES
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 0, '1re merveille de la partie', 'compteur', 20, 'reclamation'),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 1, 'Le moins de villes', 'compteur', 20, 'reclamation'),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 2, 'Le plus de score', 'compteur', 12, 'reclamation'),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 3, 'Le plus de science', 'compteur', 12, 'reclamation'),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 4, 'Le plus de culture', 'compteur', 12, 'reclamation'),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 5, 'Le plus de foi', 'compteur', 12, 'reclamation'),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 6, 'Le plus d''or', 'compteur', 12, 'reclamation'),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 7, 'Le plus de routes commerciales', 'compteur', 12, 'reclamation'),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 8, 'Le plus de ressources de luxe différentes', 'compteur', 12, 'reclamation'),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 9, 'Le plus de personnages illustres', 'compteur', 12, 'reclamation'),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 10, 'Le plus de merveilles', 'compteur', 12, 'reclamation'),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 11, 'Ville la plus peuplée', 'compteur', 8, 'reclamation'),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 12, 'Le plus de chefs-d''œuvre', 'compteur', 8, 'reclamation'),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 13, 'Plus gros stock de ressources stratégiques', 'compteur', 8, 'reclamation'),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 14, 'Suzerain du plus de cités-états', 'compteur', 4, 'reclamation'),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 15, 'A annexé le plus de cités-états', 'compteur', 4, 'reclamation'),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Titres'), 16, 'A produit le plus de CO₂', 'compteur', -8, 'admin');--> statement-breakpoint
INSERT INTO `criteres_score` (`section_id`, `ordre`, `libelle`, `type`, `points_quarts`, `attribution`) VALUES
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Malus'), 0, 'Ères avec l''armée la plus puissante', 'compteur', -2, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Malus'), 1, 'Villes malheureuses (min. −2)', 'compteur', -2, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Malus'), 2, 'Villes capturées (hors cités-états)', 'compteur', -6, NULL),
	((SELECT `id` FROM `sections_score` WHERE `template_id` = (SELECT `id` FROM `templates_score` WHERE `nom` = 'Civ VI · barème Shrimpy') AND `nom` = 'Malus'), 3, 'Ogives nucléaires ou robots produits', 'compteur', -10, NULL);
