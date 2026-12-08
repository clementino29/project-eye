<script lang="ts">
	// Barème d'une partie : même éditeur que les templates. Partie commencée : confirmation, noté dans l'historique.
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import Dialog from '#lib/components/Dialog.svelte';
	import Lueur from '#lib/components/Lueur.svelte';
	import EditeurBareme, { nouveauCritere, nouvelleCle, versEdition, versEnvoi, type SectionEditee } from '#lib/components/scores/EditeurBareme.svelte';
	import { envoyer } from '#lib/actions.ts';
	import { artJeu } from '#lib/design/art.ts';
	import { toasts } from '#lib/toasts.svelte.ts';

	let { data } = $props();
	const p = $derived(data.partie);
	const depart = untrack(() => data.sections);
	let sections = $state<SectionEditee[]>(depart.length ? versEdition(depart) : [{ cle: nouvelleCle(), nom: 'Solo', mode: 'solo', criteres: [nouveauCritere()] }]);
	let envoi = $state(false);
	let confirmation = $state<string | null>(null);

	function preparer() {
		const r = versEnvoi(sections);
		if ('erreur' in r) {
			toasts.montrer('danger', 'À corriger', r.erreur);
			return;
		}
		if (data.commencee) confirmation = r.json;
		else enregistrer(r.json, false);
	}
	async function enregistrer(json: string, confirme: boolean) {
		envoi = true;
		const ok = await envoyer('?/enregistrer', { bareme: json, confirme: confirme ? 1 : null });
		envoi = false;
		confirmation = null;
		if (ok) await goto(`/jeux/parties/${p.id}/admin`);
	}
</script>

<svelte:head><title>{p.nom} · Barème · Nohriancons</title></svelte:head>

<Lueur jaquette={{ art: artJeu(p.jeu), image: p.jaquette }} />

<main class="nh-page zone-scores" style="gap:var(--space-8)">
	<form class="contenu" onsubmit={(e) => { e.preventDefault(); preparer(); }}>
		<header class="ligne">
			<div class="col">
				<a class="surtitre" href="/jeux/parties/{p.id}/admin">{p.nom} · admin</a>
				<h1>Modifier le barème</h1>
				<p class="intro">
					Ce barème ne vaut que pour cette partie{p.template ? `, copié de « ${p.template} »` : ''}. Le template d'origine ne change pas.
					{#if data.commencee}<strong>La partie a commencé :</strong> les valeurs et titres des critères gardés restent, ceux des critères supprimés sont effacés.{/if}
				</p>
			</div>
			{#if !data.verrouille}
				<div class="boutons">
					<a class="nh-btn nh-btn--ghost" href="/jeux/parties/{p.id}/admin">Annuler</a>
					<button class="nh-btn nh-btn--primary" disabled={envoi}>{#if envoi}<i class="icon-loader" aria-hidden="true"></i>{/if}Enregistrer</button>
				</div>
			{/if}
		</header>

		{#if data.verrouille}
			<section class="nh-card info" role="status">
				<i class="icon-lock" aria-hidden="true"></i>
				<p>La partie a commencé : seul un admin peut modifier son barème.</p>
			</section>
		{:else}
			<EditeurBareme bind:sections />
		{/if}
	</form>
</main>

{#if confirmation}
	<Dialog titre="Modifier le barème en cours de partie ?" description="Les totaux et le classement vont changer. Les valeurs et titres des critères supprimés seront effacés, et le changement sera noté dans l'historique." onfermer={() => (confirmation = null)}>
		<div class="boutons">
			<button type="button" class="nh-btn nh-btn--ghost" onclick={() => (confirmation = null)}>Annuler</button>
			<button type="button" class="nh-btn nh-btn--primary" disabled={envoi} onclick={() => confirmation && enregistrer(confirmation, true)}>Confirmer</button>
		</div>
	</Dialog>
{/if}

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
	.boutons {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
	}
	.boutons .nh-btn {
		min-height: 44px;
	}
	.info {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-6);
		color: var(--fg-2);
	}
</style>
