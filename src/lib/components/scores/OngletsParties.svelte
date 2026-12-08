<script lang="ts">
	// Onglets « Parties / Templates de score » sous le titre des deux pages.
	let { actif }: { actif: 'parties' | 'templates' } = $props();
</script>

<nav aria-label="Sections des parties" class="nh-tabs onglets">
	<a class="nh-tabs__tab" class:nh-tabs__tab--active={actif === 'parties'} href="/jeux/parties" aria-current={actif === 'parties' ? 'page' : undefined}>Parties</a>
	<a class="nh-tabs__tab" class:nh-tabs__tab--active={actif === 'templates'} href="/jeux/parties/templates" aria-current={actif === 'templates' ? 'page' : undefined}>Templates de score</a>
</nav>

<style>
	.onglets {
		display: inline-flex;
		align-self: flex-start;
	}
	.onglets a {
		min-height: 44px;
	}
	.onglets a:hover {
		text-decoration: none;
	}
</style>
