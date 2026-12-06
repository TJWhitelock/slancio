// Combining this phone's unsaved changes with a newer copy saved from another device.
// A month of logs is merged day by day: days changed on this phone keep this phone's version,
// every other day takes the other device's version. Settings and the body log are kept whole
// from this phone, and the person is told.

/** '*' means the whole document changed here (an undo of a whole document, a restore, or an older change with no detail). */
export const WHOLE = '*';

export interface Merged {
  data: unknown;
  how: 'days' | 'mine';
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function mergeDoc(name: string, mine: unknown, theirs: unknown, dirty: readonly string[] | undefined): Merged {
  if (name.startsWith('m-') && isObj(mine) && isObj(theirs) && dirty?.length && !dirty.includes(WHOLE)) {
    const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const d of Object.keys(theirs)) out[d] = theirs[d];
    for (const d of dirty) {
      if (Object.hasOwn(mine, d)) out[d] = mine[d];
      else delete out[d];
    }
    return { data: { ...out }, how: 'days' };
  }
  return { data: mine, how: 'mine' };
}
