// The finished workout, on Train: what it came to (sets done, new bests, volume), the new bests one by one, this
// workout over time, and how it felt.
import { numbersHidden } from '../../lib/hidenumbers.ts';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { fmtS, today } from '../../../shared/model/dates.ts';
import type { Feel, GymLog } from '../../../shared/model/types.ts';
import { cfg } from '../../lib/docs.ts';
import { weekStats } from '../../lib/plan.ts';
import { firstWeekStats } from '../../lib/dated.ts';
import { newBests, sessionTotals, workoutHistory } from '../../lib/train.ts';
import { clockOf, elapsed } from '../../lib/clock.ts';
import { forgetFinished, go, justFinished } from '../../lib/ui.ts';
import { COUNT_MS, countAt } from '../../lib/motion.ts';
import * as A from '../../lib/actions.ts';
import { RadioGrid } from '../../components/ui.tsx';

const FEEL: Record<Feel, string> = { easy: 'Easy', right: 'Just right', hard: 'Hard' };

/**
 * How far into counting up the summary's figures are, in ms: counting only straight after finishing, never with
 * reduced motion (the figures just appear). Null once done, or when not counting at all.
 */
function useCountUp(d: string): number | null {
  // Read once for this summary, and forgotten once it is on screen (not while drawing, which may happen twice).
  const fresh = useRef<boolean | null>(null);
  if (fresh.current === null) fresh.current = justFinished(d);
  useEffect(() => forgetFinished(), []);
  const [t, setT] = useState<number | null>(() => {
    if (!fresh.current) return null;
    try {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    } catch {
      /* no matchMedia: count */
    }
    return 0;
  });
  const on = t !== null;
  useEffect(() => {
    if (!on) return undefined;
    let start = -1,
      f = 0;
    const step = (now: number): void => {
      if (start < 0) start = now;
      const e = now - start;
      if (e >= COUNT_MS) {
        setT(null);
        return;
      }
      setT(e);
      f = requestAnimationFrame(step);
    };
    f = requestAnimationFrame(step);
    return () => cancelAnimationFrame(f);
  }, [on]);
  return t;
}

/** A figure that may be counting up: the climbing number is only seen; a screen reader gets the final one. */
function Fig({ to, t, fmt = String }: { to: number; t: number | null; fmt?: (n: number) => string }): ReactNode {
  if (t === null) return fmt(to);
  return (
    <>
      <span aria-hidden="true">{fmt(countAt(to, t))}</span>
      <span className="sr">{fmt(to)}</span>
    </>
  );
}

export function Done({ g, d }: { g: GymLog; d: string }): ReactNode {
  const W = cfg().workouts[g.choice],
    name = W?.name ?? 'Workout',
    st = firstWeekStats(weekStats(d)),
    tot = sessionTotals(g),
    // Time only when this phone saw both the start and the finish, and only if it is believable (5 hours at most).
    took = clockOf(d).e != null ? elapsed(d) : null,
    secs = took != null && took <= 5 * 3600 ? took : null,
    bests = newBests(d),
    hist = workoutHistory(g.choice, d),
    max = Math.max(1, ...hist.map((h) => h.kg)),
    t = useCountUp(d);
  return (
    <>
      <section className="card hero donecard" aria-labelledby="done-h">
        <h2 id="done-h" className="exn" tabIndex={-1}>
          Workout done
        </h2>
        <p className="hsub num">
          {[
            name,
            secs != null ? `${Math.max(1, Math.round(secs / 60))} min` : '',
            // With no target that week (a first week with no gym day left), the count alone: never "1 of 0".
            st.liftTarget > 0
              ? `${st.lifts} of ${st.liftTarget} lifts this week`
              : `${st.lifts} ${st.lifts === 1 ? 'lift' : 'lifts'} this week`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <dl className={numbersHidden() ? 'donestats two' : 'donestats'}>
          <div>
            <dt>Sets</dt>
            <dd className="num">
              <Fig to={tot.sets} t={t} />
            </dd>
          </div>
          <div>
            <dt>New bests</dt>
            <dd className="num">
              <Fig to={bests.length} t={t} />
            </dd>
          </div>
          {/* Hide numbers (ranked list 10): no kg total. */}
          {numbersHidden() ? null : (
            <div>
              <dt>Volume</dt>
              <dd className="num">
                <Fig to={tot.kg} t={t} fmt={(n) => `${n.toLocaleString('en-GB')} kg`} />
              </dd>
            </div>
          )}
        </dl>
      </section>
      {bests.length ? (
        <section className="tsec" aria-labelledby="bests-h">
          <div className="secth">
            <h2 id="bests-h">{bests.length === 1 ? 'New best' : 'New bests'}</h2>
          </div>
          <ul className="list group bests">
            {bests.map((b) => (
              <li key={b.id} className="row">
                <span className="lbl">
                  <span className="what">{b.name}</span>
                  <small>
                    {b.up} on your best from {b.was}
                  </small>
                </span>
                <b className="val num">{b.set}</b>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {hist.length > 1 && !numbersHidden() ? (
        <section className="card" aria-labelledby="vol-h">
          <h2 id="vol-h">Volume per {name} session</h2>
          <ol className="volbars">
            {hist.map((h) => (
              <li key={h.d} className={h.d === d ? 'now' : ''}>
                <span className="kg num">{h.kg.toLocaleString('en-GB')}</span>
                <i aria-hidden="true" style={{ height: `${Math.max(4, Math.round((h.kg / max) * 64))}px` }} />
                <span className="wk">{h.d === d && d === today() ? 'Today' : fmtS(h.d)}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      <section className="card" aria-labelledby="feel-h">
        <h2 id="feel-h">How did it feel?</h2>
        <RadioGrid
          items={(['easy', 'right', 'hard'] as const).map((f) => ({ v: f, l: FEEL[f] }))}
          value={g.feel ?? null}
          onPick={(f) => (f === g.feel ? undefined : A.setFeel(f))}
          label="How did it feel?"
        />
        {g.feel ? (
          <button type="button" className="btn sm tonal self-start" onClick={() => A.setFeel(g.feel ?? 'right')}>
            Clear answer
          </button>
        ) : null}
        <small>Worth remembering when you choose whether to add weight next time.</small>
      </section>
      {W?.lower ? null : <p className="callout">Optional finisher: 10 minutes of incline walking or the bike.</p>}
      <button type="button" className="btn wide" data-main onClick={() => go('today')}>
        Back to Today
      </button>
      <button type="button" className="btn wide tonal" onClick={A.toggleGymDone}>
        Not finished? Carry on
      </button>
    </>
  );
}
