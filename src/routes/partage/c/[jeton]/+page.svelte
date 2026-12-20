<script lang="ts">
	// Clip partagé hors du hub : lecteur seul, sans rien d'autre du hub.
	import Lueur from '#lib/components/Lueur.svelte';
	import { dureeLisible } from '#lib/clips.ts';

	let { data } = $props();
	const c = $derived(data.clip);
	const fin = $derived(new Date(data.expire).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));
	const sousTitre = $derived([c.auteur ? `Clip de ${c.auteur}` : null, c.jeu].filter(Boolean).join(' · '));
</script>

<svelte:head>
	<title>{c.titre} · Nohriancons</title>
	<meta name="robots" content="noindex" />
	<meta property="og:site_name" content="Nohriancons" />
	<meta property="og:title" content={c.titre} />
	{#if sousTitre}<meta property="og:description" content={sousTitre} />{/if}
	<meta property="og:url" content={data.page} />
	{#if data.vignette}<meta property="og:image" content={data.vignette} />{/if}
	{#if c.type === 'video'}
		<meta property="og:type" content="video.other" />
		<meta property="og:video" content={data.media} />
		<meta property="og:video:secure_url" content={data.media} />
		<meta property="og:video:type" content={c.typeMime} />
		{#if c.largeur && c.hauteur}
			<meta property="og:video:width" content={String(c.largeur)} />
			<meta property="og:video:height" content={String(c.hauteur)} />
		{/if}
		<meta name="twitter:card" content="player" />
	{:else}
		<meta property="og:type" content="website" />
		<meta property="og:image" content={data.media} />
		<meta name="twitter:card" content="summary_large_image" />
	{/if}
	<meta name="theme-color" content="#f4b183" />
</svelte:head>

<Lueur />

<main class="nh-page partage">
	{#if c.type === 'video'}
		<!-- svelte-ignore a11y_media_has_caption -->
		<video src={data.media} poster={data.vignette ?? undefined} controls preload="metadata" playsinline></video>
	{:else}
		<img src={data.media} alt={c.titre} />
	{/if}
	<div class="texte">
		<h1>{c.titre}</h1>
		<p>
			{sousTitre}{#if c.duree}{sousTitre ? ' · ' : ''}{dureeLisible(c.duree)}{/if}
		</p>
		<p class="fin"><i class="icon-clock" aria-hidden="true"></i>Lien de partage valable jusqu’à {fin}.</p>
	</div>
</main>

<style>
	.partage {
		max-width: 1200px;
		gap: 20px;
	}
	video,
	img {
		display: block;
		width: 100%;
		max-height: 78vh;
		border-radius: var(--radius-lg);
		background: #000;
		object-fit: contain;
		box-shadow: var(--shadow-2);
	}
	.texte {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	h1 {
		font: var(--type-h2);
		letter-spacing: var(--tracking-tight);
		overflow-wrap: anywhere;
	}
	p {
		margin: 0;
		color: var(--fg-2);
	}
	.fin {
		display: flex;
		align-items: center;
		gap: 8px;
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
</style>
