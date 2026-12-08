import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rafraichirTantQueVisible } from './rafraichir.ts';

function faux() {
	const ecouteurs = new Set<() => void>();
	return {
		visibilityState: 'visible' as DocumentVisibilityState,
		addEventListener: (_: string, f: () => void) => ecouteurs.add(f),
		removeEventListener: (_: string, f: () => void) => ecouteurs.delete(f),
		changer(etat: DocumentVisibilityState) {
			this.visibilityState = etat;
			for (const f of ecouteurs) f();
		},
		ecouteurs
	};
}

describe('rafraîchissement d’une partie', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('recharge toutes les 12 s tant que l’onglet est visible, et au retour sur l’onglet', async () => {
		const doc = faux();
		const recharger = vi.fn();
		const arreter = rafraichirTantQueVisible(recharger, 12_000, doc as never);
		await vi.advanceTimersByTimeAsync(12_000);
		expect(recharger).toHaveBeenCalledTimes(1);
		doc.changer('hidden');
		await vi.advanceTimersByTimeAsync(36_000);
		expect(recharger).toHaveBeenCalledTimes(1);
		doc.changer('visible');
		await vi.advanceTimersByTimeAsync(0);
		expect(recharger).toHaveBeenCalledTimes(2);
		arreter();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(recharger).toHaveBeenCalledTimes(2);
		expect(doc.ecouteurs.size).toBe(0);
	});

	it('ne lance pas deux rechargements à la fois', async () => {
		const doc = faux();
		let fin!: () => void;
		const recharger = vi.fn(() => new Promise<void>((r) => (fin = r)));
		rafraichirTantQueVisible(recharger, 1000, doc as never);
		await vi.advanceTimersByTimeAsync(3000);
		expect(recharger).toHaveBeenCalledTimes(1);
		fin();
		await vi.advanceTimersByTimeAsync(1000);
		expect(recharger).toHaveBeenCalledTimes(2);
	});
});
