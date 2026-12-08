// Where blocks sit on the set-up check's week grid: a bar from 6am to midnight for each day.
const FROM = 6 * 60,
  TO = 24 * 60;
const mins = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const along = (t: number): number => Math.min(100, Math.max(0, ((t - FROM) / (TO - FROM)) * 100));
/** Where a time sits along the 6am–midnight bar, as a percentage, or null if it is not readable. A time before 6am is
 *  drawn at the left-hand end (an early wake-up), or at the right-hand end when `late` (a bedtime after midnight). */
export const pos = (hhmm: string, late = false): number | null => {
  const t = mins(hhmm);
  if (Number.isNaN(t)) return null;
  return t < FROM ? (late ? 100 : 0) : along(t);
};
/** A block's left edge and width along the bar, or null when it falls wholly before 6am or a time is not readable. A block ending before it
 *  starts runs past midnight, so it is drawn to the end of the bar. */
export const span = (s: string, e: string): { left: number; width: number } | null => {
  if (Number.isNaN(mins(s)) || Number.isNaN(mins(e)) || (mins(e) <= FROM && mins(s) < FROM)) return null;
  const left = along(Math.max(FROM, mins(s))),
    right = mins(e) < mins(s) || mins(e) <= FROM ? 100 : along(mins(e)),
    width = Math.max(1.5, right - left);
  return { left: Math.min(left, 100 - width), width };
};
