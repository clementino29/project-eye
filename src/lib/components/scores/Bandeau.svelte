<script lang="ts">
	// Bandeau d'information d'une partie : lecture seule, pause, partie terminée, correction admin.
	let { texte, icone = 'eye', ton = 'info' }: { texte: string; icone?: string; ton?: 'info' | 'succes' | 'attente' } = $props();
</script>

<p class="bandeau {ton}" role="status">
	<i class="icon-{icone}" aria-hidden="true"></i>
	<span>{texte}</span>
</p>

<style>
	.bandeau {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-md);
		font: var(--type-body-sm);
	}
	.info {
		background: var(--blue-900);
		color: var(--blue-300);
	}
	.attente {
		background: var(--amber-900);
		color: var(--amber-300);
	}
	.succes {
		background: var(--green-900);
		color: var(--green-300);
	}
</style>
