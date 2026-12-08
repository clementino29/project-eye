<script lang="ts">
	// « Templates de score » : barèmes réutilisables d'une partie à l'autre.
	import { page } from '$app/state';
	import Lueur from '#lib/components/Lueur.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import OngletsParties from '#lib/components/scores/OngletsParties.svelte';
	import { envoyer } from '#lib/actions.ts';

	let { data } = $props();
	type Template = (typeof data.templates)[number];

	const connecte = $derived(!!data.moi);
	let envoi = $state(false);
	let aSupprimer = $state<Template | null>(null);

	const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;
	const utilise = (t: Template) => (t.utilisations ? `Utilisé dans ${pluriel(t.utilisations, 'partie')}` : 'Pas encore utilisé');
	function raisonBlocage(t: Template) {
		if (t.utilisations) return 'Utilisé par des parties : impossible de le supprimer';
		if (!t.peutSupprimer) return 'Seul son auteur ou un admin peut le supprimer';
		return null;
	}

	async function dupliquer(t: Template) {
		envoi = true;
		await envoyer('?/dupliquer', { id: t.id });
		envoi = false;
	}
	async function supprimer() {
		if (!aSupprimer) return;
		envoi = true;
		if (await envoyer('?/supprimer', { id: aSupprimer.id })) aSupprimer = null;
		envoi = false;
	}
</script>

<svelte:head><title>Templates de score · Nohriancons</title></svelte:head>

<Lueur />

<main class="nh-page zone-scores" style="gap:var(--space-8)">
	<header class="entete">
		<div class="ligne">
			<div class="col">
				<p class="surtitre">Parties</p>
				<h1>Templates de score</h1>
				<p class="intro">Des barèmes à réutiliser d'une partie à l'autre. Duplique-en un pour tester une variante sans toucher à l'original.</p>
			</div>
			{#if connecte}
				<a class="nh-btn nh-btn--primary" href="/jeux/parties/templates/nouveau"><i class="icon-plus" aria-hidden="true"></i>Nouveau template</a>
			{:else}
				<a href="/connexion?retour={encodeURIComponent(page.url.pathname)}" class="nh-btn nh-btn--outline"><i class="icon-log-in" aria-hidden="true"></i>Se connecter pour modifier</a>
			{/if}
		</div>
		<OngletsParties actif="templates" />
	</header>

	<div class="grille">
		{#each data.templates as t (t.id)}
			{@const blocage = raisonBlocage(t)}
			<article class="nh-card carte">
				<div class="tete">
					<p class="jeu">{t.jeu}</p>
					<h2>{t.nom}</h2>
					<p class="meta">{pluriel(t.sections.length, 'section')} · {pluriel(t.criteres, 'critère')}</p>
				</div>
				{#if t.sections.length}
					<ul class="puces" aria-label="Sections">
						{#each t.sections as s, i (i)}<li class="nh-tag">{s.nom} · {s.n}</li>{/each}
					</ul>
				{/if}
				<p class="usage" class:utilise={t.utilisations > 0}>{utilise(t)}</p>
				{#if connecte}
					<div class="actions">
						<a class="nh-btn nh-btn--outline nh-btn--sm" href="/jeux/parties/templates/{t.id}"><i class="icon-pencil" aria-hidden="true"></i>Modifier</a>
						<button type="button" class="nh-btn nh-btn--outline nh-btn--sm" disabled={envoi} onclick={() => dupliquer(t)}><i class="icon-copy" aria-hidden="true"></i>Dupliquer</button>
						<span class="suppr" title={blocage ?? 'Supprimer'}>
							<button
								type="button"
								class="nh-btn nh-btn--outline nh-iconbtn supprimer"
								aria-label="Supprimer {t.nom}"
								aria-describedby={blocage ? `blocage-${t.id}` : undefined}
								disabled={!!blocage || envoi}
								onclick={() => (aSupprimer = t)}><i class="icon-trash-2" aria-hidden="true"></i></button>
							{#if blocage}<span id="blocage-{t.id}" class="sr-only">{blocage}</span>{/if}
						</span>
					</div>
				{/if}
			</article>
		{/each}
		{#if connecte}
			<a class="carte vide" href="/jeux/parties/templates/nouveau">
				<span class="rond" aria-hidden="true"><i class="icon-plus"></i></span>
				<span class="vide-titre">Créer un template vide</span>
				<span class="vide-sous">Sections, critères et points à ta sauce</span>
			</a>
		{:else if !data.templates.length}
			<p class="aucun">Aucun template pour l'instant.</p>
		{/if}
	</div>
</main>

{#if aSupprimer}
	<Dialog titre="Supprimer ce template ?" description="« {aSupprimer.nom} » disparaît pour de bon. Aucune partie ne l'utilise." onfermer={() => (aSupprimer = null)}>
		<div class="pied">
			<button type="button" class="nh-btn nh-btn--ghost" onclick={() => (aSupprimer = null)}>Annuler</button>
			<button type="button" class="nh-btn nh-btn--danger" disabled={envoi} onclick={supprimer}>Supprimer</button>
		</div>
	</Dialog>
{/if}

<style>
	.entete {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
	}
	.ligne {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--space-4);
	}
	.col {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		max-width: 640px;
	}
	.surtitre,
	.jeu {
		font: var(--type-overline);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--fg-brand);
	}
	h1 {
		font: var(--type-h1);
		letter-spacing: var(--tracking-tight);
	}
	.intro {
		color: var(--fg-2);
	}
	.grille {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
		gap: var(--space-4);
	}
	.carte {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding: var(--space-6);
	}
	.tete {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	h2 {
		font: var(--type-h3);
		color: var(--fg-1);
	}
	.meta {
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.puces {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.usage {
		font: var(--type-body-sm);
		font-weight: 500;
		color: var(--fg-3);
	}
	.usage.utilise {
		color: var(--green-300);
	}
	.actions {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin-top: auto;
		padding-top: var(--space-4);
		border-top: 1px solid var(--border-subtle);
	}
	.actions :global(.nh-btn) {
		min-height: 44px;
	}
	.suppr {
		margin-left: auto;
	}
	.supprimer {
		width: 44px;
		height: 44px;
		color: var(--red-300);
	}
	.supprimer:disabled {
		color: var(--fg-disabled);
		cursor: not-allowed;
	}
	.vide {
		align-items: center;
		justify-content: center;
		text-align: center;
		min-height: 220px;
		border: 1.5px dashed var(--border-default);
		border-radius: var(--radius-lg);
		color: var(--fg-2);
	}
	.vide:hover {
		border-color: var(--border-accent);
		text-decoration: none;
		background: var(--surface-accent-soft);
	}
	.rond {
		display: grid;
		place-items: center;
		width: 48px;
		height: 48px;
		border-radius: 999px;
		background: var(--surface-accent-soft);
		color: var(--fg-accent);
		font-size: 22px;
	}
	.vide-titre {
		font-weight: 600;
		color: var(--fg-1);
	}
	.vide-sous {
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.aucun {
		color: var(--fg-3);
	}
	.pied {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
