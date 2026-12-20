import { redirect } from '@sveltejs/kit';

// Le menu Agenda n'a pour l'instant que la page Vacances (l'agenda commun viendra ensuite).
export const load = () => redirect(307, '/agenda/vacances');
