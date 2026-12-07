// Where to put the names at the ends of chart lines so they never sit on top of each other.

/** Moves label positions (y, in chart units) apart so neighbours are at least `gap` apart, keeping their order and
 *  keeping each crowded group centred where it was, then shifts them all to stay between `min` and `max`. Returns
 *  positions in the same order as given. */
export function placeLabels(ys: readonly number[], gap: number, min = -Infinity, max = Infinity): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y || a.i - b.i);
  // Groups of labels that are too close, each laid out evenly around its own centre; merge groups until none touch.
  const groups = order.map((o) => ({ items: [o], centre: o.y }));
  const top = (g: (typeof groups)[number]): number => g.centre - ((g.items.length - 1) * gap) / 2;
  for (let merged = true; merged; ) {
    merged = false;
    for (let k = 0; k + 1 < groups.length; k++) {
      const a = groups[k],
        b = groups[k + 1];
      if (!a || !b) continue;
      if (top(b) - (top(a) + (a.items.length - 1) * gap) < gap) {
        const items = [...a.items, ...b.items];
        groups.splice(k, 2, { items, centre: items.reduce((s, x) => s + x.y, 0) / items.length });
        merged = true;
        break;
      }
    }
  }
  const out: number[] = new Array(ys.length);
  for (const g of groups)
    g.items.forEach((o, j) => {
      out[o.i] = top(g) + j * gap;
    });
  if (!out.length) return out;
  const lo = Math.min(...out),
    hi = Math.max(...out);
  let shift = 0;
  if (hi > max) shift = max - hi;
  if (lo + shift < min) shift = min - lo;
  return out.map((y) => y + shift);
}
