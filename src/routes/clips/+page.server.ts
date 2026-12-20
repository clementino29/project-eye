import { config } from '#lib/server/config.ts';
import { exigerMembre } from '#lib/server/garde.ts';
import { lireClips, peutDeposerClips, quota } from '#lib/server/clips.ts';
import { progression } from '#lib/server/clips-traitement.ts';

// Clips & captures : la galerie. Tous les membres connectés la voient (pas les visiteurs) ;
// les admins et le groupe hub.clips y déposent.
export const load = ({ locals }) => {
	const moi = exigerMembre(locals);
	const clips = lireClips(moi.id).map((c) => ({ ...c, progression: progression(c.id) }));
	const jeux = [...new Set(clips.map((c) => c.jeu).filter((j): j is string => !!j))].sort((a, b) => a.localeCompare(b, 'fr'));
	const depot = peutDeposerClips(moi);
	// Auteurs, pour filtrer par membre.
	const auteurs = [...new Map(clips.filter((c) => c.auteur).map((c) => [c.auteur!.id, c.auteur!])).values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
	return {
		clips,
		jeux,
		auteurs,
		peutDeposer: depot,
		annonceDiscord: !!config.discord.webhookClips,
		// La place prise ne regarde que ceux qui déposent.
		place: depot ? { ...quota(), tailleMax: config.clips.tailleMax } : null
	};
};
