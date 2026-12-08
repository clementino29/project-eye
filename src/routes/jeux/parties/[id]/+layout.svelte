<script lang="ts">
	// Classement, feuilles et admin d'une partie : on recharge la partie toutes les 12 s
	// (onglet visible) et au retour sur l'onglet, pour voir les titres pris par les autres.
	import { invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import { rafraichirTantQueVisible } from '#lib/rafraichir.ts';

	let { children } = $props();
	// Pas pendant l'édition du barème : rien à suivre, et l'éditeur garde sa propre copie.
	const suivre = $derived(!page.url.pathname.endsWith('/bareme'));
	$effect(() => {
		if (!suivre) return;
		return rafraichirTantQueVisible(() => invalidate('hub:partie'));
	});
</script>

{@render children()}
