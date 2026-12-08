<script lang="ts">
	// Éditeur de template : nom, jeu, sections et critères.
	import { untrack } from 'svelte';
	import Lueur from '#lib/components/Lueur.svelte';
	import EditeurBareme, { nouveauCritere, nouvelleCle, versEdition, versEnvoi, type SectionEditee } from '#lib/components/scores/EditeurBareme.svelte';
	import { envoyer } from '#lib/actions.ts';
	import { toasts } from '#lib/toasts.svelte.ts';

	let { data } = $props();

	// État de départ lu une fois : l'éditeur garde ensuite sa propre copie.
	const depart = untrack(() => data);
	const nouveau = !depart.template;
	let nom = $state(depart.template?.nom ?? '');
	let jeu = $state(depart.template?.jeu ?? '');
	let sections = $state<SectionEditee[]>(
		depart.sections ? versEdition(depart.sections) : [{ cle: nouvelleCle(), nom: 'Solo', mode: 'solo', criteres: [nouveauCritere()] }]
	);
	let envoi = $state(false);
	const peutEnregistrer = $derived(!!nom.trim() && !!jeu.trim() && !envoi);

	async function enregistrer() {
		if (!peutEnregistrer) return;
		const r = versEnvoi(sections);
		if ('erreur' in r) {
			toasts.montrer('danger', 'À corriger', r.erreur);
			return;
		}
		envoi = true;
		await envoyer('?/enregistrer', { nom, jeu, bareme: r.json });
		envoi = false;
	}
</script>

<svelte:head><title>{nouveau ? 'Nouveau template' : nom || 'Template'} · Nohriancons</title></svelte:head>

<Lueur />

<main class="nh-page zone-scores" style="gap:var(--space-8)">
	<form class="contenu" onsubmit={(e) => { e.preventDefault(); enregistrer(); }}>
		<header class="ligne">
			<div class="col">
				<a class="surtitre" href="/jeux/parties/templates">Templates de score</a>
				<h1>{nouveau ? 'Nouveau template' : 'Modifier le template'}</h1>
				<p class="intro">
					Les changements valent pour les prochaines parties. Celles déjà lancées gardent leur copie.
					{#if data.utilisations}<strong>Utilisé dans {data.utilisations} partie{data.utilisations > 1 ? 's' : ''}</strong>, qui ne bougeront pas.{/if}
				</p>
			</div>
			<div class="boutons">
				<a class="nh-btn nh-btn--ghost" href="/jeux/parties/templates">Annuler</a>
				<button class="nh-btn nh-btn--primary" disabled={!peutEnregistrer}>{#if envoi}<i class="icon-loader" aria-hidden="true"></i>{/if}Enregistrer</button>
			</div>
		</header>

		<section class="nh-card infos" aria-label="Infos du template">
			<div class="nh-field">
				<label class="nh-field__label" for="tp-nom">Nom du template</label>
				<div class="nh-input"><input id="tp-nom" bind:value={nom} maxlength="120" required placeholder="Civ VI · barème maison" /></div>
			</div>
			<div class="nh-field">
				<label class="nh-field__label" for="tp-jeu">Jeu</label>
				<div class="nh-input"><input id="tp-jeu" bind:value={jeu} maxlength="120" required placeholder="Civilization VI" /></div>
			</div>
		</section>

		<EditeurBareme bind:sections />
	</form>
</main>

<style>
	.contenu {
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
		max-width: 720px;
	}
	.surtitre {
		font: var(--type-overline);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--fg-brand);
		align-self: flex-start;
	}
	h1 {
		font: var(--type-h1);
		letter-spacing: var(--tracking-tight);
	}
	.intro {
		color: var(--fg-2);
	}
	.intro strong {
		color: var(--fg-1);
	}
	.boutons {
		display: flex;
		gap: var(--space-2);
	}
	.boutons > * {
		min-height: 44px;
	}
	.infos {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-4);
		padding: var(--space-6);
	}
	@media (max-width: 640px) {
		.infos {
			grid-template-columns: 1fr;
		}
	}
</style>
