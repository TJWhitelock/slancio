// Body measurements (batch F, 28 Dec): the five places, numbered as on the measurement sheet's drawing, each with one
// plain line on how to measure. The waist line is the NHS method; no ratios or verdicts anywhere.
import { num } from '../../shared/model/dates.ts';
import { MEAS_KEYS, type Meas, type MeasKey, type Units } from '../../shared/model/types.ts';
import { lenAxis, lenToCm } from './units.ts';

export interface MeasPlace {
  k: MeasKey;
  /** Its name on the sheet, and in the Progress table. */
  name: string;
  /** The Body log table's short heading. */
  short: string;
  /** One line on where the tape goes. */
  how: string;
}
export const MEAS_PLACES: readonly MeasPlace[] = [
  {
    k: 'waist',
    name: 'Waist',
    short: 'Waist',
    how: 'Midway between your lowest rib and the top of your hip bone, after breathing out.',
  },
  { k: 'hips', name: 'Hips', short: 'Hips', how: 'Around the widest part of your bottom, feet together.' },
  {
    k: 'chest',
    name: 'Chest',
    short: 'Chest',
    how: 'Around the fullest part, tape under your arms and level, after breathing out.',
  },
  {
    k: 'arm',
    name: 'Upper arm',
    short: 'Arm',
    how: 'Halfway between shoulder and elbow, arm relaxed. Same arm each time.',
  },
  {
    k: 'thigh',
    name: 'Thigh',
    short: 'Thigh',
    how: 'Around the widest part, just below your bottom, standing. Same leg each time.',
  },
];
/** Each measurement's name in a sentence ("waist down 1 cm, upper arm up 0.5 cm"). */
export const MEAS_WORD = Object.fromEntries(MEAS_PLACES.map((p) => [p.k, p.name.toLowerCase()])) as Record<
  MeasKey,
  string
>;
/** "1 waist, 2 hips, 3 chest, 4 upper arm and 5 thigh": the drawing's numbers, read out. */
export const MEAS_POINTS = `${MEAS_KEYS.slice(0, -1)
  .map((k, i) => `${i + 1} ${MEAS_WORD[k]}`)
  .join(', ')} and ${MEAS_KEYS.length} ${MEAS_WORD.thigh}`;

/** The sheet's boxes as text, one per place. */
export type MeasBoxes = Record<MeasKey, string>;
/** The boxes to start from: the day's measurements in the person's units (rounded to 0.1), else blank. */
export const boxesFrom = (was: Meas | undefined, u: Units['m']): MeasBoxes =>
  Object.fromEntries(
    MEAS_KEYS.map((k) => {
      const v = was?.[k];
      return [k, v != null ? String(lenAxis(u).of(v)) : ''];
    }),
  ) as MeasBoxes;
/** The boxes as cm to save (batch F review): a box left as it started keeps the stored cm, so a save in inches never
 *  moves a measurement by rounding; an emptied box is not measured; anything else typed is worked out from the units,
 *  a minus, 0 or junk kept as it is (junk as not-a-number) for the check to refuse rather than dropping it. */
export function boxesToCm(
  text: MeasBoxes,
  start: MeasBoxes,
  was: Meas | undefined,
  u: Units['m'],
): Record<MeasKey, number | null> {
  return Object.fromEntries(
    MEAS_KEYS.map((k) => {
      const t = text[k].trim(),
        kept = was?.[k];
      if (!t) return [k, null];
      if (t === start[k].trim() && kept != null) return [k, kept];
      const n = num(t);
      return [k, n == null ? Number.NaN : lenToCm(u, n)];
    }),
  ) as Record<MeasKey, number | null>;
}
