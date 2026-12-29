// The physio note (agreed Q2; review of batch G, S6): what the app took off its own sets for the physio's entries, or
// put back, said on the page (My physio's exercises on Exercise, and Your programme) until it is put away, with Undo
// while it can still put things back. Kept on this phone for the session only: it says what just happened.
import { emit } from './events.ts';

export interface PxNote {
  text: string;
  /** Puts the workouts back as they were before; says why not if they changed since. Null: nothing to undo. */
  undo: (() => string | undefined) | null;
}
let note: PxNote | null = null;
/** The note on show, if any. */
export const pxNote = (): PxNote | null => note;
/** Shows a note (a newer one takes the place of one on show). */
export function showPxNote(n: PxNote): void {
  note = n;
  emit();
}
/** Puts the note away. */
export function putAwayPxNote(): void {
  note = null;
  emit();
}
