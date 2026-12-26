// The set-up flow's Exercise step (split from Flow.tsx, 20 Dec): its pages, Gym and Cardio, your own week and Suggest a
// week.
import { Grp } from './parts.tsx';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { dayFull, DN, today } from '../../../shared/model/dates.ts';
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
import { SessionEditor, type SessionPick } from '../../components/sheets/cardio.tsx';
import {
  RUN_ANSWERS,
  RUN_FOR,
  RUN_FOR_QUESTION,
  type RunAnswer,
  type RunFor,
  stageFor,
} from '../../../shared/model/runwalk.ts';
import { ownMeta, ownTitle } from '../train/Cardio.tsx';
import { extraMeta, extraTitle } from '../../lib/cardiowords.ts';
import { EQUIPS, OLDER, SPORT_CHOICES } from '../../../shared/model/trainer.ts';
import * as F from '../../lib/flow.ts';
import { areaOn, timesMode } from '../../lib/areas.ts';
import { SPLITS } from '../../../shared/model/splits.ts';
import { SplitPage } from './SplitPicker.tsx';
import { GymDays } from './GymDays.tsx';
import { KitList } from '../../components/KitList.tsx';
import { dbFrom } from '../../lib/kit.ts';
import type { HomeKit } from '../../../shared/model/library.ts';
import { DayChips } from '../../components/DayChips.tsx';
import { ChoiceRows, OptionList, RadioGrid, RowBtn } from '../../components/ui.tsx';
import { STRETCH_SIZES } from '../../lib/stretch.ts';
import { TimeField, usePageSheet } from '../../components/pickers.tsx';
import { ChevronRight } from '../../components/icons.tsx';
import { closeSheet, fail, openSheet } from '../../lib/ui.ts';
import { ageNow } from '../../lib/born.ts';

type Set = (d: F.ExDraft) => void;
/**
 * Exercise (onboarding redesign, 20 Dec; Fable's review M1, M2, S4, S5; mockups 4 to 8): a page per question.
 * "What do you want to plan?" first, then the gym's questions one a page (each moves on when tapped), its split, its
 * days and time, then Cardio.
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
  if (page === 'ex-what') return <WhatToPlan d={d} set={set} />;
  if (page === 'ex-stretch') return <StretchQuestion d={d} set={set} />;
  if (page.startsWith('gym-')) return <GymPage page={page as F.GymPage} d={d} set={set} advance={advance} />;
  return <CardioPage page={page} d={d} set={set} advance={advance} />;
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

/** Yoga batch C (Q9, mockup): "Stretch at the end of sessions?" No · 5 minutes · 10 minutes, nothing selected; Next
 *  with none is no step. */
function StretchQuestion({ d, set }: { d: F.ExDraft; set: Set }): ReactNode {
  return (
    <div data-q="ex-stretch">
      <RadioGrid
        className="seg tap"
        label="Stretch at the end of sessions?"
        items={STRETCH_SIZES}
        value={d.stretch ?? null}
        onPick={(v) => set({ ...d, stretch: v })}
      />
      <small>For flexibility. Optional.</small>
    </div>
  );
}

/** Experience and aims, each with one line under it (owner, 23 Dec: point 5). */
export const LEVELS: { v: NonNullable<F.ExDraft['level']>; l: string; meta: string }[] = [
  { v: 'new', l: 'New', meta: 'Never lifted, or only a little' },
  { v: 'back', l: 'Back after 3 months or more', meta: 'Lifted before, then stopped' },
  { v: 'some', l: 'Some', meta: 'Lifting regularly for under a year' },
  { v: 'experienced', l: 'Lots', meta: 'A year or more, and you know the main lifts' },
];
export const AIMS: { v: NonNullable<F.ExDraft['aim']>; l: string; meta: string }[] = [
  { v: 'strength', l: 'Get stronger', meta: 'Lift heavier; fewer reps, longer rests' },
  { v: 'muscle', l: 'Build muscle', meta: 'Bigger muscles; moderate weights, more sets' },
  { v: 'general', l: 'General fitness', meta: 'A bit of everything' },
  { v: 'run', l: 'Help with a sport', meta: 'Training around your matches or races' },
];
/** One of the gym's pages. A new place, kit, experience or workouts a week can rule the split out: it's chosen again.
 *  Tapping the answer already given moves on and changes nothing. */
function GymPage({ page, d, set, advance }: { page: F.GymPage; d: F.ExDraft; set: Set; advance: Set }): ReactNode {
  const reset = (p: Partial<F.ExDraft>): F.ExDraft => ({ ...d, ...p, split: d.split === 'own' ? 'own' : null }),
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
        { v: 'home' as const, l: 'Home' },
      ],
      d.place,
      (v) => (v === d.place ? d : reset({ place: v })),
    );
  if (page === 'gym-equip') return one(EQUIPS, d.equip ?? null, (v) => (v === d.equip ? d : reset({ equip: v })));
  // The home kit (home-kit plan, 20 Dec; mockups 1 and 3): pick all that apply, then Next. A change chooses the split
  // again, as a new place or experience does.
  if (page === 'gym-kit')
    return <KitPage d={d} set={(k, db) => set(k === d.kit ? { ...d, dbMax: db } : reset({ kit: k, dbMax: db }))} />;
  if (page === 'gym-level') {
    // At 65 and over (from the birth date) Some and Lots are built gentler: said, only then (D9).
    const age = ageNow(),
      older = age != null && age >= OLDER;
    return (
      <>
        {one(LEVELS, d.level, (v) => (v === d.level ? d : reset({ level: v })))}
        {older ? <p className="m0 muted">Gentler start at 65 and over</p> : null}
      </>
    );
  }
  if (page === 'gym-aim') return <AimPage d={d} set={set} advance={advance} />;
  if (page === 'gym-lifts')
    return one(
      [1, 2, 3, 4, 5, 6].map((n) => ({ v: n, l: String(n) })),
      d.lifts,
      (v) => (v === d.lifts ? d : reset({ lifts: v, gymDays: null, gymOffer: null })),
      true,
    );
  if (page === 'gym-split')
    return (
      <div className="sppage" data-q="split">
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
/**
 * "What's your aim?" (mockups 1 and 3, 21 Dec): "Help with a sport" opens "Which sport?" under it on the same page,
 * nothing picked, each answer saying what it sets. Team and Racket sport offer "Add your match or training days", the
 * session sheet at Something else with nothing filled in; skipping it changes nothing.
 */
export function AimPage({
  d,
  set,
  advance,
  labelledBy,
}: {
  d: F.ExDraft;
  set: Set;
  advance: Set;
  /** The aims' heading, when it isn't the page's question (the slim first run's "Main aim"). */
  labelledBy?: string;
}): ReactNode {
  const id = useId(),
    aimTo = (v: NonNullable<F.ExDraft['aim']>): F.ExDraft => (v === d.aim ? d : { ...d, aim: v, sport: null }),
    // A match added here is a set session: Cardio comes on to keep it (and shows it, as Something else).
    sheet = useSessionSheet(d, (n) =>
      set(
        d.cardio === 'yes' || !(n.cardioExtra ?? []).length
          ? n
          : { ...n, cardio: 'yes', cardioMore: F.MORE_ACTS.filter((m) => m === 'other' || d.cardioMore?.includes(m)) },
      ),
    );
  return (
    <>
      <div data-q="aim">
        <OptionList
          {...(labelledBy ? { labelledBy } : {})}
          items={AIMS}
          value={d.aim ?? null}
          onPick={(v) => set(aimTo(v))}
          onDone={(v) => advance(aimTo(v))}
        />
      </div>
      {d.aim === 'run' ? (
        <div className="f" data-q="sport">
          <span className="flab" id={id}>
            Which sport?
          </span>
          <OptionList
            labelledBy={id}
            items={SPORT_CHOICES}
            value={d.sport ?? null}
            onPick={(v) => set({ ...d, sport: v })}
            onDone={(v) => advance({ ...d, sport: v })}
          />
          {d.sport === 'team' || d.sport === 'racket' ? (
            <button
              type="button"
              className="btn text sm self-start"
              aria-haspopup="dialog"
              onClick={() => sheet.open('x', d.cardioExtra?.length ?? 0, undefined, 'other')}
            >
              Add your match or training days
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
/** "What do you have at home?": the rows, and the heaviest dumbbell kept as typed while it is typed. */
function KitPage({ d, set }: { d: F.ExDraft; set: (kit: HomeKit[] | null, db: number | null) => void }): ReactNode {
  const [db, setDb] = useState(d.dbMax ? String(d.dbMax) : '');
  return (
    <>
      <p className="m0 muted qlead">Pick all that apply. A sturdy chair and a rucksack count.</p>
      <KitList
        kit={d.kit ?? null}
        labelledBy="fl-q"
        onChange={(k) => set(k, k?.includes('dumbbells') ? dbFrom(db) : null)}
        db={{
          value: db,
          onChange: (v) => {
            setDb(v);
            set(d.kit ?? null, dbFrom(v));
          },
        }}
      />
    </>
  );
}
/** The control each gym page's gap is about. */
const Q: Record<F.GymPage, string> = {
  'gym-where': 'place',
  'gym-equip': 'equip',
  'gym-kit': 'kit',
  'gym-level': 'level',
  'gym-aim': 'aim',
  'gym-lifts': 'lifts',
  'gym-split': 'split',
  'gym-days': 'gym-days',
};

/** "Which days, and what time?" (mockup 8): the split's days filled in, and the gym time when Your week is planned
 *  too (owner, 20 Dec: asked here, where the gym is; a session's length comes from the workouts). */
function GymDaysPage({ d, set }: { d: F.ExDraft; set: Set }): ReactNode {
  // C6: worked out on every look, so a set session added later places the gym days again (the ways to fit them, when
  // nothing does, are on Cardio's Your week, where the sessions are).
  const n = F.exNow(d),
    pl = F.gymPlacement(n),
    rn = F.setupNotes(n),
    k = d.split === 'own' ? F.splitChoices(d)[0] : d.split;
  return (
    <>
      {!d.gymDays && k ? (
        <p className="m0 muted qlead">Filled from {SPLITS[k].name}. Tap a day to change it.</p>
      ) : (
        <p className="m0 muted qlead">Tap a day to change it.</p>
      )}
      <Grp>
        {d.lifts && d.split ? (
          <GymDays
            label="Gym days"
            days={F.gymDaysOf(d)}
            n={d.lifts}
            words={F.gymWords(d)}
            {...(pl?.reason || (pl?.note && !rn.gym) ? { hint: pl.reason ?? pl.note ?? '' } : {})}
            onChange={(v) => set({ ...d, gymDays: v })}
          />
        ) : null}
        {areaOn('planner') && timesMode() ? (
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

/* ---------- Cardio's pages (onboarding redesign, 20 Dec; Fable's review section 5, mockups 9 to 14) ---------- */
const ACTS: { v: Activity | F.MoreAct; l: string }[] = [
  { v: 'run', l: 'Run' },
  { v: 'cycle', l: 'Cycle' },
  { v: 'swim', l: 'Swim' },
  { v: 'row', l: 'Row' },
  // Walk left set-up (owner, 23 Dec: steps cover it); walks already planned keep working (Settings › Cardio).
  { v: 'class', l: 'A class' },
  { v: 'other', l: 'Something else' },
];
const isMore = (a: string): a is F.MoreAct => (F.MORE_ACTS as readonly string[]).includes(a);
/** One of Cardio's pages. */
function CardioPage({ page, d, set, advance }: { page: string; d: F.ExDraft; set: Set; advance: Set }): ReactNode {
  if (page === 'cardio-acts') return <CardioActs d={d} set={set} />;
  if (page === 'cardio-run') return <CardioRun d={d} set={set} advance={advance} />;
  if (page === 'cardio-set') return <CardioSet d={d} set={set} advance={advance} />;
  if (page === 'cardio-way') return <CardioWay d={d} set={set} advance={advance} />;
  if (page === 'cardio-days') return <CardioDays d={d} set={set} />;
  return <CardioWeek d={d} set={set} />;
}

/** "What cardio do you do, or want to do?" (mockup 9): pick any. */
function CardioActs({ d, set }: { d: F.ExDraft; set: Set }): ReactNode {
  const acts = d.cardioActs ?? [],
    more = d.cardioMore ?? [],
    // Walk left set-up's choices (23 Dec): shown only while a walk is planned, so it can be taken off.
    walk = more.includes('walk') || !!d.cardioExtra?.some((x) => x.act === 'walk');
  return (
    <>
      <p className="m0 muted qlead">Pick any.</p>
      <div className="chips tap" role="group" aria-labelledby="fl-q" data-q="cardio-acts">
        {[...ACTS.slice(0, 4), ...(walk ? [{ v: 'walk' as const, l: 'Walk' }] : []), ...ACTS.slice(4)].map((x) => {
          const on = isMore(x.v) ? more.includes(x.v) : acts.includes(x.v);
          return (
            <button
              key={x.v}
              type="button"
              className={`chip${on ? ' on' : ''}`}
              aria-pressed={on}
              onClick={() =>
                set(
                  isMore(x.v)
                    ? {
                        ...d,
                        cardioMore: F.MORE_ACTS.filter((m) => (m === x.v ? !on : more.includes(m))),
                      }
                    : { ...d, cardioActs: on ? acts.filter((a) => a !== x.v) : [...acts, x.v as Activity] },
                )
              }
            >
              {on ? <span aria-hidden="true">✓ </span> : null}
              {x.l}
            </button>
          );
        })}
      </div>
    </>
  );
}

/** The running question on its own page (mockup 10), with its one follow-up for 30 minutes or more. */
function CardioRun({ d, set, advance }: { d: F.ExDraft; set: Set; advance: Set }): ReactNode {
  const id = useId();
  return (
    <>
      <div data-q="cardio-run">
        <OptionList
          items={RUN_ANSWERS}
          value={d.cardioRun ?? null}
          onPick={(v) => set({ ...d, cardioRun: v })}
          onDone={(v) => advance({ ...d, cardioRun: v })}
        />
      </div>
      {d.cardioRun === '30' ? (
        <div className="f" data-q="cardio-run-for">
          <span className="flab" id={id}>
            {RUN_FOR_QUESTION}
          </span>
          <OptionList
            labelledBy={id}
            items={RUN_FOR}
            value={d.cardioRunFor ?? null}
            onPick={(v) => set({ ...d, cardioRunFor: v })}
            onDone={(v) => advance({ ...d, cardioRunFor: v })}
          />
        </div>
      ) : null}
    </>
  );
}

/** "Do you have sessions on set days?" (mockup 11): Yes opens the sheet, then the page lists them; a walk, a class or
 *  something else picked is a set session to add. */
function CardioSet({ d, set, advance }: { d: F.ExDraft; set: Set; advance: Set }): ReactNode {
  const [adding, setAdding] = useState(0),
    n = F.sessionsIn(d),
    listed = d.cardioSet === 'yes' || n > 0 || !!d.cardioMore?.length,
    rn = F.setupNotes(F.exNow(d));
  return (
    <>
      <p className="m0 muted qlead">A club night, a class, parkrun, five-a-side.</p>
      {n || d.cardioMore?.length ? null : (
        <div data-q="cardio-set">
          <OptionList
            items={[
              { v: 'no' as const, l: 'No' },
              { v: 'yes' as const, l: 'Yes, add them' },
            ]}
            value={d.cardioSet ?? null}
            onPick={(v) => {
              set({ ...d, cardioSet: v });
              if (v === 'yes') setAdding((k) => k + 1);
            }}
            onDone={(v) => {
              if (v === 'no') advance({ ...d, cardioSet: v });
            }}
          />
        </div>
      )}
      {listed ? (
        <>
          <h2 className="over">Your set sessions</h2>
          <OwnCardioList d={d} set={set} notes={rn.sessions} addNow={adding} />
        </>
      ) : null}
    </>
  );
}

/** "Shall Slancio suggest the rest of your week?" (mockup 13): in place of the fork. Just my own with nothing added
 *  asks for a session here. */
function CardioWay({ d, set, advance }: { d: F.ExDraft; set: Set; advance: Set }): ReactNode {
  const line = F.setLine(d),
    rn = F.setupNotes(F.exNow(d));
  return (
    <>
      {line ? <p className="m0 muted qlead">{line}</p> : null}
      <div data-q="cardio-way">
        <OptionList
          items={[
            { v: 'suggest' as const, l: 'Suggest sessions' },
            { v: 'own' as const, l: 'Just my own' },
          ]}
          value={d.cardioWay ?? null}
          onPick={(v) => set({ ...d, cardioWay: v })}
          onDone={(v) => advance({ ...d, cardioWay: v })}
        />
      </div>
      {d.cardioWay === 'own' && !F.sessionsIn(d) ? <OwnCardioList d={d} set={set} notes={rn.sessions} /> : null}
    </>
  );
}

/** "Your days and sessions" (mockup 13): the days you can train, sessions a week with the agreed line, and each
 *  activity's usual session (no suggested length: owner, 20 Dec). */
function CardioDays({ d, set }: { d: F.ExDraft; set: Set }): ReactNode {
  const id = useId(),
    notes = F.suggestNotes(d),
    ladder = !!d.cardioRun && stageFor(d.cardioRun) != null,
    many = F.suggestFixed(d).length;
  return (
    <>
      <Grp>
        {/* C10 (Fable's D7, M4): the days suggestions can use, all on; a fixed session's day stays on. */}
        <TrainDays d={d} set={set} />
      </Grp>
      <Grp>
        <div className="f" data-q="cardio-per">
          <span className="flab" id={`${id}p`}>
            Sessions a week
          </span>
          <OptionList
            chips
            labelledBy={`${id}p`}
            items={(many > 6 ? [1, 2, 3, 4, 5, 6, many] : [1, 2, 3, 4, 5, 6]).map((v) => ({ v, l: String(v) }))}
            value={notes.shown}
            onPick={(v) => set({ ...d, cardioPer: Math.min(6, v) })}
          />
          {notes.sub ? <small className="fhint">{notes.sub}</small> : null}
        </div>
      </Grp>
      {(d.cardioActs ?? []).filter(isSport).some((a) => !(a === 'run' && ladder)) ? (
        <Grp>
          {(d.cardioActs ?? [])
            .filter(isSport)
            .filter((a) => !(a === 'run' && ladder))
            .map((a) => (
              <div key={a} className="f" data-q={`usual-${a}`}>
                <span className="flab" id={`${id}${a}`}>
                  {F.usualLabel(a)}
                </span>
                <OptionList
                  chips
                  labelledBy={`${id}${a}`}
                  items={F.usualChoices(a, d.cardioUsual?.[a])}
                  value={F.usualValue(d.cardioUsual?.[a]) || null}
                  onPick={(v) => set({ ...d, cardioUsual: { ...(d.cardioUsual ?? {}), [a]: F.usualFrom(v) } })}
                />
              </div>
            ))}
        </Grp>
      ) : null}
    </>
  );
}

/**
 * "Your week" (mockup 14), Cardio's last page: Monday to Sunday with each day's gym and cardio, the notes by the day
 * they concern (each with its fix), what doesn't fit the gym days and the ways to fit them, and the week's totals.
 * Tapping a day changes it: your own week opens its session (or adds one that day); a suggested week asks first, then
 * becomes your own. "Looks right" saves.
 */
function CardioWeek({ d, set }: { d: F.ExDraft; set: Set }): ReactNode {
  const n = F.exNow(d),
    rows = F.weekPreview(d),
    rn = F.setupNotes(n),
    pl = F.gymPlacement(n),
    offering = !!pl?.offers.length && ((!pl.fits && !d.gymDays) || !!d.gymOffer),
    totals = F.weekTotals(d),
    sheet = useSessionSheet(d, set),
    [ask, setAsk] = useState<number | null>(null),
    [then, setThen] = useState<number | null>(null),
    // Each listed session's note, by its day.
    byDay = new Map<number, F.RowNote[]>();
  for (const [sid, note] of Object.entries(rn.sessions)) {
    const day =
      d.cardioList?.find((x) => x.id === sid)?.day ?? d.cardioExtra?.find((x) => x.id === sid)?.days[0] ?? null;
    if (day != null) byDay.set(day, [...(byDay.get(day) ?? []), note]);
  }
  // Race plans 6a, E2: a run left out, on the day it would have taken.
  for (const [day, note] of Object.entries(rn.days)) byDay.set(Number(day), [...(byDay.get(Number(day)) ?? []), note]);
  const hardTo = F.hardToLine(d);
  // A suggested week just made your own: open the day that was tapped.
  useEffect(() => {
    if (then != null && n.cardioWay === 'own') {
      sheet.openDay(then);
      setThen(null);
    }
  }, [then, n.cardioWay, sheet]);
  const tapDay = (day: number): void => {
    if (n.cardioWay === 'suggest') setAsk(day);
    else sheet.openDay(day);
  };
  return (
    <>
      <p className="m0 muted qlead">Tap a day to change it.</p>
      {pl?.reason ? <p className="m0 muted">{pl.reason}</p> : null}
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
      <RowNote n={rn.gym} set={set} />
      {ask != null ? (
        <div className="callout" role="group" aria-label="Change a day">
          <p className="m0" role="status">
            To change {dayFull(ask)}, Slancio stops suggesting and the week becomes your own.
          </p>
          <div className="btns eq">
            <button
              type="button"
              className="btn tonal sm"
              onClick={() => {
                setAsk(null);
                set(F.editAsOwn(d));
                setThen(ask);
              }}
            >
              Edit as my own week
            </button>
            <button type="button" className="btn tonal sm" onClick={() => setAsk(null)}>
              Keep the suggestion
            </button>
          </div>
        </div>
      ) : null}
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="list group wkrows" role="list">
        {rows.map((r) => (
          <li key={r.day} className={byDay.has(r.day) ? 'hasnote' : undefined}>
            <button type="button" className="row rowb" aria-haspopup="dialog" onClick={() => tapDay(r.day)}>
              <span className="lbl">
                <b>{DN[r.day]}</b>
                <span>{r.items.length ? r.items.join(' · ') : 'Rest'}</span>
              </span>
              <ChevronRight />
            </button>
            {(byDay.get(r.day) ?? []).map((x) => (
              <RowNote key={x.text} n={x} set={set} />
            ))}
          </li>
        ))}
      </ul>
      {hardTo ? <p className="m0 muted">{hardTo}</p> : null}
      {totals.length ? (
        <p className="m0 muted">
          Each week:{' '}
          {totals.map((x, i) => (
            <span key={x}>
              {i ? ', ' : ''}
              {x}
            </span>
          ))}
        </p>
      ) : null}
      <RowNote n={rn.perWeek} set={set} />
    </>
  );
}

/**
 * The session sheet in set-up (running batch 1; the lighter sheet, 20 Dec): add or change a set-day session, a walk or
 * something else, and with it the running question's answers when they were given there. `openDay` opens a day's
 * session, or adds one on that day.
 */
function useSessionSheet(
  d: F.ExDraft,
  set: Set,
): {
  open: (k: 'f' | 'x', i: number, day?: number, act?: Activity) => void;
  openDay: (day: number) => void;
} {
  const id = useId(),
    list = d.cardioList ?? [],
    extra = d.cardioExtra ?? [],
    ans = d.cardioRun ?? null,
    // What's open: a fixed session (f) or a walk or Other (x) by its place, or a new one (at the end).
    [at, setAt] = useState<{ k: 'f' | 'x'; i: number; day?: number; act?: Activity }>({ k: 'f', i: -1 }),
    [opened, setOpened] = useState(0),
    pick = useRef<SessionPick>(() => ({ ok: false, problem: '' })),
    cur = at.k === 'f' && at.i >= 0 ? list[at.i] : undefined,
    curX = at.k === 'x' ? extra[at.i] : undefined,
    taken = new Set(list.filter((x, i) => !(at.k === 'f' && i === at.i) && !x.any).map((x) => x.day)),
    put = (l: CardioSession[], x: CardioExtra[], a?: RunAnswer, rf?: RunFor): void =>
      set({
        ...d,
        cardioList: l,
        cardioExtra: x,
        ...(a ? { cardioRun: a } : {}),
        ...(rf ? { cardioRunFor: rf } : {}),
      });
  usePageSheet(id, {
    title: cur ? ownTitle(cur) : curX ? extraTitle(curX) : 'Add a session',
    body: (
      <SessionEditor
        key={opened}
        light
        askTime={timesMode()}
        start={cur}
        {...(curX ? { startExtra: curX } : {})}
        {...(at.day != null && !cur && !curX ? { day: at.day } : {})}
        {...(at.act && !cur && !curX ? { act: at.act } : {})}
        extras={list.length < 7 || extra.length < MAX_EXTRA_SESSIONS || !!curX}
        taken={taken}
        pick={pick}
        run={{ ...(ans ? { ans } : {}), onLadder: ans != null && stageFor(ans) != null }}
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
        put(list, r.plan.extra ?? []);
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
      put(next, extra, got.ans, got.rf);
      closeSheet();
    },
    setLabel: cur || curX ? 'Done' : 'Add',
  });
  useEffect(() => {
    if (opened) openSheet({ k: 'pick', id });
  }, [opened, id]);
  const open = (k: 'f' | 'x', i: number, day?: number, act?: Activity): void => {
    setAt({ k, i, ...(day != null ? { day } : {}), ...(act ? { act } : {}) });
    setOpened((x) => x + 1);
  };
  return {
    open,
    openDay: (day) => {
      const f = list.findIndex((x) => x.day === day && !x.any),
        x = extra.findIndex((e) => e.days.includes(day) && e.act === 'other');
      if (f >= 0) open('f', f);
      else if (x >= 0) open('x', x);
      else open(list.length < 7 ? 'f' : 'x', list.length < 7 ? list.length : extra.length, day);
    },
  };
}

/**
 * Your own cardio week in set-up (running batch 1): each session a row ("Run 10 km", "Saturday · keep the same") that
 * opens the session sheet, with remove, and "Add a session". Up to seven, and up to ten walks and Others besides (C8:
 * on several days or every day, outside the seven). `addNow` opens the sheet for a new one each time it goes up.
 */
/** A session's line with its time of day after its day ("Saturday · 10:00 · hard effort"), when it has one and the
 *  plan is by Days and times (Just the days shows no planned time). */
const withTime = (meta: string, at?: string): string => {
  if (!at || !timesMode()) return meta;
  const [day, ...rest] = meta.split(' · ');
  return [day, at, ...rest].filter(Boolean).join(' · ');
};
export function OwnCardioList({
  d,
  set,
  notes = {},
  addNow = 0,
}: {
  d: F.ExDraft;
  set: Set;
  /** C13: a note on a session's row, with its fix (a whole draft). */
  notes?: Record<string, F.RowNote>;
  addNow?: number;
}): ReactNode {
  const list = d.cardioList ?? [],
    extra = d.cardioExtra ?? [],
    sheet = useSessionSheet(d, set),
    any = list.length + extra.length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: opened once each time it goes up, not on each redraw
  useEffect(() => {
    if (addNow) sheet.open(list.length < 7 ? 'f' : 'x', list.length < 7 ? list.length : extra.length);
  }, [addNow]);
  const row = (key: string, title: string, meta: string, open: () => void, remove: () => void, said?: F.RowNote) => (
    <div key={key} className={`row subjrow${said ? ' hasnote' : ''}`}>
      <button type="button" className="rowbtn" aria-haspopup="dialog" onClick={open}>
        <span className="lbl">
          <span className="what">{title}</span>
          <small>{meta}</small>
        </span>
      </button>
      <button type="button" className="iconbtn x" aria-label={`Remove ${title}`} onClick={remove}>
        ×
      </button>
      {said ? <RowNote n={said} set={set} /> : null}
    </div>
  );
  return (
    <div className="list group" data-q="cardio-list">
      {list.map((x, i) =>
        row(
          x.id,
          ownTitle(x),
          withTime(ownMeta(x), x.at),
          () => sheet.open('f', i),
          () => set({ ...d, cardioList: list.filter((_, j) => j !== i) }),
          notes[x.id],
        ),
      )}
      {extra.map((x, i) =>
        row(
          x.id,
          extraTitle(x),
          withTime(extraMeta(x), x.at),
          () => sheet.open('x', i),
          () => set({ ...d, cardioExtra: extra.filter((_, j) => j !== i) }),
          notes[x.id],
        ),
      )}
      {list.length < 7 || extra.length < MAX_EXTRA_SESSIONS ? (
        <button
          type="button"
          className="row rowb subjadd"
          aria-haspopup="dialog"
          data-q="cardio-add"
          onClick={() => sheet.open(list.length < 7 ? 'f' : 'x', list.length < 7 ? list.length : extra.length)}
        >
          <span className="lbl">
            <span className="what accent">+ {any ? 'Add another' : 'Add a session'}</span>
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
