<script lang="ts">
	// Fenêtre « Ajouter des clips » : une ou plusieurs vidéos ou captures, envoyées l'une après
	// l'autre en flux, avec la progression. Le hub les compresse ensuite en tâche de fond.
	import { invalidateAll } from '$app/navigation';
	import Dialog from '#lib/components/Dialog.svelte';
	import { toasts } from '#lib/toasts.svelte.ts';
	import { tailleLisible } from '#lib/fichiers.ts';
	import { JEU_MAX, TITRE_MAX } from '#lib/clips.ts';

	let {
		jeux,
		tailleMax,
		libre,
		annonceDiscord = false,
		onfermer
	}: {
		/** Jeux déjà utilisés, proposés à la saisie. */
		jeux: string[];
		tailleMax: number;
		/** Place encore libre sur le hub. */
		libre: number;
		/** Le salon Discord des clips est réglé : on propose d'y annoncer les envois. */
		annonceDiscord?: boolean;
		onfermer: () => void;
	} = $props();

	let choisis = $state<File[]>([]);
	let titre = $state('');
	let jeu = $state('');
	let annoncer = $state(true);
	let survol = $state(false);
	let envoi = $state(false);
	let enCours = $state(0);
	let progression = $state<number | null>(null);
	let erreur = $state('');
	let champ: HTMLInputElement | undefined = $state();
	let requete: XMLHttpRequest | null = null;
	let annule = false;

	const TYPES = 'video/*,image/png,image/jpeg,image/webp,image/gif,.mkv';
	const total = $derived(choisis.reduce((s, f) => s + f.size, 0));
	const tropGros = $derived(choisis.filter((f) => f.size > tailleMax));
	const pasDePlace = $derived(total > libre);
	const peutEnvoyer = $derived(choisis.length > 0 && !tropGros.length && !pasDePlace && (choisis.length > 1 || !!titre.trim()));

	const sansExtension = (n: string) => n.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim();

	function prendre(liste: FileList | null | undefined) {
		const f = [...(liste ?? [])];
		if (!f.length) return;
		choisis = f;
		erreur = '';
		if (f.length === 1 && !titre.trim()) titre = sansExtension(f[0].name).slice(0, TITRE_MAX);
	}

	/** Envoi d'un fichier en flux (XMLHttpRequest, pour la progression). */
	function televerser(f: File, titreFichier: string) {
		const q = new URLSearchParams({ titre: titreFichier, jeu: jeu.trim(), nomFichier: f.name, annoncer: annoncer && annonceDiscord ? '1' : '0' });
		return new Promise<{ ok?: string; message?: string } | null>((fini) => {
			const x = new XMLHttpRequest();
			requete = x;
			x.open('POST', `/clips/envoi?${q}`);
			x.setRequestHeader('Content-Type', f.type || 'application/octet-stream');
			x.setRequestHeader('Accept', 'application/json');
			x.upload.onprogress = (e) => {
				if (e.lengthComputable) progression = Math.round((e.loaded / e.total) * 100);
			};
			x.onload = () => {
				let r: { ok?: string; message?: string } | null = null;
				try {
					r = JSON.parse(x.responseText);
				} catch {
					r = { message: x.status === 413 ? 'Fichier trop gros pour le serveur.' : `Erreur ${x.status}` };
				}
				fini(x.status >= 200 && x.status < 300 ? r : { message: r?.message ?? `Erreur ${x.status}` });
			};
			x.onerror = () => fini({ message: 'L’envoi a été coupé. Vérifie ta connexion.' });
			x.onabort = () => fini(null);
			x.send(f);
		});
	}

	async function valider(e: SubmitEvent) {
		e.preventDefault();
		if (!peutEnvoyer || envoi) return;
		envoi = true;
		erreur = '';
		annule = false;
		let reussis = 0;
		for (const [i, f] of choisis.entries()) {
			enCours = i + 1;
			progression = 0;
			const r = await televerser(f, choisis.length === 1 ? titre.trim() : sansExtension(f.name).slice(0, TITRE_MAX));
			requete = null;
			if (!r || annule) break;
			if (!r.ok) {
				erreur = choisis.length > 1 ? `${f.name} : ${r.message ?? 'l’envoi n’a pas marché.'}` : (r.message ?? 'L’envoi n’a pas marché.');
				break;
			}
			reussis++;
		}
		envoi = false;
		progression = null;
		if (reussis) {
			await invalidateAll();
			toasts.montrer('success', reussis > 1 ? `${reussis} fichiers envoyés` : 'Envoyé', 'Le hub les prépare : ils apparaissent dans la galerie.');
		}
		if (reussis === choisis.length) onfermer();
		else choisis = choisis.slice(reussis);
	}

	function fermer() {
		annule = true;
		requete?.abort();
		onfermer();
	}
</script>

<Dialog titre="Ajouter des clips" description="Vidéos ou captures d’écran. Le hub les compresse pour gagner de la place." largeur={560} onfermer={fermer}>
	<form class="corps" onsubmit={valider}>
		<input bind:this={champ} type="file" multiple accept={TYPES} class="cache" tabindex="-1" aria-hidden="true" onchange={(e) => prendre(e.currentTarget.files)} />
		<button
			type="button"
			class="depot"
			class:survol
			class:pris={choisis.length > 0}
			disabled={envoi}
			onclick={() => champ?.click()}
			ondragover={(e) => {
				e.preventDefault();
				survol = true;
			}}
			ondragleave={() => (survol = false)}
			ondrop={(e) => {
				e.preventDefault();
				survol = false;
				prendre(e.dataTransfer?.files);
			}}
		>
			<i class="icon-{choisis.length ? 'file-video' : 'upload'}" aria-hidden="true"></i>
			<span class="d-titre">
				{#if choisis.length > 1}{choisis.length} fichiers{:else}{choisis[0]?.name ?? 'Glisse tes clips ou captures ici'}{/if}
			</span>
			<span class="d-sous" class:rouge={tropGros.length || pasDePlace}>
				{#if tropGros.length}
					{tropGros.length > 1 ? `${tropGros.length} fichiers sont trop gros` : `${tropGros[0].name} est trop gros`} : {tailleLisible(tailleMax)} au plus par fichier.
				{:else if pasDePlace}
					Plus assez de place sur le hub : il reste {tailleLisible(libre)}.
				{:else if choisis.length}
					{tailleLisible(total)} · clique pour changer
				{:else}
					ou clique pour choisir · MP4, MOV, MKV, WebM, PNG, JPEG… ({tailleLisible(tailleMax)} au plus)
				{/if}
			</span>
		</button>

		<div class="deux">
			{#if choisis.length <= 1}
				<div class="nh-field">
					<label class="nh-field__label" for="ac-titre">Titre</label>
					<div class="nh-input"><input id="ac-titre" bind:value={titre} maxlength={TITRE_MAX} placeholder="Le clutch de la soirée" required /></div>
				</div>
			{/if}
			<div class="nh-field" class:plein={choisis.length > 1}>
				<label class="nh-field__label" for="ac-jeu">Jeu (facultatif)</label>
				<div class="nh-input"><input id="ac-jeu" bind:value={jeu} maxlength={JEU_MAX} list="ac-jeux" placeholder="Valorant" autocomplete="off" /></div>
				<datalist id="ac-jeux">{#each jeux as j (j)}<option value={j}></option>{/each}</datalist>
			</div>
		</div>
		{#if choisis.length > 1}<p class="aide">Chaque fichier prend son nom comme titre ; tu pourras le changer ensuite.</p>{/if}
		{#if annonceDiscord}
			<label class="nh-switch">
				<input type="checkbox" bind:checked={annoncer} />
				<span class="nh-switch__track"></span>
				Annoncer dans le salon Discord des clips
			</label>
		{/if}

		{#if progression !== null}
			<div class="envoi" aria-live="polite">
				<div class="barre" role="progressbar" aria-label="Envoi" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progression}><span style:width="{progression}%"></span></div>
				<span>{choisis.length > 1 ? `${enCours} sur ${choisis.length} · ` : ''}{progression} %</span>
			</div>
		{/if}
		{#if erreur}<p class="nh-field__hint nh-field__hint--error" role="alert">{erreur}</p>{/if}

		<div class="pied">
			<button type="button" class="nh-btn nh-btn--ghost" onclick={fermer}>{envoi ? 'Annuler l’envoi' : 'Annuler'}</button>
			<button type="submit" class="nh-btn nh-btn--primary" disabled={!peutEnvoyer || envoi}><i class="icon-upload" aria-hidden="true"></i>Envoyer</button>
		</div>
	</form>
</Dialog>

<style>
	.corps {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.cache {
		display: none;
	}
	.depot {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 26px 22px;
		border: 1.5px dashed var(--border-default);
		border-radius: 16px;
		background: var(--surface-1);
		color: inherit;
		text-align: center;
		cursor: pointer;
		transition: all 120ms var(--ease-out);
	}
	.depot.pris {
		border-color: var(--border-strong);
	}
	.depot.survol,
	.depot:hover {
		border-color: var(--apricot-300);
		background: var(--surface-accent-soft);
	}
	.depot i {
		font-size: 22px;
		color: var(--apricot-300);
	}
	.d-titre {
		font-weight: 500;
		font-size: 15px;
		color: var(--fg-1);
		overflow-wrap: anywhere;
	}
	.d-sous {
		font-size: 13px;
		color: var(--fg-3);
	}
	.rouge {
		color: var(--danger-fg);
	}
	.deux {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 14px;
	}
	.plein {
		grid-column: 1 / -1;
	}
	.aide {
		margin: -6px 0 0;
		font-size: 13px;
		color: var(--fg-3);
	}
	.envoi {
		display: flex;
		align-items: center;
		gap: 12px;
		font-size: 13px;
		color: var(--fg-2);
	}
	.barre {
		flex: 1;
		height: 6px;
		border-radius: 999px;
		background: var(--surface-3);
		overflow: hidden;
	}
	.barre span {
		display: block;
		height: 100%;
		background: var(--apricot-300);
		transition: width 120ms linear;
	}
	.pied {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 4px;
	}
	@media (max-width: 559px) {
		.deux {
			grid-template-columns: 1fr;
		}
	}
</style>
