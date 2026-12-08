// Jaquettes des parties : lien http(s) vers une image, ou image envoyée sur le hub
// (rangée avec les images des projets, servie à tous par /jeux/parties/jaquettes/<nom>).
import { urlImage } from './formulaires.ts';
import { supprimerStocke } from './stockage.ts';

export const PREFIXE_JAQUETTE = '/jeux/parties/jaquettes/';
const LOCALE = /^\/jeux\/parties\/jaquettes\/([0-9a-f-]{36}\.(png|jpg|webp|gif))$/;

/** Nom du fichier d'une jaquette envoyée sur le hub (undefined pour un lien externe). */
export const nomJaquette = (v: string | null | undefined) => (v ? LOCALE.exec(v)?.[1] : undefined);

/** Valeur acceptée pour une jaquette : lien http(s) ou image du hub ; sinon rien. */
export const lireJaquette = (v: string) => (nomJaquette(v) ? v : urlImage(v));

/** Efface le fichier d'une jaquette envoyée sur le hub (rien pour un lien externe). */
export function supprimerJaquette(v: string | null | undefined) {
	const nom = nomJaquette(v);
	if (nom) supprimerStocke(nom, 'images');
}
