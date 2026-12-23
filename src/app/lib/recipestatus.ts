// Whether a recipe import is live (GET /api/recipes/status, P2): the Nutrition tab's Recipes (the book icon) and the
// Recipes switches in Settings › Nutrition show only then, so production shows nothing of recipes until its own import
// has run. Asked once a session. With no connection, the server's last answer on this phone counts (none: not live).
// It also says whether the live recipes carry their "Also leave out" tags (23 Dec): the ticks are offered from then.
import { emit } from './events.ts';
import { lsGet, lsPut, RECIPE_LIVE } from './storage.ts';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

let live: boolean | null = null,
  tags = false,
  asking: Promise<void> | null = null;
/** Whether an import is live: true, false, or null before the first answer. */
export const recipeStatus = (): boolean | null => live;
/** Whether the live import's recipes carry their "Also leave out" tags. */
export const tagsLive = (): boolean => live === true && tags;
/** Asks once (again with `force`). With no connection, the last answer this phone had; with none, not live. */
export function loadRecipeStatus(force = false): Promise<void> {
  if (!force && (live !== null || asking)) return asking ?? Promise.resolve();
  asking = (async () => {
    let next = false,
      nextTags = false;
    try {
      const r = await fetch('/api/recipes/status', {
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'manual',
        headers: { Accept: 'application/json' },
      });
      const j = r.ok ? ((await r.json()) as unknown) : null;
      next = isObj(j) && j.live === true;
      nextTags = next && isObj(j) && j.tags === true;
      // '2': live, with tags.
      lsPut(RECIPE_LIVE, nextTags ? '2' : next ? '1' : '0');
    } catch {
      const was = lsGet(RECIPE_LIVE);
      next = was === '1' || was === '2';
      nextTags = was === '2';
    }
    if (next !== live || nextTags !== tags) {
      live = next;
      tags = nextTags;
      emit();
    }
  })().finally(() => {
    asking = null;
  });
  return asking;
}
