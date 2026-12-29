// Body measurements (batch F, 28 Dec): the five places, numbered as on the measurement sheet's drawing, each with one
// plain line on how to measure. The waist line is the NHS method; no ratios or verdicts anywhere.
import { MEAS_KEYS, type MeasKey } from '../../shared/model/types.ts';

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
  { k: 'chest', name: 'Chest', short: 'Chest', how: 'Around the fullest part, under your armpits, tape level.' },
  {
    k: 'arm',
    name: 'Upper arm',
    short: 'Arm',
    how: 'Halfway between shoulder and elbow, arm relaxed. Same arm each time.',
  },
  { k: 'thigh', name: 'Thigh', short: 'Thigh', how: 'Around the widest part, standing. Same leg each time.' },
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
