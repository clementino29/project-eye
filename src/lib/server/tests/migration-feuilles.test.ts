// Migrations 0010 et 0011 (feuilles de score) : la jaquette est copiée dans la partie,
// le lien avec la liste des jeux disparaît sans perte, et le template Shrimpy est créé.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type Database from 'better-sqlite3';
import { ouvrirBase } from '../db/index.ts';

const brute = (f: string) => (ouvrirBase(f) as unknown as { $client: Database.Database }).$client;

const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-migration-feuilles-'));
const ancien = path.join(dossier, 'drizzle-0009');
const fichier = path.join(dossier, 'hub.db');
const avant = process.env.MIGRATIONS_PATH;

afterAll(() => {
	process.env.MIGRATIONS_PATH = avant;
	fs.rmSync(dossier, { recursive: true, force: true });
});

describe('migrations des feuilles de score', () => {
	it('copie la jaquette, coupe le lien avec la liste des jeux et garde les données', () => {
		fs.cpSync(path.resolve('drizzle'), ancien, { recursive: true });
		const journal = path.join(ancien, 'meta', '_journal.json');
		const j = JSON.parse(fs.readFileSync(journal, 'utf8'));
		j.entries = j.entries.filter((e: { tag: string }) => e.tag < '0010');
		fs.writeFileSync(journal, JSON.stringify(j));
		process.env.MIGRATIONS_PATH = ancien;
		const v9 = brute(fichier);
		v9.exec(`
			INSERT INTO membres (id, authentik_id, pseudo, nom) VALUES (1, 'a', 'lea', 'Léa'), (2, 'b', 'tom', 'Tom');
			INSERT INTO jeux (id, titre, image) VALUES (1, 'Civilization VI', 'https://exemple.fr/civ.jpg');
			INSERT INTO parties (id, jeu_nom, jeu_id, nom, statut) VALUES (1, 'Civilization VI', 1, 'Shrimpy', 'en_cours'), (2, 'Halo', NULL, 'Coop', 'terminee');
			INSERT INTO participations (partie_id, membre_id) VALUES (1, 1), (1, 2), (2, 1);
			INSERT INTO gagnants_partie (partie_id, membre_id) VALUES (2, 1);
			INSERT INTO sessions_partie (partie_id, date, tour_atteint) VALUES (1, '2026-11-20', 40);
		`);
		v9.close();

		process.env.MIGRATIONS_PATH = path.resolve('drizzle');
		const base = brute(fichier);
		const compte = (table: string) => (base.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
		expect(base.prepare('SELECT id, jaquette, cree_par_id, a_feuille FROM parties ORDER BY id').all()).toEqual([
			{ id: 1, jaquette: 'https://exemple.fr/civ.jpg', cree_par_id: null, a_feuille: 0 },
			{ id: 2, jaquette: null, cree_par_id: null, a_feuille: 0 }
		]);
		const colonnes = (base.prepare('PRAGMA table_info(parties)').all() as { name: string }[]).map((c) => c.name);
		expect(colonnes).not.toContain('jeu_id');
		expect(compte('participations')).toBe(3);
		expect(compte('gagnants_partie')).toBe(1);
		expect(compte('sessions_partie')).toBe(1);
		expect(compte('jeux')).toBe(1);
		expect(base.pragma('foreign_key_check')).toEqual([]);
		expect(fs.existsSync(`${fichier}.avant-migration-10.bak`)).toBe(true);
		base.close();
	});

	it('crée le template « Civ VI · barème Shrimpy » avec le barème du tableur', () => {
		process.env.MIGRATIONS_PATH = path.resolve('drizzle');
		const base = brute(':memory:');
		const t = base.prepare('SELECT id, nom, jeu, cree_par_id FROM templates_score').all() as { id: number }[];
		expect(t).toEqual([{ id: t[0].id, nom: 'Civ VI · barème Shrimpy', jeu: 'Civilization VI', cree_par_id: null }]);
		const sections = base
			.prepare(
				`SELECT s.nom, s.mode, count(c.id) AS n, sum(c.points_quarts) AS somme,
				        sum(c.type = 'oui_non') AS ouiNon, group_concat(DISTINCT c.attribution) AS attributions
				   FROM sections_score s JOIN criteres_score c ON c.section_id = s.id
				  WHERE s.template_id = ? GROUP BY s.id ORDER BY s.ordre`
			)
			.all(t[0].id);
		// Sommes en quarts de point : Solo 20,75 pts ; Titres 45 − 2 = 43 pts ; Malus −5 pts.
		expect(sections).toEqual([
			{ nom: 'Solo', mode: 'solo', n: 15, somme: 83, ouiNon: 4, attributions: null },
			{ nom: 'Titres', mode: 'unique', n: 17, somme: 172, ouiNon: 0, attributions: 'reclamation,admin' },
			{ nom: 'Malus', mode: 'solo', n: 4, somme: -20, ouiNon: 0, attributions: null }
		]);
		const co2 = base.prepare("SELECT points_quarts AS p, attribution AS a FROM criteres_score WHERE libelle = 'A produit le plus de CO₂'").get();
		expect(co2).toEqual({ p: -8, a: 'admin' });
		const ordres = base
			.prepare("SELECT c.libelle FROM criteres_score c JOIN sections_score s ON s.id = c.section_id WHERE s.nom = 'Solo' ORDER BY c.ordre")
			.all()
			.map((r) => (r as { libelle: string }).libelle);
		expect(ordres[0]).toBe('Villes converties à ta religion');
		expect(ordres[14]).toBe('Alliances niveau 3');
		base.close();
	});
});
