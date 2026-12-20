// The set-up flow's Exercise step (split from Flow.tsx, 20 Dec): its pages, Gym and Cardio, your own week and Suggest a
// week.
import { Grp, nums } from './parts.tsx';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { today } from '../../../shared/model/dates.ts';
import {
  type Activity,
  type CardioExtra,
  type CardioPlan,
  type CardioSession,
  defaultCardio,
  isSport,
  MAX_EXTRA_SESSIONS,
  setExtra,
  setFixed,
} from '../../../shared/model/cardio.ts';
import { RunQuestion, SessionEditor, type SessionPick } from '../../components/sheets/cardio.tsx';
import { type RunAnswer, type RunFor, stageFor } from '../../../shared/model/runwalk.ts';
import { ownMeta, ownTitle } from '../train/Cardio.tsx';
import { extraMeta, extraTitle } from '../../lib/cardiowords.ts';
import { EQUIPS, HOME_KIT, OLDER } from '../../../shared/model/trainer.ts';
import * as F from '../../lib/flow.ts';
import { areaOn } from '../../lib/areas.ts';
import { SPLITS } from '../../../shared/model/splits.ts';
import { SplitPage } from './SplitPicker.tsx';
import { GymDays } from './GymDays.tsx';
import { DayChips } from '../../components/DayChips.tsx';
import { ChoiceRows, OptionList, RadioGrid, RowBtn } from '../../components/ui.tsx';
import { ChoiceField, TimeField, usePageSheet } from '../../components/pickers.tsx';
import { closeSheet, fail, openSheet } from '../../lib/ui.ts';
import { DN } from '../../../shared/model/dates.ts';
import { ageNow } from '../../lib/born.ts';
import { gatesNow } from '../../lib/health.ts';
import * as HW from '../../lib/healthwords.ts';

const CARDIO_ACTS: { v: Activity; l: string }[] = [
  { v: 'run', l: 'Run' },
  { v: 'cycle', l: 'Cycle' },
  { v: 'swim', l: 'Swim' },
  { v: 'row', l: 'Row' },
];

type Set = (d: F.ExDraft) => void;
/**
 * Exercise (onboarding redesign, 20 Dec; Fable's review M1, M2, S4, S5; mockups 4 to 8): a page per question.
 * "What do you want to plan?" first, then the gym's questions one a page (each moves on when tapped), its split, its
 * days and time, then Cardio. Under a health stop: the stop line and your own week only.
 */
export function ExerciseStep({
  page,
  d,
  set,
  advance,
}: {
  page: string;
  d: F.ExDraft;
  set: Set;
  /** An answer on a one-question page: the next page, from the new answers. */
  advance: Set;
}): ReactNode {
  if (page === 'ex-own') return <OwnWeek d={d} set={set} />;
  if (page === 'ex-what') return <WhatToPlan d={d} set={set} />;
  if (page.startsWith('gym-')) return <GymPage page={page as F.GymPage} d={d} set={set} advance={advance} />;
  return <CardioPart d={d} set={set} />;
}

/** Health answers (20 Dec, Mockup 3): under a stop, the stop line and your own week only. */
function OwnWeek({ d, set }: { d: F.ExDraft; set: Set }): ReactNode {
  const g = gatesNow(),
    rn = F.setupNotes(d);
  return (
    <>
      <p className="callout m0">{g.until ? HW.stopUntil(g.until) : HW.STOP}</p>
      <Grp title="Your own week" area="move">
        <OwnCardioList
          list={d.cardioList ?? []}
          extra={d.cardioExtra ?? []}
          set={(cardioList, cardioExtra, a, rf) =>
            set({
              ...d,
              cardioList,
              cardioExtra,
              ...(a ? { cardioRun: a } : {}),
              ...(rf ? { cardioRunFor: rf } : {}),
            })
          }
          ans={d.cardioRun ?? null}
          notes={rn.sessions}
          setDraft={set}
        />
      </Grp>
    </>
  );
}

/** "What do you want to plan?" (owner, 18 Dec): Gym, Cardio or both, nothing picked; Next. */
function WhatToPlan({ d, set }: { d: F.ExDraft; set: Set }): ReactNode {
  const gymOn = d.gym === true,
    cardioOn = d.cardio === 'yes';
  return (
    <>
      <p className="m0 muted qlead">Pick one or both.</p>
      <div className="chips tap" role="group" aria-labelledby="fl-q" data-q="ex-what">
        {(
          [
            ['gym', 'Gym', gymOn],
            ['cardio', 'Cardio', cardioOn],
          ] as const
        ).map(([k, l, on]) => (
          <button
            key={k}
            type="button"
            className={`chip${on ? ' on' : ''}`}
            aria-pressed={on}
            onClick={() => set(k === 'gym' ? { ...d, gym: !on } : { ...d, cardio: on ? 'no' : 'yes' })}
          >
            {on ? <span aria-hidden="true">✓ </span> : null}
            {l}
          </button>
        ))}
      </div>
    </>
  );
}

const LEVELS: { v: NonNullable<F.ExDraft['level']>; l: string }[] = [
  { v: 'new', l: 'New' },
  { v: 'back', l: 'Back after 3 months or more' },
  { v: 'some', l: 'Some' },
  { v: 'experienced', l: 'Lots' },
];
const AIMS: { v: NonNullable<F.ExDraft['aim']>; l: string; meta?: string }[] = [
  { v: 'strength', l: 'Get stronger' },
  { v: 'muscle', l: 'Build muscle' },
  { v: 'general', l: 'General fitness' },
  { v: 'run', l: 'Help my running', meta: 'General fitness reps, heavier sets on one or two leg lifts' },
];
/** One of the gym's pages. A new place, kit, experience or workouts a week can rule the split out: it's chosen again.
 *  Tapping the answer already given moves on and changes nothing. */
function GymPage({ page, d, set, advance }: { page: F.GymPage; d: F.ExDraft; set: Set; advance: Set }): ReactNode {
  const reset = (p: Partial<F.ExDraft>): F.ExDraft => ({ ...d, ...p, split: d.split === 'own' ? 'own' : null }),
    g = gatesNow(),
    one = <T extends string | number>(
      items: readonly { v: T; l: string; meta?: string }[],
      value: T | null,
      to: (v: T) => F.ExDraft,
      chips = false,
    ): ReactNode => (
      <div data-q={Q[page]}>
        <OptionList
          items={items}
          value={value}
          chips={chips}
          onPick={(v) => set(to(v))}
          onDone={(v) => advance(to(v))}
        />
      </div>
    );
  if (page === 'gym-where')
    return one(
      [
        { v: 'gym' as const, l: 'Gym' },
        { v: 'home' as const, l: 'Home', meta: HOME_KIT },
      ],
      d.place,
      (v) => (v === d.place ? d : reset({ place: v })),
    );
  if (page === 'gym-equip') return one(EQUIPS, d.equip ?? null, (v) => (v === d.equip ? d : reset({ equip: v })));
  if (page === 'gym-level') {
    // At 65 and over (from the birth date) Some and Lots are built gentler: said, only then (D9).
    const age = ageNow(),
      older = age != null && age >= OLDER;
    return (
      <>
        {one(
          LEVELS.filter((x) => F.levelsOffered().includes(x.v)),
          d.level,
          (v) => (v === d.level ? d : reset({ level: v })),
        )}
        {g.noRun ? <p className="m0 muted">{HW.levelsFrom(g.noRun)}</p> : null}
        {older ? <p className="m0 muted">Gentler start at 65 and over</p> : null}
      </>
    );
  }
  if (page === 'gym-aim') return one(AIMS, d.aim ?? null, (v) => ({ ...d, aim: v }));
  if (page === 'gym-lifts')
    return one(
      [1, 2, 3, 4, 5, 6].map((n) => ({ v: n, l: String(n) })),
      d.lifts,
      (v) => (v === d.lifts ? d : reset({ lifts: v, gymDays: null, gymOffer: null })),
      true,
    );
  if (page === 'gym-split')
    return (
      <div data-q="split">
        <SplitPage
          a={F.trainerOf(d)}
          options={F.splitChoices(d)}
          value={d.split}
          onPick={(v) => set(v === d.split ? d : { ...d, split: v, gymOffer: null })}
          onDone={(v) => advance(v === d.split ? d : { ...d, split: v, gymOffer: null })}
        />
      </div>
    );
  return <GymDaysPage d={d} set={set} />;
}
/** The control each gym page's gap is about. */
const Q: Record<F.GymPage, string> = {
  'gym-where': 'place',
  'gym-equip': 'equip',
  'gym-level': 'level',
  'gym-aim': 'aim',
  'gym-lifts': 'lifts',
  'gym-split': 'split',
  'gym-days': 'gym-days',
};

/** "Which days, and what time?" (mockup 8): the split's days filled in, and the gym time when Your week is planned
 *  too (owner, 20 Dec: asked here, where the gym is; a session's length comes from the workouts). */
function GymDaysPage({ d, set }: { d: F.ExDraft; set: Set }): ReactNode {
  // C6: worked out on every look, so a fixed session placed later places the gym days again.
  const pl = F.gymPlacement(d),
    rn = F.setupNotes(d),
    offering = !!pl?.offers.length && ((!pl.fits && !d.gymDays) || !!d.gymOffer),
    k = d.split === 'own' ? F.splitChoices(d)[0] : d.split;
  return (
    <>
      {!d.gymDays && k ? (
        <p className="m0 muted qlead">Filled from {SPLITS[k].name}. Tap a day to change it.</p>
      ) : (
        <p className="m0 muted qlead">Tap a day to change it.</p>
      )}
      {/* C6: nothing fits round a fixed long or hard session: the layouts as equal rows, none picked. */}
      {offering && pl ? (
        <div className="f gymoffers">
          <p className="m0 muted">{pl.offerNote}</p>
          <ChoiceRows label="Ways to fit your gym days">
            {pl.offers.map((o) => (
              <RowBtn
                key={o.key}
                title={o.title}
                meta={o.line}
                checked={d.gymOffer?.pick === o.key}
                onClick={() => set(F.pickOffer(d, o))}
              />
            ))}
          </ChoiceRows>
        </div>
      ) : null}
      <Grp>
        {d.lifts && d.split && (!offering || d.gymOffer) ? (
          <GymDays
            label="Gym days"
            days={F.gymDaysOf(d)}
            n={d.lifts}
            words={F.gymWords(d)}
            {...(pl?.reason || (pl?.note && !rn.gym) ? { hint: pl.reason ?? pl.note ?? '' } : {})}
            onChange={(v) => set({ ...d, gymDays: v })}
          />
        ) : null}
        {areaOn('planner') ? (
          <div data-q="gym-time">
            <TimeField
              label="What time do you usually go?"
              value={d.gymTime ?? ''}
              onChange={(v) => set({ ...d, gymTime: v })}
            />
          </div>
        ) : null}
      </Grp>
      <RowNote n={rn.gym} set={set} />
    </>
  );
}

/** Cardio (running batch 1): your own week as a list of sessions, or a week suggested for you. */
function CardioPart({ d, set }: { d: F.ExDraft; set: Set }): ReactNode {
  const notes = F.suggestNotes(d),
    // C12: the suggested week, read-only, once its questions are answered.
    preview = F.suggestPreview(d),
    // C13 (Fable's Q1): what doesn't fit, one line with one fix on the row it concerns; never a block on Next.
    rn = F.setupNotes(d),
    // C12 (Fable's M10): switching My own week to Suggest says what goes, before anything changes.
    [asking, setAsking] = useState(false),
    g = gatesNow();
  return (
    <>
      <Grp title="Cardio" area="move">
        {/* Running batch 1 (owner, 18 Dec): your own week as a list of sessions, or a week suggested for you. */}
        <div className="f" data-q="cardio-way">
          <span aria-hidden="true">How you’ll plan it</span>
          <RadioGrid
            describedBy={d.cardioWay ? undefined : 'fl-cardio-way'}
            label="How you’ll plan it"
            items={[
              { v: 'own', l: 'My own week' },
              { v: 'suggest', l: 'Suggest a week for me' },
            ]}
            value={d.cardioWay ?? null}
            onPick={(v: 'own' | 'suggest') => {
              if (v === 'suggest' && d.cardioWay === 'own' && F.switchLoses(d)) {
                setAsking(true);
                return;
              }
              setAsking(false);
              set({ ...d, cardioWay: v });
            }}
          />
          {d.cardioWay ? null : (
            <small className="fhint" id="fl-cardio-way">
              Pick one
            </small>
          )}
          {asking && d.cardioWay === 'own' ? (
            <div className="callout switchnote" role="group" aria-label="Switch to a suggested week">
              {/* Review of C12–C16: heard as it appears, naming each thing that goes. */}
              <p className="m0" role="status">
                {F.switchNote(d)}
              </p>
              <div className="btns eq">
                <button
                  type="button"
                  className="btn tonal sm"
                  onClick={() => {
                    setAsking(false);
                    set({ ...d, cardioWay: 'suggest' });
                  }}
                >
                  Switch
                </button>
                <button type="button" className="btn tonal sm" onClick={() => setAsking(false)}>
                  Keep my own week
                </button>
              </div>
            </div>
          ) : null}
        </div>
        {d.cardioWay === 'own' ? (
          <OwnCardioList
            list={d.cardioList ?? []}
            extra={d.cardioExtra ?? []}
            set={(cardioList, cardioExtra, a, rf) =>
              set({
                ...d,
                cardioList,
                cardioExtra,
                ...(a ? { cardioRun: a } : {}),
                ...(rf ? { cardioRunFor: rf } : {}),
              })
            }
            ans={d.cardioRun ?? null}
            notes={rn.sessions}
            setDraft={set}
          />
        ) : d.cardioWay === 'suggest' ? (
          <>
            <div className="f" data-q="cardio-acts">
              <span className="flab" id="fl-cardio-acts">
                Which? (pick any)
              </span>
              <div className="chips tap" role="group" aria-labelledby="fl-cardio-acts">
                {CARDIO_ACTS.filter((x) => !(g.noRun && x.v === 'run')).map((x) => {
                  const on = !!d.cardioActs?.includes(x.v);
                  return (
                    <button
                      key={x.v}
                      type="button"
                      className={`chip${on ? ' on' : ''}`}
                      aria-pressed={on}
                      onClick={() =>
                        set({
                          ...d,
                          cardioActs: on
                            ? (d.cardioActs ?? []).filter((a) => a !== x.v)
                            : [...(d.cardioActs ?? []), x.v],
                        })
                      }
                    >
                      {x.l}
                    </button>
                  );
                })}
              </div>
            </div>
            {/* C9: the running question, when Run is picked (Fable's finding 3). */}
            {d.cardioActs?.includes('run') ? (
              <RunQuestion
                rows
                ans={d.cardioRun ?? null}
                setAns={(a) => set({ ...d, cardioRun: a })}
                rf={d.cardioRunFor ?? null}
                setRf={(v) => set({ ...d, cardioRunFor: v })}
              />
            ) : null}
            {/* C10 (Fable's D7, M4): the days suggestions can use, all on; a fixed session's day stays on. */}
            <TrainDays d={d} set={set} />
            {/* C10 (Fable's D6): fixed sessions, placed first and counted (carried across from My own week). */}
            <div className="f">
              <span className="flab">Fixed sessions</span>
            </div>
            <OwnCardioList
              list={d.cardioList ?? []}
              extra={d.cardioExtra ?? []}
              suggest
              set={(cardioList, cardioExtra) => set({ ...d, cardioList, cardioExtra })}
              notes={rn.sessions}
              setDraft={set}
            />
            <ChoiceField
              label="Sessions a week"
              items={nums(
                F.suggestFixed(d).length > 6 ? [1, 2, 3, 4, 5, 6, F.suggestFixed(d).length] : [1, 2, 3, 4, 5, 6],
              )}
              value={notes.shown ? String(notes.shown) : ''}
              {...(notes.sub ? { sub: notes.sub } : {})}
              onChange={(v) => set({ ...d, cardioPer: Math.min(6, Number(v)) })}
            />
            <RowNote n={rn.perWeek} set={set} />
            {/* C11 (Fable's D8): each activity's usual session, by time or distance, in place of one length. */}
            {(d.cardioActs ?? []).filter(isSport).map((a) => (
              <ChoiceField
                key={a}
                label={F.usualLabel(a)}
                items={F.usualChoices(a, d.cardioUsual?.[a])}
                value={F.usualValue(d.cardioUsual?.[a])}
                onChange={(v) => set({ ...d, cardioUsual: { ...(d.cardioUsual ?? {}), [a]: F.usualFrom(v) } })}
              />
            ))}
            {/* C11 (R3): the suggested week's totals, one line per activity, never added across them. */}
            {notes.totals.length ? (
              <div className="f">
                <span className="flab">
                  Each week
                  {notes.totals.map((x) => (
                    <small key={x} className="fsub">
                      {x}
                    </small>
                  ))}
                </span>
              </div>
            ) : null}
          </>
        ) : null}
      </Grp>
      {d.cardioWay === 'suggest' && preview ? (
        <Grp title="Suggested week">
          {/* C12 (Fable's Q2): read-only, changed by changing the answers above; "Edit as my own week" makes it a list. */}
          {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
          <ul className="prevwk" role="list">
            {preview.map((r) => (
              <li key={r.day}>
                <b>{DN[r.day]}</b>
                <span>{r.items.length ? r.items.join(', ') : 'Rest'}</span>
              </li>
            ))}
          </ul>
          <button type="button" className="btn text sm prevedit" onClick={() => set(F.editAsOwn(d))}>
            Edit as my own week
          </button>
        </Grp>
      ) : null}
    </>
  );
}

/**
 * Your own cardio week in set-up (running batch 1): each session a row ("Run 10 km", "Saturday · keep the same") that
 * opens the session editor, with remove, and "Add a session". Up to seven, and up to ten walks and Others besides
 * (C8: on several days or every day, outside the seven).
 */
function OwnCardioList({
  list,
  extra,
  set,
  ans,
  suggest = false,
  notes = {},
  setDraft,
}: {
  list: CardioSession[];
  /** C13: a note on a session's row, with its fix (a whole draft). */
  notes?: Record<string, F.RowNote>;
  setDraft?: (d: F.ExDraft) => void;
  extra: CardioExtra[];
  /** C10: Suggest a week's fixed sessions: set days only (an any-day or run/walk one from My own week isn't shown). */
  suggest?: boolean;
  /** The list and the walks and Others, with the starting question's answers when they were given just now. */
  set: (l: CardioSession[], x: CardioExtra[], ans?: RunAnswer, rf?: RunFor) => void;
  ans?: RunAnswer | null;
}): ReactNode {
  const id = useId(),
    // What's open: a fixed session (f) or a walk or Other (x) by its place, or a new one (at the end).
    [at, setAt] = useState<{ k: 'f' | 'x'; i: number }>({ k: 'f', i: -1 }),
    [opened, setOpened] = useState(0),
    pick = useRef<SessionPick>(() => ({ ok: false, problem: '' })),
    cur = at.k === 'f' && at.i >= 0 ? list[at.i] : undefined,
    curX = at.k === 'x' ? extra[at.i] : undefined,
    taken = new Set(list.filter((x, i) => !(at.k === 'f' && i === at.i) && !x.any).map((x) => x.day));
  usePageSheet(id, {
    title: cur ? ownTitle(cur) : curX ? extraTitle(curX) : 'Add a session',
    body: (
      <SessionEditor
        key={opened}
        start={cur}
        {...(curX ? { startExtra: curX } : {})}
        extras={list.length < 7 || extra.length < MAX_EXTRA_SESSIONS || !!curX}
        fixedOnly={suggest}
        taken={taken}
        pick={pick}
        run={{ ...(ans ? { ans } : {}), onLadder: ans != null && stageFor(ans) != null, noRun: !!gatesNow().noRun }}
      />
    ),
    set: () => {
      const got = pick.current();
      if (!got.ok) {
        fail(got.problem);
        return;
      }
      if ('x' in got) {
        const r = setExtra({ ...defaultCardio(today()), extra }, got.x);
        if (!r.ok) {
          fail(r.reason === 'too-many' ? 'Up to ten walks and others.' : 'Check the session.');
          return;
        }
        set(list, r.plan.extra ?? []);
        closeSheet();
        return;
      }
      const base: CardioPlan = {
          ...defaultCardio(today()),
          own: true,
          fixed: list.filter((_, i) => !(at.k === 'f' && i === at.i)),
        },
        r = setFixed(base, { ...got.s, ...(cur ? { id: cur.id } : {}) });
      if (!r.ok) {
        fail(r.reason === 'too-many' ? 'Up to seven sessions a week.' : 'Check the session.');
        return;
      }
      const next = [...list];
      const made =
        r.plan.fixed.find((x) => !list.some((y, i) => !(at.k === 'f' && i === at.i) && y.id === x.id)) ??
        r.plan.fixed.at(-1);
      if (!made) return;
      if (cur) next[at.i] = made;
      else next.push(made);
      set(next, extra, got.ans, got.rf);
      closeSheet();
    },
    setLabel: cur || curX ? 'Done' : 'Add',
  });
  useEffect(() => {
    if (opened) openSheet({ k: 'pick', id });
  }, [opened, id]);
  const open = (k: 'f' | 'x', i: number): void => {
    setAt({ k, i });
    setOpened((n) => n + 1);
  };
  const any = list.length + extra.length;
  return (
    <div className="list group" data-q="cardio-list">
      {list.map((x, i) =>
        suggest && (x.any || x.rw) ? null : (
          <div key={x.id} className={`row subjrow${notes[x.id] ? ' hasnote' : ''}`}>
            <button type="button" className="rowbtn" aria-haspopup="dialog" onClick={() => open('f', i)}>
              <span className="lbl">
                <span className="what">{ownTitle(x)}</span>
                <small>{ownMeta(x)}</small>
              </span>
            </button>
            <button
              type="button"
              className="iconbtn x"
              aria-label={`Remove ${ownTitle(x)}`}
              onClick={() =>
                set(
                  list.filter((_, j) => j !== i),
                  extra,
                )
              }
            >
              ×
            </button>
            {notes[x.id] && setDraft ? <RowNote n={notes[x.id] ?? null} set={setDraft} /> : null}
          </div>
        ),
      )}
      {extra.map((x, i) => (
        <div key={x.id} className={`row subjrow${notes[x.id] ? ' hasnote' : ''}`}>
          <button type="button" className="rowbtn" aria-haspopup="dialog" onClick={() => open('x', i)}>
            <span className="lbl">
              <span className="what">{extraTitle(x)}</span>
              <small>{extraMeta(x)}</small>
            </span>
          </button>
          <button
            type="button"
            className="iconbtn x"
            aria-label={`Remove ${extraTitle(x)}`}
            onClick={() =>
              set(
                list,
                extra.filter((_, j) => j !== i),
              )
            }
          >
            ×
          </button>
          {notes[x.id] && setDraft ? <RowNote n={notes[x.id] ?? null} set={setDraft} /> : null}
        </div>
      ))}
      {list.length < 7 || extra.length < MAX_EXTRA_SESSIONS ? (
        <button
          type="button"
          className="row rowb subjadd"
          aria-haspopup="dialog"
          onClick={() => open(list.length < 7 ? 'f' : 'x', list.length < 7 ? list.length : extra.length)}
        >
          <span className="lbl">
            <span className="what accent">+ {any ? 'Add another session' : 'Add a session'}</span>
          </span>
        </button>
      ) : null}
    </div>
  );
}

/** C13 (the approved mockup, screen 8): a note under a row, one line, with one text-button fix (44px). */
function RowNote({ n, set }: { n: F.RowNote | null; set: (d: F.ExDraft) => void }): ReactNode {
  if (!n) return null;
  return (
    <div className="rownote">
      <small role="status">{n.text}</small>
      {n.fix ? (
        <button type="button" className="btn text sm" onClick={() => set(n.fix?.to as F.ExDraft)}>
          {n.fix.label}
        </button>
      ) : null}
    </div>
  );
}

/**
 * C10 (Fable's D7, M4; the approved mockup, screen 6): "Days you can train", seven chips, all on until turned off.
 * Suggestions skip a day turned off; a fixed session's day stays on, and the line under the chips says why.
 */
function TrainDays({ d, set }: { d: F.ExDraft; set: (d: F.ExDraft) => void }): ReactNode {
  const id = useId(),
    fixedDays = new Set(F.suggestFixed(d).map((x) => x.day)),
    on = new Set(d.cardioDays ?? [0, 1, 2, 3, 4, 5, 6]),
    // Review of C8–C11: why a chip didn't change (a fixed session's day, or the last day on).
    [msg, setMsg] = useState<string | null>(null),
    reason = msg ?? F.suggestNotes(d).daysReason;
  return (
    <div className="f">
      <span className="flab" id={`${id}l`}>
        Days you can train
      </span>
      <DayChips
        label="Days you can train"
        labelledBy={`${id}l`}
        value={[0, 1, 2, 3, 4, 5, 6].filter((day) => on.has(day) || fixedDays.has(day))}
        onTap={(day) => {
          const r = F.toggleTrainDay(d, day);
          if ('msg' in r) setMsg(r.msg);
          else {
            setMsg(null);
            set(r.d);
          }
        }}
      />
      {reason ? (
        <small className="fhint" role="status">
          {reason}
        </small>
      ) : null}
    </div>
  );
}
