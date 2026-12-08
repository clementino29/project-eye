// Rafraîchissement léger d'une page : toutes les `intervalle` ms tant que l'onglet est visible,
// et tout de suite quand on revient sur l'onglet. Pas de temps réel dans le hub : ça suffit
// pour voir les titres pris par les autres en quelques secondes.
export const INTERVALLE_PARTIE = 12_000;

export function rafraichirTantQueVisible(recharger: () => unknown, intervalle = INTERVALLE_PARTIE, doc: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'> = document) {
	let enCours = false;
	const tirer = async () => {
		if (enCours || doc.visibilityState !== 'visible') return;
		enCours = true;
		try {
			await recharger();
		} finally {
			enCours = false;
		}
	};
	const minuterie = setInterval(tirer, intervalle);
	const auRetour = () => {
		if (doc.visibilityState === 'visible') tirer();
	};
	doc.addEventListener('visibilitychange', auRetour);
	return () => {
		clearInterval(minuterie);
		doc.removeEventListener('visibilitychange', auRetour);
	};
}
