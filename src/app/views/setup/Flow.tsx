// First run phase 1 (15 Dec): the set-up flow after About you, one area per screen (lib/flow.ts), then the last look.
// Every question starts unanswered; Next says what is missing. No Later, no toasts inside the flow.
import { loadNotes } from '../../lib/loadnotes.ts';
import { unitsNow } from '../../lib/units.ts';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ALLERGEN_NAME, ALLERGENS, type Allergen } from '../../../shared/model/meals.ts';
import { DIET_NAME } from '../../../shared/model/diet.ts';
import type { Diet } from '../../../shared/model/prefs.ts';
import type { SetupArea } from '../../../shared/model/types.ts';
import { dayFull, wkStart, today } from '../../../shared/model/dates.ts';
import { MAX_NAME } from '../../../shared/model/validate.ts';
import { cfg } from '../../lib/docs.ts';
import { exerciseOf } from '../../../shared/model/exerciseplan.ts';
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
import type { Equip } from '../../../shared/model/library.ts';
import { EQUIPS, HOME_KIT, OLDER } from '../../../shared/model/trainer.ts';
import * as F from '../../lib/flow.ts';
import { SplitField } from './SplitPicker.tsx';
import { GymDays } from './GymDays.tsx';
import { WeighInChoice } from '../../components/WeighIn.tsx';
import { dateLimits } from '../../lib/pickers.ts';
import { AIM, DAY, type DayKind, SESSIONS, type Sessions } from '../../lib/setup.ts';
import { CalcResult, KeepSwitch, paceItems } from '../../components/CalcParts.tsx';
import { studyPlans } from '../../lib/studyplans.ts';
import { targetText } from '../../lib/studyview.ts';
import { ChoiceRows, Input, RadioGrid, RowBtn } from '../../components/ui.tsx';
import {
  BornField,
  ChoiceField,
  DateField,
  DurationField,
  durText,
  TickListField,
  TimeField,
  usePageSheet,
} from '../../components/pickers.tsx';
import { closeSheet, fail, openSheet } from '../../lib/ui.ts';
import { Minus, Plus } from '../../components/icons.tsx';
import { MAX_PLANS, monthShare } from '../../../shared/model/studyplans.ts';
import { DN } from '../../../shared/model/dates.ts';
import { ageFrom, ageNow } from '../../lib/born.ts';
import { WorkEditor } from '../../components/WorkEditor.tsx';
import { DayPicker, Num } from '../onboarding/fields.tsx';
import { KcalAsk } from '../../components/KcalAsk.tsx';
import { kcalCheck, kcalInUse } from '../../lib/kcalfloor.ts';
import { aimsFor, gatesNow, holdFloor, kcalRuleNow, noLossFor } from '../../lib/health.ts';
import * as HW from '../../lib/healthwords.ts';
import { HealthStep } from './Health.tsx';
import { WeekGrid, withWork } from './AreaSetup.tsx';
import { workNow } from '../../lib/workplan.ts';

const NAME: Record<SetupArea, string> = {
  exercise: 'Exercise',
  diet: 'Nutrition',
  study: 'Study',
  planner: 'Your week',
};
const DIET_ORDER: readonly Diet[] = ['any', 'pescatarian', 'vegetarian', 'vegan'];
const dietLabel = (d: Diet): string => (d === 'any' ? 'Everything' : DIET_NAME[d]);

/** Questions that belong together as one surface split by hairlines, as in Settings, with an optional overline
 *  (owner, 17 Dec: the recommended mockup, "setup-grouped-rows"). A picker is a row, its answer on the right; chips and
 *  segmented choices sit full width inside the group. */
function Grp({ title, area, children }: { title?: string; area?: 'gym' | 'move'; children: ReactNode }): ReactNode {
  return (
    <div className="fsec">
      {/* Gym and Cardio carry the Exercise tab's colours (owner, 18 Dec): lifts and cardio told apart the same way. */}
      {title ? (
        <h2 className={`over${area ? ` secdot a-${area}` : ''}`}>
          {area ? <span className="sdot" aria-hidden="true" /> : null}
          {title}
        </h2>
      ) : null}
      <div className="group fgroup">{children}</div>
    </div>
  );
}

/** A one-of choice laid out as a full-width segmented row (44px or more to tap). */
function Seg<T extends string | number>(p: {
  label: string;
  items: readonly { v: T; l: string }[];
  value: T | null;
  onPick: (v: T) => void;
  wrap?: boolean;
}): ReactNode {
  return (
    <div className="f">
      <span className="flab" aria-hidden="true">
        {p.label}
      </span>
      {/* Many or long choices wrap as chips (as About you's Sex); a few short ones are a segmented row. */}
      <RadioGrid
        label={p.label}
        items={p.items}
        value={p.value}
        onPick={p.onPick}
        {...(p.wrap ? { wrap: true } : { className: 'seg tap' })}
      />
    </div>
  );
}

const CARDIO_ACTS: { v: Activity; l: string }[] = [
  { v: 'run', l: 'Run' },
  { v: 'cycle', l: 'Cycle' },
  { v: 'swim', l: 'Swim' },
  { v: 'row', l: 'Row' },
];

/** A list of numbers as a picker's choices ("3"). */
const nums = (xs: readonly number[], l: (n: number) => string = String): { v: string; l: string }[] =>
  xs.map((n) => ({ v: String(n), l: l(n) }));

/**
 * Exercise (owner, 18 Dec: the recommended mockup, option A): "What do you want to plan?" first, then Gym and Cardio
 * as two sections marked with the Exercise tab's colours, each answer a row that opens its list. Once a split is
 * picked it shows as one card with Change. Steps are asked in Habits; Extra glute work is gone.
 */
function ExerciseStep({ d, set }: { d: F.ExDraft; set: (d: F.ExDraft) => void }): ReactNode {
  const choices = F.splitChoices(d),
    // A new choice of workouts, place or experience can rule the split out: it's chosen again.
    reset = (p: Partial<F.ExDraft>): F.ExDraft => ({ ...d, ...p, split: d.split === 'own' ? 'own' : null }),
    gymOn = d.gym === true,
    cardioOn = d.cardio === 'yes',
    // At 65 and over (from the birth date) Some and Lots are built gentler: the row says so, only then (D9).
    age = ageNow(),
    older = age != null && age >= OLDER,
    // C6: worked out on every look, so a fixed session added below places the gym days again.
    pl = F.gymPlacement(d),
    // C10: what Suggest a week's rows say.
    notes = F.suggestNotes(d),
    offering = !!pl?.offers.length && ((!pl.fits && !d.gymDays) || !!d.gymOffer),
    // C12: the suggested week, read-only, once its questions are answered.
    preview = F.suggestPreview(d),
    // C13 (Fable's Q1): what doesn't fit, one line with one fix on the row it concerns; never a block on Next.
    rn = F.setupNotes(d),
    // C12 (Fable's M10): switching My own week to Suggest says what goes, before anything changes.
    [asking, setAsking] = useState(false),
    // Health answers (20 Dec, Mockup 3): under a stop, the stop line and your own week only.
    g = gatesNow();
  if (g.stop)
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
  return (
    <>
      <Grp>
        <div className="f">
          <span className="flab" id="fl-ex-what">
            What do you want to plan?
          </span>
          <div className="chips" role="group" aria-labelledby="fl-ex-what">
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
        </div>
      </Grp>
      {gymOn ? (
        <Grp title="Gym" area="gym">
          <ChoiceField
            label="Workouts a week"
            items={nums([1, 2, 3, 4, 5, 6])}
            value={d.lifts ? String(d.lifts) : ''}
            onChange={(v) => set(reset({ lifts: Number(v), gymDays: null, gymOffer: null }))}
          />
          <ChoiceField
            label="Where"
            items={[
              { v: 'gym', l: 'Gym' },
              { v: 'home', l: 'Home' },
            ]}
            note={HOME_KIT}
            {...(d.place === 'home' ? { sub: HOME_KIT } : {})}
            value={d.place ?? ''}
            onChange={(v) => set(reset({ place: v as F.Place }))}
          />
          {d.place === 'gym' ? (
            <ChoiceField
              label="Equipment"
              items={EQUIPS.map((x) => ({ v: x.v, l: x.l }))}
              value={d.equip ?? 'mix'}
              onChange={(v) => set(reset({ equip: v as Equip }))}
            />
          ) : null}
          <ChoiceField
            label="Experience"
            items={[
              { v: 'new' as const, l: 'New' },
              { v: 'back' as const, l: 'Back after 3 months or more' },
              { v: 'some' as const, l: 'Some' },
              { v: 'experienced' as const, l: 'Lots' },
            ].filter((x) => F.levelsOffered().includes(x.v))}
            {...(g.noRun ? { note: HW.levelsFrom(g.noRun) } : {})}
            {...(older ? { sub: 'Gentler start at 65 and over' } : {})}
            value={d.level ?? ''}
            onChange={(v) => set(reset({ level: v as NonNullable<F.ExDraft['level']> }))}
          />
          <ChoiceField
            label="Aim"
            items={[
              { v: 'strength', l: 'Get stronger' },
              { v: 'muscle', l: 'Build muscle' },
              { v: 'general', l: 'General fitness' },
              { v: 'run', l: 'Help my running' },
            ]}
            {...(d.aim === 'run' ? { sub: 'General fitness reps, heavier sets on one or two leg lifts' } : {})}
            value={d.aim ?? ''}
            onChange={(v) => set({ ...d, aim: v as NonNullable<F.ExDraft['aim']> })}
          />
          {d.lifts && d.place && d.level && d.aim ? (
            <SplitField
              a={F.trainerOf(d)}
              options={choices}
              value={d.split}
              onPick={(v) => set({ ...d, split: v, gymOffer: null })}
            />
          ) : null}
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
          <RowNote n={rn.gym} set={set} />
        </Grp>
      ) : null}
      {cardioOn ? (
        <Grp title="Cardio" area="move">
          {/* Running batch 1 (owner, 18 Dec): your own week as a list of sessions, or a week suggested for you. */}
          <div className="f">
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
              <div className="f">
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
      ) : null}
      {cardioOn && d.cardioWay === 'suggest' && preview ? (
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
    <div className="list group">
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
      <div className="chips days" role="group" aria-labelledby={`${id}l`}>
        {[1, 2, 3, 4, 5, 6, 0].map((day) => {
          const pressed = on.has(day) || fixedDays.has(day);
          return (
            <button
              key={day}
              type="button"
              className={`chip${pressed ? ' on' : ''}`}
              aria-pressed={pressed}
              aria-label={dayFull(day)}
              onClick={() => {
                const r = F.toggleTrainDay(d, day);
                if ('msg' in r) setMsg(r.msg);
                else {
                  setMsg(null);
                  set(r.d);
                }
              }}
            >
              {DN[day]}
            </button>
          );
        })}
      </div>
      {reason ? (
        <small className="fhint" role="status">
          {reason}
        </small>
      ) : null}
    </div>
  );
}

/** Height and weight in the units the person uses (owner, 16 Dec): cm or feet and inches, kg or stone and pounds.
 *  Kept in cm and kg. */
function BodyUnits({ d, set }: { d: F.DietDraft; set: (d: F.DietDraft) => void }): ReactNode {
  // Starting from Settings → Units (16 Dec); what is picked here fills that in.
  const hu = d.hUnit ?? unitsNow().h,
    wu = d.wUnit ?? (unitsNow().w === 'kg' ? 'kg' : 'st');
  return (
    <>
      <Seg
        label="Height in"
        items={[
          { v: 'cm', l: 'cm' },
          { v: 'ft', l: 'ft and in' },
        ]}
        value={hu}
        onPick={(v: 'cm' | 'ft') => set({ ...d, hUnit: v, height: null, ft: null, inch: null })}
      />
      {hu === 'cm' ? (
        <Num label="Height (cm)" value={d.height ?? 0} blank onChange={(v) => set({ ...d, height: v })} max={250} />
      ) : (
        <>
          <Num
            label="Feet"
            value={d.ft ?? 0}
            blank
            onChange={(v) => set({ ...d, ft: v, height: F.fromFeet(v, d.inch) })}
            max={8}
          />
          <Num
            label="Inches"
            value={d.inch ?? 0}
            blank
            onChange={(v) => set({ ...d, inch: v, height: F.fromFeet(d.ft, v) })}
            step="0.1"
            max={11.9}
          />
        </>
      )}
      <Seg
        label="Weight in"
        items={[
          { v: 'kg', l: 'kg' },
          { v: 'st', l: 'st and lb' },
        ]}
        value={wu}
        onPick={(v: 'kg' | 'st') => set({ ...d, wUnit: v, weight: null, st: null, lb: null })}
      />
      {wu === 'kg' ? (
        <Num label="Weight (kg)" value={d.weight ?? 0} blank onChange={(v) => set({ ...d, weight: v })} max={400} />
      ) : (
        <>
          <Num
            label="Stone"
            value={d.st ?? 0}
            blank
            onChange={(v) => set({ ...d, st: v, weight: F.fromStone(v, d.lb) })}
            max={60}
          />
          <Num
            label="Pounds"
            value={d.lb ?? 0}
            blank
            onChange={(v) => set({ ...d, lb: v, weight: F.fromStone(d.st, v) })}
            step="0.1"
            max={13.9}
          />
        </>
      )}
    </>
  );
}

/** How food is logged (owner, 18 Dec): "Tick it's done" or "Track macros", a plain two-way choice with one line on the
 *  one picked (16:14: the cards didn't look like a choice). */
const FOOD_LOG: { v: 'meals' | 'mfp'; t: string; d: string }[] = [
  { v: 'meals', t: 'Tick it’s done', d: 'Tick each meal when you’ve had it.' },
  { v: 'mfp', t: 'Track macros', d: 'Calories and protein, by the day or meal by meal.' },
];
function FoodLog({
  value,
  onPick,
  kcal = true,
}: {
  value: 'meals' | 'mfp' | null;
  onPick: (v: 'meals' | 'mfp') => void;
  /** Calories off (health answers, 20 Dec): Track macros is protein, by the day or meal by meal. */
  kcal?: boolean;
}): ReactNode {
  const said0 = FOOD_LOG.find((x) => x.v === value),
    said = said0 && !kcal && said0.v === 'mfp' ? { ...said0, d: 'Protein, by the day or meal by meal.' } : said0;
  return (
    <Grp title="How you’ll log food">
      <Seg
        label="How you’ll log food"
        items={FOOD_LOG.map((x) => ({ v: x.v, l: x.t }))}
        value={value}
        onPick={(v: 'meals' | 'mfp') => onPick(v)}
      />
      {said ? <small className="fhint">{said.d}</small> : null}
    </Grp>
  );
}

function DietStep({ d, set }: { d: F.DietDraft; set: (d: F.DietDraft) => void }): ReactNode {
  const fromPlan = F.planSessions(),
    g = gatesNow(),
    // Health answers (20 Dec, Mockup 4): calories and weigh-ins left out while they are off.
    hid = F.dietHidden(),
    al = d.allergens,
    r = d.targets === 'calc' ? F.calcResult(d) : null;
  // The Exercise step's sessions are the calculator's (a Back to Exercise and a change there follows through).
  useEffect(() => {
    if (fromPlan && d.sessions !== fromPlan.s) set({ ...d, sessions: fromPlan.s });
  }, [fromPlan, d, set]);
  return (
    <>
      <Grp title="Food">
        <Seg
          label="What do you eat?"
          wrap
          items={DIET_ORDER.map((v) => ({ v, l: dietLabel(v) }))}
          value={d.diet}
          onPick={(v) => set({ ...d, diet: v })}
        />
        {/* Allergies (owner, 18 Dec): one row, picked from a list that scrolls. */}
        <TickListField
          label="Allergies"
          items={ALLERGENS.map((a) => ({ v: a, l: ALLERGEN_NAME[a] }))}
          none="None"
          value={al}
          onChange={(v: Allergen[]) => set({ ...d, allergens: v })}
        />
      </Grp>
      <FoodLog value={d.food} onPick={(v) => set({ ...d, food: v })} kcal={!hid.kcal} />
      {/* Calories and protein only with Track macros (owner, 18 Dec): "Tick it's done" weighs nothing. */}
      {d.food !== 'mfp' ? null : (
        <Grp title={hid.kcal ? 'Protein' : 'Calories and protein'}>
          <Seg
            label={hid.kcal ? 'A daily goal for protein' : 'A daily goal for calories and protein'}
            wrap
            items={[
              { v: 'calc', l: hid.kcal ? 'Work it out for me' : 'Work them out for me' },
              { v: 'own', l: hid.kcal ? 'I know my number' : 'I know my numbers' },
              { v: 'none', l: 'No goal' },
            ]}
            value={d.targets}
            onPick={(v: 'calc' | 'own' | 'none') => set({ ...d, targets: v })}
          />
          {d.targets === 'own' && hid.kcal ? (
            <Num
              label="Protein (g)"
              value={d.protein ?? 0}
              blank
              onChange={(v) => set({ ...d, protein: Math.round(v) })}
              max={1000}
            />
          ) : d.targets === 'own' ? (
            <>
              <Num
                label="Calories"
                value={d.kcal ?? 0}
                blank
                onChange={(v) => set({ ...d, kcal: Math.round(v) })}
                max={20000}
                invalid={kcalCheck(d.kcal ?? 0, cfg().settings.sex, kcalRuleNow()) === 'stop' && (d.kcal ?? 0) >= 100}
                describedBy="fl-kcal-floor"
              />
              <Num
                label="Protein (g)"
                value={d.protein ?? 0}
                blank
                onChange={(v) => set({ ...d, protein: Math.round(v) })}
                max={1000}
              />
            </>
          ) : null}
        </Grp>
      )}
      {d.food === 'mfp' && d.targets === 'own' && d.kcal && !hid.kcal ? (
        <KcalAsk kcal={d.kcal} ok={d.kcalOk} onOk={(n) => set({ ...d, kcalOk: n })} id="fl-kcal-floor" />
      ) : null}
      {d.food === 'mfp' && d.targets === 'calc' ? (
        <>
          <Grp title="You">
            {/* Born comes from About you (17 Dec); asked here only for a plan made before it was asked. */}
            {cfg().settings.born ? null : (
              <BornField
                label="Born"
                value={d.born ?? ''}
                onChange={(v) => set({ ...d, born: v, age: ageFrom(v, today()) })}
              />
            )}
            <BodyUnits d={d} set={set} />
            {/* Activity in two parts (17 Dec): the research's activity levels, not the old multipliers. */}
            <Seg
              label="Your day, mostly"
              wrap
              items={(Object.keys(DAY) as DayKind[]).map((v) => ({ v, l: DAY[v].l }))}
              value={d.day}
              onPick={(v) => set({ ...d, day: v })}
            />
            {/* From the Exercise step (owner, 18 Dec): never asked again what Exercise answered. */}
            {fromPlan ? (
              <div className="list group">
                <div className="row">
                  <span className="lbl">
                    <span className="what">Exercise</span>
                    <small>
                      {fromPlan.n} {fromPlan.n === 1 ? 'session' : 'sessions'} a week, from your plan
                    </small>
                  </span>
                </div>
              </div>
            ) : (
              <Seg
                label="Exercise sessions a week"
                wrap
                items={SESSIONS.map((x) => ({ v: x.v as Sessions, l: x.l }))}
                value={d.sessions}
                onPick={(v) => set({ ...d, sessions: v })}
              />
            )}
          </Grp>
          <Grp title="Aim">
            <Seg
              label="Your aim"
              wrap
              items={aimsFor(g, d).map((v) => ({ v, l: AIM[v].l }))}
              value={d.aim === 'lose' && noLossFor(g, d) ? null : d.aim}
              onPick={(v) => set({ ...d, aim: v, pace: null })}
            />
            {/* Health answers (20 Dec): no "Lose fat" while the targets are held, said in one line. */}
            {noLossFor(g, d) ? (
              <small className="fhint">{HW.noLoss(holdFloor({ ...g, noLoss: true }, cfg().settings.sex))}</small>
            ) : null}
            {paceItems(d.aim).length ? (
              <Seg
                label="How fast?"
                wrap
                items={paceItems(d.aim)}
                value={d.pace ?? null}
                onPick={(v) => set({ ...d, pace: v })}
              />
            ) : null}
          </Grp>
          {r && d.aim ? (
            <CalcResult
              r={r}
              b={{ aim: d.aim, lifts: F.liftsNow(), age: d.age ?? 0, weight: d.weight ?? 0 }}
              kcal={!hid.kcal}
            />
          ) : null}
          <div className="list group">
            <KeepSwitch on={d.keep !== false} flip={() => set({ ...d, keep: d.keep === false })} />
          </div>
        </>
      ) : null}
      {/* Weigh-ins (16 Dec): how often, nothing picked; once a week asks for the day, Saturday first. */}
      {hid.weigh ? null : (
        <Grp title="Weigh-ins">
          <WeighInChoice
            title="How often do you want to weigh in?"
            freq={d.weigh ?? null}
            days={d.weighDays ?? []}
            onPick={(days, f) => set({ ...d, weigh: f, weighDays: days })}
          />
        </Grp>
      )}
      {hid.now ? <small className="fhint">{HW.DIET_HIDDEN}</small> : null}
    </>
  );
}

/** A study target in words: "1 h a day", "3 h a week", "12 h a month". */
const subjectLine = (x: F.SubjectDraft): string =>
  x.target && x.mins > 0
    ? `${durText(x.mins)} ${x.target === 'daily' ? 'a day' : x.target === 'weekly' ? 'a week' : 'a month'}`
    : 'Not finished';
const PRESETS: { v: F.DayPreset; l: string }[] = [
  { v: 'every', l: 'Every day' },
  { v: 'weekdays', l: 'Weekdays' },
  { v: 'weekends', l: 'Weekends' },
  { v: 'custom', l: 'Custom' },
];
const presetText = (x: F.SubjectDraft): string =>
  x.target !== 'daily'
    ? ''
    : x.preset && x.preset !== 'custom'
      ? (PRESETS.find((p) => p.v === x.preset)?.l ?? '')
      : x.days.length
        ? [1, 2, 3, 4, 5, 6, 0]
            .filter((d) => x.days.includes(d))
            .map((d) => DN[d])
            .join(', ')
        : '';

/** One subject's editor in its sheet (owner, 18 Dec): what it is, a target by day, week or month on the hours and
 *  minutes wheels, the days (daily), and an exam date if there is one. Held until Done (`pick`). */
function SubjectEditor(p: {
  start: F.SubjectDraft;
  pick: { current: F.SubjectDraft };
  err: { current: (e: string) => void };
}): ReactNode {
  const [x, setX] = useState(p.start),
    [err, setErr] = useState<string | null>(null),
    put = (y: F.SubjectDraft): void => {
      setErr(null);
      setX(y);
    };
  p.pick.current = x;
  p.err.current = setErr;
  const per = x.target === 'daily' ? 'a day' : x.target === 'monthly' ? 'a month' : 'a week';
  return (
    <div className="subjed">
      <Input
        label="What are you studying?"
        value={x.name}
        onChange={(v) => put({ ...x, name: v })}
        placeholder="e.g. AWS certification"
        max={MAX_NAME}
      />
      <Seg
        label="Target"
        items={[
          { v: 'daily', l: 'Day' },
          { v: 'weekly', l: 'Week' },
          { v: 'monthly', l: 'Month' },
        ]}
        value={x.target}
        // A new target asks the time again: "1 h a day" must not become "1 h a month" unseen (review).
        onPick={(v: 'daily' | 'weekly' | 'monthly') => put({ ...x, target: v, mins: v === x.target ? x.mins : 0 })}
      />
      {x.target ? (
        <DurationField
          label={`Time ${per}`}
          mins={x.mins}
          maxH={x.target === 'daily' ? 24 : x.target === 'weekly' ? 168 : 200}
          start={x.target === 'daily' ? 60 : x.target === 'weekly' ? 180 : 600}
          onChange={(m) => put({ ...x, mins: m })}
        />
      ) : null}
      {x.target === 'monthly' && x.mins > 0 ? (
        <small className="fhelp">Planned as about {durText(monthShare(x.mins))} a week.</small>
      ) : null}
      {x.target === 'daily' ? (
        <>
          <Seg
            label="Days you study"
            wrap
            items={PRESETS}
            value={x.preset}
            onPick={(v: F.DayPreset) => put({ ...x, preset: v, days: v === 'custom' ? x.days : F.PRESET_DAYS[v] })}
          />
          {x.preset === 'custom' ? (
            <DayPicker label="Which days" value={x.days} onChange={(v) => put({ ...x, days: v })} />
          ) : null}
        </>
      ) : null}
      <DateField
        label="Exam date (optional)"
        value={x.exam}
        onChange={(v) => put({ ...x, exam: v })}
        optional
        {...dateLimits('exam', x.exam)}
      />
      {err ? (
        <p className="err" role="alert">
          {err}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Study (owner, 18 Dec: the recommended mockup): what you are studying, as a list. Each subject is a row with its
 * target ("1 h a day"); "Add a subject" and a tap on a row open its sheet. Up to MAX_PLANS.
 */
function StudyStep({ d, set }: { d: F.StudyDraft; set: (d: F.StudyDraft) => void }): ReactNode {
  const id = useId(),
    [at, setAt] = useState<number>(-1),
    // Each opening of the sheet: its editor is drawn once per opening, so nothing typed is lost while it is open.
    [opened, setOpened] = useState(0),
    pick = useRef<F.SubjectDraft>(F.subjectDraft()),
    err = useRef<(e: string) => void>(() => {}),
    editing = at >= 0 ? (d.subjects[at] ?? F.subjectDraft()) : F.subjectDraft(),
    isNew = at >= d.subjects.length;
  const done = (): void => {
    const x = pick.current,
      problem = F.subjectProblem(x);
    if (problem) {
      err.current(problem);
      return;
    }
    const subjects = [...d.subjects];
    subjects[at] = { ...x, name: x.name.trim() };
    set({ ...d, subjects });
    closeSheet();
  };
  usePageSheet(id, {
    title: isNew ? 'New subject' : editing.name || 'Subject',
    body: <SubjectEditor key={opened} start={editing} pick={pick} err={err} />,
    set: done,
    setLabel: isNew ? 'Add' : 'Done',
  });
  // The sheet opens once the subject is set, so it draws that subject (its title and fields), not the one before.
  useEffect(() => {
    if (opened) openSheet({ k: 'pick', id });
  }, [opened, id]);
  const open = (i: number): void => {
    setAt(i);
    pick.current = d.subjects[i] ?? F.subjectDraft();
    setOpened((n) => n + 1);
  };
  const weekMins = d.subjects.reduce(
    (n, x) =>
      n +
      (x.target === 'daily'
        ? x.mins * x.days.length
        : x.target === 'monthly'
          ? monthShare(x.mins)
          : x.target === 'weekly'
            ? x.mins
            : 0),
    0,
  );
  return (
    <>
      <div className="fsec">
        <h2 className="over">What are you studying?</h2>
        <div className="list group">
          {d.subjects.map((x, i) => (
            <div key={`${x.id ?? 'n'}${i}`} className="row subjrow">
              <button type="button" className="rowbtn" aria-haspopup="dialog" onClick={() => open(i)}>
                {/* The time and days under the name, so a long name has the row's width at 320px. */}
                <span className="lbl">
                  <span className="what">{x.name}</span>
                  <small>{[subjectLine(x), presetText(x)].filter(Boolean).join(' · ')}</small>
                </span>
              </button>
              <button
                type="button"
                className="iconbtn x"
                aria-label={`Remove ${x.name}`}
                onClick={() =>
                  set({
                    subjects: d.subjects.filter((_, j) => j !== i),
                    gone: x.id ? [...d.gone, x.id] : d.gone,
                  })
                }
              >
                ×
              </button>
            </div>
          ))}
          {d.subjects.length < MAX_PLANS ? (
            <button
              type="button"
              className="row rowb subjadd"
              aria-haspopup="dialog"
              onClick={() => open(d.subjects.length)}
            >
              <span className="lbl">
                <span className="what accent">+ {d.subjects.length ? 'Add another subject' : 'Add a subject'}</span>
              </span>
            </button>
          ) : null}
        </div>
      </div>
      {/* Ranked list 5 (17 Dec): the weekly load note, never a block (work comes later, in Your week). */}
      <div className="loadnotes" aria-live="polite">
        {loadNotes({ planId: null, weekMins, dayMins: null, alone: true }).map((n, i) => (
          // Keyed by place, so a note survives typing; read out through the one polite region around them (review).
          <p key={i} className={`callout${n.k === 'warn' ? ' warn' : ''}`}>
            {n.text}
          </p>
        ))}
      </div>
    </>
  );
}

function WeekStep({ d, set }: { d: F.WeekDraft; set: (d: F.WeekDraft) => void }): ReactNode {
  // C5: the Gym group only for someone who lifts; its days are the split's (one place for them).
  const gym = F.liftsNow(),
    n = exerciseOf(cfg()).plan?.split?.weekdays.length ?? 0;
  return (
    <>
      {/* The time picker used everywhere, nothing preset (owner, 17 Dec: in place of chips and Other). */}
      <Grp title="Sleep">
        <TimeField label="Wake up" value={d.wake} onChange={(v) => set({ ...d, wake: v })} />
        <TimeField label="Go to bed" value={d.bed} onChange={(v) => set({ ...d, bed: v })} />
      </Grp>
      <Grp title="Work">
        <Seg
          label="Do you work set hours?"
          items={[
            { v: 'yes', l: 'Yes' },
            { v: 'no', l: 'No' },
          ]}
          value={d.works === null ? null : d.works ? 'yes' : 'no'}
          onPick={(v) => set({ ...d, works: v === 'yes' })}
        />
        {/* Which days, the hours once and the pattern (owner, 18 Dec); no "next two weeks" here. */}
        {d.works ? <WorkEditor w={d.work} set={(w) => set({ ...d, work: w })} idp="fl-wk" next={false} /> : null}
      </Grp>
      {gym ? (
        <Grp title="Gym">
          {n ? (
            <GymDays
              label="Gym days"
              days={d.gymDays}
              n={n}
              hint="Same days as Your workouts in Exercise."
              onChange={(v) => set({ ...d, gymDays: v })}
            />
          ) : (
            <DayPicker
              label="Days you could go to the gym"
              value={d.gymDays}
              onChange={(v) => set({ ...d, gymDays: v })}
            />
          )}
          <TimeField label="Gym time" value={d.gymTime} onChange={(v) => set({ ...d, gymTime: v })} />
          <Seg
            label="Session length"
            items={[45, 60, 75, 90].map((v) => ({ v, l: `${v} min` }))}
            value={d.gymMins}
            onPick={(v) => set({ ...d, gymMins: v })}
          />
        </Grp>
      ) : null}
    </>
  );
}

/** One area's screen: its questions, what is missing, Next, and "Don't plan {area}". */
function AreaStep({ area }: { area: SetupArea }): ReactNode {
  const [d, setD] = useState(() => F.draftOf(area)),
    [err, setErr] = useState<string | null>(null),
    [tries, setTries] = useState(0),
    all = F.flowAreas(),
    i = all.indexOf(area),
    back = F.backFrom(area),
    // Your health (20 Dec): Back from the first area opens it again, with its answers.
    toHealth = !back && F.healthAsks(),
    set = (x: typeof d): void => {
      setErr(null);
      setD(x);
      F.keepDraft(area, x as never);
    };
  return (
    <section className="about flowstep" aria-labelledby="fl-h">
      <div className="flowtop">
        {back ? (
          <button
            type="button"
            className="iconbtn"
            aria-label={`Back to ${NAME[back]}`}
            onClick={() => F.openArea(back)}
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        ) : toHealth ? (
          <button type="button" className="iconbtn" aria-label={`Back to ${HW.TITLE}`} onClick={F.openHealth}>
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        ) : null}
        <h1 id="fl-h" tabIndex={-1}>
          {NAME[area]}
        </h1>
      </div>
      <div className="flowbar" aria-hidden="true">
        {all.map((a, j) => (
          <i key={a} className={j <= i ? 'on' : ''} />
        ))}
      </div>
      {area === 'exercise' ? <ExerciseStep d={d as F.ExDraft} set={set as never} /> : null}
      {area === 'diet' ? <DietStep d={d as F.DietDraft} set={set as never} /> : null}
      {area === 'study' ? <StudyStep d={d as F.StudyDraft} set={set as never} /> : null}
      {area === 'planner' ? <WeekStep d={d as F.WeekDraft} set={set as never} /> : null}
      {err ? (
        <p className="err" role="alert" key={tries}>
          {err}
        </p>
      ) : null}
      <button
        type="button"
        className="btn"
        aria-disabled={!!F.problemOf(area, d)}
        onClick={() => {
          setTries((n) => n + 1);
          setErr(F.saveArea(area, d));
        }}
      >
        Next
      </button>
      {F.canDrop() ? (
        <button type="button" className="btn text sm self-center" onClick={() => F.dropArea(area)}>
          Don’t plan {NAME[area]}
        </button>
      ) : null}
    </section>
  );
}

/** What an area was set up with, in a line, for the last look. */
function summary(area: SetupArea): string {
  const s = cfg().settings;
  // C15: the split (its name says its days) and the cardio.
  if (area === 'exercise') return F.exerciseLine();
  if (area === 'diet') {
    // A target under the floor is kept but not in use (calorie floors, 17 Dec), so it isn't shown as one.
    const kcal = kcalInUse(s.kcal, s.sex);
    return `${dietLabel(s.diet ?? 'any')} · ${kcal || s.protein ? `${kcal ? `${kcal.toLocaleString('en-GB')} kcal · ` : ''}${s.protein} g protein` : 'No targets'}`;
  }
  if (area === 'study')
    return studyPlans()
      .map((p) => `${p.name} · ${targetText(p)}`)
      .join('; ');
  return 'Wake-up, bedtime, work and gym';
}

/** The last look: the week the answers made, a row per area that opens it again, then Today. */
function LastLook(): ReactNode {
  const ws = wkStart(today()),
    [err, setErr] = useState<string | null>(null);
  return (
    <section className="about flowstep" aria-labelledby="fl-h">
      <h1 id="fl-h" tabIndex={-1}>
        Your plan
      </h1>
      {F.flowAreas().includes('planner') ? <WeekGrid schedule={withWork(cfg().schedule, workNow(cfg()), ws)} /> : null}
      <div className="list group">
        {F.flowAreas().map((a) => (
          <button key={a} type="button" className="row rowb" onClick={() => F.openArea(a)}>
            <span className="lbl">
              <span className="what">{NAME[a]}</span>
              <small>{summary(a)}</small>
            </span>
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        ))}
      </div>
      {/* C15 (Fable's Q3): Train for something stays out of set-up; one link, opened after Today. */}
      {F.flowAreas().includes('exercise') ? (
        <button type="button" className="btn text sm self-start lastlink" onClick={F.trainForEvent}>
          Training for an event?
        </button>
      ) : null}
      {/* C15 (Fable's M14): new to both, running can start two weeks after lifting; both choices equal. */}
      {F.newToBoth() ? (
        <div className="callout" role="group" aria-label="New to running and lifting">
          <p className="m0">New to running and lifting: start lifting first and running two weeks later?</p>
          {err ? (
            <p className="err m0" role="alert">
              {err}
            </p>
          ) : null}
          <div className="btns eq">
            <button type="button" className="btn tonal sm" onClick={() => setErr(F.startRunsLater())}>
              Start running in two weeks
            </button>
            <button type="button" className="btn tonal sm" onClick={F.startBothNow}>
              Start both now
            </button>
          </div>
        </div>
      ) : null}
      <button type="button" className="btn" onClick={F.finishFlow}>
        Go to Today
      </button>
    </section>
  );
}

/** A number with minus and plus (44px each), for a suggested amount the person can change. */
function Stepper(p: {
  label: string;
  value: number;
  step: number;
  min: number;
  max: number;
  show?: (n: number) => string;
  onChange: (n: number) => void;
}): ReactNode {
  const show = p.show ?? ((n: number) => n.toLocaleString('en-GB')),
    // An id without spaces: aria-labelledby reads a space as a list of ids.
    lab = useId();
  return (
    <div className="f stepper">
      <span className="flab" id={lab}>
        {p.label}
      </span>
      <div className="stepbtns" role="group" aria-labelledby={lab}>
        <button
          type="button"
          className="iconbtn"
          aria-label={`Fewer, ${p.label.toLowerCase()}`}
          disabled={p.value - p.step < p.min}
          onClick={() => p.onChange(Math.max(p.min, p.value - p.step))}
        >
          <Minus />
        </button>
        <output className="num" aria-live="polite">
          {show(p.value)}
        </output>
        <button
          type="button"
          className="iconbtn"
          aria-label={`More, ${p.label.toLowerCase()}`}
          disabled={p.value + p.step > p.max}
          onClick={() => p.onChange(Math.min(p.max, p.value + p.step))}
        >
          <Plus />
        </button>
      </div>
    </div>
  );
}

/**
 * Habits (owner, 17 Dec; reworked 18 Dec), for everyone, before the last look: nothing picked, "One to three is a good
 * start". A pick shows its suggestion, ready to change: Steps from a usual day (plus 1,000, never above the ceilings),
 * Water from sex (6 or 8 glasses), Read and Meditate as minutes on the wheels. No time of day.
 */
function HabitsStep(): ReactNode {
  const last = F.flowAreas().at(-1),
    offered = F.habitsOffered(),
    age = cfg().settings.born ? ageFrom(cfg().settings.born ?? '', today()) : null,
    [picks, setPicks] = useState<F.HabitPick[]>([]),
    [err, setErr] = useState<string | null>(null),
    put = (p: F.HabitPick): void => {
      setErr(null);
      setPicks((all) => all.map((x) => (x.name === p.name ? p : x)));
    };
  return (
    <section className="about flowstep" aria-labelledby="fl-h">
      <div className="flowtop">
        {/* Back to the last area (owner, 18 Dec: every step after the first can go back). */}
        {last ? (
          <button
            type="button"
            className="iconbtn"
            aria-label={`Back to ${NAME[last]}`}
            onClick={() => F.openArea(last)}
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        ) : null}
        <h1 id="fl-h" tabIndex={-1}>
          Habits
        </h1>
      </div>
      <div className="flowbar" aria-hidden="true">
        {F.flowAreas().map((a) => (
          <i key={a} className="on" />
        ))}
      </div>
      <p className="m0">
        Anything you’d like to do most days? One to three is a good start. You can add more any time.
      </p>
      <div className="chips" role="group" aria-label="Habits">
        {offered.map((h) => {
          const on = picks.some((p) => p.name === h);
          return (
            <button
              key={h}
              type="button"
              className={`chip${on ? ' on' : ''}`}
              aria-pressed={on}
              onClick={() => {
                setErr(null);
                setPicks((all) => (on ? all.filter((p) => p.name !== h) : [...all, F.habitPick(h)]));
              }}
            >
              {on ? <span aria-hidden="true">✓ </span> : null}
              {h}
            </button>
          );
        })}
      </div>
      {picks.map((p) => (
        <Grp key={p.name} title={p.name}>
          {p.name === 'Steps' ? (
            <>
              <Seg
                label="A usual day for you"
                wrap
                items={F.USUAL_STEPS.map((x) => ({ v: x.v, l: x.l }))}
                value={p.usual ?? null}
                onPick={(v: number) => put({ ...p, usual: v, amount: F.stepSuggestion(v, age) })}
              />
              {p.usual ? (
                <Stepper
                  label="Steps a day"
                  value={p.amount}
                  step={500}
                  min={500}
                  max={30000}
                  onChange={(n) => put({ ...p, amount: n })}
                />
              ) : (
                <small className="fhelp">Your phone’s health app shows a usual day.</small>
              )}
            </>
          ) : p.name === 'Water' ? (
            <Stepper
              label="Glasses a day"
              value={p.amount}
              step={1}
              min={1}
              max={20}
              onChange={(n) => put({ ...p, amount: n })}
            />
          ) : (
            <DurationField
              label="How long"
              mins={p.amount}
              maxH={3}
              start={p.amount}
              onChange={(m) => put({ ...p, amount: m })}
            />
          )}
          {p.name === 'Water' ? <small className="fhelp">Tea, coffee and milk count.</small> : null}
        </Grp>
      ))}
      {err ? (
        <p className="err" role="alert">
          {err}
        </p>
      ) : null}
      <button
        type="button"
        className="btn"
        aria-disabled={!picks.length}
        onClick={() => (picks.length ? setErr(F.saveHabits(picks)) : setErr('Pick a habit, or Not now'))}
      >
        See my plan
      </button>
      <button type="button" className="btn text self-center" onClick={F.skipHabits}>
        Not now
      </button>
    </section>
  );
}

/** The flow's screen: the area to set up, the habits, or the last look. */
export function SetupFlow({ view }: { view: SetupArea | 'health' | 'habits' | 'last' }): ReactNode {
  // A new screen: back to the top, with the focus on its heading so a screen reader starts there.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on each new screen, though it does not read it
  useEffect(() => {
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>('#fl-h')?.focus({ preventScroll: true });
  }, [view]);
  return (
    <main id="app" className="onboard">
      {view === 'last' ? (
        <LastLook />
      ) : view === 'habits' ? (
        <HabitsStep />
      ) : view === 'health' ? (
        <HealthStep />
      ) : (
        <AreaStep key={view} area={view} />
      )}
    </main>
  );
}
