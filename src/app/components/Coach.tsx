// Phase K's cards: the one-off note for a plan from before goals ("Keep my end date"), the card at the end of a dated
// goal ("Block finished, nice work"), and the coach's suggestions on Train. Each only suggests: nothing changes until
// a button is tapped, and every change has Undo. The note and the end card show on Today on one day only, then only in
// their own tab, so they never nag.
import { examStillOn } from '../lib/studyview.ts';
import { inDist } from '../lib/units.ts';
import { type ReactNode, useEffect, useRef } from 'react';
import { today } from '../../shared/model/dates.ts';
import * as A from '../lib/actions.ts';
import { markShownToday } from '../lib/changes/goals.ts';
import { coachCards, coachState, goalsState } from '../lib/coaching.ts';
import { cardsAllowed, gatesNow } from '../lib/health.ts';
import * as HW from '../lib/healthwords.ts';
import { easyCards } from '../../shared/model/cardiocards.ts';
import { cfg } from '../lib/docs.ts';
import { finishCard, oldPlanNote, type Area, type Where } from '../lib/goals.ts';
import { go, isOpen, openSheet, toggleOpen, ui } from '../lib/ui.ts';
import { cardioCardsNow } from '../lib/exercise.ts';
import type { Card } from '../lib/coach.ts';

/** "Your plan now carries on with no end date. Keep your old end date, Sunday 16 May?" On today only. */
export function OldPlanNote({ where }: { where: 'today' | 'train' }): ReactNode {
  const t = today(),
    st = goalsState(t),
    // On Exercise only once Today no longer shows it: on its day on Today it would read as a duplicate (L1 r1a #10).
    n =
      st.readOnly || ui.date !== t || (where === 'train' && oldPlanNote(st.goals, t, 'today'))
        ? null
        : oldPlanNote(st.goals, t, where),
    onToday = !!n && where === 'today';
  // Shown on Today: after today it shows only in Train. Again once the goals are stored (st.stored): nothing is stored
  // before the account is confirmed (r1b #1).
  // biome-ignore lint/correctness/useExhaustiveDependencies: st.stored re-runs it once the goals are stored
  useEffect(() => {
    if (onToday) markShownToday('note');
  }, [onToday, st.stored]);
  if (!n) return null;
  return (
    <section className="callout goalnote" aria-label="Your plan's end date">
      <p className="m0">{n.text}</p>
      <div className="btns">
        <button type="button" className="btn sm" onClick={A.keepEndDate}>
          {n.keep}
        </button>
        <button type="button" className="btn tonal sm" onClick={A.noEndDate}>
          {n.no}
        </button>
      </div>
    </section>
  );
}

/** The end of a dated goal: "Block finished, nice work" (an exam: "How did it go?", after its quiet days), with what
 *  next. On today only. */
export function FinishCard({ area, where }: { area: Area; where: Where }): ReactNode {
  const t = today(),
    st = goalsState(t),
    // An exam still ahead or in its quiet days keeps the study card back (ranked list 11, review).
    fc =
      st.readOnly || ui.date !== t || (area === 'study' && examStillOn(t))
        ? null
        : finishCard(st.goals, area, t, where),
    onToday = !!fc && where === 'today';
  // Again once the goals are stored: nothing is stored before the account is confirmed (r1b #1).
  // biome-ignore lint/correctness/useExhaustiveDependencies: st.stored re-runs it once the goals are stored
  useEffect(() => {
    if (onToday) markShownToday(area);
  }, [onToday, area, st.stored]);
  if (!fc) return null;
  const h = `fin-${area}`,
    // Two goals can finish on the same day: each card's buttons say which (r1a #12).
    of = (l: string): string => `${l}: ${area === 'study' ? 'study' : 'training'}`;
  return (
    <section className="card hero finish" aria-labelledby={h}>
      <p className="over hl">{area === 'study' ? 'Study' : 'Training'}</p>
      <h2 id={h} className="exn">
        {fc.title}
      </h2>
      {area === 'study' ? (
        // Ranked list 11 (17 Dec): neutral, after the quiet days, each answer with the same weight; no praise.
        <>
          <p className="hsub">Plan a resit, or carry on with no end date.</p>
          <div className="btns fill">
            <button
              type="button"
              className="btn tonal sm"
              aria-label={of('Plan a resit')}
              onClick={() => go('more', 'studyset')}
            >
              Plan a resit
            </button>
            <button
              type="button"
              className="btn tonal sm"
              aria-label={of('Carry on')}
              onClick={() => A.finishGoal(area, 'ongoing')}
            >
              Carry on
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="hsub">Run it again, pick something new, or carry on with no end date.</p>
          <div className="btns fill">
            <button
              type="button"
              className="btn sm"
              aria-label={of('Run again')}
              onClick={() => A.finishGoal(area, 'again')}
            >
              Run again
            </button>
            <button
              type="button"
              className="btn tonal sm"
              aria-label={of('Pick something new')}
              // A new training goal comes from Change programme; a new exam from Plans and exams (14 Dec).
              onClick={() => go('more', area === 'training' ? 'split' : 'studyset')}
            >
              Pick something new
            </button>
            <button
              type="button"
              className="btn tonal sm"
              aria-label={of('Carry on')}
              onClick={() => A.finishGoal(area, 'ongoing')}
            >
              Carry on
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** One of the coach's cards: Accept (or its own words, "Move to Wed"), a second way to accept when it has one ("Make it
 *  easy"), and Not now; a note has only "Got it". Each button names the card: a list of buttons all called "Accept"
 *  says nothing (r1a #2). `act` wraps each button's action (the list moves the focus on when the card goes). */
export function CoachCard({ c, act }: { c: Card; act: (f: () => boolean) => () => void }): ReactNode {
  const h = idOf(c),
    // Race plans 6a (A): a card with a link has only its equal choices, as the home kit's two ways do.
    only = !!c.two || !!c.link,
    link = c.link ? (
      <button
        type="button"
        className="btn tonal sm"
        aria-haspopup="dialog"
        aria-label={`${c.link.label}: ${c.title}`}
        onClick={() => openSheet({ k: c.link?.open ?? 'goal' })}
      >
        {c.link.label}
      </button>
    ) : null;
  return (
    <article className={`card coachcard k-${c.kind}`} aria-labelledby={h}>
      <h3 id={h}>{inDist(c.title)}</h3>
      <p className="m0">{inDist(c.body)}</p>
      <div className={only ? 'btns col' : c.keep ? 'btns eq' : 'btns'}>
        {/* A note has nothing to accept: "Got it" puts it off, as "Not now" does (r1a #9), and says "OK, noted". */}
        {c.note ? (
          <button
            type="button"
            className="btn tonal sm"
            aria-label={`Got it: ${c.title}`}
            onClick={act(() => A.gotItCard(c))}
          >
            Got it
          </button>
        ) : (
          <>
            {/* C7: with its own way to keep things ("Keep it"), every choice is shown equal. */}
            <button
              type="button"
              className={c.keep || only ? 'btn tonal sm' : 'btn sm'}
              aria-label={`${c.label ?? 'Accept'}: ${c.title}`}
              onClick={act(() => A.acceptCard(c))}
            >
              {c.label ?? 'Accept'}
            </button>
            {c.link?.mid ? link : null}
            {c.alt ? (
              <button
                type="button"
                className="btn tonal sm"
                aria-label={`${c.alt.label}: ${c.title}`}
                onClick={act(() => A.acceptAlt(c))}
              >
                {c.alt.label}
              </button>
            ) : null}
            {c.link && !c.link.mid ? link : null}
            {/* Home-kit plan (Move up · Stay here): the two ways are the only choices. */}
            {only ? null : (
              <button
                type="button"
                className="btn tonal sm"
                aria-label={`${c.keep ?? 'Not now'}: ${c.title}`}
                onClick={act(() => (c.keep ? A.keepCard(c) : A.notNowCard(c)))}
              >
                {c.keep ?? 'Not now'}
              </button>
            )}
          </>
        )}
      </div>
    </article>
  );
}

/**
 * A list of the coach's cards that keeps the focus when one goes: on the card now in its place (the next one), or the
 * one before it, or `after` when none is left, rather than losing it with the card (r1a #1). `first` cards show before
 * "more from your trainer".
 */
export function CardList({ all, first, after }: { all: Card[]; first: number; after: string }): ReactNode {
  const more = isOpen('coach-more', false),
    cards = more ? all : all.slice(0, first),
    gone = useRef<number | null>(null);
  useEffect(() => {
    const i = gone.current;
    if (i == null) return;
    gone.current = null;
    const next = cards[Math.min(i, cards.length - 1)],
      el = document.getElementById(next ? idOf(next) : after);
    if (!el || el.contains(document.activeElement)) return;
    el.tabIndex = -1;
    el.focus();
  });
  // Only when the card went: a refused Accept leaves the card, and the focus, where they are (K-int r2 #7).
  const act = (i: number) => (f: () => boolean) => (): void => {
    if (f()) gone.current = i;
  };
  return (
    <>
      {cards.map((c, i) => (
        <CoachCard key={c.id} c={c} act={act(i)} />
      ))}
      {all.length > first ? (
        <button
          type="button"
          className="btn text sm self-start"
          aria-expanded={more}
          onClick={() => toggleOpen('coach-more', more)}
        >
          {more ? 'Show fewer' : `${all.length - first} more from your trainer`}
        </button>
      ) : null}
    </>
  );
}

/** The coach's suggestion cards on Exercise, today only: the gym's (Phase K) and the cardio plan's (Phase L4). */
/** Cards shown before "more from your trainer": a long list of suggestions at once is a lot to take in (r1a #10). */
const FIRST = 2;
export function CoachCards(): ReactNode {
  const t = today(),
    // Health answers (20 Dec): none under a stop, no "go up" while those cards are off, and "Make it easy / Keep" on a
    // hard session the person set while nothing hard is suggested.
    g = gatesNow(t),
    st = coachState(),
    easy =
      g.easy && !st.readOnly
        ? easyCards(
            { cfg: cfg(), store: st.store },
            { title: HW.easyCard, body: HW.EASY_CARD_BODY, make: HW.EASY_DO, keep: HW.EASY_KEEP },
          )
        : [],
    all = ui.date === t ? cardsAllowed([...coachCards(t), ...cardioCardsNow(t)], g, easy) : [];
  if (!all.length) return null;
  return (
    <section className="coach" aria-labelledby="coach-h">
      <h2 className="sect" id="coach-h">
        From your trainer
      </h2>
      <CardList all={all} first={FIRST} after="yp-h" />
    </section>
  );
}
/** A card's heading id. */
const idOf = (c: { id: string }): string => `cc-${c.id.replace(/[^a-z0-9-]/gi, '-')}`;
