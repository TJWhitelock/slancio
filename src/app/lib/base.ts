// The plan as last saved to the account (the "base"): what this phone's unsaved plan changes were made on top of. When
// another device saved first, the two plans are combined field by field against it (shared/model/planmerge.ts): a part
// changed on one side only takes that side. Kept in storage beside the plan, with the server version it is (`t`), and
// used only while that is still the version this phone's changes are based on. Set on a clean load, after combining,
// and after a save from what was sent; gone on a reset and with the rest of this phone's copy. With no room for it,
// there is none, and a clash keeps this phone's plan as before.
import { BASE, lsDel, lsGet, lsPut } from './storage.ts';

/** Keeps the plan the account has at version `t`, given as its JSON text (copied now, so later edits never reach it). */
export function keepBaseJson(t: number, json: string): void {
  if (!lsPut(BASE, `{"t":${t},"data":${json}}`)) lsDel(BASE);
}
/** Keeps the plan the account has at version `t`. */
export const keepBase = (t: number, data: unknown): void => keepBaseJson(t, JSON.stringify(data));
/** The plan the account had at version `t`, if that is the one kept; otherwise undefined. */
export function baseAt(t: number | undefined): unknown {
  if (t === undefined) return undefined;
  try {
    const o = JSON.parse(lsGet(BASE) ?? 'null') as { t?: unknown; data?: unknown } | null;
    return o && typeof o === 'object' && o.t === t ? o.data : undefined;
  } catch {
    return undefined;
  }
}
/** Forgets it (a reset, or the plan gone from the account). */
export const dropBase = (): void => lsDel(BASE);
