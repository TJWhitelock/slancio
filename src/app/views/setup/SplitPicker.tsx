// "Your workouts" (19 Dec; a page of its own, onboarding redesign, 20 Dec): the suggested split in one tap, the others
// and "I'll build my own" one line each, and "See the workouts". The card is the same facts Train shows (trainer.ts):
// how it works, how often each muscle is trained, about how long a session takes, the usual days, what skipping a day
// costs, room for cardio, and the workouts. Facts only: never which split is better (research §1.8, H).
import { type ReactNode, useId, useState } from 'react';
import { DN } from '../../../shared/model/dates.ts';
import type { SplitKey } from '../../../shared/model/splits.ts';
import type { Length } from '../../../shared/model/library.ts';
import { type Answers, minsWords, recommend, type SplitCard, splitWhy, weeklySetsLine } from '../../lib/trainer.ts';
import { ageNow } from '../../lib/born.ts';
import { usePageSheet } from '../../components/pickers.tsx';
import { OptionList } from '../../components/ui.tsx';
import { closeSheet, openSheet } from '../../lib/ui.ts';

const LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
/** The exercises in a sentence: each starts lower case, and a name's own capitals stay ("floor Y raise", "one-leg
 *  Romanian deadlift"). */
const lowList = (items: readonly string[]): string =>
  items.map((n) => (/^[A-Z][a-z]/.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n)).join(', ');
/** Which session falls on each weekday in the first week, for the strip ("A", "Pu"). Shown to the eye only. */
function weekStrip(c: SplitCard): ReactNode {
  const abbr = (n: string): string => {
    const w = n.replace(/\s*\(\d+\)$/, '').split(' ');
    if (w.length > 1 && /^[A-Z]$/.test(w.at(-1) ?? '')) return w.at(-1) ?? '';
    return (
      ({ Push: 'Pu', Pull: 'Pl', Legs: 'Lg', Upper: 'U', Lower: 'Lo', Full: 'FB' } as Record<string, string>)[
        w[0] ?? ''
      ] ?? (w[0] ?? '').slice(0, 2)
    );
  };
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <div className="wkstrip" aria-hidden="true">
      {order.map((d) => {
        const i = c.weekdays.indexOf(d),
          s = i >= 0 ? c.workouts[i % Math.max(1, c.workouts.length)] : undefined;
        return (
          <span key={d}>
            {LETTER[d]}
            <i className={s ? 'on' : undefined}>{s ? abbr(s.name) : ''}</i>
          </span>
        );
      })}
    </div>
  );
}

/** The facts of one split, as a card (no choosing in it: the list does that). */
export function SplitFacts({
  c,
  suggested,
  example,
  id,
  short,
}: {
  c: SplitCard;
  suggested?: boolean;
  example?: boolean;
  /** For the radio that describes it, and to take the focus when "About this split" opens it. */
  id?: string;
  /** The short version under a split in set-up's list (owner, 18 Dec): the week, skipping a day, the workouts. */
  short?: boolean;
}): ReactNode {
  if (short)
    return (
      <div className="spfacts short" id={id}>
        {c.weekdays.length ? weekStrip(c) : null}
        <p className="m0">
          <b>If you skip a day:</b> {c.ifSkip.charAt(0).toLowerCase() + c.ifSkip.slice(1)}.
        </p>
        {c.workouts.length ? (
          <ul className="spwork">
            {c.workouts.map((w) => (
              <li key={w.name}>
                <b>{w.name}:</b> {lowList(w.items)}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  return (
    <div className="spfacts" id={id} tabIndex={id ? -1 : undefined}>
      {suggested ? <p className="spwhy">Suggested for {c.days === 1 ? 'one day' : `${c.days} days`}</p> : null}
      <p className="m0">{c.how}</p>
      <ul className="spchips">
        <li>Each muscle {c.perMuscle.toLowerCase()}</li>
        {c.sessionMins ? <li>{`${upFirst(minsWords(c.sessionRange))} a session`}</li> : null}
      </ul>
      {c.heavier ? <p className="m0">{c.heavier}</p> : null}
      {c.weekdays.length ? (
        <>
          {weekStrip(c)}
          <p className="m0 muted">
            {example ? 'For example ' : 'Usually '}
            {c.weekdays.map((d) => DN[d]).join(', ')}
          </p>
        </>
      ) : null}
      <p className="m0">
        <b>If you skip a day:</b> {c.ifSkip.charAt(0).toLowerCase() + c.ifSkip.slice(1)}.
      </p>
      <p className="m0">
        <b>Room for cardio:</b> {c.cardio.charAt(0).toLowerCase() + c.cardio.slice(1)}
      </p>
      {/* Team or Racket sport on one day a week (the team-racket plan Q3): the sport's own work has no room. */}
      {c.sportNote ? <p className="m0">{c.sportNote}</p> : null}
      {c.workouts.length ? (
        <ul className="spwork">
          {c.workouts.map((w) => (
            <li key={w.name}>
              <b>{w.name}:</b> {lowList(w.items)}
            </li>
          ))}
        </ul>
      ) : null}
      {/* Home-kit plan, section 4 (mockup 1, Q2): what the kit can't give, as facts under the workouts. */}
      {c.gaps?.length ? (
        <ul className="spgaps">
          {c.gaps.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** The line under a split's name: how often each muscle is trained and about how long, or the honest note. */
const lineOf = (c: SplitCard): string =>
  c.honest ?? `Each muscle ${c.perMuscle.toLowerCase()} · ${minsWords(c.sessionRange)}`;
const upFirst = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * "Your workouts" as a page of set-up (onboarding redesign, 20 Dec; mockup 7, Fable's S4): the weekly sets said once,
 * the suggested split with "Use {it}" in one tap and "See the workouts" (a sheet of its facts), then "See others": the
 * other splits and "I'll build my own", one line each, a tap picking one. Nothing is picked until tapped.
 */
export function SplitPage(p: {
  a: Answers;
  options: readonly SplitKey[];
  value: SplitKey | 'own' | null;
  /** A split picked (its tick shows), then the page moves on. */
  onPick: (v: SplitKey | 'own') => void;
  onDone: (v: SplitKey | 'own') => void;
  /** No "I'll build my own" (Your training week's Change: your own split is built on Exercise). */
  noOwn?: boolean;
  /** "Each workout lasts about" (Your week, D7): each card's minutes as built for it. */
  length?: Length;
}): ReactNode {
  const id = useId(),
    r = recommend(p.a, ageNow(), p.length),
    by = (k: SplitKey | 'own'): SplitCard | undefined => r.cards.find((c) => c.id === k),
    first = p.options[0],
    fc = first ? by(first) : undefined,
    [others, setOthers] = useState(p.value != null && p.value !== first),
    base = p.value === 'own' || p.value == null ? first : p.value,
    shown = base ? by(base) : undefined;
  usePageSheet(id, {
    title: shown?.name ?? 'Your workouts',
    body: shown ? <SplitFacts c={shown} suggested={base === first} /> : null,
    set: () => closeSheet(),
    setLabel: 'Done',
  });
  const rest = [...p.options.slice(1), ...(p.noOwn ? [] : ['own' as const])].flatMap((k) => {
    const c = by(k);
    return c
      ? [
          {
            v: k,
            l: k === 'own' ? 'I’ll build my own' : c.name,
            meta: k === 'own' ? `Starts from ${fc?.name ?? 'a ready-made split'}` : lineOf(c),
          },
        ]
      : [];
  });
  return (
    <>
      {fc && first ? null : <p className="m0 muted qlead">{weeklySetsLine(p.a, ageNow())}</p>}
      {fc && first ? (
        <div className="card spsugg">
          <p className="m0">
            <span className="badge accent">Suggested</span>
          </p>
          <p className="m0">
            <b>{fc.name}</b>
          </p>
          <p className="m0 muted">{lineOf(fc)}</p>
          {/* Why this split (owner, 23 Dec, point 6): how often each muscle, and the sets for the level. */}
          <p className="m0 small spwhyline">
            <b>Why this?</b> {splitWhy(fc, p.a, ageNow())}
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              p.onPick(first);
              p.onDone(first);
            }}
          >
            Use {fc.name}
          </button>
          <button
            type="button"
            className="btn text sm self-start"
            aria-haspopup="dialog"
            onClick={() => openSheet({ k: 'pick', id })}
          >
            See the workouts
          </button>
        </div>
      ) : null}
      {others ? (
        // A section as set-up's others (owner, 25 Dec: Others was squashed under the card).
        <div className="fsec">
          <h3 className="over" id={`${id}o`}>
            Others
          </h3>
          <OptionList labelledBy={`${id}o`} items={rest} value={p.value} onPick={p.onPick} onDone={p.onDone} />
        </div>
      ) : (
        <button type="button" className="btn text sm self-start" aria-expanded={false} onClick={() => setOthers(true)}>
          See others
        </button>
      )}
    </>
  );
}
