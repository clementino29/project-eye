<script lang="ts">
	// Onglets d'une partie : Classement, Feuilles de score (et Admin pour son créateur et les admins).
	let { id, actif, admin = false }: { id: number; actif: 'classement' | 'feuilles' | 'admin'; admin?: boolean } = $props();
	const onglets = $derived([
		{ cle: 'classement', l: 'Classement', href: `/jeux/parties/${id}` },
		{ cle: 'feuilles', l: 'Feuilles de score', href: `/jeux/parties/${id}/feuilles` },
		...(admin ? [{ cle: 'admin', l: 'Admin', href: `/jeux/parties/${id}/admin` }] : [])
	]);
</script>

<nav aria-label="Sections de la partie" class="nh-tabs onglets">
	{#each onglets as o (o.cle)}
		<a class="nh-tabs__tab" class:nh-tabs__tab--active={actif === o.cle} href={o.href} aria-current={actif === o.cle ? 'page' : undefined}>{o.l}</a>
	{/each}
</nav>

<style>
	.onglets {
		display: inline-flex;
		align-self: flex-start;
		max-width: 100%;
		overflow-x: auto;
	}
	.onglets a {
		min-height: 44px;
		white-space: nowrap;
	}
	.onglets a:hover {
		text-decoration: none;
	}
</style>
