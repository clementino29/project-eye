<script lang="ts">
	// « Parties » : cartes groupées par jeu, panneau de détail avec le journal des sessions.
	import { page } from '$app/state';
	import Avatar from '#lib/components/Avatar.svelte';
	import AvatarGroup from '#lib/components/AvatarGroup.svelte';
	import Lueur from '#lib/components/Lueur.svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { artJeu, fondImage } from '#lib/design/art.ts';
	import { PASTILLES_PARTIE } from '#lib/design/pastilles.ts';
	import Dialog from '#lib/components/Dialog.svelte';
	import OngletsParties from '#lib/components/scores/OngletsParties.svelte';
	import ChoixFeuille from '#lib/components/scores/ChoixFeuille.svelte';
	import { formatPts } from '#lib/scores.ts';
	import { envoyer } from '#lib/actions.ts';
	import { toasts } from '#lib/toasts.svelte.ts';
	import { ORDRE_PARTIE, STATUTS_PARTIE as ST, type StatutPartie } from '#lib/libelles.ts';
	import {
		COULEURS_EQUIPE,
		MAX_EQUIPES,
		ORDRE_COULEURS,
		dateCourte,
		dateLongue,
		derniereSession,
		journal,
		phraseVictoire,
		pourcentage,
		tourActuel,
		trierSessions,
		type CouleurEquipe
	} from '#lib/parties.ts';
	import { HEURES, heureLisible, jourCourt, jourLong } from '#lib/commune.ts';

	let { data } = $props();
	type Partie = (typeof data.parties)[number];

	let largeur = $state(1200);
	let recherche = $state('');
	let filtreJeu = $state('tous');
	let filtreStatut = $state<'tous' | StatutPartie>('tous');
	// Un visiteur non connecté reste en lecture seule (les actions sont aussi refusées côté serveur).
	const connecte = $derived(!!data.moi);
	let modeEdition = $state(true);
	const edition = $derived(connecte && modeEdition);
	let ouverte = $state<number | null>(null);
	let menu = $state<number | null>(null);
	let modale = $state<'nouvelle' | 'session' | number | null>(null);
	type EquipeForm = { cle: number; nom: string; couleur: CouleurEquipe; gagnante: boolean; membres: number[] };
	let form = $state({
		nom: '',
		jeu: '',
		jaquette: '',
		toursMax: '',
		prochaineSession: '',
		heureSession: '',
		statut: 'en_cours' as StatutPartie,
		joueurs: [] as number[],
		enEquipes: false,
		equipes: [] as EquipeForm[],
		gagnants: [] as number[],
		feuille: 'aucune' as 'template' | 'vide' | 'aucune',
		templateId: null as number | null
	});
	// « Ajouter une feuille » sur une partie qui n'en a pas.
	let ajoutFeuille = $state<{ partie: Partie; mode: 'template' | 'vide' | 'aucune'; templateId: number | null } | null>(null);
	let envoiImage = $state(false);
	let cleEquipe = 0;
	let sform = $state({ partieId: 0, date: '', tour: '', note: '', min: 1, exemple: '' });
	let envoi = $state(false);

	const cols = $derived(largeur >= 1440 ? 4 : largeur >= 1000 ? 3 : largeur >= 640 ? 2 : 1);
	const membre = (id: number | null) => data.membres.find((m) => m.id === id);
	const prenom = (id: number | null) => membre(id)?.nom.split(' ')[0] ?? 'un ancien membre';
	const liste = (noms: string[]) => (noms.length > 1 ? `${noms.slice(0, -1).join(', ')} et ${noms.at(-1)}` : (noms[0] ?? ''));
	/** « Tudu mène avec 27,25 pts », « Sika gagne avec 31 pts », « Pas encore de points ». */
	function phraseFeuille(p: Partie) {
		const f = p.feuille;
		if (!f) return '';
		if (!f.criteres) return 'Barème à construire';
		if (!f.commence || !f.meneurs.length) return 'Pas encore de points';
		const plusieurs = f.meneurs.length > 1;
		const verbe = p.statut === 'terminee' ? (plusieurs ? 'gagnent' : 'gagne') : plusieurs ? 'mènent' : 'mène';
		return `${liste(f.meneurs.map(prenom))} ${verbe} avec ${formatPts(f.total)}`;
	}
	const sourceFeuille = (p: Partie) => (p.feuille?.template ? `Feuille de score · ${p.feuille.template}` : 'Feuille de score');
	async function envoyerJaquette(e: Event) {
		const champ = e.currentTarget as HTMLInputElement;
		const fichier = champ.files?.[0];
		champ.value = '';
		if (!fichier) return;
		envoiImage = true;
		const fd = new FormData();
		fd.append('image', fichier);
		try {
			const rep = await fetch('/jeux/parties/jaquettes', { method: 'POST', body: fd });
			if (rep.ok) form.jaquette = ((await rep.json()) as { url: string }).url;
			else toasts.montrer('danger', 'Image refusée', ((await rep.json().catch(() => null)) as { message?: string } | null)?.message ?? '');
		} catch {
			toasts.montrer('danger', 'Pas de réponse', 'Vérifie ta connexion.');
		}
		envoiImage = false;
	}
	async function validerAjoutFeuille() {
		if (!ajoutFeuille) return;
		envoi = true;
		const ok = await envoyer('?/ajouterFeuille', { id: ajoutFeuille.partie.id, feuille: ajoutFeuille.mode, templateId: ajoutFeuille.mode === 'template' ? ajoutFeuille.templateId : null });
		envoi = false;
		if (ok) ajoutFeuille = null;
	}
	const personnes = (p: Partie) => p.joueurs.map((id) => membre(id)).filter((m) => !!m).map((m) => ({ nom: m!.nom, photo: m!.photo }));
	const barreDe = (ps: Partie[]) => ORDRE_PARTIE.map((k) => ({ n: ps.filter((p) => p.statut === k).length, c: ST[k].c })).filter((b) => b.n);
	const couleurBarre = (p: Partie) => ST[p.statut].c;
	const aujourdhui = () => {
		const d = new Date();
		return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
	};

	/** Prochaine session prévue, si elle n'est pas passée. */
	const aVenir = (p: Partie) => (p.prochaineSession && p.prochaineSession >= aujourdhui() ? p.prochaineSession : null);
	const quandProchaine = (p: Partie, long = false) => {
		const j = aVenir(p);
		if (!j) return '';
		const jour = j === aujourdhui() ? 'ce soir' : long ? jourLong(j) : jourCourt(j);
		return `${jour}${p.heureSession ? ` à ${heureLisible(p.heureSession)}` : ''}`;
	};

	type Cellule = { type: 'carte'; partie: Partie; ouverte: boolean } | { type: 'panneau'; partie: Partie; caret: string };

	const groupes = $derived.by(() => {
		const q = recherche.trim().toLowerCase();
		const liste = data.parties.filter(
			(p) =>
				(filtreStatut === 'tous' || p.statut === filtreStatut) &&
				(filtreJeu === 'tous' || p.jeu === filtreJeu) &&
				(!q || p.nom.toLowerCase().includes(q) || p.jeu.toLowerCase().includes(q))
		);
		const parJeu = new Map<string, Partie[]>();
		for (const p of liste) parJeu.set(p.jeu, [...(parJeu.get(p.jeu) ?? []), p]);
		const rang = (ps: Partie[]) => Math.min(...ps.map((p) => ORDRE_PARTIE.indexOf(p.statut)));
		return [...parJeu]
			.sort(([a, pa], [b, pb]) => rang(pa) - rang(pb) || a.localeCompare(b, 'fr'))
			.map(([nom, ps]) => {
				ps.sort((a, b) => ORDRE_PARTIE.indexOf(a.statut) - ORDRE_PARTIE.indexOf(b.statut) || derniereSession(b.sessions).localeCompare(derniereSession(a.sessions)));
				const toutes = data.parties.filter((p) => p.jeu === nom);
				const enCours = toutes.filter((p) => p.statut === 'en_cours').length;
				const cellules: Cellule[] = ps.map((p) => ({ type: 'carte', partie: p, ouverte: ouverte === p.id }));
				const oi = cellules.findIndex((c) => c.type === 'carte' && c.ouverte);
				if (oi >= 0) {
					const fin = Math.min(cellules.length - 1, Math.floor(oi / cols) * cols + cols - 1);
					cellules.splice(fin + 1, 0, { type: 'panneau', partie: cellules[oi].partie, caret: `calc(${(((oi % cols) + 0.5) / cols) * 100}% - 4px)` });
				}
				return {
					nom,
					image: toutes.find((p) => p.image)?.image ?? null,
					cellules,
					barre: barreDe(toutes),
					meta: `${toutes.length} partie${toutes.length > 1 ? 's' : ''}${enCours ? ` · ${enCours} en cours` : ''}`
				};
			});
	});

	const resume = $derived(ORDRE_PARTIE.map((k) => ({ k, l: ST[k].pl, n: data.parties.filter((p) => p.statut === k).length })));
	// Fond flou : le jeu de la partie ouverte, sinon de la partie en cours jouée le plus récemment.
	const vedette = $derived.by(() => {
		const enCours = data.parties
			.filter((p) => p.statut === 'en_cours')
			.sort((a, b) => derniereSession(b.sessions).localeCompare(derniereSession(a.sessions)));
		const p = data.parties.find((x) => x.id === ouverte) ?? enCours[0] ?? data.parties[0];
		return p ? { art: artJeu(p.jeu), image: p.image } : null;
	});
	const jeuxUtilises = $derived([...new Set(data.parties.map((p) => p.jeu))].sort((a, b) => a.localeCompare(b, 'fr')));
	const partieSession = $derived(data.parties.find((p) => p.id === sform.partieId));
	const sansEquipe = $derived(form.enEquipes ? form.joueurs.filter((id) => !form.equipes.some((e) => e.membres.includes(id))) : []);
	const peutEnregistrer = $derived(!!(form.nom.trim() && form.jeu.trim() && form.joueurs.length) && !sansEquipe.length && !envoi);
	const peutAjouterSession = $derived(!!sform.date && Number.parseInt(sform.tour, 10) >= sform.min && !envoi);

	/** Template du jeu s'il y en a un, sinon le premier. */
	const templatePour = (jeu: string) => (data.templates.find((t) => t.jeu === jeu) ?? data.templates[0])?.id ?? null;
	function ouvrirAjout() {
		const jeu = filtreJeu !== 'tous' ? filtreJeu : '';
		form = {
			nom: '',
			jeu,
			jaquette: '',
			toursMax: '',
			prochaineSession: '',
			heureSession: '',
			statut: 'en_cours',
			joueurs: data.moi ? [data.moi.id] : [],
			enEquipes: false,
			equipes: [],
			gagnants: [],
			feuille: data.templates.length ? 'template' : 'aucune',
			templateId: templatePour(jeu)
		};
		menu = null;
		modale = 'nouvelle';
	}
	function ouvrirEdition(p: Partie) {
		form = {
			nom: p.nom,
			jeu: p.jeu,
			jaquette: p.image ?? '',
			toursMax: p.toursMax ? String(p.toursMax) : '',
			prochaineSession: aVenir(p) ?? '',
			heureSession: aVenir(p) ? (p.heureSession ?? '') : '',
			statut: p.statut,
			joueurs: [...p.joueurs],
			enEquipes: p.equipes.length > 0,
			equipes: p.equipes.map((e) => ({ cle: ++cleEquipe, nom: e.nom, couleur: e.couleur, gagnante: e.gagnante, membres: [...e.membres] })),
			gagnants: [...p.gagnants],
			feuille: 'aucune',
			templateId: null
		};
		menu = null;
		modale = p.id;
	}
	function ouvrirSession(p: Partie) {
		const t = tourActuel(p.sessions);
		sform = { partieId: p.id, date: aujourdhui(), tour: '', note: '', min: t + 1, exemple: String(t + 30) };
		modale = 'session';
	}
	function basculerJoueur(id: number) {
		const on = form.joueurs.includes(id);
		form.joueurs = on ? form.joueurs.filter((x) => x !== id) : [...form.joueurs, id];
		if (on) {
			form.gagnants = form.gagnants.filter((x) => x !== id);
			for (const e of form.equipes) e.membres = e.membres.filter((x) => x !== id);
		} else if (form.enEquipes && form.equipes.length) {
			// Un nouveau joueur rejoint l'équipe la moins nombreuse.
			const petite = form.equipes.reduce((a, b) => (b.membres.length < a.membres.length ? b : a));
			petite.membres = [...petite.membres, id];
		}
	}

	// Équipes
	const nouvelleEquipe = (couleur: CouleurEquipe): EquipeForm => ({
		cle: ++cleEquipe,
		nom: `Équipe ${COULEURS_EQUIPE[couleur].l.toLowerCase()}`,
		couleur,
		gagnante: false,
		membres: []
	});
	const couleurLibre = () => ORDRE_COULEURS.find((c) => !form.equipes.some((e) => e.couleur === c)) ?? ORDRE_COULEURS[0];
	function basculerEquipes() {
		form.enEquipes = !form.enEquipes;
		if (form.enEquipes && form.equipes.length < 2) {
			// Deux équipes de départ, joueurs répartis en alternance.
			form.equipes = [nouvelleEquipe('rouge'), nouvelleEquipe('bleu')];
			form.joueurs.forEach((id, i) => form.equipes[i % 2].membres.push(id));
		}
	}
	function ajouterEquipe() {
		if (form.equipes.length < MAX_EQUIPES) form.equipes = [...form.equipes, nouvelleEquipe(couleurLibre())];
	}
	function retirerEquipe(cle: number) {
		if (form.equipes.length <= 2) return;
		const partante = form.equipes.find((e) => e.cle === cle);
		form.equipes = form.equipes.filter((e) => e.cle !== cle);
		if (partante?.membres.length) form.equipes[0].membres = [...form.equipes[0].membres, ...partante.membres];
	}
	/** Passe à la couleur suivante qui n'est pas déjà prise. */
	function changerCouleur(e: EquipeForm) {
		const prises = new Set(form.equipes.filter((x) => x !== e).map((x) => x.couleur));
		const i = ORDRE_COULEURS.indexOf(e.couleur);
		for (let k = 1; k <= ORDRE_COULEURS.length; k++) {
			const c = ORDRE_COULEURS[(i + k) % ORDRE_COULEURS.length];
			if (!prises.has(c)) {
				const ancienDefaut = `Équipe ${COULEURS_EQUIPE[e.couleur].l.toLowerCase()}`;
				if (e.nom === ancienDefaut) e.nom = `Équipe ${COULEURS_EQUIPE[c].l.toLowerCase()}`;
				e.couleur = c;
				return;
			}
		}
	}
	function placer(id: number, cle: number) {
		for (const e of form.equipes) e.membres = e.cle === cle ? [...new Set([...e.membres, id])] : e.membres.filter((x) => x !== id);
	}
	const equipeDe = (id: number) => form.equipes.find((e) => e.membres.includes(id));
	const basculerGagnant = (id: number) =>
		(form.gagnants = form.gagnants.includes(id) ? form.gagnants.filter((x) => x !== id) : [...form.gagnants, id]);

	async function enregistrer() {
		if (!peutEnregistrer) return;
		envoi = true;
		const r = await envoyer('?/enregistrer', {
			id: typeof modale === 'number' ? modale : null,
			nom: form.nom,
			jeu: form.jeu,
			jaquette: form.jaquette,
			toursMax: form.toursMax,
			prochaineSession: form.statut === 'terminee' ? '' : form.prochaineSession,
			heureSession: form.statut === 'terminee' || !form.prochaineSession ? '' : form.heureSession,
			statut: form.statut,
			joueurs: form.joueurs,
			equipes: form.enEquipes ? JSON.stringify(form.equipes.map(({ nom, couleur, gagnante, membres }) => ({ nom, couleur, gagnante, membres }))) : '[]',
			gagnants: form.statut === 'terminee' && !form.enEquipes ? form.gagnants : [],
			...(modale === 'nouvelle' ? { feuille: form.feuille, templateId: form.feuille === 'template' ? form.templateId : null } : {})
		});
		envoi = false;
		if (r) {
			if (modale === 'nouvelle' && typeof r.id === 'number') ouverte = r.id;
			modale = null;
		}
	}
	async function supprimer() {
		if (typeof modale !== 'number') return;
		const id = modale;
		if (await envoyer('?/supprimer', { id })) {
			modale = null;
			if (ouverte === id) ouverte = null;
		}
	}
	async function ajouterSession() {
		if (!peutAjouterSession) return;
		envoi = true;
		const r = await envoyer('?/ajouterSession', { partieId: sform.partieId, date: sform.date, tourAtteint: sform.tour, note: sform.note });
		envoi = false;
		if (r) modale = null;
	}
	async function changerStatut(p: Partie, statut: StatutPartie) {
		menu = null;
		p.statut = statut; // affichage immédiat, confirmé par le serveur
		await envoyer('?/statut', { id: p.id, statut }, { silencieux: true });
	}
</script>

<svelte:head><title>Parties · Nohriancons</title></svelte:head>
<svelte:window bind:innerWidth={largeur} onclick={() => (menu = null)} onkeydown={(e) => e.key === 'Escape' && (menu = null)} />

{#snippet avancement(p: Partie, grand: boolean)}
	{@const tour = tourActuel(p.sessions)}
	<div class="tour">
		<span class="tour-l">Tour</span><span class="tour-n" class:grand>{tour}</span>{#if p.toursMax}<span class="tour-max" class:grand>/ {p.toursMax}</span>{/if}
	</div>
	{#if p.toursMax}
		<div class="jauge" style:height={grand ? '6px' : '4px'}><div style:width={pourcentage(tour, p.toursMax)} style:background={couleurBarre(p)}></div></div>
	{:else if !grand}
		<span class="sans-limite">Sans limite de tours</span>
	{/if}
{/snippet}

{#if vedette}<Lueur jaquette={vedette} />{:else}<Lueur />{/if}

<main class="nh-page" style="gap:var(--space-12)">
	<header class="entete">
		<div class="ligne">
			<div class="col">
				<h1>Parties</h1>
				<div class="resume">
					{#each resume as s (s.l)}<span><StatusPill pastille={PASTILLES_PARTIE[s.k]} taille="rond" />{s.n} {s.l}</span>{/each}
				</div>
			</div>
			<div class="boutons">
				{#if connecte}
					<button type="button" class="nh-btn nh-btn--ghost" onclick={() => { modeEdition = !modeEdition; menu = null; }}><i class="icon-{edition ? 'eye' : 'pencil'}" aria-hidden="true"></i>{edition ? 'Mode lecture' : 'Modifier'}</button>
					{#if edition}<button type="button" class="nh-btn nh-btn--primary" onclick={ouvrirAjout}><i class="icon-plus" aria-hidden="true"></i>Nouvelle partie</button>{/if}
				{:else}
					<a href="/connexion?retour={encodeURIComponent(page.url.pathname)}" class="nh-btn nh-btn--outline"><i class="icon-log-in" aria-hidden="true"></i>Se connecter pour modifier</a>
				{/if}
			</div>
		</div>
		<OngletsParties actif="parties" />
		<div class="filtres">
			<div class="nh-input recherche"><i class="icon-search" aria-hidden="true"></i><input bind:value={recherche} placeholder="Cherche une partie ou un jeu" aria-label="Chercher" /></div>
			<div class="nh-input" style="width:200px">
				<select bind:value={filtreJeu} aria-label="Filtrer par jeu">
					<option value="tous">Tous les jeux</option>
					{#each jeuxUtilises as j (j)}<option value={j}>{j}</option>{/each}
				</select><i class="icon-chevron-down" aria-hidden="true" style="pointer-events:none"></i>
			</div>
			<div class="nh-input" style="width:190px">
				<select bind:value={filtreStatut} aria-label="Filtrer par statut">
					<option value="tous">Tous les statuts</option>
					{#each ORDRE_PARTIE as k (k)}<option value={k}>{ST[k].l}</option>{/each}
				</select><i class="icon-chevron-down" aria-hidden="true" style="pointer-events:none"></i>
			</div>
		</div>
	</header>

	{#if groupes.length === 0}
		<div class="vide">{data.parties.length ? 'Aucune partie ne correspond. Change la recherche ou les filtres.' : 'Aucune partie pour l’instant. Crée la première !'}</div>
	{/if}

	{#each groupes as g (g.nom)}
		{@const art = artJeu(g.nom)}
		<section class="groupe-jeu">
			<div class="g-tete">
				<span class="vignette" aria-hidden="true" style:background-color={art.solid} style:background-image={fondImage(art, g.image)}>{#if !g.image}<i class="icon-{art.icon}"></i>{/if}</span>
				<h2>{g.nom}</h2>
				<span class="meta">{g.meta}</span>
				<div class="nh-bar g-barre">{#each g.barre as b, k (k)}<span style:flex={b.n} style:background={b.c}></span>{/each}</div>
			</div>
			<div class="grille" style:grid-template-columns="repeat({cols},minmax(0,1fr))">
				{#each g.cellules as c (`${c.type}${c.partie.id}`)}
					{@const p = c.partie}
					{#if c.type === 'carte'}
						<div
							class="carte"
							role="button"
							tabindex="0"
							aria-expanded={c.ouverte}
							style:box-shadow="0 0 0 2px {c.ouverte ? 'var(--apricot-300)' : 'transparent'},var(--shadow-1)"
							onclick={() => { ouverte = c.ouverte ? null : p.id; menu = null; }}
							onkeydown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ouverte = c.ouverte ? null : p.id; } }}
						>
							<div class="c-tete">
								<span class="c-nom">{p.nom}</span>
								<div class="statut">
									<button type="button" class="nh-unset" style:cursor={edition && p.gerable ? 'pointer' : 'default'} aria-haspopup={edition && p.gerable ? 'menu' : undefined} aria-expanded={edition && p.gerable ? menu === p.id : undefined} aria-label="Statut : {ST[p.statut].l}" onclick={(e) => { e.stopPropagation(); if (edition && p.gerable) menu = menu === p.id ? null : p.id; }}>
										<span class="pill-statut"><StatusPill pastille={PASTILLES_PARTIE[p.statut]} />{#if edition && p.gerable}<i class="icon-chevron-down" style="font-size:12px;color:var(--fg-2)" aria-hidden="true"></i>{/if}</span>
									</button>
									{#if menu === p.id}
										<div class="nh-menu" role="menu" style="top:calc(100% + 6px);right:0;min-width:170px">
											{#each ORDRE_PARTIE as k (k)}
												<button type="button" role="menuitemradio" aria-checked={k === p.statut} aria-current={k === p.statut} onclick={(e) => { e.stopPropagation(); changerStatut(p, k); }}><StatusPill pastille={PASTILLES_PARTIE[k]} taille="rond" />{ST[k].l}</button>
											{/each}
										</div>
									{/if}
								</div>
							</div>
							<div class="c-avancement">{@render avancement(p, false)}</div>
							{#if p.equipes.length}
								<div class="equipes-carte">
									{#each p.equipes as e (e.id)}
										<span class="eq-puce" class:gagnante={p.statut === 'terminee' && e.gagnante} title="{e.nom} : {e.membres.map(prenom).join(', ') || 'personne'}">
											<span class="eq-point" style:background={COULEURS_EQUIPE[e.couleur].c}></span>{e.nom}<span class="eq-nb">{e.membres.length}</span>
										</span>
									{/each}
								</div>
							{/if}
							{#if p.statut === 'terminee' && phraseVictoire(p, prenom)}
								<div class="victoire"><i class="icon-trophy" aria-hidden="true"></i>{phraseVictoire(p, prenom)}</div>
							{/if}
							<div class="c-feuille">
								{#if p.feuille}
									<span class="cf-source">{sourceFeuille(p)}</span>
									<span class="cf-texte">{phraseFeuille(p)}</span>
									<a class="cf-lien" href="/jeux/parties/{p.id}" onclick={(e) => e.stopPropagation()}>{p.statut === 'terminee' ? 'Voir le classement final' : 'Ouvrir la feuille'}<i class="icon-arrow-right" aria-hidden="true"></i></a>
								{:else}
									<span class="cf-source">Pas de feuille de score</span>
								{/if}
							</div>
							<div class="c-pied">
								<AvatarGroup personnes={personnes(p)} taille={24} />
								{#if aVenir(p)}
									<span class="prochaine" title="Annoncée sur Discord la veille"><i class="icon-calendar-clock" aria-hidden="true"></i>{quandProchaine(p)}</span>
								{:else}
									<span class="sub">{p.sessions.length ? `Dernière session ${dateCourte(derniereSession(p.sessions))}` : 'Pas encore jouée'}</span>
								{/if}
							</div>
						</div>
					{:else}
						{@const sessions = trierSessions(p.sessions)}
						<div class="panneau">
							<span class="caret" style:left={c.caret}></span>
							<div class="p-tete">
								<span class="p-nom">{p.nom}</span>
								<StatusPill pastille={PASTILLES_PARTIE[p.statut]} />
								<span class="p-actions">
									{#if edition && p.gerable}<button type="button" class="nh-btn nh-btn--ghost nh-btn--sm" onclick={() => ouvrirEdition(p)}><i class="icon-pencil" aria-hidden="true"></i>Modifier</button>{/if}
									<button type="button" class="nh-btn nh-iconbtn nh-btn--ghost" aria-label="Fermer" onclick={() => (ouverte = null)}><i class="icon-x" aria-hidden="true"></i></button>
								</span>
							</div>
							<div class="p-grille" style:grid-template-columns={cols === 1 ? 'minmax(0,1fr)' : 'minmax(0,1fr) minmax(0,1.7fr)'}>
								<div class="p-col">
									<div class="bloc">
										<span class="nh-overline">Avancement</span>
										{@render avancement(p, true)}
										<span class="sub" style="white-space:normal">{sessions.length ? `${sessions.length} session${sessions.length > 1 ? 's' : ''} depuis le ${dateCourte(sessions[0].date)}` : 'Partie pas encore commencée'}</span>
									</div>
									{#if aVenir(p)}
										<div class="bloc">
											<span class="nh-overline">Prochaine session</span>
											<span class="prochaine grande"><i class="icon-calendar-clock" aria-hidden="true"></i>{quandProchaine(p, true)}</span>
										</div>
									{/if}
									<div class="bloc">
										<span class="nh-overline">Feuille de score</span>
										{#if p.feuille}
											<span class="pf-texte">{phraseFeuille(p)}</span>
											<span class="sub" style="white-space:normal">{p.feuille.template ? `Barème copié de « ${p.feuille.template} »` : 'Barème propre à la partie'}</span>
											<span class="pf-liens">
												<a class="nh-btn nh-btn--outline nh-btn--sm" href="/jeux/parties/{p.id}"><i class="icon-trophy" aria-hidden="true"></i>Classement</a>
												{#if data.moi && p.joueurs.includes(data.moi.id)}<a class="nh-btn nh-btn--outline nh-btn--sm" href="/jeux/parties/{p.id}/feuilles?joueur={data.moi.id}"><i class="icon-clipboard-list" aria-hidden="true"></i>Ma feuille</a>{/if}
												{#if p.gerable}<a class="nh-btn nh-btn--ghost nh-btn--sm" href="/jeux/parties/{p.id}/admin"><i class="icon-shield" aria-hidden="true"></i>Gérer</a>{/if}
											</span>
										{:else}
											<span class="sub" style="white-space:normal">Pas de feuille de score pour cette partie.</span>
											{#if edition && p.gerable}<button type="button" class="nh-btn nh-btn--outline nh-btn--sm ajout-feuille" onclick={() => (ajoutFeuille = { partie: p, mode: data.templates.length ? 'template' : 'vide', templateId: templatePour(p.jeu) })}><i class="icon-plus" aria-hidden="true"></i>Ajouter une feuille</button>{/if}
										{/if}
									</div>
									<div class="bloc">
										<span class="nh-overline">Joueurs</span>
										{#snippet ligneJoueur(id: number, gagne: boolean)}
											{@const m = membre(id)}
											<div class="joueur">
												<Avatar nom={m?.nom ?? '?'} src={m?.photo} taille={28} />
												<span class="j-nom">{m?.nom ?? 'Ancien membre'}</span>
												{#if gagne}<span class="nh-badge nh-badge--accent"><i class="icon-trophy" style="font-size:12px" aria-hidden="true"></i>Gagnant</span>{/if}
											</div>
										{/snippet}
										{#if p.equipes.length}
											<div class="equipes-detail">
												{#each p.equipes as e (e.id)}
													{@const gagne = p.statut === 'terminee' && e.gagnante}
													<div class="eq-bloc" style:--eq={COULEURS_EQUIPE[e.couleur].c}>
														<div class="eq-tete">
															<span class="eq-point"></span>
															<span class="eq-nom">{e.nom}</span>
															{#if gagne}<span class="nh-badge nh-badge--accent"><i class="icon-trophy" style="font-size:12px" aria-hidden="true"></i>Gagnante</span>{/if}
														</div>
														<div class="joueurs">
															{#each e.membres as id (id)}{@render ligneJoueur(id, false)}{/each}
															{#if !e.membres.length}<span class="sub">Personne</span>{/if}
														</div>
													</div>
												{/each}
											</div>
										{:else}
											<div class="joueurs">
												{#each p.joueurs as id (id)}{@render ligneJoueur(id, p.statut === 'terminee' && p.gagnants.includes(id))}{/each}
											</div>
										{/if}
									</div>
								</div>
								<div class="p-col" style="gap:var(--space-3)">
									<div class="j-tete">
										<span class="nh-overline">Journal des sessions</span>
										{#if edition}<button type="button" class="nh-btn nh-btn--secondary nh-btn--sm" onclick={() => ouvrirSession(p)}><i class="icon-plus" aria-hidden="true"></i>Ajouter une session</button>{/if}
									</div>
									{#if !sessions.length}
										<div class="sub" style="padding:var(--space-6) 0;white-space:normal">Pas encore de session. Ajoute la première après votre prochaine soirée.</div>
									{/if}
									<div>
										{#each journal(p.sessions) as se (se.id)}
											<div class="session">
												<span class="s-date">{dateLongue(se.date)}</span>
												<div class="s-texte">
													<span class="s-plage">{se.plage}</span>
													{#if se.note}<span class="s-note">{se.note}</span>{/if}
												</div>
												<div class="s-fin">
													<span class="nh-badge nh-badge--neutral">{se.gain}</span>
													{#if edition}<button type="button" class="nh-btn nh-iconbtn nh-btn--ghost nh-btn--sm" aria-label="Supprimer la session" title="Supprimer la session" onclick={() => envoyer('?/supprimerSession', { id: se.id, partieId: p.id })}><i class="icon-trash-2" aria-hidden="true"></i></button>{/if}
												</div>
											</div>
										{/each}
									</div>
								</div>
							</div>
						</div>
					{/if}
				{/each}
			</div>
		</section>
	{/each}
</main>

{#if modale === 'nouvelle' || typeof modale === 'number'}
	<Dialog titre={modale === 'nouvelle' ? 'Nouvelle partie' : 'Modifier la partie'} onfermer={() => (modale = null)}>
		<form class="form" onsubmit={(e) => { e.preventDefault(); enregistrer(); }}>
			<div class="defile">
				<div class="nh-field"><label class="nh-field__label" for="p-nom">Nom de la partie</label><div class="nh-input"><input id="p-nom" bind:value={form.nom} placeholder="Pangée à cinq" required /></div></div>
				<div class="nh-field">
					<label class="nh-field__label" for="p-jeu">Jeu</label>
					<div class="nh-input"><input id="p-jeu" bind:value={form.jeu} list="jeux-connus" placeholder="Civilization VI" required /></div>
					<datalist id="jeux-connus">{#each data.nomsJeux as n (n)}<option value={n}></option>{/each}</datalist>
				</div>
				<div class="nh-field">
					<label class="nh-field__label" for="p-jaquette">Jaquette</label>
					<div class="jaquette-ligne">
						{#if form.jaquette}<img class="jaquette-apercu" src={form.jaquette} alt="" />{/if}
						<div class="nh-input" style="flex:1;min-width:0"><input id="p-jaquette" bind:value={form.jaquette} placeholder="https://…" /></div>
						<label class="nh-btn nh-btn--outline envoi-image" class:occupe={envoiImage}>
							<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="cache" onchange={envoyerJaquette} disabled={envoiImage} />
							<i class="icon-{envoiImage ? 'loader' : 'upload'}" aria-hidden="true"></i>Envoyer
						</label>
					</div>
					<div class="nh-field__hint">Facultatif. Lien d'une image ou image envoyée (16/9 de préférence, 10 Mo au plus).</div>
				</div>
				<div class="nh-field">
					<label class="nh-field__label" for="p-max">Limite de tours</label>
					<div class="nh-input"><input id="p-max" type="number" min="1" bind:value={form.toursMax} placeholder="500" /></div>
					<div class="nh-field__hint">Facultatif. Laisse vide s'il n'y en a pas.</div>
				</div>
				<div class="groupe">
					<span class="nh-field__label">Qui joue</span>
					<div class="tags">
						{#each data.membres as m (m.id)}
							{@const on = form.joueurs.includes(m.id)}
							<button type="button" class="nh-tag nh-tag--clickable" class:nh-tag--selected={on} aria-pressed={on} onclick={() => basculerJoueur(m.id)}><i class="icon-{on ? 'check' : 'plus'}" aria-hidden="true"></i>{m.nom.split(' ')[0]}</button>
						{/each}
					</div>
				</div>
				<div class="groupe">
					<label class="nh-switch"><input type="checkbox" role="switch" checked={form.enEquipes} onchange={basculerEquipes} /><span class="nh-switch__track"></span>Jouer en équipes</label>
					{#if form.enEquipes}
						<div class="equipes-form">
							{#each form.equipes as e, i (e.cle)}
								<div class="eq-ligne">
									<button type="button" class="eq-couleur" style:background={COULEURS_EQUIPE[e.couleur].c} aria-label="Couleur de l'équipe : {COULEURS_EQUIPE[e.couleur].l}. Changer de couleur" title="Changer de couleur" onclick={() => changerCouleur(e)}></button>
									<div class="nh-input" style="flex:1;min-width:0"><input bind:value={e.nom} maxlength="40" aria-label="Nom de l'équipe {i + 1}" placeholder="Équipe {i + 1}" /></div>
									<button type="button" class="nh-btn nh-iconbtn nh-btn--ghost nh-btn--sm" aria-label="Retirer {e.nom || `l'équipe ${i + 1}`}" title="Retirer l'équipe" disabled={form.equipes.length <= 2} onclick={() => retirerEquipe(e.cle)}><i class="icon-trash-2" aria-hidden="true"></i></button>
								</div>
							{/each}
							{#if form.equipes.length < MAX_EQUIPES}
								<button type="button" class="nh-btn nh-btn--ghost nh-btn--sm" style="align-self:flex-start" onclick={ajouterEquipe}><i class="icon-plus" aria-hidden="true"></i>Ajouter une équipe</button>
							{/if}
						</div>
						{#if form.joueurs.length}
							<span class="nh-field__label" style="margin-top:var(--space-2)">Répartition</span>
							<div class="repartition">
								{#each form.joueurs as id (id)}
									{@const actuelle = equipeDe(id)}
									<div class="rep-ligne" role="group" aria-label="Équipe de {prenom(id)}">
										<span class="rep-nom">{prenom(id)}</span>
										<div class="tags">
											{#each form.equipes as e (e.cle)}
												{@const on = actuelle?.cle === e.cle}
												<button type="button" class="nh-tag nh-tag--clickable" class:nh-tag--selected={on} aria-pressed={on} onclick={() => placer(id, e.cle)}><span class="eq-point" style:background={COULEURS_EQUIPE[e.couleur].c}></span>{e.nom || 'Sans nom'}</button>
											{/each}
										</div>
									</div>
								{/each}
							</div>
							{#if sansEquipe.length}<div class="nh-field__hint" style="color:var(--warning-fg)">Place chaque joueur dans une équipe.</div>{/if}
						{/if}
					{/if}
				</div>
				{#if modale === 'nouvelle'}
					<ChoixFeuille templates={data.templates} bind:mode={form.feuille} bind:templateId={form.templateId} />
				{/if}
				<div class="groupe">
					<span class="nh-field__label">Statut</span>
					<div class="tags">
						{#each ORDRE_PARTIE as k (k)}
							<button type="button" class="nh-tag nh-tag--clickable" class:nh-tag--selected={form.statut === k} aria-pressed={form.statut === k} onclick={() => (form.statut = k)}>{ST[k].l}</button>
						{/each}
					</div>
				</div>
				{#if form.statut !== 'terminee'}
					<div class="nh-field">
						<label class="nh-field__label" for="p-prochaine">Prochaine session</label>
						<div class="deux-champs">
							<div class="nh-input"><input id="p-prochaine" type="date" min={aujourdhui()} bind:value={form.prochaineSession} /></div>
							<div class="nh-input">
								<select aria-label="Heure de la prochaine session" bind:value={form.heureSession} disabled={!form.prochaineSession}>
									<option value="">Heure libre</option>
									{#each HEURES as h (h)}<option value={h}>{heureLisible(h)}</option>{/each}
								</select>
							</div>
							{#if form.prochaineSession}<button type="button" class="nh-btn nh-iconbtn nh-btn--ghost" aria-label="Retirer la prochaine session" title="Retirer" onclick={() => ((form.prochaineSession = ''), (form.heureSession = ''))}><i class="icon-x" aria-hidden="true"></i></button>{/if}
						</div>
						<div class="nh-field__hint">Facultatif. Elle est annoncée sur Discord la veille, et s'efface quand la session est ajoutée au journal.</div>
					</div>
				{/if}
				{#if form.statut === 'terminee' && form.joueurs.length}
					<div class="groupe">
						<span class="nh-field__label">{form.enEquipes ? 'Quelle équipe a gagné' : 'Qui a gagné'}</span>
						<div class="tags">
							{#if form.enEquipes}
								{#each form.equipes as e (e.cle)}
									<button type="button" class="nh-tag nh-tag--clickable" class:nh-tag--selected={e.gagnante} aria-pressed={e.gagnante} onclick={() => (e.gagnante = !e.gagnante)}>
										{#if e.gagnante}<i class="icon-trophy" aria-hidden="true"></i>{:else}<span class="eq-point" style:background={COULEURS_EQUIPE[e.couleur].c}></span>{/if}{e.nom || 'Équipe sans nom'}
									</button>
								{/each}
							{:else}
								{#each form.joueurs as id (id)}
									{@const on = form.gagnants.includes(id)}
									<button type="button" class="nh-tag nh-tag--clickable" class:nh-tag--selected={on} aria-pressed={on} onclick={() => basculerGagnant(id)}>{#if on}<i class="icon-trophy" aria-hidden="true"></i>{/if}{prenom(id)}</button>
								{/each}
							{/if}
						</div>
						<div class="nh-field__hint">
							Plusieurs choix possibles en cas d'égalité.{#if !form.enEquipes && (modale === 'nouvelle' ? form.feuille !== 'aucune' : data.parties.find((x) => x.id === modale)?.feuille)} Laisse vide : les premiers du classement gagnent.{/if}
						</div>
					</div>
				{/if}
			</div>
			<div class="pied">
				{#if typeof modale === 'number'}<button type="button" class="nh-btn nh-btn--danger" onclick={supprimer}>Supprimer</button>{/if}
				<span style="margin-left:auto"><button type="button" class="nh-btn nh-btn--ghost" onclick={() => (modale = null)}>Annuler</button></span>
				<button class="nh-btn nh-btn--primary" disabled={!peutEnregistrer}>Enregistrer</button>
			</div>
		</form>
	</Dialog>
{/if}

{#if modale === 'session'}
	<Dialog titre="Ajouter une session" description={partieSession ? `${partieSession.nom} · ${partieSession.jeu} · actuellement au tour ${sform.min - 1}` : ''} onfermer={() => (modale = null)}>
		<form class="form" onsubmit={(e) => { e.preventDefault(); ajouterSession(); }}>
			<div class="deux">
				<div class="nh-field"><label class="nh-field__label" for="s-date">Date</label><div class="nh-input"><input id="s-date" type="date" bind:value={sform.date} required /></div></div>
				<div class="nh-field"><label class="nh-field__label" for="s-tour">Tour atteint</label><div class="nh-input"><input id="s-tour" type="number" min={sform.min} bind:value={sform.tour} placeholder={sform.exemple} required /></div></div>
			</div>
			<div class="nh-field">
				<label class="nh-field__label" for="s-note">Note</label>
				<div class="nh-input"><input id="s-note" bind:value={sform.note} maxlength="500" placeholder="Quelqu'un a déclaré la guerre à tout le monde" /></div>
				<div class="nh-field__hint">Facultatif. Ce qui s'est passé ce soir-là.</div>
			</div>
			<div class="pied">
				<span style="margin-left:auto"><button type="button" class="nh-btn nh-btn--ghost" onclick={() => (modale = null)}>Annuler</button></span>
				<button class="nh-btn nh-btn--primary" disabled={!peutAjouterSession}>Ajouter</button>
			</div>
		</form>
	</Dialog>
{/if}

{#if ajoutFeuille}
	<Dialog titre="Ajouter une feuille" description="{ajoutFeuille.partie.nom} · {ajoutFeuille.partie.jeu}" onfermer={() => (ajoutFeuille = null)}>
		<form class="form" onsubmit={(e) => { e.preventDefault(); validerAjoutFeuille(); }}>
			<ChoixFeuille templates={data.templates} bind:mode={ajoutFeuille.mode} bind:templateId={ajoutFeuille.templateId} sansFeuille={false} />
			<div class="pied">
				<span style="margin-left:auto"><button type="button" class="nh-btn nh-btn--ghost" onclick={() => (ajoutFeuille = null)}>Annuler</button></span>
				<button class="nh-btn nh-btn--primary" disabled={envoi || (ajoutFeuille.mode === 'template' && !ajoutFeuille.templateId)}>Ajouter</button>
			</div>
		</form>
	</Dialog>
{/if}

<style>
	.c-feuille {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding-top: var(--space-3);
		border-top: 1px solid var(--border-subtle);
		min-width: 0;
	}
	.cf-source {
		font: var(--type-body-sm);
		color: var(--fg-3);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.cf-texte,
	.pf-texte {
		color: var(--fg-1);
		font-weight: 600;
	}
	.cf-lien {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		align-self: flex-start;
		min-height: 44px;
		margin-block: -6px;
		font: var(--type-body-sm);
		font-weight: 600;
	}
	.pf-liens {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.pf-liens .nh-btn {
		min-height: 44px;
	}
	.ajout-feuille {
		align-self: flex-start;
		min-height: 44px;
	}
	.jaquette-ligne {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.jaquette-apercu {
		width: 80px;
		aspect-ratio: 16 / 9;
		object-fit: cover;
		border-radius: var(--radius-sm);
		flex: none;
	}
	.envoi-image {
		position: relative;
		flex: none;
		min-height: 44px;
		cursor: pointer;
	}
	.envoi-image:focus-within {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.envoi-image.occupe {
		opacity: 0.7;
		cursor: progress;
	}
	.cache {
		position: absolute;
		inset: 0;
		opacity: 0;
		width: 1px;
		height: 1px;
	}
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
	.col {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	h1 {
		font: var(--type-h1);
		letter-spacing: var(--tracking-tight);
	}
	.resume {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
		font: var(--type-body-sm);
		color: var(--fg-2);
	}
	.pill-statut {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.vignette {
		flex: none;
		align-self: center;
		width: 96px;
		height: 45px;
		border-radius: var(--radius-sm);
		background-size: cover;
		background-position: center;
		display: grid;
		place-items: center;
		color: rgba(255, 255, 255, 0.85);
		font-size: 22px;
		box-shadow: var(--shadow-1);
	}
	.resume > span {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.boutons {
		display: flex;
		gap: var(--space-2);
	}
	.filtres {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
	}
	.recherche {
		flex: 1;
		min-width: 220px;
		max-width: 340px;
	}
	.vide {
		padding: var(--space-20) 0;
		text-align: center;
		color: var(--fg-3);
	}
	.groupe-jeu {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
	}
	.g-tete {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3) var(--space-4);
	}
	h2 {
		font: var(--type-h3);
		letter-spacing: var(--tracking-tight);
		color: var(--fg-1);
	}
	.meta {
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.g-barre {
		flex: 1;
		min-width: 80px;
		max-width: 200px;
		align-self: center;
	}
	.grille {
		display: grid;
		gap: var(--space-5);
		align-items: stretch;
	}
	.carte {
		cursor: pointer;
		min-width: 0;
		padding: var(--space-5);
		border-radius: var(--radius-lg);
		background: var(--surface-1);
		border: 1px solid var(--border-subtle);
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		transition:
			transform var(--dur-base) var(--ease-out),
			background var(--dur-fast) var(--ease-out);
	}
	.carte:hover {
		transform: translateY(-2px);
		background: var(--surface-2);
	}
	.carte:focus-visible {
		outline: 2px solid var(--apricot-300);
		outline-offset: 2px;
	}
	.c-tete {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-3);
	}
	.c-nom {
		font: var(--type-label);
		font-size: var(--text-md);
		color: var(--fg-1);
		min-width: 0;
	}
	.statut {
		position: relative;
		flex: none;
	}
	.c-avancement {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.tour {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
	}
	.tour-l {
		font: var(--type-label);
		color: var(--fg-3);
	}
	.tour-n {
		font-weight: var(--weight-bold);
		font-size: var(--text-2xl);
		line-height: 1;
		letter-spacing: var(--tracking-tight);
		color: var(--fg-1);
	}
	.tour-n.grand {
		font-size: var(--text-3xl);
	}
	.tour-max {
		font: var(--type-body-sm);
		color: var(--fg-3);
	}
	.tour-max.grand {
		font: var(--type-body);
	}
	.jauge {
		border-radius: var(--radius-pill);
		background: var(--night-700);
		overflow: hidden;
	}
	.jauge > div {
		height: 100%;
		border-radius: var(--radius-pill);
	}
	.sans-limite {
		font: var(--type-body-sm);
		font-size: 13px;
		line-height: 4px;
		height: 4px;
		display: flex;
		align-items: center;
		color: var(--fg-3);
	}
	.victoire {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font: var(--type-label);
		color: var(--fg-1);
	}
	.victoire i {
		font-size: 16px;
		color: var(--apricot-300);
	}
	.prochaine {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font: var(--type-body-sm);
		font-weight: 600;
		color: var(--apricot-300);
		white-space: nowrap;
	}
	.prochaine.grande {
		font: var(--type-body);
		font-weight: 600;
		white-space: normal;
	}
	.deux-champs {
		display: flex;
		gap: var(--space-2);
		align-items: center;
	}
	.deux-champs > .nh-input {
		flex: 1;
		min-width: 0;
	}
	.c-pied {
		margin-top: auto;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}
	.sub {
		font: var(--type-body-sm);
		font-size: 13px;
		color: var(--fg-3);
		white-space: nowrap;
	}
	.panneau {
		grid-column: 1/-1;
		position: relative;
		margin-top: var(--space-1);
		padding: var(--space-6) var(--space-8) var(--space-8);
		border-radius: var(--radius-lg);
		background: var(--surface-1);
		border: 1px solid var(--border-subtle);
		box-shadow: var(--shadow-1);
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
	}
	.caret {
		position: absolute;
		top: -8px;
		width: 14px;
		height: 14px;
		background: var(--surface-1);
		border-left: 1px solid var(--border-subtle);
		border-top: 1px solid var(--border-subtle);
		transform: translateX(-50%) rotate(45deg);
	}
	.p-tete {
		display: flex;
		align-items: center;
		gap: var(--space-3) var(--space-4);
		flex-wrap: wrap;
	}
	.p-nom {
		font: var(--type-h4);
		font-weight: var(--weight-bold);
		letter-spacing: var(--tracking-tight);
		color: var(--fg-1);
	}
	.p-actions {
		margin-left: auto;
		display: flex;
		gap: var(--space-2);
	}
	.p-grille {
		display: grid;
		gap: var(--space-8);
	}
	.p-col {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		min-width: 0;
	}
	.bloc {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.joueurs {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.joueur {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	.j-nom {
		font: var(--type-label);
		color: var(--fg-1);
	}
	.j-tete {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		min-height: 36px;
	}
	.session {
		display: grid;
		grid-template-columns: 96px minmax(0, 1fr) auto;
		gap: var(--space-4);
		align-items: start;
		padding: var(--space-4) 0;
		border-top: 1px solid var(--border-subtle);
	}
	.s-date {
		font: var(--type-label);
		color: var(--fg-2);
		padding-top: 2px;
	}
	.s-texte {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}
	.s-plage {
		font: var(--type-label);
		color: var(--fg-1);
		padding-top: 2px;
	}
	.s-note {
		font: var(--type-body-sm);
		color: var(--fg-2);
		text-wrap: pretty;
	}
	.s-fin {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.form {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.defile {
		max-height: calc(100vh - 220px);
		overflow: auto;
		margin: 0 -4px;
		padding: 0 4px;
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.deux {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: var(--space-3);
	}
	.groupe {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	/* Équipes */
	.eq-point {
		flex: none;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--eq, var(--fg-3));
	}
	.equipes-form {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin-top: var(--space-2);
	}
	.eq-ligne {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.eq-couleur {
		flex: none;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		border: 2px solid rgba(255, 255, 255, 0.85);
		cursor: pointer;
		box-shadow: var(--shadow-1);
	}
	.eq-couleur:focus-visible {
		outline: none;
		box-shadow: var(--ring-focus);
	}
	.repartition {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.rep-ligne {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.rep-nom {
		flex: 0 0 96px;
		font: var(--type-label);
		color: var(--fg-1);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.equipes-carte {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.eq-puce {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 24px;
		padding: 0 8px;
		border-radius: var(--radius-pill);
		background: var(--surface-2);
		border: 1px solid var(--border-subtle);
		font-size: 12px;
		font-weight: 600;
		color: var(--fg-1);
	}
	.eq-puce.gagnante {
		border-color: var(--apricot-300);
	}
	.eq-nb {
		color: var(--fg-3);
		font-weight: 500;
	}
	.equipes-detail {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.eq-bloc {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding-left: var(--space-3);
		border-left: 3px solid var(--eq);
	}
	.eq-tete {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.eq-nom {
		font: var(--type-label);
		color: var(--fg-1);
	}
	.pied {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin-top: var(--space-1);
	}
	@media (max-width: 639px) {
		.panneau {
			padding: var(--space-5);
		}
		.session {
			grid-template-columns: minmax(0, 1fr) auto;
		}
		.s-date {
			grid-column: 1 / -1;
		}
	}
</style>
