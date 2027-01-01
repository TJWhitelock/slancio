// Exercise › Your week (Option A, owner's decisions of 27 Dec; the approved mockup option-a.png): "What do you want to
// plan?", Your training week, Cardio, Set sessions and the week you can swap. The same pages in the first run, from
// Settings › Exercise and on the Exercise tab when it is switched on later. What they don't ask comes from
// lib/flow.ts fillExercise; the preview is the week as it will be saved.
import { type ReactNode, useEffect, useId, useState } from 'react';
import { dayFull, DN, fmtS } from '../../../shared/model/dates.ts';
import type { AbilityAct, Activity, Sport } from '../../../shared/model/cardio.ts';
import { RUN_FOR } from '../../../shared/model/runwalk.ts';
import { ABILITY_FOR_Q, ABILITY_Q, ABILITY_WORDS, abilityMeta } from '../../lib/cardiowords.ts';
import * as F from '../../lib/flow.ts';
import { closeSheet, openSheet } from '../../lib/ui.ts';
import { DayChips } from '../../components/DayChips.tsx';
import { Check, OptionList, RadioGrid, TickBox } from '../../components/ui.tsx';
import { PerActRows } from '../../components/PerActRows.tsx';
import { TimeField, usePageSheet } from '../../components/pickers.tsx';
import { OwnCardioList } from './ExerciseParts.tsx';
import { ChangeRow, WeekendTime } from './parts.tsx';
import { QuickRun } from './QuickSteps.tsx';
import { Stepper } from '../../components/Stepper.tsx';
import { SplitPage } from './SplitPicker.tsx';

type SetEx = (d: F.ExDraft) => void;
/** Common workout times, one tap each (set-up audit F10); none is picked for the person. */
const GYM_TIMES = ['07:00', '12:00', '18:00', '19:00'] as const;

/** "What do you want to plan?" (owner, 27 Dec): Weight training and Cardio, each with its line; tick one or both,
 *  nothing picked to start with. */
export function ExPlan({ d, set }: { d: F.ExDraft; set: SetEx }): ReactNode {
  const rows = [
    {
      k: 'gym' as const,
      l: 'Weight training',
      meta: 'Weights or bodyweight, at the gym or at home',
      on: d.gym === true,
    },
    { k: 'cardio' as const, l: 'Cardio', meta: 'Running, cycling, swimming, rowing, classes', on: d.cardio === 'yes' },
  ];
  return (
    <>
      <p className="m0 muted qlead">Pick one or both.</p>
      <div className="list group optlist" role="group" aria-labelledby="fl-q" data-q="ex-plan">
        {rows.map((r) => (
          <button
            key={r.k}
            type="button"
            className="row rowb"
            aria-pressed={r.on}
            aria-labelledby={`xp-${r.k}`}
            aria-describedby={`xp-${r.k}d`}
            onClick={() => set(F.pickPlan(d, r.k))}
          >
            <span className="lbl">
              <span className="what" id={`xp-${r.k}`}>
                {r.l}
              </span>
              <small id={`xp-${r.k}d`}>{r.meta}</small>
            </span>
            <TickBox on={r.on} />
          </button>
        ))}
      </div>
    </>
  );
}

/** Seven day chips with their label and the line saying what the answer changes (batch D; G5: "Days you could lift"
 *  and "Days you could do cardio", each blank to start with). */
function DaysField(p: {
  q: string;
  label: string;
  value: readonly number[] | null | undefined;
  line: string;
  onChange: (days: number[]) => void;
  /** A choice after "Every day" ("My days off", set-up audit C19); `alone`: while on, no day circle is (a rota's days
   *  off change each week). */
  more?: { l: string; on: boolean; onTap: () => void; alone?: boolean } | null;
}): ReactNode {
  const id = useId(),
    alone = !!p.more?.on && !!p.more.alone,
    all = (p.value ?? []).length === 7 && !alone;
  return (
    <div className="f" data-q={p.q}>
      <span className="flab" id={`${id}d`}>
        {p.label}
      </span>
      {/* "Every day" beside the day circles (set-up audit F10): one tap for seven. */}
      <DayChips
        label={p.label}
        labelledBy={`${id}d`}
        value={alone ? [] : [...(p.value ?? [])]}
        onTap={(day) => p.onChange(F.toggleDay(alone ? [] : p.value, day))}
        extras={[
          { l: 'Every day', on: all, onTap: () => p.onChange(all ? [] : [0, 1, 2, 3, 4, 5, 6]) },
          ...(p.more ? [{ l: p.more.l, on: p.more.on, onTap: p.more.onTap }] : []),
        ]}
      />
      <small className="fhint">{p.line}</small>
    </div>
  );
}
/** A time with its line under it (batch D): what it changes, read as the field's description; none when ''. */
function TimeQ(p: {
  q: string;
  label: string;
  value: string;
  line: string;
  optional?: boolean;
  onChange: (v: string) => void;
  /** Common times, one tap each (set-up audit F10). */
  chips?: readonly string[];
}): ReactNode {
  const id = useId();
  return (
    <div className="f" data-q={p.q}>
      <TimeField
        label={p.label}
        value={p.value}
        onChange={p.onChange}
        recall
        {...(p.chips ? { chips: p.chips } : {})}
        {...(p.line ? { describedBy: id } : {})}
        {...(p.optional ? { optional: true } : {})}
      />
      {p.line ? (
        <small className="fhint" id={id}>
          {p.line}
        </small>
      ) : null}
    </div>
  );
}
/** "Cardio start time" (batch D): planned cardio's time, optional; none is any time that day, and its line says so.
 *  With a planned cardio day at the weekend, "Different time at weekends" under it, as the gym's (31 Dec). */
function CardioTime({ d, set }: { d: F.ExDraft; set: SetEx }): ReactNode {
  return (
    <>
      <TimeQ
        q="cardio-time"
        label={F.cardioWeekendOn(d) ? 'Weekday cardio start time (optional)' : 'Cardio start time (optional)'}
        value={d.cardioTime ?? ''}
        line={F.cardioTimeLine(d)}
        optional
        onChange={(v) => set({ ...d, cardioTime: v })}
      />
      {F.weekendCardio(d) ? (
        <WeekendTime
          q="cardio"
          noun="cardio start time"
          value={d.cardioTimeWeekend ?? null}
          onChange={(v) => set({ ...d, cardioTimeWeekend: v })}
        />
      ) : null}
    </>
  );
}

/** Round chips for one answer, named by a label above them, with the line saying what the answer changes under them
 *  (batch D). */
function Chips<T extends string | number>(p: {
  q: string;
  label: string;
  items: readonly { v: T; l: string }[];
  value: T | null;
  onPick: (v: T) => void;
  line?: string | null;
}): ReactNode {
  const id = useId();
  return (
    <div className="f" data-q={p.q}>
      <span className="flab" id={id}>
        {p.label}
      </span>
      <OptionList chips labelledBy={id} items={p.items} value={p.value} onPick={p.onPick} />
      {p.line ? <small className="fhint">{p.line}</small> : null}
    </div>
  );
}

/** "Your training week" (mockup screen 1): the days you could lift, weight training sessions a week (exactly that
 *  many, D1), how long each workout lasts (D7), the split with Change, and the start time (optional). Only
 *  workouts: the cardio start time is on the Cardio page (Tom, 29 Dec). Each answer has one line under it saying what
 *  it changes (batch D, Tom's review item 6). */
export function LiftWeek({ d, set }: { d: F.ExDraft; set: SetEx }): ReactNode {
  return (
    <>
      <DaysField
        q="avail"
        label="Days you could lift"
        value={d.liftAvail}
        line={d.liftOff && F.offDaysNow() === 'rota' ? F.DAYS_OFF_LINE : F.LIFT_DAYS_LINE}
        onChange={(liftAvail) => set({ ...d, liftAvail, liftOff: false })}
        // With work hours known (Your day, asked first): the days off in one tap (set-up audit C19).
        more={
          F.offDaysNow()
            ? {
                l: 'My days off',
                on: F.daysOffPicked(d),
                onTap: () => set(F.pickDaysOff(d)),
                alone: F.offDaysNow() === 'rota',
              }
            : null
        }
      />
      <div data-q="lifts">
        <Stepper
          label="Weight training sessions a week"
          value={d.lifts == null ? null : F.liftsOf(d)}
          step={1}
          min={1}
          max={F.quickMax(d)}
          onChange={(n) => set({ ...d, lifts: n })}
        />
      </div>
      <small className="fhint">{F.liftsLine(d)}</small>
      <Chips
        q="lift-mins"
        label="How long"
        items={F.LIFT_MINS.map((v) => ({ v, l: `${v} min` }))}
        value={d.liftMins ?? null}
        onPick={(v) => set({ ...d, liftMins: v })}
        line={F.liftMinsLine(d)}
      />
      <SplitLine d={d} set={set} />
      {/* The workouts' time, always asked (31 Dec), optional (point 3b: none is any time that day), and another for the
          weekends when a workout falls on one (point 3). */}
      <TimeQ
        q="gym-time"
        label={F.gymWeekendOn(d) ? 'Weekday start time (optional)' : 'Start time (optional)'}
        value={d.gymTime ?? ''}
        line={F.gymTimeLine(d)}
        optional
        chips={GYM_TIMES}
        onChange={(v) => set({ ...d, gymTime: v })}
      />
      {F.weekendGym(d) ? (
        <WeekendTime q="gym" value={d.gymTimeWeekend ?? null} onChange={(v) => set({ ...d, gymTimeWeekend: v })} />
      ) : null}
    </>
  );
}

/** The split line (owner, 26 Dec): the split the sessions use and its days; Change opens "Your workouts" over the page,
 *  and a pick there stays while the sessions offer it. */
function SplitLine({ d, set }: { d: F.ExDraft; set: SetEx }): ReactNode {
  const id = useId(),
    line = F.quickSplit(d),
    q = F.fillExercise(d);
  usePageSheet(id, {
    title: 'Your workouts',
    body: line ? (
      <SplitPage
        a={F.trainerOf(q)}
        options={F.splitChoices(q)}
        value={line.key}
        noOwn
        {...(d.liftMins ? { length: d.liftMins } : {})}
        onPick={(v) => v !== 'own' && set(F.pickQuickSplit(d, v))}
        onDone={() => closeSheet()}
      />
    ) : null,
  });
  if (!line) return null;
  return (
    <div className="list group" data-q="split-line">
      {/* The split only: its days come with the cardio, on Your week (re-review: one source for the days). */}
      <ChangeRow what={`Workouts: ${line.name}`} line="" haspopup open={() => openSheet({ k: 'pick', id })} />
    </div>
  );
}

/** The cardio offered (Walk left: steps cover it; a class is a set session). */
const LIKES: { v: Activity | 'class'; l: string }[] = [
  { v: 'run', l: 'Run' },
  { v: 'cycle', l: 'Cycle' },
  { v: 'swim', l: 'Swim' },
  { v: 'row', l: 'Row' },
  { v: 'class', l: 'Classes' },
];
/** "Cardio" (mockup screen 2; D3, D4): the cardio you like, the run question with Run ticked (and its like for a ride,
 *  a swim or a row, M7), the days you could do cardio with a run, ride, swim or row (G5, Q2), then cardio sessions a
 *  week (set sessions apart, D2), how long each one is and
 *  the day of the longer one, each only when it applies, each with a line saying what it changes (batch D); with Days
 *  and times, the cardio start time (gym or not, Tom, 29 Dec); and in the first run, "Training for an event?". */
export function CardioStep({ d, set }: { d: F.ExDraft; set: SetEx }): ReactNode {
  const id = useId(),
    acts = d.cardioActs ?? [],
    more = d.cardioMore ?? [],
    sports = acts.length > 0;
  return (
    <>
      <div className="f">
        <span className="flab" id={`${id}c`}>
          Cardio you like
        </span>
        <div className="chips tap" role="group" aria-labelledby={`${id}c`} data-q="cardio-acts">
          {LIKES.map((x) => {
            const on = x.v === 'class' ? more.includes('class') : acts.includes(x.v);
            return (
              <button
                key={x.v}
                type="button"
                className={`chip${on ? ' on' : ''}`}
                aria-pressed={on}
                // Classes ticked answers Yes on Set sessions (the question says "classes on set days").
                onClick={() => set(x.v === 'class' ? F.likeClass(d, !on) : F.toggleAct(d, x.v as Activity))}
              >
                {on ? <span aria-hidden="true">✓ </span> : null}
                {x.l}
              </button>
            );
          })}
        </div>
      </div>
      {acts.includes('run') ? <QuickRun d={d} set={set} /> : null}
      {F.abilityActsOf(d).map((a) => (
        <AbilityQ key={a} a={a} d={d} set={set} />
      ))}
      {F.sportsPicked(d).length ? (
        <DaysField
          q="cardio-avail"
          label="Days you could do cardio"
          value={d.cardioAvail}
          line={F.cardioDaysLine(d)}
          onChange={(cardioAvail) => set({ ...d, cardioAvail })}
        />
      ) : null}
      {F.perActOf(d) ? (
        <PerActs d={d} set={set} />
      ) : sports ? (
        <>
          <div data-q="cardio-per">
            <Stepper
              label="Cardio sessions a week"
              value={d.cardioPer == null ? null : F.cardioPerOf(d)}
              step={1}
              min={1}
              // No more than the free days (review, 27 Dec): the line says so when it bites.
              max={Math.max(1, F.cardioMax(d))}
              onChange={(n) => set({ ...d, cardioPer: n })}
            />
          </div>
          <small className="fhint">{F.CARDIO_PER_LINE}</small>
          {F.cardioCapLine(d) ? <small className="fhint">{F.cardioCapLine(d)}</small> : null}
        </>
      ) : null}
      {F.cardioMinsAsked(d) ? (
        <Chips
          q="cardio-mins"
          label="Each one lasts about"
          items={F.CARDIO_MINS.map((v) => ({ v, l: `${v} min` }))}
          value={d.cardioMins ?? null}
          onPick={(v) => set({ ...d, cardioMins: v })}
          line={F.cardioMinsLine(d)}
        />
      ) : null}
      {F.longAsked(d) ? (
        <Chips
          q="cardio-long"
          label="A longer one on"
          items={F.longOptions(d)}
          value={d.cardioLong ?? null}
          onPick={(v) => set({ ...d, cardioLong: v, longPicked: null })}
          line={F.longLine(d)}
        />
      ) : null}
      {F.cardioTimeOn(d) ? <CardioTime d={d} set={set} /> : null}
      {F.eventRowOn(d) ? <EventRow /> : null}
    </>
  );
}
/** M7 (F2): the run question for a ride, a swim or a row, one tap, with its follow-up for 30 minutes or more; each
 *  answer under 30 says it starts with easy sessions. */
function AbilityQ({ a, d, set }: { a: AbilityAct; d: F.ExDraft; set: SetEx }): ReactNode {
  const id = useId(),
    ans = d.cardioAbility?.[a] ?? null;
  return (
    <>
      <div className="f" data-q={`cardio-ab-${a}`}>
        <span className="flab" id={`${id}q`}>
          {ABILITY_Q[a]}
        </span>
        <OptionList
          labelledBy={`${id}q`}
          items={ABILITY_WORDS.map((x) => ({ ...x, ...(abilityMeta(x.v) ? { meta: abilityMeta(x.v) } : {}) }))}
          value={ans}
          onPick={(v) => set(F.setAbility(d, a, v))}
        />
      </div>
      {ans === '30' ? (
        <div className="f" data-q={`cardio-ab-for-${a}`}>
          <span className="flab" id={`${id}f`}>
            {ABILITY_FOR_Q[a]}
          </span>
          <OptionList
            labelledBy={`${id}f`}
            items={RUN_FOR}
            value={d.cardioAbilityFor?.[a] ?? null}
            onPick={(v) => set(F.setAbilityFor(d, a, v))}
          />
        </div>
      ) : null}
    </>
  );
}
/** "Sessions a week" with several activities (batch G, Tom's review item 7; the approved mockup's frame (b)): a stepper
 *  for each, its usual length under its name (optional: Choose opens the lengths), how many in all and the room the
 *  days you could do cardio have; the plus stops at that room. */
function PerActs({ d, set }: { d: F.ExDraft; set: SetEx }): ReactNode {
  const id = useId(),
    per = F.perActOf(d) ?? {},
    tot = F.perTotalLine(d),
    [which, setWhich] = useState<Sport | null>(null),
    // Each tap counts (M2, 31 Dec): the sheet opens once this row's activity is drawn, not one tap behind.
    [opened, setOpened] = useState(0);
  usePageSheet(id, {
    title: which ? `${F.ACT_NAME[which]}: usual length` : 'Usual length',
    body: which ? (
      <OptionList
        labelledBy={`${id}h`}
        items={[...F.CARDIO_MINS.map((v) => ({ v: String(v), l: `${v} min` })), { v: 'none', l: 'Not set' }]}
        value={d.cardioUsual?.[which]?.mins != null ? String(d.cardioUsual[which]?.mins) : null}
        onPick={(v) => set(F.setUsualMins(d, which, v === 'none' ? null : Number(v)))}
        onDone={() => closeSheet()}
      />
    ) : null,
  });
  useEffect(() => {
    if (opened) openSheet({ k: 'pick', id });
  }, [opened, id]);
  return (
    <div className="f" data-q="cardio-per">
      <span className="flab" id={`${id}l`}>
        Sessions a week
      </span>
      <PerActRows
        labelledBy={`${id}l`}
        per={per}
        acts={F.sportsPicked(d)}
        room={F.cardioMax(d)}
        most={(a) => F.perMost(d, a)}
        usual={(a) => `Usual length: ${F.usualWords(d, a)}`}
        onUsual={(a) => {
          setWhich(a);
          setOpened((n) => n + 1);
        }}
        onChange={(a, n) => set(F.setPerAct(d, a, n))}
      />
      {tot ? (
        <div className="pertot">
          <small>{tot.all}</small>
          <small>{tot.room}</small>
        </div>
      ) : null}
      {tot?.over ? (
        <small className="fhint" role="status">
          {tot.over}
        </small>
      ) : null}
      <small className="fhint">{F.CARDIO_PER_LINE}</small>
      <span hidden id={`${id}h`}>
        Usual length
      </span>
    </div>
  );
}
/** "Training for an event? Set it up after this." (batch D; Fable's 28 Dec research, change 1): a tap ticks the wish,
 *  and Your first week opens the goal sheet once set-up is saved. Nothing about the goal is asked here. */
function EventRow(): ReactNode {
  const on = F.eventWanted();
  return (
    <div className="list group optlist" data-q="event">
      <button
        type="button"
        className="row rowb"
        aria-pressed={on}
        aria-labelledby="xp-event"
        aria-describedby="xp-eventd"
        onClick={() => F.wantEvent(!on)}
      >
        <span className="lbl">
          <span className="what" id="xp-event">
            Training for an event?
          </span>
          <small id="xp-eventd">Set it up after this.</small>
        </span>
        {/* An empty box when not ticked, so it reads as a choice to tap (persona round 2, item 7). */}
        {on ? (
          <span className="mark">
            <Check />
          </span>
        ) : (
          <span className="mark off" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

/** What a set session is (Tom, 01:46): something already done on a fixed day that the plan works round, not the plan's
 *  own long session ("A longer one on" on the Cardio page). */
const SETS_Q = 'Anything you already do on a fixed day?',
  SETS_LINE = 'Matches, club runs or classes. Your plan works round them.';
/** "Set sessions" (mockup screen 3): anything already done on a fixed day (matches, club runs or classes), which the
 *  plan works round; Yes lists them with "+ Add a session". No keeps them for Yes again, unused. */
export function SetSessions({ d, set }: { d: F.ExDraft; set: SetEx }): ReactNode {
  const id = useId();
  return (
    <>
      <div className="f" data-q="cardio-set">
        {/* The question in words on screen (fine comb 31 Dec, L3), as the other set-up questions have it. */}
        <span className="flab" aria-hidden="true">
          {SETS_Q}
        </span>
        <small className="fhint" id={`${id}l`}>
          {SETS_LINE}
        </small>
        <RadioGrid
          label={SETS_Q}
          describedBy={`${id}l`}
          className="seg tap"
          items={[
            { v: 'no' as const, l: 'No' },
            { v: 'yes' as const, l: 'Yes, add them' },
          ]}
          value={d.cardioSet ?? null}
          onPick={(v) => set(F.setAnswer(d, v))}
        />
      </div>
      {F.quickSets(d) ? <OwnCardioList d={d} set={set} /> : null}
      {F.cardioCutLine(d) ? <small className="fhint">{F.cardioCutLine(d)}</small> : null}
    </>
  );
}

/**
 * "Your week" (mockup screens 4 and 5): Monday to Sunday as it will be saved, each day's workout with its real
 * minutes, its cardio or set session, or Rest, with Swap where another day can take what it holds and give it what
 * that day can take (G5: weights on a day you could lift, cardio on a day you could do cardio). Swap offers each other
 * kind of day, naming the day it swaps with (D5); counts stay. What a swap changed is said in one line (D6).
 */
export function WeekPreview({ d, set }: { d: F.ExDraft; set: SetEx }): ReactNode {
  const id = useId(),
    w = F.previewWeek(d),
    [day, setDay] = useState<number | null>(null),
    // Opened once drawn with the day tapped (as the session sheet is), so the sheet never shows the day before.
    [opened, setOpened] = useState(0),
    opts = day == null ? [] : F.swapOptions(d, day);
  useEffect(() => {
    if (opened) openSheet({ k: 'pick', id });
  }, [opened, id]);
  usePageSheet(id, {
    title: day == null ? 'Swap' : dayFull(day),
    body:
      day == null ? null : (
        <OptionList
          labelledBy="sheet-title"
          items={opts.map((o) => ({
            v: o.kind,
            l: o.label,
            ...(o.with != null ? { meta: `Swaps with ${dayFull(o.with)}` } : {}),
          }))}
          value={opts.find((o) => o.with == null)?.kind ?? null}
          onPick={(k) => {
            const o = opts.find((x) => x.kind === k);
            if (o?.with != null) set(F.swapDays(d, day, o.with));
            closeSheet();
          }}
        />
      ),
  });
  return (
    <>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="group ywrows" role="list" aria-label="Your week" data-q="week">
        {w.days.map((x) => (
          <li key={x.day} className="ywrow">
            <b className="ywday">
              {DN[x.day]}
              <small className="fwdate">{fmtS(x.date)}</small>
            </b>
            <span className="ywwhat">
              {x.items.map((it, i) => (
                <span key={`${it.pill}${i}`} className="ywitem">
                  <span className={`ywpill p-${it.cls}`}>{it.pill}</span>
                  {it.line ? <small>{it.line}</small> : null}
                </span>
              ))}
            </span>
            {x.swap ? (
              <button
                type="button"
                className="btn text sm ywswap"
                aria-haspopup="dialog"
                aria-label={`Swap ${dayFull(x.day)}`}
                onClick={() => {
                  setDay(x.day);
                  setOpened((n) => n + 1);
                }}
              >
                Swap
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="m0 ywsum" role="status">
        {w.summary}
      </p>
      {/* Why the days fall there (batch D, Tom's review item 12), only when it holds for this week. */}
      {w.why ? <p className="m0 ywwhy">{w.why}</p> : null}
      {w.notes.map((n) => (
        <p key={n} className="m0 muted" role="status">
          {n}
        </p>
      ))}
      {/* Kept clear of work (set-up audit W5): a workout in a shift moves, or is left off, said here. */}
      {F.workNotes(d).map((n) => (
        <p key={n} className="m0 muted">
          {n}
        </p>
      ))}
    </>
  );
}
