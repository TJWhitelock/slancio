// A tick habit's size in words (owner, 18 Dec: Read and Meditate say how long under their name, picked on the wheels).
/** Minutes in words, as a tick habit's size: "10 min", "1 h 30 min" ('' for none). */
export const durWords = (mins: number): string => {
  if (!(mins > 0)) return '';
  const h = Math.floor(mins / 60),
    m = mins % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
};
/** A tick habit's size back as minutes, when its line is one ("10 min", "1 h 30 min"); 0 otherwise. */
export function durOf(words: string): number {
  const x = /^(?:(\d{1,2}) h)?(?: ?(\d{1,3}) min)?$/.exec(words.trim());
  if (!x || (!x[1] && !x[2])) return 0;
  return Number(x[1] ?? 0) * 60 + Number(x[2] ?? 0);
}
