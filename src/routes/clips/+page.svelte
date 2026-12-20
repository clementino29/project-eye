<script lang="ts">
	// Clips & captures : la galerie des meilleurs moments de la bande.
	import { invalidateAll } from '$app/navigation';
	import Avatar from '#lib/components/Avatar.svelte';
	import Lueur from '#lib/components/Lueur.svelte';
	import AjouterClip from '#lib/components/clips/AjouterClip.svelte';
	import { dureeLisible, libelleEtat } from '#lib/clips.ts';
	import { tailleLisible } from '#lib/fichiers.ts';
	import { ilYa } from '#lib/libelles.ts';
	import { rafraichirTantQueVisible } from '#lib/rafraichir.ts';

	let { data } = $props();

	let filtre = $state<'tout' | 'video' | 'image'>('tout');
	let jeu = $state('');
	let auteur = $state('');
	let tri = $state<'recent' | 'top'>('recent');
	let ajout = $state(false);

	const prenom = (nom: string) => nom.split(' ')[0];
	const compte = (t: 'video' | 'image') => data.clips.filter((c) => c.type === t).length;
	const visibles = $derived.by(() => {
		const l = data.clips.filter((c) => (filtre === 'tout' || c.type === filtre) && (!jeu || c.jeu === jeu) && (!auteur || String(c.auteur?.id) === auteur));
		// Les plus tops d'abord, puis les plus récents (la liste arrive déjà du plus récent au plus ancien).
		return tri === 'top' ? [...l].sort((a, b) => b.tops - a.tops) : l;
	});
	const enPreparation = $derived(data.clips.some((c) => c.etat === 'attente' || c.etat === 'traitement'));
	const part = $derived(data.place ? Math.min(1, data.place.utilise / data.place.total) : 0);

	// Tant qu'un clip se prépare, la galerie se met à jour toute seule.
	$effect(() => {
		if (enPreparation) return rafraichirTantQueVisible(invalidateAll, 4000);
	});
</script>

<svelte:head><title>Clips & captures · Nohriancons</title></svelte:head>

<Lueur />

<main class="nh-page" style="gap:28px">
	<header class="tete">
		<div class="col">
			<span class="surtitre">Clips &amp; captures</span>
			<h1>Les meilleurs moments</h1>
			<p class="intro">Les clips et captures de la bande, gardés sur le hub.</p>
		</div>
		{#if data.peutDeposer}
			<button type="button" class="nh-btn nh-btn--primary" onclick={() => (ajout = true)}><i class="icon-upload" aria-hidden="true"></i>Ajouter</button>
		{/if}
	</header>

	{#if data.clips.length}
		<div class="outils">
			<div class="nh-tabs" role="tablist" aria-label="Type">
				{#each [['tout', 'Tout', data.clips.length], ['video', 'Clips', compte('video')], ['image', 'Captures', compte('image')]] as const as [v, l, n] (v)}
					<button type="button" role="tab" aria-selected={filtre === v} class="nh-tabs__tab" class:nh-tabs__tab--active={filtre === v} onclick={() => (filtre = v)}>
						{l}<span class="nh-tabs__count">{n}</span>
					</button>
				{/each}
			</div>
			{#if data.jeux.length}
				<div class="nh-input jeu">
					<i class="icon-gamepad-2" aria-hidden="true"></i>
					<select bind:value={jeu} aria-label="Filtrer par jeu">
						<option value="">Tous les jeux</option>
						{#each data.jeux as j (j)}<option value={j}>{j}</option>{/each}
					</select>
					<i class="icon-chevron-down" aria-hidden="true"></i>
				</div>
			{/if}
			{#if data.auteurs.length > 1}
				<div class="nh-input filtre">
					<i class="icon-user-round" aria-hidden="true"></i>
					<select bind:value={auteur} aria-label="Filtrer par membre">
						<option value="">Tout le monde</option>
						{#each data.auteurs as a (a.id)}<option value={String(a.id)}>{prenom(a.nom)}</option>{/each}
					</select>
					<i class="icon-chevron-down" aria-hidden="true"></i>
				</div>
			{/if}
			<div class="nh-input filtre">
				<i class="icon-arrow-down-wide-narrow" aria-hidden="true"></i>
				<select bind:value={tri} aria-label="Trier">
					<option value="recent">Les plus récents</option>
					<option value="top">Les plus tops</option>
				</select>
				<i class="icon-chevron-down" aria-hidden="true"></i>
			</div>
			{#if data.place}
				<div class="place" title="Place prise par les clips sur le hub">
					<i class="icon-hard-drive" aria-hidden="true"></i>
					<div class="jauge" role="meter" aria-label="Place prise" aria-valuemin="0" aria-valuemax={data.place.total} aria-valuenow={data.place.utilise}>
						<span style:width="{part * 100}%" class:pleine={part > 0.9}></span>
					</div>
					<span>{tailleLisible(data.place.utilise)} sur {tailleLisible(data.place.total)}</span>
				</div>
			{/if}
		</div>

		{#if visibles.length}
			<ul class="grille">
				{#each visibles as c (c.id)}
					<li>
						<a href="/clips/{c.id}" class="nh-card carte">
							<div class="image" class:vide={!c.vignette}>
								{#if c.vignette}
									<img src={c.vignette} alt="" loading="lazy" />
								{:else}
									<i class="icon-{c.type === 'video' ? 'film' : 'image'}" aria-hidden="true"></i>
								{/if}
								{#if c.etat !== 'pret'}
									<span class="etat" class:erreur={c.etat === 'erreur'}>
										<i class="icon-{c.etat === 'erreur' ? 'triangle-alert' : 'loader-circle'}" class:tourne={c.etat !== 'erreur'} aria-hidden="true"></i>
										{libelleEtat(c.type, c.etat, c.progression)}
									</span>
								{/if}
								{#if c.type === 'video'}
									{#if c.duree}<span class="duree"><i class="icon-play" aria-hidden="true"></i>{dureeLisible(c.duree)}</span>{/if}
								{:else}
									<span class="duree"><i class="icon-image" aria-hidden="true"></i>Capture</span>
								{/if}
							</div>
							<div class="texte">
								<strong class="titre">{c.titre}</strong>
								<span class="meta">
									{#if c.auteur}<Avatar nom={c.auteur.nom} src={c.auteur.photo} taille={20} /><span>{prenom(c.auteur.nom)}</span><span aria-hidden="true">·</span>{/if}
									{#if c.jeu}<span class="jeu-nom">{c.jeu}</span><span aria-hidden="true">·</span>{/if}
									<span>{ilYa(c.creeLe)}</span>
									{#if c.tops || c.commentaires}
										<span class="reactions">
											{#if c.tops}<span class:mien={c.monTop} title="{c.tops} top{c.tops > 1 ? 's' : ''}"><i class="icon-flame" aria-hidden="true"></i>{c.tops}<span class="sr-only"> top{c.tops > 1 ? 's' : ''}</span></span>{/if}
											{#if c.commentaires}<span title="{c.commentaires} commentaire{c.commentaires > 1 ? 's' : ''}"><i class="icon-message-circle" aria-hidden="true"></i>{c.commentaires}<span class="sr-only"> commentaire{c.commentaires > 1 ? 's' : ''}</span></span>{/if}
										</span>
									{/if}
								</span>
							</div>
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			<div class="nh-card vide"><p>Rien ici avec ces filtres.</p></div>
		{/if}
	{:else}
		<div class="nh-card vide">
			<i class="icon-film" aria-hidden="true"></i>
			<p>Pas encore de clip.{data.peutDeposer ? ' Ajoute le premier !' : ' Ceux du groupe des clips pourront en déposer ici.'}</p>
			{#if data.peutDeposer}
				<button type="button" class="nh-btn nh-btn--primary" onclick={() => (ajout = true)}><i class="icon-upload" aria-hidden="true"></i>Ajouter</button>
			{/if}
		</div>
	{/if}
</main>

{#if ajout && data.place}
	<AjouterClip jeux={data.jeux} tailleMax={data.place.tailleMax} libre={data.place.libre} annonceDiscord={data.annonceDiscord} onfermer={() => (ajout = false)} />
{/if}

<style>
	.tete {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 16px;
	}
	.col {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.surtitre {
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
		margin: 0;
		font-size: 16px;
		color: var(--fg-2);
	}
	.outils {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px 16px;
	}
	.jeu {
		width: 220px;
		max-width: 100%;
	}
	.filtre {
		width: 200px;
		max-width: 100%;
	}
	.reactions {
		margin-left: auto;
		display: inline-flex;
		gap: 10px;
	}
	.reactions > span {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-variant-numeric: tabular-nums;
	}
	.reactions .mien {
		color: var(--fg-accent);
	}
	.place {
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: 10px;
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.place i {
		color: var(--fg-3);
	}
	.jauge {
		width: 120px;
		height: 6px;
		border-radius: 999px;
		background: var(--surface-3);
		overflow: hidden;
	}
	.jauge span {
		display: block;
		height: 100%;
		background: var(--petrol-300);
	}
	.jauge span.pleine {
		background: var(--danger-fg);
	}
	.grille {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
		gap: 20px;
	}
	.carte {
		display: flex;
		flex-direction: column;
		overflow: hidden;
		height: 100%;
		color: inherit;
		text-decoration: none;
		transition:
			border-color var(--dur-fast) var(--ease-out),
			transform var(--dur-base) var(--ease-out);
	}
	.carte:hover {
		border-color: var(--border-strong);
		transform: translateY(-2px);
		text-decoration: none;
	}
	.carte:focus-visible {
		outline: none;
		box-shadow: var(--ring-focus);
	}
	.image {
		position: relative;
		aspect-ratio: 16 / 9;
		background: var(--bg-sunken);
		display: grid;
		place-items: center;
	}
	.image img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.image.vide i {
		font-size: 32px;
		color: var(--fg-3);
	}
	.duree,
	.etat {
		position: absolute;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 3px 8px;
		border-radius: var(--radius-pill);
		font: var(--type-label);
		font-size: 12px;
		color: var(--fg-1);
		background: rgba(6, 5, 4, 0.72);
		backdrop-filter: blur(6px);
	}
	.duree {
		right: 10px;
		bottom: 10px;
		font-variant-numeric: tabular-nums;
	}
	.etat {
		left: 10px;
		top: 10px;
	}
	.etat.erreur {
		color: var(--danger-fg);
	}
	.tourne {
		animation: tourne 1.2s linear infinite;
	}
	@keyframes tourne {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.tourne {
			animation: none;
		}
	}
	.texte {
		padding: 14px 16px 16px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.titre {
		font: var(--type-h4);
		font-size: 16px;
		color: var(--fg-1);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.meta {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.jeu-nom {
		color: var(--fg-2);
	}
	.vide {
		padding: 32px 24px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 14px;
		text-align: center;
		color: var(--fg-2);
	}
	.vide p {
		margin: 0;
	}
	.vide > i {
		font-size: 32px;
		color: var(--fg-accent);
	}
	@media (max-width: 559px) {
		.place {
			margin-left: 0;
		}
		.jeu,
		.filtre {
			width: 100%;
		}
	}
</style>
