import { error, fail, redirect } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { config } from '#lib/server/config.ts';
import { db, schema } from '#lib/server/db/index.ts';
import { exigerMembre } from '#lib/server/garde.ts';
import { clipParId, COMMENTAIRE_MAX, lireChamps, lireClips, lireCommentaires, peutGererClip, supprimerClip, tailleSurDisque } from '#lib/server/clips.ts';
import { progression } from '#lib/server/clips-traitement.ts';
import { DISCORD_FICHIER_MAX, envoyerClipDiscord, ErreurDiscord } from '#lib/server/clips-discord.ts';
import { creerJeton, dateCoupure, urlPartage } from '#lib/server/partage.ts';

// Un clip ou une capture : lecture, « top », commentaires, partage, envoi sur Discord ;
// pour son auteur ou un admin, modifier, couper les liens de partage et supprimer.
export const load = ({ params, locals }) => {
	const moi = exigerMembre(locals);
	const tous = lireClips(moi.id);
	const i = tous.findIndex((c) => c.id === Number(params.id));
	if (i < 0) error(404, 'Clip introuvable');
	const clip = tous[i];
	const brut = clipParId(clip.id)!;
	const envoyePar = brut.discordParId ? db().select({ nom: schema.membres.nom }).from(schema.membres).where(eq(schema.membres.id, brut.discordParId)).get() : null;
	return {
		clip: { ...clip, progression: progression(clip.id) },
		commentaires: lireCommentaires(clip.id).map((c) => ({ ...c, peutSupprimer: c.auteurId === moi.id || moi.role === 'admin' })),
		peutGerer: peutGererClip(brut, moi),
		discord: {
			configure: !!config.discord.webhookClips,
			// Le fichier part tel quel s'il tient dans la limite de Discord, sinon un lien.
			fichier: !!brut.fichier && tailleSurDisque(brut.fichier) <= DISCORD_FICHIER_MAX,
			envoyeLe: brut.discordLe,
			envoyePar: envoyePar?.nom ?? null
		},
		// Navigation dans la galerie : plus récent / plus ancien.
		precedent: tous[i - 1]?.id ?? null,
		suivant: tous[i + 1]?.id ?? null,
		jeux: [...new Set(tous.map((c) => c.jeu).filter((j): j is string => !!j))].sort((a, b) => a.localeCompare(b, 'fr'))
	};
};

function clipDe(params: { id: string }) {
	const c = clipParId(Number(params.id));
	if (!c) error(404, 'Clip introuvable');
	return c;
}

function gerable(params: { id: string }, locals: App.Locals) {
	const moi = exigerMembre(locals);
	const c = clipDe(params);
	if (!peutGererClip(c, moi)) error(403, 'Seuls son auteur et les admins peuvent le modifier');
	return c;
}

export const actions = {
	modifier: async ({ params, request, locals }) => {
		const c = gerable(params, locals);
		const f = await request.formData();
		const champs = lireChamps(f.get('titre') as string | null, f.get('jeu') as string | null);
		if ('erreur' in champs) return fail(400, { erreur: champs.erreur });
		db().update(schema.clips).set({ titre: champs.titre, jeu: champs.jeu }).where(eq(schema.clips.id, c.id)).run();
		return { ok: 'Enregistré' };
	},

	supprimer: async ({ params, locals }) => {
		const c = gerable(params, locals);
		supprimerClip(c);
		redirect(303, '/clips');
	},

	/** « Top » : un par membre, un second clic le retire. */
	top: async ({ params, locals }) => {
		const moi = exigerMembre(locals);
		const c = clipDe(params);
		const t = schema.topsClip;
		const cible = and(eq(t.clipId, c.id), eq(t.membreId, moi.id));
		const deja = db().select().from(t).where(cible).get();
		if (deja) db().delete(t).where(cible).run();
		else db().insert(t).values({ clipId: c.id, membreId: moi.id, creeLe: Date.now() }).onConflictDoNothing().run();
		return { ok: null, top: !deja };
	},

	commenter: async ({ params, request, locals }) => {
		const moi = exigerMembre(locals);
		const c = clipDe(params);
		const texte = String((await request.formData()).get('texte') ?? '')
			.replace(/\r\n?/g, '\n')
			.replace(/\n{3,}/g, '\n\n')
			.trim();
		if (!texte) return fail(400, { erreur: 'Écris quelque chose.' });
		if (texte.length > COMMENTAIRE_MAX) return fail(400, { erreur: `Commentaire trop long (${COMMENTAIRE_MAX} caractères au plus).` });
		db().insert(schema.commentairesClip).values({ clipId: c.id, auteurId: moi.id, texte, creeLe: Date.now() }).run();
		return { ok: null };
	},

	/** Son propre commentaire, ou n'importe lequel pour un admin. */
	supprimerCommentaire: async ({ params, request, locals }) => {
		const moi = exigerMembre(locals);
		const c = clipDe(params);
		const id = Number((await request.formData()).get('id'));
		const com = db().select().from(schema.commentairesClip).where(and(eq(schema.commentairesClip.id, id), eq(schema.commentairesClip.clipId, c.id))).get();
		if (!com) return fail(404, { erreur: 'Commentaire introuvable.' });
		if (com.auteurId !== moi.id && moi.role !== 'admin') error(403, 'Seuls son auteur et les admins peuvent le supprimer');
		db().delete(schema.commentairesClip).where(eq(schema.commentairesClip.id, com.id)).run();
		return { ok: 'Commentaire supprimé' };
	},

	/** Lien de partage de 7 jours, pour quelqu'un sans compte. Tout membre peut en créer. */
	partager: async ({ params, locals }) => {
		exigerMembre(locals);
		const c = clipDe(params);
		if (c.etat !== 'pret') return fail(400, { erreur: 'Le clip n’est pas encore prêt.' });
		const { jeton, expire } = creerJeton(c.id);
		return { ok: null, lien: urlPartage(jeton), expire };
	},

	/** Coupe tous les liens de partage déjà donnés (auteur et admins). */
	couperLiens: async ({ params, locals }) => {
		const c = gerable(params, locals);
		db().update(schema.clips).set({ partagesCoupesLe: dateCoupure() }).where(eq(schema.clips.id, c.id)).run();
		return { ok: 'Les liens de partage déjà donnés ne marchent plus' };
	},

	/** Poste le clip dans le salon Discord des clips. */
	discord: async ({ params, locals }) => {
		const moi = exigerMembre(locals);
		const c = clipDe(params);
		try {
			const mode = await envoyerClipDiscord(c, moi);
			return { ok: mode === 'fichier' ? 'Envoyé sur Discord' : 'Envoyé sur Discord (lien de partage : le fichier dépasse 10 Mo)' };
		} catch (e) {
			if (e instanceof ErreurDiscord) return fail(502, { erreur: e.message });
			throw e;
		}
	}
};
