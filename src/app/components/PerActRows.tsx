// Sessions a week for each activity (batch G, Tom's review item 7; the approved mockup's frame (b)): one row per run,
// ride, swim or row picked, its name, an optional line under it (set-up's usual length, which opens its lengths), and
// minus and plus. Each stays at 1 or more; the plus stops once all of them fill the room the days have. In set-up an
// activity can be Not set (L3, F2): the minus is off and the plus gives 1. Used by set-up's Cardio page and the Cardio
// plan's "Cardio sessions a week".
import { type ReactNode, useId } from 'react';
import type { Per, Sport } from '../../shared/model/cardio.ts';
import { perTotal, SPORT_ORDER } from '../../shared/model/cardio.ts';
import { Minus, Plus } from './icons.tsx';

const NAME: Record<Sport, string> = { run: 'Run', cycle: 'Cycle', swim: 'Swim', row: 'Row' };

export function PerActRows(p: {
  labelledBy: string;
  per: Per;
  /** The activities, in order, when some have no count yet (set-up); left out, those in `per`. */
  acts?: readonly Sport[];
  /** The most sessions in all the days can take. */
  room: number;
  /** The most one activity can have (set-up: the room less what the others have or need); left out, the room. */
  most?: (a: Sport) => number;
  /** The line under an activity's name, and what a tap on it opens (none: no line). */
  usual?: (a: Sport) => string;
  onUsual?: (a: Sport) => void;
  onChange: (a: Sport, n: number) => void;
}): ReactNode {
  const uid = useId(),
    all = perTotal(p.per),
    acts = SPORT_ORDER.filter((a) => (p.acts ? p.acts.includes(a) : p.per[a] != null));
  return (
    <div className="list group peracts" role="group" aria-labelledby={p.labelledBy}>
      {acts.map((a) => {
        const n = p.per[a] ?? null,
          lab = `${uid}-${a}`;
        return (
          <div key={a} className="row peract">
            <span className="lbl">
              <span className="what" id={lab}>
                {NAME[a]}
              </span>
              {p.usual ? (
                <button
                  type="button"
                  className="usualbtn"
                  aria-haspopup="dialog"
                  aria-label={`${NAME[a]}, ${p.usual(a)}`}
                  onClick={() => p.onUsual?.(a)}
                >
                  {p.usual(a)} ›
                </button>
              ) : null}
            </span>
            <div className="stepbtns" role="group" aria-labelledby={lab}>
              <button
                type="button"
                className="iconbtn"
                aria-label={`Fewer ${NAME[a].toLowerCase()} sessions`}
                disabled={n == null || n <= 1}
                onClick={() => n != null && p.onChange(a, n - 1)}
              >
                <Minus />
              </button>
              <output className={`num${n == null ? ' unset' : ''}`} aria-live="polite">
                {n ?? 'Not set'}
              </output>
              <button
                type="button"
                className="iconbtn"
                aria-label={`More ${NAME[a].toLowerCase()} sessions`}
                disabled={(n ?? 0) >= 7 || all >= p.room || (!!p.most && (n ?? 0) >= p.most(a))}
                onClick={() => p.onChange(a, (n ?? 0) + 1)}
              >
                <Plus />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
