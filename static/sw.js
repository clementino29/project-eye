// Service worker du hub : de quoi s'installer sur un téléphone et un écran propre hors ligne.
// Les pages ne sont jamais gardées (elles contiennent des données privées et changent sans
// cesse) : seuls les fichiers du site (scripts et styles versionnés, icônes, polices) le sont.
const VERSION = 'nohriancons-1';
const FICHIERS = `${VERSION}-fichiers`;
const HORS_LIGNE = '/hors-ligne.html';
const MAX_FICHIERS = 300;

self.addEventListener('install', (e) => {
	e.waitUntil(
		caches
			.open(FICHIERS)
			.then((c) => c.addAll([HORS_LIGNE, '/favicon.svg', '/icones/icone-192.png', '/images/logo-nhr.png']))
			.then(() => self.skipWaiting())
	);
});

self.addEventListener('activate', (e) => {
	e.waitUntil(
		caches
			.keys()
			.then((cles) => Promise.all(cles.filter((c) => !c.startsWith(VERSION)).map((c) => caches.delete(c))))
			.then(() => self.clients.claim())
	);
});

/** Fichiers qu'on peut garder : ceux de /_app/immutable ne changent jamais (leur nom change). */
const gardable = (url) =>
	url.origin === self.location.origin &&
	(url.pathname.startsWith('/_app/immutable/') || url.pathname.startsWith('/icones/') || url.pathname.startsWith('/fonts/') || url.pathname === '/favicon.svg' || url.pathname === '/images/logo-nhr.png');

async function garder(requete, reponse) {
	const cache = await caches.open(FICHIERS);
	await cache.put(requete, reponse);
	// Chaque mise à jour du hub ajoute des fichiers : on oublie les plus anciens.
	const cles = await cache.keys();
	for (const vieille of cles.slice(0, Math.max(0, cles.length - MAX_FICHIERS))) {
		if (!vieille.url.endsWith(HORS_LIGNE)) await cache.delete(vieille);
	}
}

self.addEventListener('fetch', (e) => {
	const requete = e.request;
	if (requete.method !== 'GET') return;
	const url = new URL(requete.url);

	// Pages : toujours le réseau ; sans réseau, l'écran hors ligne.
	if (requete.mode === 'navigate') {
		e.respondWith(fetch(requete).catch(() => caches.match(HORS_LIGNE)));
		return;
	}

	if (gardable(url)) {
		e.respondWith(
			caches.match(requete).then(
				(deja) =>
					deja ??
					fetch(requete).then((reponse) => {
						if (reponse.ok) e.waitUntil(garder(requete, reponse.clone()));
						return reponse;
					})
			)
		);
	}
	// Tout le reste (données, clips, fichiers, Panel…) passe directement par le réseau.
});
