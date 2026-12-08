<script lang="ts">
	// Place au classement : pastille or / argent / bronze, ou simple numéro à partir de la 4e place.
	import { NOMS_MEDAILLE, styleMedaille } from '#lib/feuille-vue.ts';
	import type { Medaille } from '#lib/scores.ts';
	let { place, medaille }: { place: number; medaille: Medaille | null } = $props();
</script>

{#if medaille}
	<span class="medaille" style={styleMedaille(medaille)} title="Médaille {NOMS_MEDAILLE[medaille].toLowerCase()}">
		<span aria-hidden="true">{place}</span><span class="sr">Place {place}, médaille {NOMS_MEDAILLE[medaille].toLowerCase()}</span>
	</span>
{:else}
	<span class="simple"><span aria-hidden="true">{place}</span><span class="sr">Place {place}</span></span>
{/if}

<style>
	.medaille {
		width: 32px;
		height: 32px;
		flex: none;
		border-radius: 999px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-weight: 700;
		color: var(--m-encre);
		background: linear-gradient(145deg, var(--m-clair) 0%, var(--m-principal) 70%);
		box-shadow:
			0 0 0 2px var(--m-fond1),
			0 0 0 3px var(--m-principal);
	}
	.simple {
		width: 32px;
		flex: none;
		text-align: center;
		font-size: 20px;
		font-weight: 700;
		color: var(--fg-3);
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
