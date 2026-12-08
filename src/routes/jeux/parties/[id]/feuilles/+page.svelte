<script lang="ts">
	// Feuille de score d'un joueur : sections Solo, Titres, Malus sur une page, total à droite.
	import { goto, invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import Avatar from '#lib/components/Avatar.svelte';
	import Lueur from '#lib/components/Lueur.svelte';
	import OngletsPartie from '#lib/components/scores/OngletsPartie.svelte';
	import Bandeau from '#lib/components/scores/Bandeau.svelte';
	import { envoyer } from '#lib/actions.ts';
	import { artJeu } from '#lib/design/art.ts';
	import { STATUTS_PARTIE } from '#lib/libelles.ts';
	import { aideCritere, descriptionSection, groupesParPoints, NOMS_MEDAILLE, styleMedaille } from '#lib/feuille-vue.ts';
	import { calculerScores, classer, formatPlace, formatPoints, formatPts, pointsCritere, type CritereBareme, type SectionBareme } from '#lib/scores.ts';

	let { data } = $props();
	const p = $derived(data.partie);
	const f = $derived(data.feuille);
	const ids = $derived(data.joueurs.map((j) => j.id));
	const prenom = (id: number | null) => data.joueurs.find((j) => j.id === id)?.nom.split(' ')[0] ?? 'un ancien membre';

	// Joueur affiché : ?joueur=…, sinon moi si je joue, sinon le premier.
	const choisi = $derived.by(() => {
		const demande = Number(page.url.searchParams.get('joueur'));
		if (ids.includes(demande)) return demande;
		if (data.moi && ids.includes(data.moi.id)) return data.moi.id;
		return ids[0] ?? 0;
	});
	const joueur = $derived(data.joueurs.find((j) => j.id === choisi));
	const choisir = (id: number) => goto(`?joueur=${id}`, { replace: true, reset: false });

	// Mêmes règles que le serveur (qui vérifie de toute façon).
	const estAdmin = $derived(data.moi?.role === 'admin');
	const modifiable = $derived(!!data.moi && ids.includes(choisi) && (estAdmin || (data.moi.id === choisi && p.statut === 'en_cours')));
	const raisonLecture = $derived.by(() => {
		if (!data.moi) return { texte: 'Connecte-toi pour remplir ta feuille et réclamer des titres.', ton: 'info' as const, icone: 'eye' };
		if (p.statut === 'terminee') return { texte: 'Partie terminée : les feuilles sont figées.', ton: 'succes' as const, icone: 'trophy' };
		if (p.statut === 'en_pause') return { texte: 'Partie en pause : les feuilles sont en lecture seule jusqu’à la reprise.', ton: 'attente' as const, icone: 'pause' };
		if (data.moi.id !== choisi) return { texte: `Tu regardes la feuille de ${prenom(choisi)} : seule la tienne se modifie.`, ton: 'info' as const, icone: 'eye' };
		return null;
	});

	// Valeurs en cours d'envoi : affichées tout de suite, remplacées par celles du serveur au retour.
	let attente = $state<Record<string, { v: number; n: number }>>({});
	const cle = (membreId: number, critereId: number) => `${membreId}:${critereId}`;
	const valeurs = $derived.by(() => {
		if (!f) return [];
		const fusion = new Map(f.valeurs.map((v) => [cle(v.membreId, v.critereId), v]));
		for (const [k, a] of Object.entries(attente)) {
			const [membreId, critereId] = k.split(':').map(Number);
			fusion.set(k, { membreId, critereId, valeur: a.v });
		}
		return [...fusion.values()];
	});
	const valeurDe = (critereId: number) => valeurs.find((v) => v.membreId === choisi && v.critereId === critereId)?.valeur ?? 0;
	const classement = $derived(f ? classer(calculerScores(f.sections, ids, valeurs, f.detenteurs)) : []);
	const score = $derived(classement.find((l) => l.membreId === choisi));
	const tousTitres = $derived(f ? f.sections.filter((s) => s.mode === 'unique').flatMap((s) => s.criteres) : []);
	const detenteur = (critereId: number) => f?.detenteurs.find((d) => d.critereId === critereId)?.membreId ?? null;

	// Titres : on ne réclame ou ne rend que pour soi, sur sa propre feuille, partie en cours (le serveur vérifie).
	const gereTitres = $derived(!!data.moi && data.moi.id === choisi && ids.includes(choisi) && p.statut === 'en_cours');
	let aConfirmer = $state<number | null>(null);
	let envoiTitre = $state<number | null>(null);
	async function titre(action: 'reclamer' | 'rendre', critereId: number) {
		envoiTitre = critereId;
		const r = await envoyer(`?/${action}`, { critereId });
		// Refusé (ex. « Trop tard, X l'a pris ») : on recharge pour afficher le nouveau détenteur.
		if (!r) await invalidate('hub:partie');
		envoiTitre = null;
		aConfirmer = null;
	}

	async function changer(c: CritereBareme, v: number) {
		if (!modifiable) return;
		const k = cle(choisi, c.id);
		const joueurId = choisi;
		attente[k] = { v, n: (attente[k]?.n ?? 0) + 1 };
		await envoyer('?/valeur', { joueurId, critereId: c.id, valeur: v }, { silencieux: true });
		if (attente[k] && --attente[k].n <= 0) delete attente[k];
	}
	const sousTotal = (s: SectionBareme) => score?.parSection[s.id] ?? 0;
	function rangTexte() {
		if (!score) return '';
		const sur = `sur ${ids.length}`;
		return `${formatPlace(score.place)}${score.exAequo ? ' ex æquo' : ''} ${sur}`;
	}
</script>

<svelte:head><title>{p.nom} · Feuille de {prenom(choisi)} · Nohriancons</title></svelte:head>

<Lueur jaquette={{ art: artJeu(p.jeu), image: p.jaquette }} />

<main class="nh-page zone-scores" style="gap:var(--space-8)">
	<header class="entete">
		<div class="col">
			<a class="surtitre" href="/jeux/parties/{p.id}">{p.nom} · feuille de score</a>
			<h1>Feuille de {prenom(choisi)}</h1>
			<p class="intro">Mets à jour au fil de la partie, le total se calcule tout seul.</p>
		</div>
		{#if data.joueurs.length}
			<div class="choix" role="group" aria-label="Choisir la feuille">
				{#each data.joueurs as j (j.id)}
					<button type="button" class="nh-tag nh-tag--clickable joueur" class:nh-tag--selected={j.id === choisi} aria-pressed={j.id === choisi} onclick={() => choisir(j.id)}>
						<span class="av" aria-hidden="true"><Avatar nom={j.nom} src={j.photo} taille={28} /></span>{j.nom.split(' ')[0]}{#if data.moi?.id === j.id}<span class="toi">(toi)</span>{/if}
					</button>
				{/each}
			</div>
		{/if}
		<OngletsPartie id={p.id} actif="feuilles" admin={data.peutGerer} />
	</header>

	{#if !f}
		<section class="nh-card vide">
			<p>Pas de feuille de score pour cette partie.</p>
			<a class="nh-btn nh-btn--outline" href="/jeux/parties"><i class="icon-arrow-left" aria-hidden="true"></i>Retour aux parties</a>
		</section>
	{:else if !joueur}
		<section class="nh-card vide"><p>Personne ne joue encore à cette partie.</p></section>
	{:else}
		{#if raisonLecture && !modifiable}
			<Bandeau {...raisonLecture} />
		{:else if modifiable && estAdmin && (p.statut !== 'en_cours' || data.moi?.id !== choisi)}
			<Bandeau texte="Correction admin : tu modifies la feuille de {prenom(choisi)}{p.statut !== 'en_cours' ? `, partie ${STATUTS_PARTIE[p.statut].l.toLowerCase()}` : ''}." icone="shield" ton="attente" />
		{/if}
		<div class="grille">
			<div class="sections">
				{#each f.sections as s (s.id)}
					<section class="nh-card section" aria-labelledby="s-{s.id}">
						<div class="s-tete">
							<div>
								<h2 id="s-{s.id}">{s.nom}</h2>
								<p class="aide">{descriptionSection(s)}</p>
							</div>
							<p class="s-total" class:negatif={sousTotal(s) < 0}>{formatPts(sousTotal(s), { signe: true })}</p>
						</div>
						{#each groupesParPoints(s.criteres) as g, gi (gi)}
							<div class="groupe">
								<p class="nh-overline">{g.libelle}</p>
								{#each g.criteres as c (c.id)}
									{#if s.mode === 'solo'}
										{@const v = valeurDe(c.id)}
										{@const pts = pointsCritere(c, v)}
										<div class="critere">
											<div class="c-txt"><span class="c-nom" id="c-{c.id}">{c.libelle}</span><span class="aide">{aideCritere(c, 'solo')}</span></div>
											{#if c.type === 'compteur'}
												<div class="compteur">
													{#if modifiable}<button type="button" class="nh-btn nh-btn--outline nh-iconbtn rond" aria-label="Retirer 1 : {c.libelle}" disabled={v <= 0} onclick={() => changer(c, v - 1)}><i class="icon-minus" aria-hidden="true"></i></button>{/if}
													<span class="valeur" aria-live="polite" aria-labelledby="c-{c.id}">{v}</span>
													{#if modifiable}<button type="button" class="nh-btn nh-btn--outline nh-iconbtn rond" aria-label="Ajouter 1 : {c.libelle}" onclick={() => changer(c, v + 1)}><i class="icon-plus" aria-hidden="true"></i></button>{/if}
												</div>
											{:else}
												<button type="button" class="interrupteur" role="switch" aria-checked={v > 0} aria-labelledby="c-{c.id}" disabled={!modifiable} onclick={() => changer(c, v > 0 ? 0 : 1)}>
													<span class="piste"><span class="bouton"></span></span><span class="etat">{v > 0 ? 'Oui' : 'Non'}</span>
												</button>
											{/if}
											<span class="c-pts" class:zero={pts === 0} class:negatif={pts < 0}>{pts === 0 ? '0' : formatPoints(pts, { signe: true })}</span>
										</div>
									{:else}
										{@const d = detenteur(c.id)}
										<div class="critere">
											<div class="c-txt"><span class="c-nom">{c.libelle}</span><span class="aide">{aideCritere(c, 'unique')}</span></div>
											<div class="titre-etat">
												{#if d === choisi}
													<span class="nh-badge nh-badge--accent"><i class="icon-trophy" aria-hidden="true"></i>{data.moi?.id === choisi ? 'À toi' : `À ${prenom(d)}`}</span>
													{#if gereTitres && c.attribution === 'reclamation'}
														<button type="button" class="nh-btn nh-btn--ghost nh-btn--sm" disabled={envoiTitre === c.id} onclick={() => titre('rendre', c.id)} aria-label="Rendre le titre : {c.libelle}">Rendre</button>
													{/if}
												{:else if d !== null}
													<span class="pris"><i class="icon-lock" aria-hidden="true"></i>Pris par {prenom(d)}</span>
												{:else if c.attribution === 'admin'}
													<span class="pris"><i class="icon-shield" aria-hidden="true"></i>Donné par l'admin</span>
												{:else if gereTitres && aConfirmer === c.id}
													<span class="confirmer-txt" id="conf-{c.id}">Il est à toi ?</span>
													<button type="button" class="nh-btn nh-btn--primary nh-btn--sm" aria-describedby="conf-{c.id}" disabled={envoiTitre === c.id} onclick={() => titre('reclamer', c.id)}>Confirmer</button>
													<button type="button" class="nh-btn nh-btn--ghost nh-btn--sm" disabled={envoiTitre === c.id} onclick={() => (aConfirmer = null)}>Annuler</button>
												{:else if gereTitres}
													<button type="button" class="nh-btn nh-btn--outline nh-btn--sm" onclick={() => (aConfirmer = c.id)} aria-label="Réclamer le titre : {c.libelle}"><i class="icon-hand" aria-hidden="true"></i>Réclamer</button>
												{:else}
													<span class="libre">Libre</span>
												{/if}
											</div>
											<span class="c-pts" class:zero={d !== choisi} class:negatif={d === choisi && c.pointsQuarts < 0}>{d === choisi ? formatPoints(c.pointsQuarts, { signe: true }) : '0'}</span>
										</div>
									{/if}
								{/each}
							</div>
						{/each}
					</section>
				{:else}
					<section class="nh-card vide">
						<p>Le barème de cette partie est encore vide.</p>
						{#if data.peutGerer}<a class="nh-btn nh-btn--outline" href="/jeux/parties/{p.id}/bareme"><i class="icon-pencil" aria-hidden="true"></i>Écrire le barème</a>{/if}
					</section>
				{/each}
			</div>

			<aside class="cote">
				{#if score}
					<section class="nh-card total-carte" class:podium={!!score.medaille} style={styleMedaille(score.medaille)} aria-labelledby="t-total">
						<div class="t-tete">
							<p id="t-total" class="t-titre">Total de {prenom(choisi)}</p>
							{#if score.medaille}<span class="medaille"><i class="icon-medal" aria-hidden="true"></i>{NOMS_MEDAILLE[score.medaille]}</span>{/if}
						</div>
						<p class="t-valeur" aria-live="polite"><span class="t-nombre">{formatPoints(score.total)}</span><span class="t-unite">{Math.abs(score.total) >= 8 ? 'pts' : 'pt'}</span></p>
						<p class="t-rang">{rangTexte()}</p>
						<dl class="t-detail">
							<div><dt>Solo</dt><dd>{formatPoints(score.solo, { signe: true })}</dd></div>
							<div><dt>Titres</dt><dd>{formatPoints(score.titres, { signe: true })}</dd></div>
							<div><dt>Malus</dt><dd>{formatPoints(score.malus)}</dd></div>
						</dl>
					</section>
					{#if tousTitres.length}
						<section class="nh-card tenus" aria-labelledby="t-tenus">
							<h2 id="t-tenus">Titres tenus</h2>
							{#if score.titresTenus.length}
								<ul class="puces">
									{#each score.titresTenus as id (id)}
										{@const c = tousTitres.find((x) => x.id === id)}
										{#if c}<li class="nh-tag" class:malus={c.pointsQuarts < 0}>{c.libelle} · {formatPts(c.pointsQuarts, { signe: true })}</li>{/if}
									{/each}
								</ul>
							{:else}
								<p class="aide">Aucun titre pour l'instant.</p>
							{/if}
						</section>
					{/if}
				{/if}
			</aside>
		</div>
	{/if}
</main>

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
	.choix {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.joueur {
		min-height: 44px;
		gap: var(--space-2);
		padding-left: 6px;
	}
	.toi {
		color: var(--fg-3);
		font-weight: 400;
	}
	.vide {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-4);
		padding: var(--space-6);
		color: var(--fg-2);
	}
	.grille {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 340px;
		gap: var(--space-6);
		align-items: start;
	}
	.sections {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		min-width: 0;
	}
	.section {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding: var(--space-6);
	}
	.s-tete {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: var(--space-4);
	}
	.s-total {
		font-size: 22px;
		font-weight: 700;
		color: var(--fg-1);
		white-space: nowrap;
	}
	.negatif {
		color: var(--red-300);
	}
	.aide {
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.groupe {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.critere {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto 64px;
		align-items: center;
		gap: var(--space-4);
		min-height: 56px;
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--border-subtle);
	}
	.groupe .critere:last-child {
		border-bottom: 0;
	}
	.c-txt {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.c-nom {
		color: var(--fg-1);
	}
	.compteur {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.rond {
		width: 44px;
		height: 44px;
		border-radius: 999px;
	}
	.valeur {
		min-width: 36px;
		text-align: center;
		font-size: 20px;
		font-weight: 700;
		color: var(--fg-1);
		font-variant-numeric: tabular-nums;
	}
	.interrupteur {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 44px;
		padding: 0 4px;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
	.interrupteur:disabled {
		cursor: default;
	}
	.interrupteur:focus-visible {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
		border-radius: 999px;
	}
	.piste {
		width: 48px;
		height: 28px;
		border-radius: 999px;
		padding: 3px;
		box-sizing: border-box;
		display: flex;
		background: var(--surface-3);
		border: 1px solid var(--border-default);
		transition: background var(--dur-fast) var(--ease-out);
	}
	.bouton {
		width: 20px;
		height: 20px;
		border-radius: 999px;
		background: var(--fg-3);
		transition: transform var(--dur-fast) var(--ease-out);
	}
	.interrupteur[aria-checked='true'] .piste {
		background: var(--apricot-300);
		border-color: var(--apricot-300);
	}
	.interrupteur[aria-checked='true'] .bouton {
		background: var(--apricot-ink);
		transform: translateX(20px);
	}
	.etat {
		min-width: 32px;
		font-weight: 500;
		color: var(--fg-3);
	}
	.interrupteur[aria-checked='true'] .etat {
		color: var(--fg-1);
	}
	.c-pts {
		text-align: right;
		font-weight: 600;
		color: var(--fg-1);
		font-variant-numeric: tabular-nums;
	}
	.c-pts.zero {
		color: var(--fg-disabled);
		font-weight: 400;
	}
	.c-pts.negatif {
		color: var(--red-300);
	}
	.titre-etat {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: var(--space-2);
		min-height: 44px;
	}
	.pris,
	.libre {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.libre {
		color: var(--green-300);
	}
	.confirmer-txt {
		font: var(--type-body-sm);
		color: var(--fg-2);
	}
	.cote {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		position: sticky;
		top: 96px;
	}
	.total-carte {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-6);
	}
	.total-carte.podium {
		background: linear-gradient(160deg, var(--m-fond1) 0%, var(--m-fond2) 100%);
		border-color: color-mix(in srgb, var(--m-principal) 45%, transparent);
	}
	.t-tete {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}
	.t-titre {
		color: var(--fg-2);
		font-weight: 500;
	}
	.medaille {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 2px 10px;
		border-radius: 999px;
		background: linear-gradient(145deg, var(--m-clair) 0%, var(--m-principal) 70%);
		color: var(--m-encre);
		font: var(--type-body-sm);
		font-weight: 700;
	}
	.t-valeur {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
	}
	.t-nombre {
		font-size: 56px;
		line-height: 1;
		font-weight: 700;
		color: var(--fg-1);
		font-variant-numeric: tabular-nums;
	}
	.podium .t-nombre {
		color: var(--m-clair);
	}
	.t-unite {
		color: var(--fg-3);
		font-size: 18px;
	}
	.t-rang {
		color: var(--fg-2);
		font-weight: 500;
	}
	.t-detail {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		margin: var(--space-2) 0 0;
		padding-top: var(--space-3);
		border-top: 1px solid var(--border-subtle);
	}
	.t-detail div {
		display: flex;
		justify-content: space-between;
	}
	.t-detail dt {
		color: var(--fg-3);
	}
	.t-detail dd {
		margin: 0;
		color: var(--fg-1);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.tenus {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-6);
	}
	.puces {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.puces .malus {
		color: var(--red-300);
	}
	@media (max-width: 1000px) {
		.grille {
			grid-template-columns: 1fr;
		}
		.cote {
			position: static;
			order: -1;
		}
	}
	@media (max-width: 520px) {
		.critere {
			grid-template-columns: minmax(0, 1fr) 56px;
			grid-template-areas: 'txt pts' 'ctrl ctrl';
			gap: var(--space-2);
		}
		.c-txt {
			grid-area: txt;
		}
		.c-pts {
			grid-area: pts;
		}
		.compteur,
		.interrupteur,
		.titre-etat {
			grid-area: ctrl;
			justify-self: start;
		}
	}
</style>
