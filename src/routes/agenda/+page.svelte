<script lang="ts">
	// Agenda commun : soirées films, sessions de parties et vacances sur un même mois,
	// ce qui arrive bientôt, et l'abonnement iCal pour les voir dans son propre agenda.
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '$app/forms';
	import Lueur from '#lib/components/Lueur.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import { toasts } from '#lib/toasts.svelte.ts';
	import { ilYa } from '#lib/libelles.ts';
	import { dateDe, enumerer, heureLisible, jourCourt, joursDuMois, libelleMois, majuscule, moisVoisin } from '#lib/commune.ts';
	import { libelleSemaine } from '#lib/vacances.ts';

	let { data } = $props();

	type Filtre = 'soiree' | 'session' | 'vacances';
	let caches = $state<Filtre[]>([]);
	let seulementMoi = $state(false);
	let dialogueLien = $state<'nouveau' | 'couper' | null>(null);

	const montre = (f: Filtre) => !caches.includes(f);
	const basculer = (f: Filtre) => (caches = montre(f) ? [...caches, f] : caches.filter((c) => c !== f));

	const jours = $derived(joursDuMois(data.mois));
	const semaines = $derived(Array.from({ length: jours.length / 7 }, (_, i) => jours.slice(i * 7, i * 7 + 7)));
	const visibles = $derived(data.evenements.filter((e) => montre(e.type) && (!seulementMoi || e.avec.some((a) => a.id === data.moiId))));
	const evenementsDu = (cle: string) => visibles.filter((e) => e.jour === cle);
	const ferieDu = (cle: string) => data.feries.find((f) => f.jour === cle);
	/** Vacances de la i-ème semaine de la grille (selon les filtres). */
	const vacancesDe = (i: number) => {
		if (!montre('vacances')) return null;
		const v = data.vacances.find((x) => x.semaine === data.semaines[i]);
		if (!v || (seulementMoi && ![...v.oui, ...v.peutEtre].some((m) => m.id === data.moiId))) return null;
		return v;
	};
	const qui = (v: { oui: { prenom: string }[]; peutEtre: { prenom: string }[] }) =>
		[v.oui.length ? enumerer(v.oui.map((m) => m.prenom)) : null, v.peutEtre.length ? `peut-être ${enumerer(v.peutEtre.map((m) => m.prenom))}` : null].filter(Boolean).join(' · ');

	const compte = (t: 'soiree' | 'session') => data.evenements.filter((e) => e.type === t && e.jour.startsWith(data.mois)).length;
	/** Jours du mois qui ont quelque chose (vue téléphone). */
	const joursRemplis = $derived(jours.filter((j) => j.dansLeMois && (evenementsDu(j.cle).length || ferieDu(j.cle))));

	const icone = (t: string) => (t === 'soiree' ? 'popcorn' : 'dices');
	const heure = (h: string | null) => (h ? heureLisible(h) : 'Journée');

	// --- Abonnement iCal ---
	const webcal = $derived(data.abonnement?.url.replace(/^https?:/, 'webcal:') ?? '');
	const google = $derived(data.abonnement ? `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}` : '');
	let envoi = $state(false);
	const avecRetour: SubmitFunction = () => {
		envoi = true;
		return async ({ result, update }) => {
			envoi = false;
			dialogueLien = null;
			await update();
			if (result.type === 'success') toasts.montrer('success', (result.data as { ok?: string } | undefined)?.ok ?? 'C’est fait');
			else if (result.type === 'error') toasts.montrer('danger', 'Erreur', result.error.message);
		};
	};
	async function copier() {
		if (!data.abonnement) return;
		try {
			await navigator.clipboard.writeText(data.abonnement.url);
			toasts.montrer('success', 'Lien copié');
		} catch {
			toasts.montrer('danger', 'Copie impossible', 'Sélectionne le lien à la main.');
		}
	}
</script>

<svelte:head><title>Agenda · Nohriancons</title></svelte:head>

<Lueur />

<main class="nh-page" style="gap:24px">
	<header class="tete">
		<div class="col">
			<span class="surtitre">Agenda</span>
			<h1>Ce qui est prévu</h1>
			<p class="intro">Soirées films, sessions de parties et vacances de la bande, au même endroit.</p>
		</div>
		<nav class="mois" aria-label="Mois">
			<a href="?mois={moisVoisin(data.mois, -1)}" data-sveltekit-noscroll data-sveltekit-replacestate class="nh-btn nh-btn--outline nh-iconbtn" aria-label="Mois précédent"><i class="icon-chevron-left" aria-hidden="true"></i></a>
			<span class="m-nom" aria-live="polite">{libelleMois(data.mois)}</span>
			<a href="?mois={moisVoisin(data.mois, 1)}" data-sveltekit-noscroll data-sveltekit-replacestate class="nh-btn nh-btn--outline nh-iconbtn" aria-label="Mois suivant"><i class="icon-chevron-right" aria-hidden="true"></i></a>
			{#if !data.aujourdhui.startsWith(data.mois)}<a href="?" data-sveltekit-noscroll data-sveltekit-replacestate class="nh-btn nh-btn--ghost nh-btn--sm">Aujourd'hui</a>{/if}
		</nav>
	</header>

	<div class="filtres" role="group" aria-label="Afficher">
		<button type="button" class="filtre soiree" aria-pressed={montre('soiree')} onclick={() => basculer('soiree')}><i class="icon-popcorn" aria-hidden="true"></i>Soirées <span class="n">{compte('soiree')}</span></button>
		<button type="button" class="filtre session" aria-pressed={montre('session')} onclick={() => basculer('session')}><i class="icon-dices" aria-hidden="true"></i>Sessions <span class="n">{compte('session')}</span></button>
		<button type="button" class="filtre vacances" aria-pressed={montre('vacances')} onclick={() => basculer('vacances')}><i class="icon-tree-palm" aria-hidden="true"></i>Vacances</button>
		<label class="nh-switch moi">
			<input type="checkbox" bind:checked={seulementMoi} />
			<span class="nh-switch__track"></span>
			Seulement ce qui me concerne
		</label>
	</div>

	<div class="corps">
		<div class="grille" role="group" aria-label="Agenda de {libelleMois(data.mois)}">
			{#each ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'] as j (j)}<span class="jsem" aria-hidden="true">{j}</span>{/each}
			{#each semaines as semaine, i (semaine[0].cle)}
				{@const v = vacancesDe(i)}
				{#if v}
					<a href="/agenda/vacances" class="bande" title="Semaine du {libelleSemaine(v.semaine)}">
						<i class="icon-tree-palm" aria-hidden="true"></i><span>En vacances : {qui(v)}</span>
					</a>
				{/if}
				{#each semaine as c (c.cle)}
					{@const f = ferieDu(c.cle)}
					<div class="case" class:hors={!c.dansLeMois} class:passe={c.cle < data.aujourdhui} class:ferie={!!f}>
						<div class="case-tete">
							<span class="num" class:auj={c.cle === data.aujourdhui}>{c.numero}</span>
							{#if f}<span class="ferie-nom" title={f.nom}>{f.nom}</span>{/if}
						</div>
						{#each evenementsDu(c.cle) as e (e.type + e.id)}
							<a href={e.lien} class="ev {e.type}" class:moi={e.avec.some((a) => a.id === data.moiId)} title="{e.titre} · {e.detail}{e.avec.length ? ` · ${enumerer(e.avec.map((a) => a.prenom))}` : ''}">
								<span class="ev-heure">{e.heure ? heureLisible(e.heure) : ''}</span>
								<span class="ev-titre">{e.titre.replace(/^(Soirée|Session) : /, '')}</span>
							</a>
						{/each}
					</div>
				{/each}
			{/each}
		</div>

		<!-- Téléphone : la liste des jours du mois qui ont quelque chose. -->
		<ol class="liste-mois" aria-label="Agenda de {libelleMois(data.mois)}">
			{#each semaines as semaine, i (semaine[0].cle)}
				{@const v = vacancesDe(i)}
				{#if v && semaine.some((c) => c.dansLeMois)}
					<li><a href="/agenda/vacances" class="bande"><i class="icon-tree-palm" aria-hidden="true"></i><span>{libelleSemaine(v.semaine)} · {qui(v)}</span></a></li>
				{/if}
				{#each semaine.filter((c) => joursRemplis.includes(c)) as c (c.cle)}
					{@const f = ferieDu(c.cle)}
					<li class="jour" class:passe={c.cle < data.aujourdhui}>
						<span class="j-date" class:auj={c.cle === data.aujourdhui}>{majuscule(jourCourt(c.cle))}</span>
						<div class="j-evs">
							{#if f}<span class="ferie-nom">{f.nom}</span>{/if}
							{#each evenementsDu(c.cle) as e (e.type + e.id)}
								<a href={e.lien} class="ligne {e.type}">
									<i class="icon-{icone(e.type)}" aria-hidden="true"></i>
									<span class="l-txt"><strong>{e.titre}</strong><span>{heure(e.heure)} · {e.detail}{e.avec.length ? ` · ${enumerer(e.avec.map((a) => a.prenom))}` : ''}</span></span>
								</a>
							{/each}
						</div>
					</li>
				{/each}
			{/each}
			{#if !joursRemplis.length && !semaines.some((_, i) => vacancesDe(i))}<li class="vide">Rien de prévu ce mois-ci.</li>{/if}
		</ol>

		<aside class="cote">
			<section class="nh-card panneau" aria-labelledby="bientot-titre">
				<h2 id="bientot-titre">Bientôt</h2>
				{#each data.aVenir as e (e.type + e.id)}
					{@const d = dateDe(e.jour)}
					<a href={e.lien} class="sm">
						<span class="sm-jour {e.type}">{jourCourt(e.jour).split(' ')[0]}<b>{d.getDate()}</b></span>
						<span class="sm-txt">
							<span class="sm-nom">{e.titre}</span>
							<span class="sm-meta">{heure(e.heure)} · {e.detail}{e.avec.length ? ` · ${e.avec.length} ${e.type === 'soiree' ? (e.avec.length > 1 ? 'viennent' : 'vient') : e.avec.length > 1 ? 'joueurs' : 'joueur'}` : ''}</span>
						</span>
						<i class="icon-chevron-right" aria-hidden="true"></i>
					</a>
				{:else}
					<p class="sm-meta">Rien de prévu dans les six semaines.</p>
				{/each}
				<div class="ajouts">
					<a href="/films/calendrier" class="nh-btn nh-btn--ghost nh-btn--sm"><i class="icon-popcorn" aria-hidden="true"></i>Programmer une soirée</a>
					<a href="/jeux/parties" class="nh-btn nh-btn--ghost nh-btn--sm"><i class="icon-dices" aria-hidden="true"></i>Prévoir une session</a>
					<a href="/agenda/vacances" class="nh-btn nh-btn--ghost nh-btn--sm"><i class="icon-tree-palm" aria-hidden="true"></i>Mes vacances</a>
				</div>
			</section>

			<section class="nh-card panneau" aria-labelledby="ical-titre">
				<h2 id="ical-titre">Dans ton agenda</h2>
				{#if data.abonnement}
					<p class="sm-meta">
						Ton lien personnel, à ajouter une fois dans ton agenda : les soirées, sessions et vacances s'y mettent à jour toutes seules.
						{data.abonnement.luLe ? `Dernière lecture ${ilYa(data.abonnement.luLe)}.` : 'Pas encore lu par un agenda.'}
					</p>
					<div class="lien">
						<input class="nh-input-nu" readonly value={data.abonnement.url} aria-label="Lien d'abonnement" onfocus={(e) => e.currentTarget.select()} />
						<button type="button" class="nh-btn nh-btn--secondary nh-btn--sm" onclick={copier}><i class="icon-copy" aria-hidden="true"></i>Copier</button>
					</div>
					<div class="ajouts">
						<a href={google} target="_blank" rel="noopener" class="nh-btn nh-btn--outline nh-btn--sm"><i class="icon-calendar-plus" aria-hidden="true"></i>Google Agenda</a>
						<a href={webcal} class="nh-btn nh-btn--outline nh-btn--sm"><i class="icon-smartphone" aria-hidden="true"></i>iPhone, Mac, Outlook</a>
					</div>
					<div class="ajouts discret">
						<button type="button" class="nh-btn nh-btn--ghost nh-btn--sm" onclick={() => (dialogueLien = 'nouveau')}><i class="icon-refresh-cw" aria-hidden="true"></i>Nouveau lien</button>
						<button type="button" class="nh-btn nh-btn--ghost nh-btn--sm" onclick={() => (dialogueLien = 'couper')}><i class="icon-link-2-off" aria-hidden="true"></i>Couper</button>
					</div>
				{:else}
					<p class="sm-meta">Abonne ton téléphone, Google Agenda ou Outlook à l'agenda de la bande. Le lien est personnel et se coupe quand tu veux.</p>
					<form method="POST" action="?/abonner" use:enhance={avecRetour}>
						<button class="nh-btn nh-btn--primary nh-btn--sm" disabled={envoi}><i class="icon-calendar-plus" aria-hidden="true"></i>Créer mon lien d'abonnement</button>
					</form>
				{/if}
			</section>
		</aside>
	</div>
</main>

{#if dialogueLien}
	<Dialog
		titre={dialogueLien === 'nouveau' ? 'Créer un nouveau lien ?' : 'Couper l’abonnement ?'}
		description={dialogueLien === 'nouveau'
			? 'L’ancien lien arrêtera de marcher : il faudra ajouter le nouveau dans ton agenda. Utile si tu l’as partagé par erreur.'
			: 'Ton agenda ne recevra plus rien de la bande. Tu pourras créer un nouveau lien quand tu veux.'}
		onfermer={() => (dialogueLien = null)}
	>
		<form method="POST" action={dialogueLien === 'nouveau' ? '?/abonner' : '?/desabonner'} class="pied" use:enhance={avecRetour}>
			<button type="button" class="nh-btn nh-btn--ghost" onclick={() => (dialogueLien = null)}>Annuler</button>
			{#if dialogueLien === 'nouveau'}
				<button class="nh-btn nh-btn--primary" disabled={envoi}><i class="icon-refresh-cw" aria-hidden="true"></i>Nouveau lien</button>
			{:else}
				<button class="nh-btn nh-btn--danger" disabled={envoi}><i class="icon-link-2-off" aria-hidden="true"></i>Couper</button>
			{/if}
		</form>
	</Dialog>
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
		color: var(--fg-1);
	}
	.intro {
		margin: 0;
		font-size: 16px;
		color: var(--fg-2);
	}
	.mois {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.m-nom {
		min-width: 150px;
		text-align: center;
		font-weight: 700;
		font-size: 18px;
		color: var(--fg-1);
	}

	.filtres {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}
	.filtre {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 36px;
		padding: 0 14px;
		border-radius: var(--radius-pill);
		border: 1px solid var(--border-strong);
		background: transparent;
		color: var(--fg-3);
		font: var(--type-label);
		cursor: pointer;
		transition: all var(--dur-base) var(--ease-out);
	}
	.filtre:hover {
		background: var(--bg-hover);
		color: var(--fg-1);
	}
	.filtre[aria-pressed='true'] {
		color: var(--fg-1);
		border-color: transparent;
	}
	.filtre.soiree[aria-pressed='true'] {
		background: color-mix(in srgb, var(--apricot-400) 22%, transparent);
	}
	.filtre.session[aria-pressed='true'] {
		background: color-mix(in srgb, var(--petrol-300) 24%, transparent);
	}
	.filtre.vacances[aria-pressed='true'] {
		background: color-mix(in srgb, var(--success-fg) 18%, transparent);
	}
	.filtre .n {
		font-size: 11px;
		padding: 1px 6px;
		border-radius: var(--radius-pill);
		background: var(--surface-hover);
	}
	.moi {
		margin-left: auto;
		font-size: 14px;
	}

	.corps {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 340px;
		gap: 24px;
		align-items: start;
	}
	.grille {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: 6px;
	}
	.jsem {
		font: var(--type-overline);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--fg-3);
		padding: 0 8px 4px;
	}
	.bande {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 12px;
		margin-top: 4px;
		border-radius: 10px;
		background: color-mix(in srgb, var(--success-fg) 12%, transparent);
		color: var(--success-fg);
		font-size: 13px;
		text-decoration: none;
	}
	.bande:hover {
		background: color-mix(in srgb, var(--success-fg) 20%, transparent);
		text-decoration: none;
	}
	.bande span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.case {
		min-height: 104px;
		padding: 8px;
		border-radius: 12px;
		background: var(--surface-1);
		border: 1px solid var(--border-subtle);
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}
	.case.hors {
		background: transparent;
		opacity: 0.55;
	}
	.case.passe .ev {
		opacity: 0.6;
	}
	.case-tete {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}
	.num {
		font-weight: 700;
		font-size: 14px;
		color: var(--fg-2);
		min-width: 24px;
		height: 24px;
		display: inline-grid;
		place-items: center;
		border-radius: var(--radius-pill);
	}
	.num.auj {
		background: var(--apricot-300);
		color: var(--apricot-ink);
	}
	.ferie-nom {
		font-size: 11px;
		color: var(--warning-fg);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.ev {
		display: flex;
		flex-direction: column;
		gap: 1px;
		padding: 4px 8px;
		border-radius: 8px;
		border-left: 3px solid;
		font-size: 12px;
		line-height: 1.25;
		color: var(--fg-1);
		text-decoration: none;
		min-width: 0;
	}
	.ev:hover {
		text-decoration: none;
		filter: brightness(1.15);
	}
	.ev.soiree {
		background: color-mix(in srgb, var(--apricot-400) 16%, transparent);
		border-color: var(--apricot-300);
	}
	.ev.session {
		background: color-mix(in srgb, var(--petrol-300) 18%, transparent);
		border-color: var(--petrol-300);
	}
	.ev.moi {
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--fg-1) 22%, transparent);
	}
	.ev-heure {
		font-size: 11px;
		color: var(--fg-3);
	}
	.ev-heure:empty {
		display: none;
	}
	.ev-titre {
		font-weight: 600;
		overflow: hidden;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
	}

	.liste-mois {
		display: none;
		list-style: none;
		margin: 0;
		padding: 0;
		flex-direction: column;
		gap: 10px;
	}
	.jour {
		display: grid;
		grid-template-columns: 76px minmax(0, 1fr);
		gap: 12px;
		padding: 12px;
		border-radius: 12px;
		background: var(--surface-1);
		border: 1px solid var(--border-subtle);
	}
	.jour.passe {
		opacity: 0.6;
	}
	.j-date {
		font-weight: 700;
		color: var(--fg-2);
		font-size: 14px;
	}
	.j-date.auj {
		color: var(--apricot-300);
	}
	.j-evs {
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-width: 0;
	}
	.ligne {
		display: flex;
		gap: 10px;
		align-items: flex-start;
		color: var(--fg-1);
		text-decoration: none;
	}
	.ligne i {
		margin-top: 2px;
	}
	.ligne.soiree i {
		color: var(--apricot-300);
	}
	.ligne.session i {
		color: var(--petrol-300);
	}
	.l-txt {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.l-txt strong {
		font-weight: 600;
		font-size: 14px;
	}
	.l-txt span {
		font-size: 13px;
		color: var(--fg-3);
	}
	.vide {
		color: var(--fg-3);
		font-size: 14px;
	}

	.cote {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.panneau {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 20px;
	}
	.panneau h2 {
		font-weight: 700;
		font-size: 18px;
		color: var(--fg-1);
	}
	.sm {
		display: grid;
		grid-template-columns: 44px minmax(0, 1fr) auto;
		gap: 12px;
		align-items: center;
		padding: 6px;
		margin: 0 -6px;
		border-radius: 10px;
		color: var(--fg-1);
		text-decoration: none;
	}
	.sm:hover {
		background: var(--surface-2);
		text-decoration: none;
	}
	.sm > i {
		color: var(--fg-3);
	}
	.sm-jour {
		display: flex;
		flex-direction: column;
		align-items: center;
		font-size: 11px;
		color: var(--fg-3);
		padding: 4px 0;
		border-radius: 10px;
	}
	.sm-jour.soiree {
		background: color-mix(in srgb, var(--apricot-400) 16%, transparent);
	}
	.sm-jour.session {
		background: color-mix(in srgb, var(--petrol-300) 18%, transparent);
	}
	.sm-jour b {
		font-size: 17px;
		color: var(--fg-1);
	}
	.sm-txt {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.sm-nom {
		font-weight: 600;
		font-size: 14px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.sm-meta {
		font-size: 13px;
		color: var(--fg-3);
		text-wrap: pretty;
		margin: 0;
	}
	.ajouts {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.ajouts.discret {
		margin-top: -4px;
	}
	.lien {
		display: flex;
		gap: 8px;
		align-items: center;
	}
	.nh-input-nu {
		flex: 1;
		min-width: 0;
		height: 36px;
		padding: 0 12px;
		border-radius: var(--radius-pill);
		border: 1px solid var(--border-strong);
		background: var(--bg-sunken);
		color: var(--fg-2);
		font: 13px var(--font-mono);
	}
	.pied {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}

	@media (max-width: 1100px) {
		.corps {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (max-width: 760px) {
		.grille {
			display: none;
		}
		.liste-mois {
			display: flex;
		}
		.moi {
			margin-left: 0;
		}
	}
</style>
