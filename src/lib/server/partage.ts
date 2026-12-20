// Liens de partage des clips : une adresse signée, valable 7 jours, pour montrer un clip à
// quelqu'un sans compte ou l'afficher en aperçu dans Discord. Rien n'est gardé en base :
// le jeton porte le numéro du clip et sa date d'expiration, signés avec la clé du hub.
// Couper les liens d'un clip (clips.partages_coupes_le) invalide tous ceux créés avant.
import crypto from 'node:crypto';
import { config } from './config.ts';
import type { Clip } from './db/schema.ts';

export const DUREE_PARTAGE = 7 * 24 * 3600 * 1000;

function cle() {
	const base = config.cleChiffrement ?? config.betterAuthSecret;
	if (!base && process.env.NODE_ENV === 'production') throw new Error('Renseigne HUB_ENCRYPTION_KEY pour les liens de partage.');
	return crypto.createHmac('sha256', base ?? 'cle-de-developpement-nohriancons').update('nohriancons/partage-clips').digest();
}

const signer = (id: number, expire: number) => crypto.createHmac('sha256', cle()).update(`clip:${id}:${expire}`).digest('base64url').slice(0, 27);

/** Jeton « <id>.<expiration en secondes>.<signature> ». */
export function creerJeton(id: number, maintenant = Date.now()) {
	const expire = Math.floor((maintenant + DUREE_PARTAGE) / 1000);
	return { jeton: `${id}.${expire}.${signer(id, expire)}`, expire: expire * 1000 };
}

/** Numéro du clip et expiration d'un jeton valide, sinon null. */
export function lireJeton(jeton: string, maintenant = Date.now()) {
	const m = /^(\d{1,10})\.(\d{9,11})\.([\w-]{27})$/.exec(jeton);
	if (!m) return null;
	const id = Number(m[1]);
	const expire = Number(m[2]);
	const attendu = Buffer.from(signer(id, expire));
	const recu = Buffer.from(m[3]);
	if (attendu.length !== recu.length || !crypto.timingSafeEqual(attendu, recu)) return null;
	if (expire * 1000 <= maintenant) return null;
	return { id, expire: expire * 1000, creeLe: expire * 1000 - DUREE_PARTAGE };
}

/** Le jeton vaut-il encore pour ce clip (prêt, liens pas coupés depuis) ? */
/** Date à noter pour couper les liens : la seconde suivante, car les jetons comptent en secondes. */
export const dateCoupure = (maintenant = Date.now()) => Math.ceil(maintenant / 1000) * 1000;

export const jetonValablePour = (j: { creeLe: number }, c: Pick<Clip, 'etat' | 'partagesCoupesLe'>) =>
	c.etat === 'pret' && !(c.partagesCoupesLe && j.creeLe < c.partagesCoupesLe);

export const urlPartage = (jeton: string, quoi: '' | 'media' | 'vignette' = '') => `${config.origine}/partage/c/${jeton}${quoi ? `/${quoi}` : ''}`;
