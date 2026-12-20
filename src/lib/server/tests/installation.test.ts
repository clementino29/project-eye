// Installation sur téléphone : manifeste, icônes, service worker et écran hors ligne.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const statique = path.resolve('static');
const lire = (f: string) => fs.readFileSync(path.join(statique, f));
/** Largeur et hauteur d'un PNG (bloc IHDR). */
const taillePng = (b: Buffer) => (b.subarray(1, 4).toString() === 'PNG' ? `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}` : null);

describe('manifeste', () => {
	const m = JSON.parse(lire('manifest.webmanifest').toString());
	it('décrit une application plein écran en français', () => {
		expect(m).toMatchObject({ name: 'Nohriancons', lang: 'fr', start_url: '/', scope: '/', display: 'standalone' });
		expect(m.background_color).toBe('#0d0b0a');
	});
	it('a des icônes qui existent, à la bonne taille, dont une « maskable »', () => {
		for (const i of m.icons) expect(taillePng(lire(i.src.slice(1)))).toBe(i.sizes);
		expect(m.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true);
		expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
		expect(taillePng(lire('icones/apple-touch-icon.png'))).toBe('180x180');
	});
	it('ses raccourcis mènent à des pages du hub', () => {
		for (const r of m.shortcuts) expect(fs.existsSync(path.resolve('src/routes', `.${r.url}`, '+page.svelte'))).toBe(true);
	});
	it('est annoncé dans app.html', () => {
		const html = fs.readFileSync('src/app.html', 'utf8');
		expect(html).toContain('rel="manifest"');
		expect(html).toContain('apple-touch-icon.png');
	});
});

describe('service worker', () => {
	const code = lire('sw.js').toString();
	/** Charge sw.js dans un faux contexte de service worker et renvoie ses écouteurs. */
	function charger() {
		const ecouteurs: Record<string, (e: unknown) => void> = {};
		const self = { location: { origin: 'https://hub.exemple.fr' }, addEventListener: (t: string, f: (e: unknown) => void) => (ecouteurs[t] = f) };
		const caches = { match: async (r: string) => (r === '/hors-ligne.html' ? 'ÉCRAN HORS LIGNE' : undefined) };
		vm.runInNewContext(code, { self, URL, caches, fetch: () => Promise.reject(new Error('hors ligne')) });
		return ecouteurs;
	}
	it('se charge et écoute install, activate et fetch', () => {
		expect(Object.keys(charger()).sort()).toEqual(['activate', 'fetch', 'install']);
	});
	it('met en cache des fichiers qui existent', () => {
		const bloc = /addAll\(\[([^\]]+)\]\)/.exec(code)![1];
		expect(bloc).toContain('HORS_LIGNE');
		expect(code).toContain("const HORS_LIGNE = '/hors-ligne.html'");
		const liste = ['/hors-ligne.html', ...bloc.match(/'[^']+'/g)!.map((s) => s.slice(1, -1))];
		for (const f of liste) expect(fs.existsSync(path.join(statique, f)), f).toBe(true);
	});
	it('ne touche ni aux envois, ni aux données, ni aux clips', () => {
		const { fetch } = charger();
		for (const [methode, url, mode] of [
			['POST', 'https://hub.exemple.fr/clips/envoi', 'cors'],
			['GET', 'https://hub.exemple.fr/clips/media/1', 'no-cors'],
			['GET', 'https://hub.exemple.fr/agenda/__data.json', 'cors'],
			['GET', 'https://hub.exemple.fr/agenda/ical/1.1.x.ics', 'cors'],
			['GET', 'https://autre.fr/_app/immutable/x.js', 'cors']
		]) {
			let repondu = false;
			fetch({ request: { method: methode, url, mode }, respondWith: () => (repondu = true) });
			expect(repondu, url).toBe(false);
		}
	});
	it('sans réseau, une page affiche l’écran hors ligne', async () => {
		const { fetch } = charger();
		let reponse: Promise<unknown> | null = null;
		fetch({ request: { method: 'GET', url: 'https://hub.exemple.fr/agenda', mode: 'navigate' }, respondWith: (p: Promise<unknown>) => (reponse = p) });
		expect(await reponse).toBe('ÉCRAN HORS LIGNE');
	});
	it('l’écran hors ligne se suffit à lui-même', () => {
		const html = lire('hors-ligne.html').toString();
		expect(html).toContain('Pas de connexion');
		const liens = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
		for (const l of liens) {
			expect(l.startsWith('/')).toBe(true);
			expect(code).toContain(`'${l}'`);
		}
	});
});
