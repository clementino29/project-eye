<script lang="ts">
	// Un clip ou une capture : lecteur, infos, téléchargement ; modifier et supprimer pour son auteur et les admins.
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Avatar from '#lib/components/Avatar.svelte';
	import Lueur from '#lib/components/Lueur.svelte';
	import { toasts } from '#lib/toasts.svelte.ts';
	import { envoyer } from '#lib/actions.ts';
	import { dureeLisible, JEU_MAX, libelleEtat, TITRE_MAX } from '#lib/clips.ts';
	import { tailleLisible } from '#lib/fichiers.ts';
	import { ilYa } from '#lib/libelles.ts';
	import { rafraichirTantQueVisible } from '#lib/rafraichir.ts';

	let { data } = $props();
	const c = $derived(data.clip);

	let edition = $state(false);
	let confirmer = $state(false);
	let titre = $state(untrack(() => data.clip.titre));
	let jeu = $state(untrack(() => data.clip.jeu ?? ''));
	let envoi = $state(false);
	let topEnCours = $state(false);
	let partage = $state<{ lien: string; expire: number } | null>(null);
	let envoiDiscord = $state(false);
	let confirmerDiscord = $state(false);
	let commentaire = $state('');
	let envoiCommentaire = $state(false);
	const COMMENTAIRE_MAX = 500;

	const pret = $derived(c.etat === 'pret');
	const date = $derived(new Date(c.creeLe).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }));
	const gain = $derived(pret && c.tailleOriginale > c.taille ? Math.round((1 - c.taille / c.tailleOriginale) * 100) : 0);

	$effect(() => {
		if (!pret && c.etat !== 'erreur') return rafraichirTantQueVisible(invalidateAll, 4000);
	});

	const prenom = (nom: string) => nom.split(' ')[0];
	const jourLong = (t: number) => new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

	async function basculerTop() {
		topEnCours = true;
		await envoyer('?/top', {}, { silencieux: true });
		topEnCours = false;
	}
	async function creerLien() {
		const r = (await envoyer('?/partager', {}, { silencieux: true })) as { lien?: string; expire?: number } | null;
		if (r?.lien && r.expire) partage = { lien: r.lien, expire: r.expire };
	}
	async function copier() {
		if (!partage) return;
		try {
			await navigator.clipboard.writeText(partage.lien);
			toasts.montrer('success', 'Lien copié', `Valable jusqu’à ${jourLong(partage.expire)}.`);
		} catch {
			toasts.montrer('info', 'Copie impossible', 'Sélectionne le lien pour le copier.');
		}
	}
	async function couperLiens() {
		if (await envoyer('?/couperLiens', {})) partage = null;
	}
	async function versDiscord() {
		if (data.discord.envoyeLe && !confirmerDiscord) {
			confirmerDiscord = true;
			return;
		}
		envoiDiscord = true;
		await envoyer('?/discord', {});
		envoiDiscord = false;
		confirmerDiscord = false;
	}
	async function commenter(e: SubmitEvent) {
		e.preventDefault();
		if (!commentaire.trim() || envoiCommentaire) return;
		envoiCommentaire = true;
		const r = await envoyer('?/commenter', { texte: commentaire }, { silencieux: true });
		envoiCommentaire = false;
		if (r) commentaire = '';
	}

	function ouvrirEdition() {
		titre = c.titre;
		jeu = c.jeu ?? '';
		edition = true;
	}
	const retour = () => {
		envoi = true;
		return async ({ result, update }: { result: { type: string; data?: unknown }; update: (o?: { reset?: boolean }) => Promise<void> }) => {
			envoi = false;
			if (result.type === 'failure') {
				toasts.montrer('danger', 'Ça n’a pas marché', (result.data as { erreur?: string } | undefined)?.erreur ?? '');
				return;
			}
			if (result.type === 'success') {
				toasts.montrer('success', 'Enregistré');
				edition = false;
			}
			await update({ reset: false });
		};
	};
</script>

<svelte:head><title>{c.titre} · Clips · Nohriancons</title></svelte:head>

<Lueur />

<main class="nh-page" style="gap:24px">
	<nav class="fil" aria-label="Navigation">
		<a href="/clips" class="nh-btn nh-btn--ghost nh-btn--sm"><i class="icon-arrow-left" aria-hidden="true"></i>Tous les clips</a>
		<span class="voisins">
			<a href={data.precedent ? `/clips/${data.precedent}` : undefined} class="nh-btn nh-btn--ghost nh-btn--sm nh-iconbtn" aria-label="Plus récent" aria-disabled={!data.precedent} class:off={!data.precedent}><i class="icon-chevron-left" aria-hidden="true"></i></a>
			<a href={data.suivant ? `/clips/${data.suivant}` : undefined} class="nh-btn nh-btn--ghost nh-btn--sm nh-iconbtn" aria-label="Plus ancien" aria-disabled={!data.suivant} class:off={!data.suivant}><i class="icon-chevron-right" aria-hidden="true"></i></a>
		</span>
	</nav>

	<div class="corps">
		<div class="scene">
			{#if c.media && c.etat !== 'erreur'}
				{#if c.type === 'video'}
					{#key c.media + c.etat}
						<!-- svelte-ignore a11y_media_has_caption -->
						<video src={c.media} poster={c.vignette ?? undefined} controls preload="metadata" playsinline></video>
					{/key}
				{:else}
					<img src={c.media} alt={c.titre} />
				{/if}
			{:else}
				<div class="absent">
					<i class="icon-triangle-alert" aria-hidden="true"></i>
					<p>{c.erreur ?? 'Ce fichier n’est plus sur le hub.'}</p>
				</div>
			{/if}
			{#if !pret}
				<p class="bandeau" class:erreur={c.etat === 'erreur'} role="status">
					<i class="icon-{c.etat === 'erreur' ? 'triangle-alert' : 'loader-circle'}" class:tourne={c.etat !== 'erreur'} aria-hidden="true"></i>
					{libelleEtat(c.type, c.etat, c.progression)}{#if c.etat !== 'erreur' && c.type === 'video'}. En attendant, c’est le fichier d’origine qui est lu (certains formats, comme le MKV, ne se lisent qu’après).{/if}
				</p>
			{/if}

			<section class="nh-card coms" aria-labelledby="titre-coms">
				<h2 id="titre-coms">Commentaires{#if data.commentaires.length}<span class="nb">{data.commentaires.length}</span>{/if}</h2>
				{#if data.commentaires.length}
					<ul>
						{#each data.commentaires as m (m.id)}
							<li>
								{#if m.auteur}<Avatar nom={m.auteur.nom} src={m.auteur.photo} taille={32} />{:else}<span class="sans-auteur" aria-hidden="true"></span>{/if}
								<div class="com">
									<p class="qui"><strong>{m.auteur ? prenom(m.auteur.nom) : 'Ancien membre'}</strong><span>{ilYa(m.creeLe)}</span></p>
									<p class="texte-com">{m.texte}</p>
								</div>
								{#if m.peutSupprimer}
									<button type="button" class="nh-btn nh-btn--ghost nh-btn--sm nh-iconbtn" aria-label="Supprimer ce commentaire" title="Supprimer" onclick={() => envoyer('?/supprimerCommentaire', { id: m.id })}>
										<i class="icon-trash-2" aria-hidden="true"></i>
									</button>
								{/if}
							</li>
						{/each}
					</ul>
				{:else}
					<p class="aucun">Pas encore de commentaire.</p>
				{/if}
				<form class="ecrire" onsubmit={commenter}>
					<label class="sr-only" for="cl-com">Ton commentaire</label>
					<textarea id="cl-com" bind:value={commentaire} maxlength={COMMENTAIRE_MAX} rows="2" placeholder="Un mot sur ce clip…"></textarea>
					<div class="ecrire-pied">
						<span class="compteur" class:proche={commentaire.length > COMMENTAIRE_MAX - 50}>{commentaire.length} / {COMMENTAIRE_MAX}</span>
						<button type="submit" class="nh-btn nh-btn--primary nh-btn--sm" disabled={!commentaire.trim() || envoiCommentaire}>
							<i class="icon-send" aria-hidden="true"></i>Publier
						</button>
					</div>
				</form>
			</section>
		</div>

		<aside class="nh-card infos">
			{#if edition}
				<form method="POST" action="?/modifier" class="col" use:enhance={retour}>
					<div class="nh-field">
						<label class="nh-field__label" for="cl-titre">Titre</label>
						<div class="nh-input"><input id="cl-titre" name="titre" bind:value={titre} maxlength={TITRE_MAX} required /></div>
					</div>
					<div class="nh-field">
						<label class="nh-field__label" for="cl-jeu">Jeu</label>
						<div class="nh-input"><input id="cl-jeu" name="jeu" bind:value={jeu} maxlength={JEU_MAX} list="cl-jeux" autocomplete="off" /></div>
						<datalist id="cl-jeux">{#each data.jeux as j (j)}<option value={j}></option>{/each}</datalist>
					</div>
					<div class="actions">
						<button type="button" class="nh-btn nh-btn--ghost" onclick={() => (edition = false)}>Annuler</button>
						<button type="submit" class="nh-btn nh-btn--primary" disabled={envoi || !titre.trim()}>Enregistrer</button>
					</div>
				</form>
			{:else}
				<div class="col" style="gap:6px">
					<span class="surtitre">{c.type === 'video' ? 'Clip' : 'Capture'}{c.jeu ? ` · ${c.jeu}` : ''}</span>
					<h1>{c.titre}</h1>
				</div>
				{#if c.auteur}
					<p class="auteur"><Avatar nom={c.auteur.nom} src={c.auteur.photo} taille={32} /><span><strong>{c.auteur.nom}</strong><span>le {date}</span></span></p>
				{:else}
					<p class="auteur"><span>Ajouté le {date}</span></p>
				{/if}
				<dl>
					{#if c.duree}<div><dt>Durée</dt><dd>{dureeLisible(c.duree)}</dd></div>{/if}
					{#if c.largeur && c.hauteur}<div><dt>Image</dt><dd>{c.largeur} × {c.hauteur}</dd></div>{/if}
					<div>
						<dt>Taille</dt>
						<dd>{tailleLisible(pret ? c.taille : c.tailleOriginale)}{#if gain >= 5}{" "}<span class="gain">({gain} % de gagné)</span>{/if}</dd>
					</div>
				</dl>
				<div class="actions">
					<button
						type="button"
						class="nh-btn {c.monTop ? 'nh-btn--primary' : 'nh-btn--outline'} top"
						aria-pressed={c.monTop}
						disabled={topEnCours}
						onclick={basculerTop}
						title={c.monTop ? 'Retirer ton top' : 'Mettre un top'}
					>
						<i class="icon-flame" aria-hidden="true"></i>Top{#if c.tops}<span class="nb-top">{c.tops}</span>{/if}
					</button>
					{#if c.media}
						<a href="{c.media}?telecharger=1" class="nh-btn nh-btn--secondary" download><i class="icon-download" aria-hidden="true"></i>Télécharger</a>
					{/if}
					{#if data.peutGerer}
						<button type="button" class="nh-btn nh-btn--ghost" onclick={ouvrirEdition}><i class="icon-pencil" aria-hidden="true"></i>Modifier</button>
					{/if}
				</div>

				{#if pret}
					<div class="partage">
						<h2>Partager</h2>
						{#if partage}
							<div class="lien">
								<div class="nh-input"><input readonly value={partage.lien} aria-label="Lien de partage" onfocus={(e) => e.currentTarget.select()} /></div>
								<button type="button" class="nh-btn nh-btn--secondary nh-btn--sm" onclick={copier}><i class="icon-copy" aria-hidden="true"></i>Copier</button>
							</div>
							<p class="note">Pour quelqu’un sans compte, jusqu’à {jourLong(partage.expire)}.</p>
						{:else}
							<button type="button" class="nh-btn nh-btn--ghost nh-btn--sm aligne" onclick={creerLien}><i class="icon-link" aria-hidden="true"></i>Créer un lien de partage (7 jours)</button>
						{/if}
						{#if data.discord.configure}
							<button type="button" class="nh-btn {confirmerDiscord ? 'nh-btn--primary' : 'nh-btn--ghost'} nh-btn--sm aligne" disabled={envoiDiscord} onclick={versDiscord}>
								<i class="icon-send" aria-hidden="true"></i>{envoiDiscord ? 'Envoi…' : confirmerDiscord ? 'Confirmer le nouvel envoi' : data.discord.envoyeLe ? 'Renvoyer sur Discord' : 'Envoyer sur Discord'}
							</button>
							<p class="note">
								{#if data.discord.envoyeLe}Déjà envoyé {ilYa(data.discord.envoyeLe)}{data.discord.envoyePar ? ` par ${prenom(data.discord.envoyePar)}` : ''}.{' '}{/if}
								{data.discord.fichier ? 'Le fichier part tel quel dans le salon des clips.' : 'Plus de 10 Mo : un lien de partage part à la place, avec l’aperçu.'}
							</p>
						{/if}
						{#if data.peutGerer}
							<button type="button" class="nh-btn nh-btn--ghost nh-btn--sm aligne gris" onclick={couperLiens}><i class="icon-link-2-off" aria-hidden="true"></i>Couper les liens déjà donnés</button>
						{/if}
					</div>
				{/if}
				{#if data.peutGerer}
					<form method="POST" action="?/supprimer" class="suppr" use:enhance={() => {
						envoi = true;
						return async ({ update }) => {
							envoi = false;
							await update();
						};
					}}>
						{#if confirmer}
							<span>Supprimer pour de bon ?</span>
							<button type="button" class="nh-btn nh-btn--ghost nh-btn--sm" onclick={() => (confirmer = false)}>Non</button>
							<button type="submit" class="nh-btn nh-btn--danger nh-btn--sm" disabled={envoi}>Oui, supprimer</button>
						{:else}
							<button type="button" class="nh-btn nh-btn--ghost nh-btn--sm danger" onclick={() => (confirmer = true)}><i class="icon-trash-2" aria-hidden="true"></i>Supprimer</button>
						{/if}
					</form>
				{/if}
			{/if}
		</aside>
	</div>
</main>

<style>
	.fil {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.voisins {
		display: flex;
		gap: 4px;
	}
	.off {
		opacity: 0.35;
		pointer-events: none;
	}
	.corps {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 340px;
		gap: 24px;
		align-items: start;
	}
	.scene {
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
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
	.absent {
		aspect-ratio: 16 / 9;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 10px;
		border-radius: var(--radius-lg);
		background: var(--bg-sunken);
		color: var(--fg-2);
		text-align: center;
		padding: 24px;
	}
	.absent i {
		font-size: 28px;
		color: var(--danger-fg);
	}
	.absent p {
		margin: 0;
	}
	.bandeau {
		margin: 0;
		display: flex;
		align-items: baseline;
		gap: 10px;
		padding: 10px 14px;
		border-radius: var(--radius-md);
		background: var(--info-bg);
		color: var(--info-fg);
		font: var(--type-body-sm);
	}
	.bandeau.erreur {
		background: var(--danger-bg);
		color: var(--danger-fg);
	}
	.tourne {
		display: inline-block;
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
	.infos {
		padding: 22px;
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	.col {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.surtitre {
		font: var(--type-overline);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--fg-brand);
	}
	h1 {
		font: var(--type-h2);
		letter-spacing: var(--tracking-tight);
		overflow-wrap: anywhere;
	}
	.auteur {
		margin: 0;
		display: flex;
		align-items: center;
		gap: 10px;
		color: var(--fg-3);
		font: var(--type-body-sm);
	}
	.auteur > span {
		display: flex;
		flex-direction: column;
	}
	.auteur strong {
		color: var(--fg-1);
		font-weight: 600;
	}
	dl {
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 14px 0;
		border-top: 1px solid var(--border-line);
		border-bottom: 1px solid var(--border-line);
	}
	dl div {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		font: var(--type-body-sm);
	}
	dt {
		color: var(--fg-3);
	}
	dd {
		margin: 0;
		color: var(--fg-1);
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.gain {
		color: var(--success-fg);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.nb-top {
		margin-left: 2px;
		font-variant-numeric: tabular-nums;
	}
	.partage {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 6px;
		padding-top: 14px;
		border-top: 1px solid var(--border-line);
	}
	.partage h2 {
		font: var(--type-overline);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--fg-3);
		margin-bottom: 4px;
	}
	.aligne {
		margin-left: -12px;
	}
	.gris {
		color: var(--fg-3);
	}
	.lien {
		display: flex;
		gap: 8px;
		width: 100%;
	}
	.lien .nh-input {
		flex: 1;
		min-width: 0;
		height: var(--control-sm);
	}
	.lien input {
		font: var(--type-body-sm);
	}
	.note {
		margin: 0 0 6px;
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.coms {
		padding: 20px 22px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.coms h2 {
		font: var(--type-h4);
		color: var(--fg-1);
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.coms .nb {
		font: var(--type-label);
		font-size: 12px;
		padding: 1px 8px;
		border-radius: var(--radius-pill);
		background: var(--surface-3);
		color: var(--fg-2);
	}
	.coms ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.coms li {
		display: flex;
		align-items: flex-start;
		gap: 12px;
	}
	.sans-auteur {
		width: 32px;
		height: 32px;
		flex: none;
		border-radius: 50%;
		background: var(--surface-3);
	}
	.com {
		flex: 1;
		min-width: 0;
	}
	.qui {
		margin: 0;
		display: flex;
		gap: 8px;
		align-items: baseline;
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.qui strong {
		color: var(--fg-1);
		font-weight: 600;
	}
	.texte-com {
		margin: 2px 0 0;
		white-space: pre-line;
		overflow-wrap: anywhere;
		color: var(--fg-2);
	}
	.aucun {
		margin: 0;
		color: var(--fg-3);
		font: var(--type-body-sm);
	}
	.ecrire {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	textarea {
		width: 100%;
		resize: vertical;
		min-height: 64px;
		padding: 10px 14px;
		background: var(--bg-sunken);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-md);
		color: var(--fg-1);
		font: var(--type-body);
	}
	textarea:focus {
		outline: none;
		border-color: var(--apricot-300);
		box-shadow: var(--ring-focus);
	}
	.ecrire-pied {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.compteur {
		font: var(--type-body-sm);
		color: var(--fg-3);
		font-variant-numeric: tabular-nums;
	}
	.compteur.proche {
		color: var(--warning-fg);
	}
	.suppr {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px;
		font: var(--type-body-sm);
		color: var(--fg-2);
	}
	.danger {
		color: var(--danger-fg);
	}
	@media (max-width: 959px) {
		.corps {
			grid-template-columns: 1fr;
		}
	}
</style>
