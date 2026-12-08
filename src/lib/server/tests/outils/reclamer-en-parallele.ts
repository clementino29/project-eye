// Utilisé par titres.test.ts : un processus Node indépendant, avec sa propre connexion SQLite,
// qui réclame un titre à l'instant convenu. Arguments : fichier, partie, critère, membre, départ (ms).
import { ouvrirBase, schema } from '../../db/index.ts';
import { reclamerTitre } from '../../feuilles.ts';
import { eq } from 'drizzle-orm';

const [fichier, partieId, critereId, membreId, depart] = process.argv.slice(2);
const base = ouvrirBase(fichier);
const moi = base.select().from(schema.membres).where(eq(schema.membres.id, Number(membreId))).get()!;
while (Date.now() < Number(depart)) {
	// Attente active : tous les processus partent au même moment.
}
const retard = Date.now() - Number(depart);
const r = reclamerTitre(moi, Number(partieId), Number(critereId), base);
process.stdout.write(JSON.stringify({ membreId: moi.id, retard, ...r }));
