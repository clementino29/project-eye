import type { Membre } from '#lib/server/db/schema.ts';

declare global {
	namespace App {
		interface Locals {
			membre: Membre | null;
			/** Présent quand la requête vient d'un jeton d'envoi de clips (POST /clips/envoi). */
			jetonClips?: { discord: boolean };
		}
		interface Error {
			message: string;
		}
	}
}

export {};
