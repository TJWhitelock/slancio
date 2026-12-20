// "Your workouts" (19 Dec, the owner's choice of the recommended layout): one row in set-up's Gym list that opens the
// choices in a sheet, the weekly sets said once there, one line each, "I'll build my own", and "See the workouts". The card is the same
// facts Train shows (trainer.ts): how it works, how often each muscle is trained, about how long a session takes, the
// usual days, what skipping a day costs, room for cardio, and the workouts. Facts only: never which split is better
// (research §1.8, H).
import { type ReactNode, useId, useState } from 'react';
import { DN } from '../../../shared/model/dates.ts';
import type { SplitKey } from '../../../shared/model/splits.ts';
import { type Answers, recommend, type SplitCard, weeklySetsLine } from '../../lib/trainer.ts';
import { ageNow } from '../../lib/born.ts';
import { ChevronLeft, ChevronRight } from '../../components/icons.tsx';
import { usePageSheet } from '../../components/pickers.tsx';
import { ChoiceRows, RowBtn } from '../../components/ui.tsx';
import { closeSheet, openSheet } from '../../lib/ui.ts';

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

/** The line under a split's name: how often each muscle is trained and about how long, or the honest note. */
const lineOf = (c: SplitCard): string =>
  c.honest ?? `Each muscle ${c.perMuscle.toLowerCase()} · about ${c.sessionMins} min`;

/**
 * The sheet "Your workouts" opens (owner, 19 Dec: the recommended mockup): the weekly sets said once, the choices one
 * line each with nothing to expand, and "See the workouts" for the one chosen, as a step in the sheet. A tap picks; Done
 * closes.
 */
function SplitChoices(p: {
  a: Answers;
  options: readonly SplitKey[];
  value: SplitKey | 'own' | null;
  onPick: (v: SplitKey | 'own') => void;
}): ReactNode {
  const r = recommend(p.a, ageNow()),
    by = (id: SplitKey | 'own'): SplitCard | undefined => r.cards.find((c) => c.id === id),
    first = p.options[0],
    [v, setV] = useState(p.value),
    [facts, setFacts] = useState(false),
    base = v === 'own' ? first : v,
    shown = base ? by(base) : undefined;
  if (facts && shown)
    return (
      <div className="spsheet">
        <button type="button" className="btn text sm self-start" onClick={() => setFacts(false)}>
          <ChevronLeft /> Your workouts
        </button>
        <h3 className="m0">{shown.name}</h3>
        <SplitFacts c={shown} suggested={base === first} />
      </div>
    );
  return (
    <div className="spsheet">
      <p className="m0 muted">{weeklySetsLine(p.a, ageNow())}</p>
      <ChoiceRows label="Your workouts">
        {[...p.options, 'own' as const].map((id, i) => {
          const c = by(id);
          if (!c) return null;
          return (
            <RowBtn
              key={id}
              title={
                <>
                  {id === 'own' ? 'I’ll build my own' : c.name}
                  {i === 0 && id !== 'own' ? <span className="badge accent">Suggested</span> : null}
                </>
              }
              meta={id === 'own' ? `Starts from ${first ? (by(first)?.name ?? '') : 'a ready-made split'}` : lineOf(c)}
              checked={v === id}
              onClick={() => {
                setV(id);
                p.onPick(id);
              }}
            />
          );
        })}
      </ChoiceRows>
      {shown ? (
        <div className="list group">
          <RowBtn title={`See the workouts in ${shown.name}`} chevron onClick={() => setFacts(true)} />
        </div>
      ) : null}
    </div>
  );
}

/**
 * "Your workouts" in set-up's Gym list (owner, 19 Dec: the recommended mockup): one row like the others, showing the
 * pick and its line; it opens the choices in a sheet.
 */
export function SplitField(p: {
  a: Answers;
  options: readonly SplitKey[];
  value: SplitKey | 'own' | null;
  onPick: (v: SplitKey | 'own') => void;
}): ReactNode {
  const id = useId(),
    r = recommend(p.a, ageNow()),
    first = p.options[0],
    base = p.value === 'own' ? first : p.value,
    c = base ? r.cards.find((x) => x.id === base) : undefined,
    name = p.value === 'own' ? 'I’ll build my own' : c?.name;
  usePageSheet(id, {
    title: 'Your workouts',
    body: <SplitChoices {...p} />,
    set: () => closeSheet(),
    setLabel: 'Done',
  });
  return (
    <div className="f">
      <span id={`${id}l`}>
        Your workouts
        {c ? <small className="fsub">{p.value === 'own' ? `Starts from ${c.name}` : lineOf(c)}</small> : null}
      </span>
      <button
        type="button"
        id={`${id}v`}
        className={`pickbtn${name ? '' : ' unset'}`}
        aria-labelledby={`${id}l ${id}v`}
        aria-haspopup="dialog"
        onClick={() => openSheet({ k: 'pick', id })}
      >
        <span className="num">{name ?? 'Choose'}</span>
        <ChevronRight />
      </button>
    </div>
  );
}
