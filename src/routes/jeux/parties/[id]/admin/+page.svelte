<script lang="ts">
	// Page Admin d'une partie : titres (même verrouillés), statut, joueurs, barème, historique.
	import Avatar from '#lib/components/Avatar.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import Lueur from '#lib/components/Lueur.svelte';
	import OngletsPartie from '#lib/components/scores/OngletsPartie.svelte';
	import { envoyer } from '#lib/actions.ts';
	import { artJeu } from '#lib/design/art.ts';
	import { ilYa, ORDRE_PARTIE, STATUTS_PARTIE, type StatutPartie } from '#lib/libelles.ts';
	import { groupesParPoints } from '#lib/feuille-vue.ts';
	import { estActionJoueur, texteHistorique } from '#lib/historique.ts';
	import { formatPts } from '#lib/scores.ts';

	let { data } = $props();
	const p = $derived(data.partie);
	const f = $derived(data.feuille);
	const estAdmin = $derived(data.moi?.role === 'admin');
	const prenomDe = (id: number | null) => {
		const m = data.membres.find((x) => x.id === id) ?? data.joueurs.find((x) => x.id === id);
		return m ? m.nom.split(' ')[0] : 'un ancien membre';
	};

	// Titres, groupés par points (les malus à part, comme sur la feuille).
	const titres = $derived(f ? f.sections.filter((s) => s.mode === 'unique').flatMap((s) => s.criteres) : []);
	const groupes = $derived(
		groupesParPoints(titres).map((g) => ({ ...g, libelle: g.criteres[0].pointsQuarts < 0 ? `Malus · ${g.libelle}` : g.libelle }))
	);
	const detenteur = (critereId: number) => f?.detenteurs.find((d) => d.critereId === critereId)?.membreId ?? null;
	const attribues = $derived(titres.filter((t) => detenteur(t.id) !== null).length);
	let envoiTitre = $state<number | null>(null);
	async function changerTitre(critereId: number, valeur: string) {
		envoiTitre = critereId;
		await envoyer('?/titre', { critereId, membreId: valeur || null });
		envoiTitre = null;
	}

	// Statut.
	const AIDES: Record<StatutPartie, string> = {
		en_cours: 'Les potes remplissent leur feuille et réclament les titres.',
		en_pause: 'Feuilles en lecture seule, rien ne bouge jusqu’à la reprise.',
		terminee: 'Classement figé : les premiers deviennent vainqueurs et la partie passe dans les terminées.'
	};
	let statutEnvoi = $state(false);
	async function changerStatut(s: StatutPartie) {
		if (s === p.statut || statutEnvoi) return;
		statutEnvoi = true;
		await envoyer('?/statut', { statut: s });
		statutEnvoi = false;
	}

	// Joueurs : total de chacun, ajout et retrait.
	const totalDe = (id: number) => f?.classement.find((l) => l.membreId === id)?.total ?? 0;
	const joueursTries = $derived(f ? [...data.joueurs].sort((a, b) => totalDe(b.id) - totalDe(a.id)) : data.joueurs);
	const horsPartie = $derived(data.membres.filter((m) => !data.joueurs.some((j) => j.id === m.id)));
	let ajout = $state('');
	async function ajouter() {
		if (!ajout) return;
		if (await envoyer('?/ajouterJoueur', { membreId: ajout })) ajout = '';
	}
	let aRetirer = $state<{ id: number; nom: string } | null>(null);
	async function retirer() {
		if (!aRetirer) return;
		await envoyer('?/retirerJoueur', { membreId: aRetirer.id });
		aRetirer = null;
	}

	let suppression = $state(false);
	const dateHisto = (t: number) => new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
</script>

<svelte:head><title>{p.nom} · Admin · Nohriancons</title></svelte:head>

<Lueur jaquette={{ art: artJeu(p.jeu), image: p.jaquette }} />

<main class="nh-page zone-scores" style="gap:var(--space-8)">
	<header class="entete">
		<div class="col">
			<a class="surtitre" href="/jeux/parties/{p.id}">{p.nom} · admin</a>
			<h1>Gérer la partie</h1>
			<p class="intro">Pour corriger une erreur ou trancher un litige. Chaque changement est noté dans l'historique.</p>
		</div>
		<OngletsPartie id={p.id} actif="admin" admin />
	</header>

	<div class="grille">
		<section class="nh-card bloc titres" aria-labelledby="a-titres">
			<div class="tete">
				<div class="col-tete">
					<h2 id="a-titres">Titres</h2>
					<p class="aide">Ici, tu peux changer le détenteur d'un titre même s'il est verrouillé.</p>
				</div>
				{#if titres.length}<p class="aide compte">{attribues} sur {titres.length} attribués</p>{/if}
			</div>
			{#if !f}
				<p class="aide">Pas de feuille de score pour cette partie.</p>
			{:else if !titres.length}
				<p class="aide">Le barème n'a pas de section de titres.</p>
			{:else}
				{#each groupes as g, i (i)}
					<div class="groupe">
						<p class="nh-overline">{g.libelle}</p>
						{#each g.criteres as t (t.id)}
							{@const d = detenteur(t.id)}
							<div class="ligne-titre">
								<span class="t-nom" id="t-{t.id}">{t.libelle}{#if t.attribution === 'admin'}<span class="aide">&nbsp;· donné par l'admin</span>{/if}</span>
								<i class="icon-lock verrou" class:visible={d !== null} aria-hidden="true"></i>
								<div class="nh-input choix">
									<select aria-label="Détenteur : {t.libelle}" value={d === null ? '' : String(d)} disabled={envoiTitre === t.id} onchange={(e) => changerTitre(t.id, e.currentTarget.value)}>
										<option value="">Personne</option>
										{#each data.joueurs as j (j.id)}<option value={String(j.id)}>{j.nom.split(' ')[0]}</option>{/each}
									</select>
									<i class="icon-chevron-down" aria-hidden="true"></i>
								</div>
							</div>
						{/each}
					</div>
				{/each}
			{/if}
		</section>

		<aside class="cote">
			<section class="nh-card bloc" aria-labelledby="a-partie">
				<h2 id="a-partie">Partie</h2>
				<div class="champ">
					<span id="a-statut" class="label">Statut</span>
					<div class="nh-tabs statuts" role="group" aria-labelledby="a-statut">
						{#each ORDRE_PARTIE as s (s)}
							<button type="button" aria-pressed={p.statut === s} class="nh-tabs__tab" class:nh-tabs__tab--active={p.statut === s} disabled={statutEnvoi} onclick={() => changerStatut(s)}>{STATUTS_PARTIE[s].l}</button>
						{/each}
					</div>
					<p class="aide">{AIDES[p.statut]}</p>
				</div>
				{#if f}
					<div class="champ">
						<span class="label">Barème</span>
						{#if data.commencee && !estAdmin}
							<p class="aide">La partie a commencé : seul un admin peut modifier le barème.</p>
						{:else}
							<p class="aide">{data.commencee ? 'La partie a commencé : on te demandera de confirmer.' : 'Pas encore de points marqués : tu peux le modifier librement.'}</p>
							<a class="nh-btn nh-btn--outline nh-btn--sm" href="/jeux/parties/{p.id}/bareme"><i class="icon-pencil" aria-hidden="true"></i>Modifier le barème</a>
						{/if}
					</div>
				{/if}
				<button type="button" class="nh-btn danger" onclick={() => (suppression = true)}><i class="icon-trash-2" aria-hidden="true"></i>Supprimer la partie</button>
			</section>

			<section class="nh-card bloc" aria-labelledby="a-joueurs">
				<h2 id="a-joueurs">Joueurs</h2>
				<ul class="joueurs">
					{#each joueursTries as j (j.id)}
						<li>
							<span class="av" aria-hidden="true"><Avatar nom={j.nom} src={j.photo} taille={36} /></span>
							<span class="j-nom">{j.nom.split(' ')[0]}</span>
							{#if f}<span class="j-total">{formatPts(totalDe(j.id))}</span>{/if}
							{#if f}<a class="lien" href="/jeux/parties/{p.id}/feuilles?joueur={j.id}" aria-label="Ouvrir la feuille de {j.nom.split(' ')[0]}">Feuille</a>{/if}
							{#if data.joueurs.length > 1}
								<button type="button" class="nh-btn nh-btn--ghost nh-iconbtn nh-btn--sm" aria-label="Retirer {j.nom.split(' ')[0]} de la partie" onclick={() => (aRetirer = { id: j.id, nom: j.nom.split(' ')[0] })}><i class="icon-user-minus" aria-hidden="true"></i></button>
							{/if}
						</li>
					{/each}
				</ul>
				{#if horsPartie.length}
					<form class="ajout" onsubmit={(e) => { e.preventDefault(); ajouter(); }}>
						<div class="nh-input">
							<select aria-label="Pote à ajouter" bind:value={ajout}>
								<option value="">Choisir un pote…</option>
								{#each horsPartie as m (m.id)}<option value={String(m.id)}>{m.nom}</option>{/each}
							</select>
							<i class="icon-chevron-down" aria-hidden="true"></i>
						</div>
						<button class="nh-btn nh-btn--outline ajouter" disabled={!ajout}><i class="icon-plus" aria-hidden="true"></i>Ajouter un pote</button>
					</form>
				{/if}
			</section>

			<section class="nh-card bloc" aria-labelledby="a-histo">
				<h2 id="a-histo">Historique</h2>
				{#if data.historique.length}
					<ol class="histo">
						{#each data.historique as h (h.id)}
							<li>
								<span class="h-texte">{texteHistorique(h, prenomDe)}</span>
								<span class="h-meta"><span class="h-qui" class:gestion={!estActionJoueur(h.action)}>{prenomDe(h.auteurId)}</span> · <time datetime={new Date(h.date).toISOString()} title={dateHisto(h.date)}>{ilYa(h.date)}</time></span>
							</li>
						{/each}
					</ol>
				{:else}
					<p class="aide">Rien pour l'instant. Les réclamations et les changements apparaîtront ici.</p>
				{/if}
			</section>
		</aside>
	</div>
</main>

{#if aRetirer}
	<Dialog titre="Retirer {aRetirer.nom} ?" description="Sa feuille de score et ses titres seront effacés. Les titres redeviennent libres." onfermer={() => (aRetirer = null)}>
		<div class="boutons">
			<button type="button" class="nh-btn nh-btn--ghost" onclick={() => (aRetirer = null)}>Annuler</button>
			<button type="button" class="nh-btn nh-btn--danger" onclick={retirer}>Retirer</button>
		</div>
	</Dialog>
{/if}

{#if suppression}
	<Dialog titre="Supprimer « {p.nom} » ?" description="La partie, ses feuilles de score, ses titres et son historique seront effacés. C'est définitif." onfermer={() => (suppression = false)}>
		<div class="boutons">
			<button type="button" class="nh-btn nh-btn--ghost" onclick={() => (suppression = false)}>Annuler</button>
			<button type="button" class="nh-btn nh-btn--danger" onclick={() => envoyer('?/supprimer', {})}>Supprimer</button>
		</div>
	</Dialog>
{/if}

<style>
	.entete {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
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
	h2 {
		font: var(--type-h4);
		color: var(--fg-1);
		font-weight: 600;
	}
	.intro {
		color: var(--fg-2);
	}
	.aide {
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.grille {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 380px;
		gap: var(--space-6);
		align-items: start;
	}
	.bloc {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding: var(--space-6);
	}
	.titres {
		gap: 0;
	}
	.tete {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-4);
		padding-bottom: var(--space-2);
	}
	.col-tete {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.compte {
		white-space: nowrap;
	}
	.groupe .nh-overline {
		padding: var(--space-5) 0 var(--space-1);
		color: var(--fg-3);
	}
	.ligne-titre {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		min-height: 60px;
		border-bottom: 1px solid var(--border-subtle);
	}
	.t-nom {
		flex: 1 1 auto;
		min-width: 0;
		color: var(--fg-1);
	}
	.verrou {
		color: transparent;
	}
	.verrou.visible {
		color: var(--fg-3);
	}
	.choix {
		width: 180px;
		flex: none;
	}
	.nh-input i {
		color: var(--fg-3);
		pointer-events: none;
	}
	.cote {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		min-width: 0;
	}
	.champ {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
	}
	.label {
		font-weight: 500;
		color: var(--fg-1);
	}
	.statuts {
		display: flex;
		width: 100%;
	}
	.statuts button {
		flex: 1 1 0;
		min-height: 44px;
	}
	.danger {
		align-self: flex-start;
		min-height: 44px;
		background: transparent;
		border: 1px solid var(--red-300);
		color: var(--red-300);
	}
	.danger:hover {
		background: color-mix(in srgb, var(--red-300) 12%, transparent);
	}
	.joueurs {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
	}
	.joueurs li {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 56px;
		border-bottom: 1px solid var(--border-subtle);
	}
	.j-nom {
		flex: 1 1 auto;
		font-weight: 600;
		color: var(--fg-1);
	}
	.j-total {
		font-weight: 600;
		color: var(--fg-2);
		font-variant-numeric: tabular-nums;
	}
	.lien {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0 var(--space-1);
		font: var(--type-body-sm);
		font-weight: 500;
	}
	.ajout {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.ajouter {
		align-self: flex-start;
		min-height: 44px;
		border-style: dashed;
	}
	.histo {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		max-height: 520px;
		overflow-y: auto;
	}
	.histo li {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--border-subtle);
	}
	.h-texte {
		font: var(--type-body-sm);
		color: var(--fg-2);
	}
	.h-meta {
		font-size: 12px;
		color: var(--fg-3);
	}
	.h-qui {
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.h-qui.gestion {
		color: var(--apricot-200);
	}
	.boutons {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
	}
	@media (max-width: 960px) {
		.grille {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (max-width: 520px) {
		.ligne-titre {
			flex-wrap: wrap;
			gap: var(--space-2);
			padding: var(--space-2) 0;
		}
		.t-nom {
			flex-basis: 100%;
		}
		.choix {
			width: 100%;
			flex: 1 1 auto;
		}
		.verrou {
			display: none;
		}
	}
</style>
