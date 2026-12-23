// "Also leave out" (backlog batch 2, 23 Dec): foods a person ticks to leave out of the recipes on top of their diet
// and allergies: pork, beef, alcohol in cooking, onion and garlic. A plain choice of theirs: no faith or health
// shortcut ticks them. The recipes carry them as `tags` on the search row and the page, worked out in the kitchen's
// export from each ingredient; until an import has them the ticks aren't offered. A recipe with no tags is left out
// while any tick is on (fail closed), as the kitchen can't vouch for it.
//
// Stored as settings.foodLeaveOut (settings.leaveOut is yoga's), only when something is ticked. Not dated: it only changes which recipes are listed,
// from now on. An older app keeps it when it saves (carry.ts, format 35).

export const LEAVE_OUT = ['pork', 'beef', 'alcohol', 'allium'] as const;
export type LeaveOut = (typeof LEAVE_OUT)[number];
export const LEAVE_OUT_NAME: Record<LeaveOut, string> = {
  pork: 'Pork',
  beef: 'Beef',
  alcohol: 'Alcohol in cooking',
  allium: 'Onion and garlic',
};
/** The same, as the recipes list's diet line says it ("no onion or garlic"). */
export const LEAVE_OUT_LINE: Record<LeaveOut, string> = {
  pork: 'no pork',
  beef: 'no beef',
  alcohol: 'no alcohol in cooking',
  allium: 'no onion or garlic',
};

/** The ticks from anywhere, each once, in the list's order; null when none (so nothing is stored). */
export function cleanLeaveOut(v: unknown): LeaveOut[] | null {
  if (!Array.isArray(v)) return null;
  const out = LEAVE_OUT.filter((k) => v.includes(k));
  return out.length ? out : null;
}

/** Whether a recipe with these tags may be listed with these ticks: always with none; with any, only when its tags
 *  are a list naming none of them (a recipe with no tags is left out). */
export function leaveOutAllows(tags: unknown, ticks: readonly LeaveOut[]): boolean {
  if (!ticks.length) return true;
  return Array.isArray(tags) && !tags.some((t) => (ticks as readonly unknown[]).includes(t));
}
