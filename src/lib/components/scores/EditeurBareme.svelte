<script lang="ts" module>
	import { attributionParDefaut, formatPoints, lirePoints, type Attribution, type ModeSection, type SectionBareme, type TypeCritere } from '#lib/scores.ts';

	export interface CritereEdite {
		cle: number;
		id?: number;
		libelle: string;
		type: TypeCritere;
		/** Saisie libre (« 0,5 », « -2 ») ; convertie en quarts à l'envoi. */
		points: string;
		attribution: Attribution;
	}
	export interface SectionEditee {
		cle: number;
		id?: number;
		nom: string;
		mode: ModeSection;
		criteres: CritereEdite[];
	}

	let compteur = 0;
	export const nouvelleCle = () => ++compteur;

	export const nouveauCritere = (): CritereEdite => ({ cle: nouvelleCle(), libelle: '', type: 'compteur', points: '1', attribution: 'reclamation' });

	/** Barème lu en base → état de l'éditeur. */
	export const versEdition = (sections: SectionBareme[]): SectionEditee[] =>
		sections.map((s) => ({
			cle: nouvelleCle(),
			id: s.id,
			nom: s.nom,
			mode: s.mode,
			criteres: s.criteres.map((c) => ({
				cle: nouvelleCle(),
				id: c.id,
				libelle: c.libelle,
				type: c.type,
				points: formatPoints(c.pointsQuarts).replace('−', '-'),
				attribution: c.attribution ?? attributionParDefaut(c.pointsQuarts)
			}))
		}));

	/** État de l'éditeur → JSON envoyé au serveur, ou le premier problème à corriger. */
	export function versEnvoi(sections: SectionEditee[]): { json: string } | { erreur: string } {
		const sortie = [];
		for (const s of sections) {
			if (!s.nom.trim()) return { erreur: 'Une section n’a pas de nom.' };
			const criteres = [];
			for (const c of s.criteres) {
				if (!c.libelle.trim()) return { erreur: `Un critère de « ${s.nom} » n’a pas de nom.` };
				const q = lirePoints(c.points);
				if (q === null) return { erreur: `Points invalides pour « ${c.libelle} » : utilise un pas de 0,25.` };
				criteres.push({ id: c.id, libelle: c.libelle.trim(), type: c.type, pointsQuarts: q, attribution: s.mode === 'unique' ? c.attribution : null });
			}
			sortie.push({ id: s.id, nom: s.nom.trim(), mode: s.mode, criteres });
		}
		return { json: JSON.stringify(sortie) };
	}
</script>

<script lang="ts">
	// Éditeur de barème : sections (« Chacun marque » ou « Un seul joueur ») et leurs critères.
	// Sert aux templates, et plus tard au barème propre d'une partie.
	let { sections = $bindable() }: { sections: SectionEditee[] } = $props();

	let choisie = $state(0);
	const section = $derived(sections[Math.min(choisie, sections.length - 1)]);
	const MODES: { v: ModeSection; l: string }[] = [
		{ v: 'solo', l: 'Chacun marque' },
		{ v: 'unique', l: 'Un seul joueur' }
	];
	const libelleMode = (m: ModeSection) => MODES.find((x) => x.v === m)!.l;

	function ajouterSection() {
		sections.push({ cle: nouvelleCle(), nom: 'Nouvelle section', mode: 'solo', criteres: [nouveauCritere()] });
		choisie = sections.length - 1;
	}
	function retirerSection() {
		sections.splice(choisie, 1);
		choisie = Math.max(0, choisie - 1);
	}
	function deplacerSection(sens: -1 | 1) {
		const j = choisie + sens;
		if (j < 0 || j >= sections.length) return;
		[sections[choisie], sections[j]] = [sections[j], sections[choisie]];
		choisie = j;
	}
	function ajouterCritere() {
		section.criteres.push(nouveauCritere());
		// Focus sur le nouveau critère.
		queueMicrotask(() => document.querySelector<HTMLInputElement>(`#critere-${section.criteres.at(-1)!.cle}`)?.focus());
	}
	function deplacerCritere(i: number, sens: -1 | 1) {
		const l = section.criteres;
		const j = i + sens;
		if (j < 0 || j >= l.length) return;
		[l[i], l[j]] = [l[j], l[i]];
	}
	/** Un titre passe en « donné par l'admin » quand ses points deviennent négatifs, et inversement. */
	function pointsChanges(c: CritereEdite) {
		const q = lirePoints(c.points);
		if (q !== null && q !== 0) c.attribution = attributionParDefaut(q);
	}
</script>

<div class="editeur">
	<nav class="nh-card liste" aria-label="Sections du barème">
		<p class="nh-overline">Sections</p>
		{#each sections as s, i (s.cle)}
			<button type="button" class="sec" class:active={i === choisie} aria-current={i === choisie ? 'true' : undefined} onclick={() => (choisie = i)}>
				<span class="sec-txt"><span class="sec-nom">{s.nom || 'Sans nom'}</span><span class="sec-mode">{libelleMode(s.mode)}</span></span>
				<span class="sec-n" aria-label="{s.criteres.length} critères">{s.criteres.length}</span>
			</button>
		{/each}
		<button type="button" class="nh-btn nh-btn--ghost ajout-sec" onclick={ajouterSection}><i class="icon-plus" aria-hidden="true"></i>Ajouter une section</button>
	</nav>

	{#if section}
		<section class="nh-card panneau" aria-label="Critères de la section">
			<div class="haut">
				<div class="nh-field nom-sec">
					<label class="nh-field__label" for="sec-nom-{section.cle}">Nom de la section</label>
					<div class="nh-input"><input id="sec-nom-{section.cle}" bind:value={section.nom} maxlength="80" /></div>
				</div>
				<div class="nh-field">
					<span class="nh-field__label" id="sec-mode-{section.cle}">Qui marque ?</span>
					<div class="modes" role="radiogroup" aria-labelledby="sec-mode-{section.cle}">
						{#each MODES as m (m.v)}
							<button type="button" role="radio" aria-checked={section.mode === m.v} class:on={section.mode === m.v} onclick={() => (section.mode = m.v)}>{m.l}</button>
						{/each}
					</div>
				</div>
			</div>
			<div class="outils-sec">
				<p class="aide">
					{section.mode === 'solo'
						? 'Chaque pote remplit ces critères sur sa propre feuille.'
						: 'Un seul pote peut tenir chaque critère : le premier qui le réclame sur sa feuille l’emporte.'}
				</p>
				<div class="boutons-sec">
					<button type="button" class="nh-btn nh-btn--ghost nh-iconbtn" aria-label="Monter la section" title="Monter la section" disabled={choisie === 0} onclick={() => deplacerSection(-1)}><i class="icon-arrow-up" aria-hidden="true"></i></button>
					<button type="button" class="nh-btn nh-btn--ghost nh-iconbtn" aria-label="Descendre la section" title="Descendre la section" disabled={choisie === sections.length - 1} onclick={() => deplacerSection(1)}><i class="icon-arrow-down" aria-hidden="true"></i></button>
					<button type="button" class="nh-btn nh-btn--ghost nh-btn--sm retirer" onclick={retirerSection}><i class="icon-trash-2" aria-hidden="true"></i>Retirer la section</button>
				</div>
			</div>

			<div class="tableau">
				<div class="entetes" aria-hidden="true">
					<span></span><span>Critère</span><span>{section.mode === 'solo' ? 'Type' : 'Attribution'}</span><span>Points</span><span></span>
				</div>
				{#each section.criteres as c, i (c.cle)}
					{@const nom = c.libelle || `critère ${i + 1}`}
					{@const invalide = lirePoints(c.points) === null}
					<div class="critere">
						<span class="ordre">
							<button type="button" class="nh-unset fleche" aria-label="Monter {nom}" disabled={i === 0} onclick={() => deplacerCritere(i, -1)}><i class="icon-chevron-up" aria-hidden="true"></i></button>
							<button type="button" class="nh-unset fleche" aria-label="Descendre {nom}" disabled={i === section.criteres.length - 1} onclick={() => deplacerCritere(i, 1)}><i class="icon-chevron-down" aria-hidden="true"></i></button>
						</span>
						<div class="nh-input libelle"><input id="critere-{c.cle}" bind:value={c.libelle} maxlength="120" placeholder="Nom du critère" aria-label="Nom du {nom}" /></div>
						{#if section.mode === 'solo'}
							<div class="nh-input type">
								<select bind:value={c.type} aria-label="Type de {nom}">
									<option value="compteur">Compteur</option>
									<option value="oui_non">Oui / non</option>
								</select><i class="icon-chevron-down" aria-hidden="true" style="pointer-events:none"></i>
							</div>
						{:else}
							<div class="nh-input type">
								<select bind:value={c.attribution} aria-label="Attribution de {nom}">
									<option value="reclamation">Se réclame</option>
									<option value="admin">Donné par l'admin</option>
								</select><i class="icon-chevron-down" aria-hidden="true" style="pointer-events:none"></i>
							</div>
						{/if}
						<div class="nh-input points" class:nh-input--error={invalide}>
							<input type="text" inputmode="decimal" bind:value={c.points} onchange={() => pointsChanges(c)} aria-label="Points de {nom}" aria-invalid={invalide} />
							<span class="pts" aria-hidden="true">{Math.abs(lirePoints(c.points) ?? 8) >= 8 ? 'pts' : 'pt'}</span>
						</div>
						<button type="button" class="nh-btn nh-btn--ghost nh-iconbtn supprimer" aria-label="Retirer {nom}" title="Retirer" onclick={() => section.criteres.splice(i, 1)}><i class="icon-trash-2" aria-hidden="true"></i></button>
					</div>
				{:else}
					<p class="aucun">Pas encore de critère dans cette section.</p>
				{/each}
			</div>
			<div class="bas">
				<button type="button" class="nh-btn nh-btn--outline" onclick={ajouterCritere}><i class="icon-plus" aria-hidden="true"></i>Ajouter un critère</button>
				<p class="aide">Points au pas de 0,25. Points négatifs = malus.{section.mode === 'unique' ? ' Un malus est donné par l’admin par défaut.' : ''}</p>
			</div>
		</section>
	{:else}
		<section class="nh-card panneau vide">
			<p>Pas encore de section. Une feuille sans section n'a rien à remplir.</p>
			<button type="button" class="nh-btn nh-btn--outline" onclick={ajouterSection}><i class="icon-plus" aria-hidden="true"></i>Ajouter une section</button>
		</section>
	{/if}
</div>

<style>
	.editeur {
		display: grid;
		grid-template-columns: 280px minmax(0, 1fr);
		gap: var(--space-6);
		align-items: start;
	}
	.liste {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-4);
	}
	.liste .nh-overline {
		padding: 0 var(--space-3) var(--space-2);
	}
	.sec {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 56px;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-md);
		border: 1px solid transparent;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.sec:hover {
		background: var(--surface-2);
	}
	.sec.active {
		border-color: var(--border-accent);
		background: var(--surface-accent-soft);
	}
	.sec:focus-visible {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.sec-txt {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
	}
	.sec-nom {
		color: var(--fg-1);
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.sec-mode {
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.sec-n {
		min-width: 28px;
		padding: 2px 8px;
		border-radius: 999px;
		background: var(--surface-3);
		color: var(--fg-2);
		font: var(--type-body-sm);
		text-align: center;
	}
	.ajout-sec {
		justify-content: flex-start;
		min-height: 44px;
		margin-top: var(--space-2);
	}
	.panneau {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding: var(--space-6);
	}
	.panneau.vide {
		align-items: flex-start;
		color: var(--fg-3);
	}
	.haut {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: var(--space-4);
		align-items: end;
	}
	.modes {
		display: flex;
		gap: 4px;
		padding: 4px;
		border-radius: 999px;
		background: var(--bg-sunken);
		border: 1px solid var(--border-subtle);
	}
	.modes button {
		flex: 1 1 0;
		min-height: 44px;
		padding: 0 var(--space-4);
		border: 0;
		border-radius: 999px;
		background: transparent;
		color: var(--fg-3);
		font: inherit;
		font-weight: 500;
		white-space: nowrap;
		cursor: pointer;
	}
	.modes button.on {
		background: var(--surface-3);
		color: var(--fg-1);
	}
	.modes button:focus-visible {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.outils-sec {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}
	.aide {
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.boutons-sec {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}
	.retirer {
		color: var(--red-300);
	}
	.tableau {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.entetes,
	.critere {
		display: grid;
		grid-template-columns: 88px minmax(0, 1fr) 190px 130px 44px;
		gap: var(--space-2);
		align-items: center;
	}
	.entetes {
		font: var(--type-overline);
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--fg-3);
		padding-bottom: var(--space-1);
	}
	.ordre {
		display: flex;
		align-items: center;
	}
	.fleche {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		color: var(--fg-3);
	}
	.fleche:disabled {
		opacity: 0.3;
		cursor: default;
	}
	.fleche:not(:disabled):hover {
		color: var(--fg-1);
	}
	.points input {
		text-align: right;
		min-width: 0;
	}
	.pts {
		color: var(--fg-3);
		font: var(--type-body-sm);
	}
	.supprimer {
		width: 44px;
		height: 44px;
		color: var(--fg-3);
	}
	.supprimer:hover {
		color: var(--red-300);
	}
	.aucun {
		color: var(--fg-3);
		padding: var(--space-2) 0;
	}
	.bas {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-4);
	}
	@media (max-width: 900px) {
		.editeur {
			grid-template-columns: 1fr;
		}
		.haut {
			grid-template-columns: 1fr;
		}
	}
	@media (max-width: 640px) {
		.entetes {
			display: none;
		}
		.critere {
			grid-template-columns: 44px minmax(0, 1fr) 44px;
			grid-template-areas: 'ordre libelle suppr' 'ordre type type' 'ordre points points';
			padding: var(--space-3) 0;
			border-bottom: 1px solid var(--border-subtle);
		}
		.ordre {
			grid-area: ordre;
			flex-direction: column;
			align-self: start;
		}
		.libelle {
			grid-area: libelle;
		}
		.type {
			grid-area: type;
		}
		.points {
			grid-area: points;
		}
		.supprimer {
			grid-area: suppr;
		}
	}
</style>
