<script lang="ts">
	// Classement d'une partie : places, Solo / Titres / Malus / Total, podium et détenteurs des titres.
	import Avatar from '#lib/components/Avatar.svelte';
	import Lueur from '#lib/components/Lueur.svelte';
	import OngletsPartie from '#lib/components/scores/OngletsPartie.svelte';
	import Place from '#lib/components/scores/Place.svelte';
	import Bandeau from '#lib/components/scores/Bandeau.svelte';
	import { artJeu } from '#lib/design/art.ts';
	import { STATUTS_PARTIE } from '#lib/libelles.ts';
	import { descriptionSection, groupesParPoints, pluriel, styleMedaille } from '#lib/feuille-vue.ts';
	import { formatPlace, formatPoints, formatPts } from '#lib/scores.ts';

	let { data } = $props();
	const p = $derived(data.partie);
	const f = $derived(data.feuille);
	const joueur = (id: number) => data.joueurs.find((j) => j.id === id);
	const nom = (id: number) => joueur(id)?.nom.split(' ')[0] ?? 'Ancien membre';
	const moiJoueur = $derived(!!data.moi && data.joueurs.some((j) => j.id === data.moi!.id));

	const titres = $derived(f ? f.sections.filter((s) => s.mode === 'unique') : []);
	const tousTitres = $derived(titres.flatMap((s) => s.criteres));
	const detenteur = (critereId: number) => f?.detenteurs.find((d) => d.critereId === critereId)?.membreId ?? null;
	const attribues = $derived(tousTitres.filter((c) => detenteur(c.id) !== null).length);

	function sousTitre(l: NonNullable<typeof f>['classement'][number]) {
		const positifs = l.titresTenus.filter((id) => (tousTitres.find((c) => c.id === id)?.pointsQuarts ?? 0) > 0).length;
		const malus = l.titresTenus.length - positifs;
		const bouts = [pluriel(positifs, 'titre')];
		if (malus) bouts.push(pluriel(malus, 'titre malus', 'titres malus'));
		if (l.exAequo) bouts.push('ex æquo');
		return bouts.join(' · ');
	}
	// Bandeau : partie terminée (vainqueurs) ou en pause. Les invités ont déjà le bandeau « lecture seule » du hub.
	const vainqueurs = $derived(f ? f.classement.filter((l) => l.place === 1).map((l) => nom(l.membreId)) : []);
	const bandeau = $derived.by(() => {
		if (p.statut === 'terminee')
			return { ton: 'succes' as const, icone: 'trophy', texte: `Partie terminée, classement figé.${vainqueurs.length ? ` ${vainqueurs.length > 1 ? 'Vainqueurs' : 'Vainqueur'}\u00a0: ${vainqueurs.join(', ')}.` : ''}` };
		if (p.statut === 'en_pause') return { ton: 'attente' as const, icone: 'pause', texte: 'Partie en pause : feuilles et titres sont figés jusqu’à la reprise.' };
		return null;
	});
	const eyebrow = $derived(`${p.jeu} · partie ${STATUTS_PARTIE[p.statut].l.toLowerCase()}`);
</script>

<svelte:head><title>{p.nom} · Classement · Nohriancons</title></svelte:head>

<Lueur jaquette={{ art: artJeu(p.jeu), image: p.jaquette }} />

<main class="nh-page zone-scores" style="gap:var(--space-8)">
	<header class="entete">
		<div class="ligne">
			<div class="col">
				<a class="surtitre" href="/jeux/parties">{eyebrow}</a>
				<h1>{p.nom}</h1>
				<p class="intro">{pluriel(data.joueurs.length, 'pote')} en jeu. Le classement suit les feuilles de score et les titres.</p>
			</div>
			{#if f && moiJoueur}
				<a class="nh-btn nh-btn--primary" href="/jeux/parties/{p.id}/feuilles?joueur={data.moi?.id}">{p.statut === 'en_cours' ? 'Remplir ma feuille' : 'Voir ma feuille'}<i class="icon-arrow-right" aria-hidden="true"></i></a>
			{/if}
		</div>
		<OngletsPartie id={p.id} actif="classement" admin={data.peutGerer} />
	</header>

	{#if f && bandeau}<Bandeau {...bandeau} />{/if}

	{#if !f}
		<section class="nh-card vide">
			<p>Pas de feuille de score pour cette partie.</p>
			<a class="nh-btn nh-btn--outline" href="/jeux/parties"><i class="icon-arrow-left" aria-hidden="true"></i>Retour aux parties</a>
		</section>
	{:else}
		<div class="grille">
			<div class="principal">
				<section class="nh-card bloc" aria-labelledby="t-classement">
					<div class="b-tete">
						<h2 id="t-classement">{p.statut === 'terminee' ? 'Classement final' : 'Classement'}</h2>
						<p class="aide">Touche un pote pour ouvrir sa feuille</p>
					</div>
					<div class="defile">
						<div class="tableau">
							<div class="rang entetes" aria-hidden="true">
								<span>#</span>
								<span>Joueur</span>
								<span class="num">Solo</span>
								<span class="num">Titres</span>
								<span class="num">Malus</span>
								<span class="num c-total">Total</span>
							</div>
							{#each f.classement as l (l.membreId)}
								{@const j = joueur(l.membreId)}
								<a class="rang ligne-j" class:podium={!!l.medaille} style={styleMedaille(l.medaille)} aria-label="{nom(l.membreId)} : {formatPlace(l.place)}{l.exAequo ? ' ex æquo' : ''}, {formatPts(l.total)} (Solo {formatPoints(l.solo)}, Titres {formatPoints(l.titres)}, Malus {formatPoints(l.malus)}). Ouvrir sa feuille" href="/jeux/parties/{p.id}/feuilles?joueur={l.membreId}">
									<span><Place place={l.place} medaille={l.medaille} /></span>
									<span class="qui">
										<span class="av" aria-hidden="true"><Avatar nom={j?.nom ?? '?'} src={j?.photo} taille={40} /></span>
										<span class="qui-txt"><span class="qui-nom">{nom(l.membreId)}</span><span class="qui-sub">{sousTitre(l)}</span></span>
									</span>
									<span class="num">{formatPoints(l.solo, { signe: true })}</span>
									<span class="num">{formatPoints(l.titres, { signe: true })}</span>
									<span class="num malus">{formatPoints(l.malus)}</span>
									<span class="num c-total"><span class="total" class:medaille={!!l.medaille}>{formatPoints(l.total)}</span></span>
								</a>
							{/each}
						</div>
					</div>
				</section>

				<section class="nh-card bloc" aria-labelledby="t-regles">
					<h2 id="t-regles">Comment on compte</h2>
					<div class="regles">
						{#each f.sections as s (s.id)}
							<div class="regle">
								<p class="r-nom">{s.nom}</p>
								<p class="aide">{descriptionSection(s)}</p>
							</div>
						{:else}
							<p class="aide">Le barème de cette partie est encore vide.</p>
						{/each}
					</div>
				</section>
			</div>

			{#if tousTitres.length}
				<aside class="nh-card bloc titres" aria-labelledby="t-titres">
					<div class="b-tete">
						<h2 id="t-titres">Titres</h2>
						<p class="aide">{attribues} / {tousTitres.length} attribués</p>
					</div>
					{#each titres as s (s.id)}
						{#each groupesParPoints(s.criteres) as g, gi (gi)}
							<div class="t-groupe">
								<p class="nh-overline">{g.criteres[0].pointsQuarts < 0 ? `Malus · ${g.libelle}` : g.libelle}</p>
								{#each g.criteres as c (c.id)}
									{@const d = detenteur(c.id)}
									<div class="t-ligne">
										<span class="t-nom">{c.libelle}</span>
										<span class="t-qui" class:libre={d === null}>{d === null ? 'Libre' : nom(d)}</span>
									</div>
								{/each}
							</div>
						{/each}
					{/each}
					{#if moiJoueur && p.statut === 'en_cours'}
						<a class="lien" href="/jeux/parties/{p.id}/feuilles?joueur={data.moi?.id}">Réclamer un titre <i class="icon-arrow-right" aria-hidden="true"></i></a>
					{/if}
				</aside>
			{/if}
		</div>
	{/if}
</main>

<style>
	.entete {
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
	.ligne > .nh-btn {
		min-height: 44px;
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
		grid-template-columns: minmax(0, 1fr) 360px;
		gap: var(--space-6);
		align-items: start;
	}
	.principal {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		min-width: 0;
	}
	.bloc {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding: var(--space-6);
	}
	.b-tete {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-2);
	}
	.aide {
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.defile {
		overflow-x: auto;
		margin: 0 calc(-1 * var(--space-2));
		padding: 0 var(--space-2);
	}
	.tableau {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 560px;
	}
	.rang {
		display: grid;
		grid-template-columns: 44px minmax(0, 1fr) 72px 72px 72px 96px;
		gap: var(--space-3);
		align-items: center;
	}
	.entetes {
		font: var(--type-overline);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--fg-3);
		padding: 0 var(--space-3);
	}
	.ligne-j {
		min-height: 64px;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-md);
		border: 1px solid var(--border-subtle);
		color: var(--fg-2);
		background: var(--surface-2);
	}
	.ligne-j.podium {
		background: linear-gradient(90deg, color-mix(in srgb, var(--m-principal) 9%, transparent), transparent 70%), var(--surface-2);
		border-color: color-mix(in srgb, var(--m-principal) 30%, transparent);
	}
	.ligne-j:hover {
		text-decoration: none;
		border-color: var(--border-strong);
	}
	.ligne-j:focus-visible {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.qui {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-width: 0;
	}
	.qui-txt {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.qui-nom {
		color: var(--fg-1);
		font-weight: 600;
	}
	.qui-sub {
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.malus {
		color: var(--red-300);
	}
	.total {
		display: inline-flex;
		justify-content: center;
		min-width: 64px;
		padding: 4px 12px;
		border-radius: 999px;
		background: var(--surface-3);
		color: var(--fg-1);
		font-weight: 700;
		font-size: 18px;
	}
	.total.medaille {
		background: linear-gradient(145deg, var(--m-clair) 0%, var(--m-principal) 70%);
		color: var(--m-encre);
	}
	.regles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
		gap: var(--space-4);
	}
	.regle {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-4);
		border-radius: var(--radius-md);
		background: var(--surface-2);
	}
	.r-nom {
		color: var(--fg-1);
		font-weight: 600;
	}
	.titres {
		position: sticky;
		top: 96px;
	}
	.t-groupe {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.t-ligne {
		display: flex;
		justify-content: space-between;
		gap: var(--space-3);
		font: var(--type-body-sm);
		padding: 4px 0;
	}
	.t-nom {
		color: var(--fg-2);
	}
	.t-qui {
		color: var(--fg-1);
		font-weight: 600;
		white-space: nowrap;
	}
	.t-qui.libre {
		color: var(--fg-3);
		font-weight: 400;
	}
	.lien {
		align-self: flex-start;
		font-weight: 500;
		min-height: 44px;
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
	}
	/* Au téléphone : le total juste après le joueur, le détail défile à droite. */
	@media (max-width: 640px) {
		.tableau {
			min-width: 520px;
		}
		.rang {
			grid-template-columns: 36px minmax(120px, 1fr) 80px 64px 64px 64px;
			gap: var(--space-2);
		}
		.c-total {
			order: 3;
		}
		.rang > :nth-child(n + 3):not(.c-total) {
			order: 4;
		}
		.qui :global(.nh-avatar) {
			display: none;
		}
	}
	@media (max-width: 1100px) {
		.grille {
			grid-template-columns: 1fr;
		}
		.titres {
			position: static;
		}
	}
</style>
