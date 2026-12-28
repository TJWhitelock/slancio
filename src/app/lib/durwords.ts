// A tick habit's size in words (owner, 18 Dec; kept as its own number from 28 Dec): "10 min", "1 h 30 min".
/** Minutes in words, as a tick habit's size: "10 min", "1 h 30 min" ('' for none). */
export const durWords = (mins: number): string => {
  if (!(mins > 0)) return '';
  const h = Math.floor(mins / 60),
    m = mins % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
};
