<script lang="ts">
	// Choix de la feuille de score d'une partie : depuis un template, vide, ou (à la création) sans feuille.
	type Template = { id: number; nom: string; jeu: string };
	let {
		templates,
		mode = $bindable(),
		templateId = $bindable(),
		sansFeuille = true
	}: { templates: Template[]; mode: 'template' | 'vide' | 'aucune'; templateId: number | null; sansFeuille?: boolean } = $props();

	const choix = $derived([
		{ v: 'template' as const, l: 'Depuis un template', aide: 'Le barème est copié dans la partie.', off: !templates.length },
		{ v: 'vide' as const, l: 'Feuille vide', aide: 'Tu construis le barème dans l’admin de la partie.', off: false },
		...(sansFeuille ? [{ v: 'aucune' as const, l: 'Sans feuille', aide: 'Pas de score pour cette partie.', off: false }] : [])
	]);
</script>

<fieldset class="choix-feuille">
	<legend class="nh-field__label">Feuille de score</legend>
	<div class="options">
		{#each choix as c (c.v)}
			<label class="option" class:on={mode === c.v} class:off={c.off}>
				<input type="radio" name="choix-feuille" value={c.v} bind:group={mode} disabled={c.off} />
				<span class="txt"><span class="l">{c.l}</span><span class="aide">{c.off ? 'Aucun template pour l’instant.' : c.aide}</span></span>
			</label>
		{/each}
	</div>
	{#if mode === 'template' && templates.length}
		<div class="nh-input">
			<select bind:value={templateId} aria-label="Template de score">
				{#each templates as t (t.id)}<option value={t.id}>{t.nom} ({t.jeu})</option>{/each}
			</select><i class="icon-chevron-down" aria-hidden="true" style="pointer-events:none"></i>
		</div>
		<p class="info"><i class="icon-info" aria-hidden="true"></i>La feuille est copiée dans la partie : si tu modifies le template plus tard, les parties déjà lancées ne bougent pas.</p>
	{/if}
	<a class="lien" href="/jeux/parties/templates">Voir les templates <i class="icon-arrow-right" aria-hidden="true"></i></a>
</fieldset>

<style>
	.choix-feuille {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		border: 0;
		margin: 0;
		padding: 0;
		min-width: 0;
	}
	.options {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.option {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		min-height: 44px;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-md);
		border: 1px solid var(--border-default);
		cursor: pointer;
	}
	.option.on {
		border-color: var(--border-accent);
		background: var(--surface-accent-soft);
	}
	.option.off {
		opacity: 0.6;
		cursor: not-allowed;
	}
	.option input {
		margin-top: 4px;
		accent-color: var(--apricot-300);
		width: 18px;
		height: 18px;
		flex: none;
	}
	.option:focus-within {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.option input:focus-visible {
		outline: none;
	}
	.txt {
		display: flex;
		flex-direction: column;
	}
	.l {
		color: var(--fg-1);
		font-weight: 500;
	}
	.aide {
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.info {
		display: flex;
		gap: var(--space-2);
		padding: var(--space-3);
		border-radius: var(--radius-md);
		background: var(--blue-900);
		color: var(--blue-300);
		font: var(--type-body-sm);
	}
	.info i {
		margin-top: 2px;
	}
	.lien {
		align-self: flex-start;
		font: var(--type-body-sm);
		font-weight: 500;
	}
</style>
