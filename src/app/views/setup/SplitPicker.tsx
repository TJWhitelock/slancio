// "Your workouts" (16 Dec, the owner's choice of the recommended layout): the weekly sets said once, the suggested
// split open as a card, the others one line each with "About this split", and "I'll build my own". The card is the same
// facts Train shows (trainer.ts): how it works, how often each muscle is trained, about how long a session takes, the
// usual days, what skipping a day costs, room for cardio, and the workouts. Facts only: never which split is better
// (research §1.8, H).
import { type ReactNode, useState } from 'react';
import { DN } from '../../../shared/model/dates.ts';
import type { SplitKey } from '../../../shared/model/splits.ts';
import { type Answers, recommend, type SplitCard, weeklySetsLine } from '../../lib/trainer.ts';
import { ageNow } from '../../lib/born.ts';
import { ChevronDown, ChevronUp } from '../../components/icons.tsx';

const LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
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
                <b>{w.name}:</b> {w.items.join(', ').toLowerCase()}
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
        {c.sessionMins ? <li>About {c.sessionMins} min a session</li> : null}
      </ul>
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
      {c.workouts.length ? (
        <ul className="spwork">
          {c.workouts.map((w) => (
            <li key={w.name}>
              <b>{w.name}:</b> {w.items.join(', ').toLowerCase()}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * The choice of split in set-up (owner, 18 Dec: the recommended mockup): one row each, how often each muscle is trained
 * and about how long a session is; the arrow opens a short version under it and closes it again. One open at a time,
 * none at first. The weekly sets are said once above (the same whichever is picked, which is the research's point).
 */
export function SplitPicker(p: {
  a: Answers;
  options: readonly SplitKey[];
  value: SplitKey | 'own' | null;
  onPick: (v: SplitKey | 'own') => void;
  /** A tap on an option (not the arrow keys, which move through them): set-up folds the list to the one chosen. */
  onChosen?: () => void;
}): ReactNode {
  const r = recommend(p.a, ageNow()),
    by = (id: SplitKey | 'own'): SplitCard | undefined => r.cards.find((c) => c.id === id),
    first = p.options[0],
    [opened, setOpen] = useState<{ for: string; id: SplitKey } | null>(null),
    // A new set of options (other days or experience) closes what was open.
    open = opened && opened.for === p.options.join() && p.options.includes(opened.id) ? opened.id : null,
    ids: (SplitKey | 'own')[] = [...p.options, 'own'];
  return (
    <div className="q">
      <span className="ql" id="spick-l">
        Your workouts
      </span>
      <p className="m0 muted">{weeklySetsLine(p.a, ageNow())}</p>
      <div className="spick" role="radiogroup" aria-labelledby="spick-l">
        {ids.map((id, i) => {
          const c = by(id),
            on = p.value === id,
            isOpen = id !== 'own' && open === id;
          if (!c) return null;
          const line =
            id === 'own'
              ? `Starts from ${first ? (by(first)?.name ?? '') : 'a ready-made split'}`
              : (c.honest ?? `Each muscle ${c.perMuscle.toLowerCase()} · about ${c.sessionMins} min`);
          return (
            <div key={id} className={`sprow${isOpen ? ' open' : ''}${on ? ' on' : ''}`}>
              <div className="sphead">
                <button
                  type="button"
                  role="radio"
                  aria-checked={on}
                  tabIndex={on || (!p.value && i === 0) ? 0 : -1}
                  aria-describedby={isOpen ? `spfacts-${id}` : undefined}
                  className="spradio"
                  onClick={() => {
                    p.onPick(id);
                    p.onChosen?.();
                  }}
                  onKeyDown={(e) => {
                    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
                    if (!d) return;
                    e.preventDefault();
                    const next = ids[(i + d + ids.length) % ids.length];
                    if (next) p.onPick(next);
                    requestAnimationFrame(() =>
                      (
                        e.currentTarget.closest('.spick')?.querySelector('[aria-checked="true"]') as HTMLElement | null
                      )?.focus(),
                    );
                  }}
                >
                  <span className="dot" aria-hidden="true" />
                  <span className="lbl">
                    <span className="what">
                      {id === 'own' ? 'I’ll build my own' : c.name}
                      {i === 0 && id !== 'own' ? <span className="badge accent">Suggested</span> : null}
                    </span>
                    <small>{line}</small>
                  </span>
                </button>
                {id !== 'own' ? (
                  <button
                    type="button"
                    className="iconbtn spmore"
                    aria-expanded={isOpen}
                    aria-controls={isOpen ? `spfacts-${id}` : undefined}
                    aria-label={`${isOpen ? 'Hide' : 'Show'} details, ${c.name}`}
                    onClick={() => setOpen(isOpen ? null : { for: p.options.join(), id })}
                  >
                    {isOpen ? <ChevronUp /> : <ChevronDown />}
                  </button>
                ) : null}
              </div>
              {isOpen ? <SplitFacts c={c} short id={`spfacts-${id}`} /> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The split chosen in set-up, folded to one card (owner, 18 Dec: the recommended mockup), with Change to open the list
 *  again. "I'll build my own" says which split it starts from. */
export function ChosenSplit(p: {
  a: Answers;
  id: SplitKey | 'own';
  first: SplitKey | undefined;
  onChange: () => void;
}): ReactNode {
  const r = recommend(p.a, ageNow()),
    base = p.id === 'own' ? p.first : p.id,
    c = base ? r.cards.find((x) => x.id === base) : undefined;
  return (
    <div className="q">
      <span className="ql" id="spchosen-l">
        Your workouts
      </span>
      <div className="sprow on open spchosen" role="group" aria-labelledby="spchosen-l">
        <div className="sphead">
          <span className="lbl">
            <span className="what">
              {p.id === 'own' ? 'I’ll build my own' : (c?.name ?? '')}
              {p.id !== 'own' && p.id === p.first ? <span className="badge accent">Suggested</span> : null}
            </span>
            <small>
              {p.id === 'own'
                ? `Starts from ${c?.name ?? 'a ready-made split'}`
                : c?.honest
                  ? c.honest
                  : c
                    ? `Each muscle ${c.perMuscle.toLowerCase()} · about ${c.sessionMins} min${c.weekdays.length ? ` · ${c.weekdays.map((d) => DN[d]).join(', ')}` : ''}`
                    : ''}
            </small>
          </span>
          <button type="button" className="btn tonal sm" aria-label="Change your workouts" onClick={p.onChange}>
            Change
          </button>
        </div>
      </div>
    </div>
  );
}
