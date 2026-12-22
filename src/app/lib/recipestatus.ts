// Whether a recipe import is live (GET /api/recipes/status, P2): the Nutrition tab's Recipes (the book icon) and the
// Recipes switches in Settings › Nutrition show only then, so production shows nothing of recipes until its own import has run. Asked once a
// session (no answer reads as not live).
import { emit } from './events.ts';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

let live: boolean | null = null,
  asking: Promise<void> | null = null;
/** Whether an import is live: true, false, or null before the first answer. */
export const recipeStatus = (): boolean | null => live;
/** Asks once (again with `force`); no answer reads as not live, so the search row stays away offline. */
export function loadRecipeStatus(force = false): Promise<void> {
  if (!force && (live !== null || asking)) return asking ?? Promise.resolve();
  asking = (async () => {
    let next = false;
    try {
      const r = await fetch('/api/recipes/status', {
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'manual',
        headers: { Accept: 'application/json' },
      });
      const j = r.ok ? ((await r.json()) as unknown) : null;
      next = isObj(j) && j.live === true;
    } catch {
      next = false;
    }
    if (next !== live) {
      live = next;
      emit();
    }
  })().finally(() => {
    asking = null;
  });
  return asking;
}
