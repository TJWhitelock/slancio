// The habits pages of set-up (owner, 28 Dec: the corrected habits set-up, the agreed habits rules), after the areas
// when Habits was ticked. "Which habits?": the hint; one list of the researched ready-made starts, each with what it
// asks for, none picked (Tom's review, 28 Dec); the person's own; "Next · 3 picked". No cap: a pick that makes four new ones this month brings
// one note. "Your habits": one row per habit with nothing filled in until set up on the habit sheet; Next ends the
// habits pages. Nothing arrives with a number, no source lines, no streaks.
import { type ReactNode, useState } from 'react';
import type { HabitStart } from '../../../shared/model/types.ts';
import { HabitRows, PickRows } from '../../components/HabitRows.tsx';
import { cfg } from '../../lib/docs.ts';
import * as F from '../../lib/flow.ts';
import { FOURTH_NOTE, PICK_HINT, START, STARTS } from '../../lib/habitstarts.ts';
import type { Gap } from '../../lib/pages.ts';
import { openSheet } from '../../lib/ui.ts';
import { PageFrame } from './Page.tsx';
import { NAME } from './parts.tsx';

/** The habits pages: "Which habits?", then "Your habits". */
export function HabitsStep(): ReactNode {
  return F.habitsPage() === 'list' ? <YourHabits /> : <WhichHabits />;
}

const ownSheet = (): void => openSheet({ k: 'habit', id: null, fill: { label: '', own: true } });
const said = (problem: string): Gap => ({ label: 'Habits', problem, q: 'hb-picks' });

function WhichHabits(): ReactNode {
  const own = F.ownHabits(),
    [starts, setStarts] = useState<Set<HabitStart>>(F.pickedStarts),
    [dropped, setDropped] = useState<Set<string>>(() => new Set()),
    [ask, setAsk] = useState<HabitStart | 'own' | null>(null),
    [err, setErr] = useState<Gap | null>(null),
    [tries, setTries] = useState(0),
    kept = new Set(own.filter((h) => !dropped.has(h.k)).map((h) => h.k)),
    n = starts.size + kept.size,
    back = F.habitsBackTo();
  const tap = (s: HabitStart): void => {
    setErr(null);
    setAsk(null);
    if (starts.has(s)) {
      const next = new Set(starts);
      next.delete(s);
      setStarts(next);
      return;
    }
    const next = new Set(starts).add(s);
    // A fourth new one this month: one note, with the pick held until answered.
    if (F.fourthAt(next, kept)) setAsk(s);
    else setStarts(next);
  };
  /** The fourth-new note: Add now takes the pick (or opens the sheet for one's own); Save it for later leaves it. */
  const note = (label: string): ReactNode => (
    <div className="callout" role="group" aria-label={label}>
      <p className="m0" role="status">
        {FOURTH_NOTE}
      </p>
      <div className="btns eq">
        <button
          type="button"
          className="btn tonal sm"
          onClick={() => {
            if (ask === 'own') ownSheet();
            else if (ask) setStarts(new Set(starts).add(ask));
            setAsk(null);
          }}
        >
          Add now
        </button>
        <button type="button" className="btn tonal sm" onClick={() => setAsk(null)}>
          Save it for later
        </button>
      </div>
    </div>
  );
  const flipOwn = (k: string): void => {
    setErr(null);
    setDropped((d) => {
      const next = new Set(d);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };
  return (
    <PageFrame
      area="habits"
      page="habits-pick"
      q="Which habits?"
      back={
        F.habitsFromLook()
          ? { label: 'Back to Your first week', go: F.habitsBack }
          : back
            ? { label: `Back to ${NAME[back]}`, go: F.habitsBack }
            : null
      }
      gaps={[]}
      said={err}
      tries={tries}
      next={() => {
        const p = F.savePicks(starts, kept);
        setTries((t) => t + 1);
        setErr(p ? said(p) : null);
      }}
      nextLabel={`Next · ${n} picked`}
    >
      <p className="m0 muted">{PICK_HINT}</p>
      <div className="hbpick" data-q="hb-picks">
        <PickRows
          label="Which habits?"
          rows={[
            ...STARTS.map((s) => ({ k: s, l: START[s].l, note: START[s].note, on: starts.has(s) })),
            ...own.map((h) => ({ k: h.k, l: h.label, note: 'Your own', on: !dropped.has(h.k) })),
          ]}
          onTap={(k) => (STARTS.includes(k as HabitStart) ? tap(k as HabitStart) : flipOwn(k))}
        />
        {ask && ask !== 'own' ? note(START[ask].l) : null}
        {ask === 'own' ? note('Your own') : null}
        <div className="list group">
          <button
            type="button"
            className="row rowb add"
            aria-haspopup="dialog"
            data-opener="habit-own"
            onClick={() => {
              setErr(null);
              // "+ Your own" counts as a pick (owner, 28 Dec): the note comes before the sheet opens.
              if (F.fourthAt(starts, kept, 1)) setAsk('own');
              else ownSheet();
            }}
          >
            <span className="lbl">
              <span className="what">+ Your own</span>
            </span>
          </button>
        </div>
      </div>
    </PageFrame>
  );
}

function YourHabits(): ReactNode {
  const habits = cfg().habits;
  return (
    <PageFrame
      area="habits"
      page="habits-list"
      q="Your habits"
      back={{ label: 'Back to Which habits?', go: F.habitsBack }}
      gaps={[]}
      said={null}
      tries={0}
      next={() => F.finishHabits()}
    >
      <HabitRows habits={habits} />
    </PageFrame>
  );
}
