// The day ring (four parts: Plan, Train, Eat, Move) and the small single ring used for each day of a week.
import type { ReactNode } from 'react';
import type { Count, DayCounts } from '../lib/plan.ts';
import { activeParts, ringParts, tracking } from '../lib/plan.ts';

export const PARTS = [
  { k: 'plan', l: 'Plan', unit: 'done' },
  { k: 'train', l: 'Train', unit: 'workout' },
  { k: 'eat', l: 'Eat', unit: 'meals' },
  { k: 'move', l: 'Move', unit: 'habits' },
] as const;

/** "3 of 5 done", or "Nothing today" when a part has nothing in it. In MyFitnessPal mode Eat is one item: the
 *  day's totals. */
export const partText = (x: Count, unit: string): string =>
  !x.total
    ? 'Nothing today'
    : unit === 'meals' && tracking().food === 'mfp'
      ? x.done
        ? 'Totals entered'
        : 'Totals not entered'
      : `${x.done} of ${x.total}${unit === 'done' ? ' done' : ` ${unit}`}`;

/** The parts switched on, in ring order. */
const shown = () => {
  const on = activeParts();
  return PARTS.filter((x) => on.includes(x.k));
};

/** What the ring shows, in words, for screen readers. */
export function ringLabel(c: DayCounts, when: string): string {
  const p = ringParts(c);
  return `${c.done} of ${c.total} done ${when}: ${shown()
    .map((x) => `${x.l} ${partText(p[x.k], x.unit)}`)
    .join(', ')}`;
}

const R = 40,
  C = 2 * Math.PI * R,
  // The gap must be wider than the stroke (9), because the round ends of each arc reach 4.5 past it.
  GAP = 14;

/** One arc per part that is switched on, each filling as its part is done. `big` adds the count in the middle. */
export function DayRing({ c, when = 'today', big = false }: { c: DayCounts; when?: string; big?: boolean }): ReactNode {
  const p = ringParts(c),
    parts = shown(),
    n = parts.length,
    // A single part is one full circle, with no gap.
    SEG = n === 1 ? C : C / n - GAP;
  return (
    <div className={`dayring${big ? ' big' : ''}`} role="img" aria-label={ringLabel(c, when)}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        {parts.map((x, i) => {
          const part = p[x.k],
            f = part.total ? part.done / part.total : 0,
            rot = -90 + (i * 360) / n + (n === 1 ? 0 : ((GAP / 2) * 360) / C);
          return (
            <g
              key={x.k}
              transform={`rotate(${rot.toFixed(2)} 50 50)`}
              className={`seg s-${x.k}${part.total ? '' : ' none'}`}
            >
              <circle className="trk" cx="50" cy="50" r={R} strokeDasharray={`${SEG.toFixed(2)} ${C.toFixed(2)}`} />
              {f > 0 ? (
                <circle
                  className="val"
                  cx="50"
                  cy="50"
                  r={R}
                  strokeDasharray={`${(SEG * f).toFixed(2)} ${C.toFixed(2)}`}
                />
              ) : null}
            </g>
          );
        })}
      </svg>
      {big ? (
        <span className="mid" aria-hidden="true">
          <b className="num">{c.done}</b>
          <span className="num">/{c.total}</span>
          <small>{when}</small>
        </span>
      ) : null}
    </div>
  );
}

/** The key beside the big ring: each part's colour, name and count. */
export function RingKey({ c }: { c: DayCounts }): ReactNode {
  const p = ringParts(c);
  return (
    <ul className="ringkey" aria-hidden="true">
      {shown().map((x) => (
        <li key={x.k} className={`s-${x.k}`}>
          <span className="sw" />
          <b>{x.l}</b>
          <small>{partText(p[x.k], x.unit)}</small>
        </li>
      ))}
    </ul>
  );
}

/** One small ring: how much of a day is done, from 0 to 1. A day still to come has a dotted outline. */
export function MiniRing({ f, future = false }: { f: number; future?: boolean }): ReactNode {
  const r = 10,
    c = 2 * Math.PI * r;
  return (
    <svg className={`miniring${future ? ' future' : ''}`} viewBox="0 0 26 26" aria-hidden="true">
      <circle className="trk" cx="13" cy="13" r={r} />
      {/* Always drawn, so it can sweep in and out; hidden at nothing done, where a round line end would show a dot. */}
      <circle
        className="val"
        cx="13"
        cy="13"
        r={r}
        strokeDasharray={`${(c * f).toFixed(2)} ${c.toFixed(2)}`}
        strokeOpacity={f > 0 ? 1 : 0}
        transform="rotate(-90 13 13)"
      />
    </svg>
  );
}
