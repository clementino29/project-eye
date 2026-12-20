<script lang="ts">
	// Vacances : chacun coche ses semaines de congé, le hub montre les semaines où le plus de monde est libre.
	// Bureau : grille (une colonne par semaine, une ligne par membre). Téléphone : liste de semaines.
	import { enhance } from '$app/forms';
	import Avatar from '#lib/components/Avatar.svelte';
	import Lueur from '#lib/components/Lueur.svelte';
	import { toasts } from '#lib/toasts.svelte.ts';
	import { envoyer } from '#lib/actions.ts';
	import { cleJour, pluriel } from '#lib/commune.ts';
	import { etatSuivant, LIBELLES_ETAT, type EtatVacances } from '#lib/vacances.ts';

	let { data } = $props();

	const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
	const MOIS_LONGS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
	const prenom = (nom: string) => nom.split(' ')[0];

	type Colonne = (typeof data.colonnes)[number];

	/** Cases changées d'un clic, affichées tout de suite en attendant la réponse du serveur. */
	let enAttente = $state<Record<string, EtatVacances | null>>({});
	const moi = $derived(data.lignes.find((l) => l.id === data.moiId)!);
	const monEtat = (semaine: string): EtatVacances | null =>
		semaine in enAttente ? enAttente[semaine] : (moi.etats[semaine] ?? null);
	const etatDe = (l: (typeof data.lignes)[number], semaine: string) => (l.id === data.moiId ? monEtat(semaine) : (l.etats[semaine] ?? null));

	/** Comptes de la ligne « Ensemble », avec mes changements pas encore confirmés. */
	function compte(c: Colonne) {
		let { oui, peutEtre } = c;
		if (c.semaine in enAttente) {
			const avant = moi.etats[c.semaine] ?? null;
			const apres = enAttente[c.semaine];
			if (avant === 'oui') oui--;
			if (avant === 'peut_etre') peutEtre--;
			if (apres === 'oui') oui++;
			if (apres === 'peut_etre') peutEtre++;
		}
		return { oui, peutEtre };
	}
	const rang = $derived(new Map(data.meilleures.map((m, i) => [m.semaine, i + 1])));
	const total = $derived(data.lignes.length);

	async function regler(semaine: string, etat: EtatVacances | null) {
		enAttente[semaine] = etat;
		await envoyer('?/semaine', { semaine, etat: etat ?? '' }, { silencieux: true });
		delete enAttente[semaine];
	}

	/** Mois de la grille : colonnes consécutives dont le lundi tombe dans le même mois. */
	const mois = $derived.by(() => {
		const groupes: { cle: string; libelle: string; n: number }[] = [];
		for (const c of data.colonnes) {
			const cle = `${c.annee}-${c.mois}`;
			const dernier = groupes.at(-1);
			if (dernier?.cle === cle) dernier.n++;
			else groupes.push({ cle, libelle: `${MOIS[c.mois]}${c.mois === 0 || !groupes.length ? ` ${c.annee}` : ''}`, n: 1 });
		}
		return groupes;
	});

	const titreFeries = (c: Colonne) => c.feries.map((f) => `${f.nom} (${f.libelle})${f.pont ? ' : pont possible' : ''}`).join('\n');
	const aUnPont = (c: Colonne) => c.feries.some((f) => f.pont);
	const feriesUtiles = (c: Colonne) => c.feries.filter((f) => !f.weekEnd);

	const etiquette = (c: Colonne, e: EtatVacances | null) => `Semaine du ${c.libelle} : ${e ? LIBELLES_ETAT[e].toLowerCase() : 'rien d’indiqué'}`;

	// Formulaire « plage de dates ».
	const aujourdhui = cleJour(new Date());
	let du = $state('');
	let au = $state('');
	let etatPlage = $state<'oui' | 'peut_etre' | 'effacer'>('oui');
	let envoiPlage = $state(false);
</script>

<svelte:head><title>Vacances · Nohriancons</title></svelte:head>

<Lueur />

<main class="nh-page" style="gap:32px">
	<header class="col">
		<span class="surtitre">Agenda</span>
		<h1>Vacances</h1>
		<p class="intro">Coche tes semaines de congé : le hub repère celles où la bande est libre en même temps.</p>
	</header>

	<section class="col" aria-labelledby="titre-meilleures">
		<h2 id="titre-meilleures">Les meilleures semaines</h2>
		{#if data.meilleures.length}
			<ol class="meilleures">
				{#each data.meilleures as m, i (m.semaine)}
					<li class="nh-card meilleure">
						<div class="m-haut">
							<span class="m-rang" aria-label="Numéro {i + 1}">{i + 1}</span>
							<div class="col" style="gap:2px">
								<strong class="m-dates">{m.libelle}</strong>
								<span class="m-compte">
									{pluriel(m.oui, 'en vacances', 'en vacances')}{m.peutEtre ? ` · ${pluriel(m.peutEtre, 'peut-être', 'peut-être')}` : ''}
								</span>
							</div>
						</div>
						<ul class="m-qui" aria-label="Qui est libre">
							{#each m.qui as q (q.nom)}
								<li class:incertain={q.etat === 'peut_etre'} title="{q.nom} : {LIBELLES_ETAT[q.etat!].toLowerCase()}">
									<Avatar nom={q.nom} src={q.photo} taille={28} /><span>{prenom(q.nom)}{q.etat === 'peut_etre' ? ' ?' : ''}</span>
								</li>
							{/each}
						</ul>
						{#if feriesUtiles(m).length}
							<p class="m-ferie"><i class="icon-calendar-heart" aria-hidden="true"></i>{feriesUtiles(m).map((f) => `${f.nom}, ${f.libelle}`).join(' · ')}</p>
						{/if}
					</li>
				{/each}
			</ol>
		{:else}
			<div class="nh-card vide">
				<p>Pas encore deux personnes en vacances la même semaine. Coche les tiennes et invite la bande à faire pareil.</p>
			</div>
		{/if}
	</section>

	<section class="nh-card plage" aria-labelledby="titre-plage">
		<h2 id="titre-plage">Ajouter une période</h2>
		<form
			method="POST"
			action="?/plage"
			use:enhance={() => {
				envoiPlage = true;
				return async ({ result, update }) => {
					envoiPlage = false;
					if (result.type === 'success') {
						const ok = (result.data as { ok?: string } | undefined)?.ok;
						if (ok) toasts.montrer('success', ok);
						du = '';
						au = '';
					} else if (result.type === 'failure') {
						toasts.montrer('danger', 'Ça n’a pas marché', (result.data as { erreur?: string } | undefined)?.erreur ?? '');
					}
					await update({ reset: false });
				};
			}}
		>
			<label class="nh-field">
				<span class="nh-field__label">Du</span>
				<span class="nh-input"><input type="date" name="du" required min={aujourdhui} bind:value={du} /></span>
			</label>
			<label class="nh-field">
				<span class="nh-field__label">Au</span>
				<span class="nh-input"><input type="date" name="au" min={du || aujourdhui} bind:value={au} /></span>
			</label>
			<label class="nh-field">
				<span class="nh-field__label">Je suis</span>
				<span class="nh-input">
					<select name="etat" bind:value={etatPlage}>
						<option value="oui">En vacances</option>
						<option value="peut_etre">Peut-être en vacances</option>
						<option value="effacer">Pas en vacances (effacer)</option>
					</select>
					<i class="icon-chevron-down" aria-hidden="true"></i>
				</span>
			</label>
			<button type="submit" class="nh-btn nh-btn--primary" disabled={envoiPlage || !du}>
				<i class="icon-calendar-check" aria-hidden="true"></i>Appliquer
			</button>
		</form>
		<p class="aide">Le hub coche chaque semaine où la période prend au moins un jour entre lundi et vendredi.</p>
	</section>

	<section class="col" aria-labelledby="titre-grille">
		<div class="entete-grille">
			<h2 id="titre-grille">Semaine par semaine</h2>
			<ul class="legende" aria-label="Légende">
				<li><span class="case oui" aria-hidden="true"></span>En vacances</li>
				<li><span class="case peut_etre" aria-hidden="true"></span>Peut-être</li>
				<li class="grand-ecran"><span class="point" aria-hidden="true"></span>Jour férié</li>
				<li class="grand-ecran"><span class="point pont" aria-hidden="true"></span>Pont possible</li>
			</ul>
		</div>
		<p class="aide grand-ecran">Clique sur une case de ta ligne : en vacances, puis peut-être, puis rien.</p>

		<!-- Bureau et tablette : la grille. -->
		<div class="nh-card cadre grand-ecran">
			<table class="grille">
				<caption class="sr-only">Semaines de vacances de chaque membre sur les 12 mois à venir</caption>
				<thead>
					<tr class="l-mois">
						<th scope="col" class="coin"><span class="sr-only">Membre</span></th>
						{#each mois as m (m.cle)}
							<th scope="colgroup" colspan={m.n}><span>{m.n >= 2 ? m.libelle : ''}</span></th>
						{/each}
					</tr>
					<tr class="l-semaines">
						<th scope="col" class="coin">Semaine du</th>
						{#each data.colonnes as c, i (c.semaine)}
							<th scope="col" class:courante={i === 0} title={c.feries.length ? `${c.libelle}\n${titreFeries(c)}` : c.libelle}>
								<span class="sr-only">{c.libelle}</span><span aria-hidden="true">{c.jourLundi}</span>
								{#if feriesUtiles(c).length}
									<span class="point" class:pont={aUnPont(c)} aria-hidden="true"></span>
									<span class="sr-only">, {feriesUtiles(c).map((f) => f.nom).join(', ')}{aUnPont(c) ? ', pont possible' : ''}</span>
								{/if}
							</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					<tr class="ensemble">
						<th scope="row" class="nom"><i class="icon-users-round" aria-hidden="true"></i>Ensemble</th>
						{#each data.colonnes as c (c.semaine)}
							{@const n = compte(c)}
							{@const r = rang.get(c.semaine)}
							<td class:top={r} style:--part={total ? n.oui / total : 0}>
								<span class="nb" title="{c.libelle} : {pluriel(n.oui, 'en vacances', 'en vacances')}{n.peutEtre ? `, ${n.peutEtre} peut-être` : ''}{r ? ` (meilleure semaine n° ${r})` : ''}">
									{n.oui || ''}{#if n.peutEtre}<small>+{n.peutEtre}</small>{/if}
								</span>
								{#if r}<span class="sr-only">, meilleure semaine numéro {r}</span>{/if}
							</td>
						{/each}
					</tr>
					{#each data.lignes as l (l.id)}
						{@const estMoi = l.id === data.moiId}
						<tr class:moi={estMoi}>
							<th scope="row" class="nom">
								<Avatar nom={l.nom} src={l.photo} taille={24} /><span>{estMoi ? 'Moi' : prenom(l.nom)}</span>
							</th>
							{#each data.colonnes as c (c.semaine)}
								{@const e = etatDe(l, c.semaine)}
								<td>
									{#if estMoi}
										<button
											type="button"
											class="case {e ?? 'vide'}"
											aria-label="{etiquette(c, e)}. Changer"
											title={etiquette(c, e)}
											onclick={() => regler(c.semaine, etatSuivant(e))}
										></button>
									{:else}
										<span class="case {e ?? 'vide'}" role="img" aria-label="{prenom(l.nom)}, {etiquette(c, e)}" title="{prenom(l.nom)} · {etiquette(c, e)}"></span>
									{/if}
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		<!-- Téléphone : la liste des semaines. -->
		<ol class="liste petit-ecran">
			{#each data.colonnes as c, i (c.semaine)}
				{@const n = compte(c)}
				{@const e = monEtat(c.semaine)}
				{@const r = rang.get(c.semaine)}
				{@const libres = data.lignes.filter((l) => etatDe(l, c.semaine))}
				{#if i === 0 || c.mois !== data.colonnes[i - 1].mois}
					<li class="l-titre" aria-hidden="true">{MOIS_LONGS[c.mois]} {c.annee}</li>
				{/if}
				<li class="nh-card semaine" class:top={r}>
					<div class="s-haut">
						<div class="col" style="gap:2px">
							<strong>{c.libelle}{#if r}<span class="nh-badge nh-badge--accent s-rang">Top {r}</span>{/if}</strong>
							<span class="s-compte">
								{n.oui || n.peutEtre ? `${pluriel(n.oui, 'en vacances', 'en vacances')}${n.peutEtre ? ` · ${n.peutEtre} peut-être` : ''}` : 'Personne pour l’instant'}
							</span>
						</div>
						{#if libres.length}
							<span class="s-avatars" aria-label="Libres : {libres.map((l) => prenom(l.nom)).join(', ')}">
								{#each libres.slice(0, 4) as l (l.id)}<Avatar nom={l.nom} src={l.photo} taille={24} />{/each}
							</span>
						{/if}
					</div>
					{#if feriesUtiles(c).length}
						<p class="s-ferie" class:pont={aUnPont(c)}>
							<i class="icon-calendar-heart" aria-hidden="true"></i>{feriesUtiles(c)
								.map((f) => `${f.nom}, ${f.libelle}${f.pont ? ' (pont)' : ''}`)
								.join(' · ')}
						</p>
					{/if}
					<div class="s-choix" role="group" aria-label="Moi, semaine du {c.libelle}">
						{#each ['oui', 'peut_etre'] as const as v (v)}
							<button
								type="button"
								class="nh-btn nh-btn--sm {e === v ? 'nh-btn--primary' : 'nh-btn--outline'}"
								aria-pressed={e === v}
								onclick={() => regler(c.semaine, e === v ? null : v)}
							>
								{LIBELLES_ETAT[v]}
							</button>
						{/each}
					</div>
				</li>
			{/each}
		</ol>
	</section>
</main>

<style>
	.col {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	header.col {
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
	h2 {
		font: var(--type-h3);
		color: var(--fg-1);
	}
	.intro {
		margin: 0;
		font-size: 16px;
		color: var(--fg-2);
	}
	.aide {
		margin: 0;
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.vide {
		padding: 24px;
		color: var(--fg-2);
	}
	.vide p {
		margin: 0;
	}

	/* Meilleures semaines */
	.meilleures {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
		gap: 16px;
	}
	.meilleure {
		padding: 20px;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.meilleure:first-child {
		border-color: var(--border-accent);
		box-shadow: var(--shadow-1), var(--glow-accent);
	}
	.m-haut {
		display: flex;
		align-items: center;
		gap: 14px;
	}
	.m-rang {
		flex: none;
		width: 36px;
		height: 36px;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: var(--surface-accent-soft);
		color: var(--fg-accent);
		font: var(--type-h4);
	}
	.meilleure:first-child .m-rang {
		background: var(--apricot-300);
		color: var(--apricot-ink);
	}
	.m-dates {
		font: var(--type-h4);
		color: var(--fg-1);
	}
	.m-compte {
		font: var(--type-body-sm);
		color: var(--fg-2);
	}
	.m-qui {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 8px 12px;
	}
	.m-qui li {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font: var(--type-body-sm);
		color: var(--fg-1);
	}
	.m-qui li.incertain {
		color: var(--fg-3);
	}
	.m-qui li.incertain :global(.nh-avatar) {
		opacity: 0.6;
	}
	.m-ferie,
	.s-ferie {
		margin: 0;
		display: flex;
		gap: 8px;
		align-items: baseline;
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.m-ferie i,
	.s-ferie i {
		color: var(--fg-accent);
	}

	/* Période */
	.plage {
		padding: 20px 24px;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.plage form {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 12px 16px;
	}
	.plage .nh-field {
		flex: 1 1 160px;
		max-width: 240px;
	}
	.plage .nh-field:nth-child(3) {
		max-width: 280px;
		flex-basis: 220px;
	}
	input[type='date'] {
		color-scheme: dark;
	}

	/* Grille */
	.entete-grille {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 24px;
	}
	.legende {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 6px 18px;
		font: var(--type-body-sm);
		color: var(--fg-2);
	}
	.legende li {
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}
	.legende .case {
		width: 16px;
		height: 16px;
	}
	.cadre {
		padding: 0;
		overflow-x: auto;
		overscroll-behavior-x: contain;
	}
	.grille {
		border-collapse: separate;
		border-spacing: 0;
		font: var(--type-body-sm);
	}
	.grille th,
	.grille td {
		padding: 3px;
		text-align: center;
		white-space: nowrap;
	}
	.grille .coin,
	.grille .nom {
		position: sticky;
		left: 0;
		z-index: 1;
		background: var(--surface-1);
		text-align: left;
		padding: 3px 14px 3px 16px;
		min-width: 132px;
		border-right: 1px solid var(--border-line);
	}
	.grille .nom {
		font-weight: 600;
		color: var(--fg-1);
	}
	.grille .nom > :global(*) {
		vertical-align: middle;
	}
	.grille .nom span,
	.grille .nom i {
		margin-left: 8px;
	}
	.grille .nom i {
		margin: 0 8px 0 4px;
		color: var(--fg-accent);
	}
	.l-mois th {
		padding-top: 14px;
		text-align: left;
		font: var(--type-overline);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--fg-3);
		border-left: 1px solid var(--border-line);
	}
	.l-mois th.coin {
		border-left: 0;
	}
	.l-mois th span {
		padding-left: 4px;
	}
	.l-semaines th {
		position: relative;
		min-width: 34px;
		height: 30px;
		font-weight: 500;
		color: var(--fg-2);
		font-variant-numeric: tabular-nums;
	}
	.l-semaines th.coin {
		font-weight: 500;
		color: var(--fg-3);
	}
	.l-semaines th.courante {
		color: var(--fg-accent);
	}
	.l-semaines .point {
		position: absolute;
		left: 50%;
		bottom: 1px;
		transform: translateX(-50%);
	}
	.point {
		display: inline-block;
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--ink-300);
	}
	.point.pont {
		background: var(--apricot-300);
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--apricot-300) 30%, transparent);
	}
	.ensemble td,
	.ensemble th {
		padding-top: 8px;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--border-line);
	}
	.ensemble .nb {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		margin: 0 auto;
		border-radius: 8px;
		font-weight: 700;
		color: var(--fg-1);
		font-variant-numeric: tabular-nums;
		background: color-mix(in srgb, var(--petrol-300) calc(var(--part) * 70%), transparent);
		line-height: 1;
	}
	.ensemble .nb small {
		font-size: 9px;
		font-weight: 600;
		color: var(--fg-3);
	}
	.ensemble td.top .nb {
		box-shadow: 0 0 0 2px var(--apricot-300);
	}
	tr.moi th,
	tr.moi td {
		background: color-mix(in srgb, var(--apricot-300) 5%, transparent);
	}
	tr.moi th.nom {
		background: color-mix(in srgb, var(--apricot-300) 5%, var(--surface-1));
	}
	tbody tr:not(.ensemble):not(:last-child) td,
	tbody tr:not(.ensemble):not(:last-child) th {
		border-bottom: 1px solid color-mix(in srgb, var(--border-line) 50%, transparent);
	}
	.case {
		display: block;
		width: 28px;
		height: 28px;
		margin: 0 auto;
		padding: 0;
		border-radius: 7px;
		border: 1px solid transparent;
		background: var(--surface-2);
	}
	.case.oui {
		background: var(--apricot-300);
		border-color: var(--apricot-300);
	}
	.case.peut_etre {
		border-color: var(--apricot-300);
		background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--apricot-300) 45%, transparent) 0 3px, transparent 3px 7px);
	}
	button.case {
		cursor: pointer;
		transition:
			border-color var(--dur-fast) var(--ease-out),
			transform var(--dur-fast) var(--ease-out);
	}
	button.case.vide {
		border-color: var(--border-default);
	}
	button.case:hover {
		border-color: var(--apricot-200);
		transform: scale(1.08);
	}
	button.case:focus-visible {
		outline: none;
		box-shadow: var(--ring-focus);
	}

	/* Téléphone */
	.liste {
		list-style: none;
		margin: 0;
		padding: 0;
		flex-direction: column;
		gap: 10px;
	}
	.l-titre {
		margin-top: 14px;
		font: var(--type-overline);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--fg-3);
	}
	.semaine {
		padding: 14px 16px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.semaine.top {
		border-color: var(--border-accent);
	}
	.s-haut {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.s-haut strong {
		color: var(--fg-1);
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}
	.s-compte {
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.s-avatars {
		display: flex;
	}
	.s-avatars :global(.nh-avatar + .nh-avatar) {
		margin-left: -6px;
	}
	.s-ferie.pont i {
		color: var(--apricot-300);
	}
	.s-choix {
		display: flex;
		gap: 8px;
	}
	.s-choix .nh-btn {
		flex: 1;
	}

	.petit-ecran {
		display: none;
	}
	@media (max-width: 719px) {
		.grand-ecran,
		.legende li.grand-ecran {
			display: none;
		}
		.plage .nh-field,
		.plage .nh-field:nth-child(3) {
			max-width: none;
			flex-basis: 100%;
		}
		.petit-ecran {
			display: flex;
		}
	}
</style>
