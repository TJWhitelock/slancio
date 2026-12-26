// The slim first run's pages (owner, 23 Dec: "plan first, fine-tune later"; mockups r3 to r6): Exercise as "Your
// training" and "Your week", Nutrition as "What you eat" and "Your targets". What they don't ask comes from the rules
// the full pages use (lib/flow.ts quickFill, quickDiet); the full pages stay as Fine-tune.
import { type ReactNode, useId, useState } from 'react';
import { DN } from '../../../shared/model/dates.ts';
import { timesMode } from '../../lib/areas.ts';
import { closeSheet, openSheet } from '../../lib/ui.ts';
import { ALLERGEN_NAME, ALLERGENS, type Allergen } from '../../../shared/model/meals.ts';
import type { Activity } from '../../../shared/model/cardio.ts';
import { RUN_ANSWERS, RUN_FOR, RUN_FOR_QUESTION, RUN_QUESTION } from '../../../shared/model/runwalk.ts';
import * as F from '../../lib/flow.ts';
import { AIM, DAY, type DayKind, SESSIONS, type Sessions } from '../../lib/setup.ts';
import { aimsFor, holdFloor, kcalRuleNow, noLossFor, noLossNow, noLossText } from '../../lib/noloss.ts';
import { kcalCheck } from '../../lib/kcalfloor.ts';
import { KcalAsk } from '../../components/KcalAsk.tsx';
import { Num } from '../onboarding/fields.tsx';
import { cfg } from '../../lib/docs.ts';
import { ageNow } from '../../lib/born.ts';
import { OLDER } from '../../../shared/model/trainer.ts';
import { DayChips } from '../../components/DayChips.tsx';
import { OptionList, RadioGrid } from '../../components/ui.tsx';
import { TickListField, TimeField, usePageSheet } from '../../components/pickers.tsx';
import { CalcResult } from '../../components/CalcParts.tsx';
import { Minus, Plus } from '../../components/icons.tsx';
import { AimPage, LEVELS, OwnCardioList } from './ExerciseStep.tsx';
import { BodyUnits } from './DietStep.tsx';
import { ChangeRow, dietLabel, DIET_ORDER, Grp, Seg } from './parts.tsx';
import { SplitPage } from './SplitPicker.tsx';

type SetEx = (d: F.ExDraft) => void;
type SetDiet = (d: F.DietDraft) => void;
const noMove = (): void => {};

/** A number with minus and plus (44px each), for a suggested amount the person can change. */
export function Stepper(p: {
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

/** "Your training": where, lifting so far and the main aim (Help with a sport keeps Which sport?), each with a line
 *  under it. A new place or experience chooses the split again, as on the full pages. */
export function QuickTraining({ d, set }: { d: F.ExDraft; set: SetEx }): ReactNode {
  const id = useId(),
    age = ageNow(),
    older = age != null && age >= OLDER;
  return (
    <>
      <div className="f" data-q="place">
        <span className="flab" id={`${id}w`}>
          Where
        </span>
        <RadioGrid
          label="Where"
          className="seg tap"
          items={[
            { v: 'gym' as const, l: 'Gym' },
            { v: 'home' as const, l: 'Home' },
          ]}
          value={d.place}
          onPick={(v) => set(v === d.place ? d : { ...d, place: v, split: null, splitPick: null })}
        />
      </div>
      <div className="f" data-q="level">
        <span className="flab" id={`${id}l`}>
          Lifting so far
        </span>
        <OptionList
          labelledBy={`${id}l`}
          items={LEVELS}
          value={d.level}
          onPick={(v) => set(v === d.level ? d : { ...d, level: v, split: null, splitPick: null })}
        />
        {older ? <small className="fhint">Gentler start at 65 and over</small> : null}
      </div>
      <div className="f">
        <span className="flab" id={`${id}a`}>
          Main aim
        </span>
        <AimPage d={d} set={set} advance={noMove} labelledBy={`${id}a`} />
      </div>
    </>
  );
}

/** The cardio offered in the slim first run (Walk left: steps cover it; a class is a set session). */
const LIKES: { v: Activity | 'class'; l: string }[] = [
  { v: 'run', l: 'Run' },
  { v: 'cycle', l: 'Cycle' },
  { v: 'swim', l: 'Swim' },
  { v: 'row', l: 'Row' },
  { v: 'class', l: 'Classes' },
];
const daysWords = (ds: readonly number[]): string =>
  [...ds]
    .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
    .map((x) => DN[x])
    .join(', ');
/** What the answers plan, in a line: "Lifting Mon, Wed, Fri · cardio Tue, Sat". */
export function quickLine(d: F.ExDraft): string {
  if (!d.avail?.length || !d.place || !d.level) return '';
  const q = F.quickFill(d),
    gym = q.gymDays ?? [],
    cardio = q.cardio === 'yes' && q.cardioWay === 'suggest' ? (q.cardioDays ?? []) : [];
  return [gym.length ? `Lifting ${daysWords(gym)}` : '', cardio.length ? `cardio ${daysWords(cardio)}` : '']
    .filter(Boolean)
    .join(' · ');
}

/** "Your week": the days you could train (Slancio picks the gym days from them and puts cardio on the rest), workouts
 *  a week at most, cardio you like, and set sessions (Yes adds them on the next page). */
export function QuickWeek({ d, set }: { d: F.ExDraft; set: SetEx }): ReactNode {
  const id = useId(),
    // No more than a split offers for the experience (3 for a new lifter).
    top = F.quickMax(d),
    most = Math.min(d.most ?? F.QUICK_MOST, top),
    acts = d.cardioActs ?? [],
    more = d.cardioMore ?? [],
    line = quickLine(d),
    // The day tapped that didn't go off; its line shows only while a set session still holds it (re-review).
    [held, setHeld] = useState<number | null>(null),
    heldMsg = held == null ? null : ((r) => ('msg' in r ? r.msg : null))(F.toggleQuickDay(d, held));
  return (
    <>
      <div className="f" data-q="avail">
        <span className="flab" id={`${id}d`}>
          Days you could train
        </span>
        <DayChips
          label="Days you could train"
          labelledBy={`${id}d`}
          value={F.quickDaysOn(d)}
          onTap={(day) => {
            const r = F.toggleQuickDay(d, day);
            if ('msg' in r) setHeld(day);
            else {
              setHeld(null);
              set(r.d);
            }
          }}
        />
        <small className="fhint" role="status">
          {heldMsg ?? (line || 'Slancio picks your lifting and cardio days from these.')}
        </small>
      </div>
      <Stepper
        label={d.place === 'home' ? 'Strength workouts a week, at most' : 'Gym workouts a week, at most'}
        value={most}
        step={1}
        min={1}
        max={top}
        onChange={(n) => set({ ...d, most: n })}
      />
      {d.level === 'new' ? <small className="fhint">New lifters start with up to 3 a week.</small> : null}
      <QuickSplitLine d={d} set={set} />
      {/* Days and times (26 Dec): one time for each gym day. Just the days asks none. */}
      {timesMode() ? (
        <div className="f" data-q="gym-time">
          <TimeField
            label="Gym time"
            value={d.gymTime ?? ''}
            onChange={(v) => set({ ...d, gymTime: v })}
            describedBy={`${id}gt`}
          />
          <small className="fhint" id={`${id}gt`}>
            Each gym day
          </small>
        </div>
      ) : null}
      <div className="f">
        <span className="flab" id={`${id}c`}>
          Cardio you like (optional)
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
                onClick={() =>
                  set(
                    // Classes ticked answers Yes below (the question says "classes on set days").
                    x.v === 'class'
                      ? F.likeClass(d, !on)
                      : {
                          ...d,
                          cardioActs: on ? acts.filter((a) => a !== x.v) : [...acts, x.v as Activity],
                        },
                  )
                }
              >
                {on ? <span aria-hidden="true">✓ </span> : null}
                {x.l}
              </button>
            );
          })}
        </div>
      </div>
      {acts.includes('run') ? <QuickRun d={d} set={set} /> : null}
      <div className="f" data-q="cardio-set">
        <span className="flab" id={`${id}s`}>
          Matches, team training or classes on set days?
        </span>
        <RadioGrid
          label="Matches, team training or classes on set days?"
          className="seg tap"
          items={[
            { v: 'no' as const, l: 'No' },
            { v: 'yes' as const, l: 'Yes, add them' },
          ]}
          value={d.cardioSet ?? 'no'}
          onPick={(v) => set(F.setAnswer(d, v))}
        />
      </div>
      {/* Yes: the sessions on this page (owner, 25 Dec, the Recommended mockup), each with ×, and "+ Add a session"
          opening the session sheet over it. No hides them (and unticks Classes); they're kept for Yes again. */}
      {F.quickSets(d) ? <OwnCardioList d={d} set={set} /> : null}
    </>
  );
}

/** The split line (owner, 26 Dec): the split Slancio will use for the days and "at most", and its days, as they change;
 *  Change opens "Your workouts" over the page, and a pick there stays while the days offer it. */
function QuickSplitLine({ d, set }: { d: F.ExDraft; set: SetEx }): ReactNode {
  const id = useId(),
    line = F.quickSplit(d),
    q = F.quickFill(d);
  usePageSheet(id, {
    title: 'Your workouts',
    body: line ? (
      <SplitPage
        a={F.trainerOf(q)}
        options={F.splitChoices(q)}
        value={line.key}
        noOwn
        onPick={(v) => v !== 'own' && set(F.pickQuickSplit(d, v))}
        onDone={() => closeSheet()}
      />
    ) : null,
  });
  if (!line) return null;
  return (
    <div className="list group" data-q="split-line">
      <ChangeRow
        what={`Workouts: ${line.name}`}
        line={
          (line.days ?? []).length
            ? [1, 2, 3, 4, 5, 6, 0]
                .filter((x) => line.days?.includes(x))
                .map((x) => DN[x])
                .join(', ')
            : ''
        }
        haspopup
        open={() => openSheet({ k: 'pick', id })}
      />
    </div>
  );
}

/** Run liked (23 Dec): the running question under the chips, one tap, with its one follow-up for 30 minutes or more
 *  (the same answers and rules as the cardio sheet and the full pages), so a new runner starts on run/walk. */
function QuickRun({ d, set }: { d: F.ExDraft; set: SetEx }): ReactNode {
  const id = useId();
  return (
    <>
      <div className="f" data-q="cardio-run">
        <span className="flab" id={`${id}r`}>
          {RUN_QUESTION}
        </span>
        <OptionList
          labelledBy={`${id}r`}
          items={RUN_ANSWERS}
          value={d.cardioRun ?? null}
          onPick={(v) => set({ ...d, cardioRun: v, ...(v === '30' ? {} : { cardioRunFor: null }) })}
        />
      </div>
      {d.cardioRun === '30' ? (
        <div className="f" data-q="cardio-run-for">
          <span className="flab" id={`${id}f`}>
            {RUN_FOR_QUESTION}
          </span>
          <OptionList
            labelledBy={`${id}f`}
            items={RUN_FOR}
            value={d.cardioRunFor ?? null}
            onPick={(v) => set({ ...d, cardioRunFor: v })}
          />
        </div>
      ) : null}
    </>
  );
}

/** "What you eat": the diet, and allergies (None beside Choose). */
export function QuickFood({ d, set }: { d: F.DietDraft; set: SetDiet }): ReactNode {
  return (
    <Grp>
      <div data-q="diet">
        <Seg
          label="Diet"
          wrap
          items={DIET_ORDER.map((v) => ({ v, l: dietLabel(v) }))}
          value={d.diet}
          onPick={(v) => set({ ...d, diet: v })}
        />
      </div>
      <div data-q="allergens">
        <TickListField
          label="Allergies"
          items={ALLERGENS.map((a) => ({ v: a, l: ALLERGEN_NAME[a] }))}
          none="None"
          noneChip
          value={d.allergens}
          onChange={(v: Allergen[]) => set({ ...d, allergens: v })}
        />
      </div>
    </Grp>
  );
}

/** Your targets under 18 or over 100 (the review, 23 Dec): the calculator isn't for those ages, so what the full pages
 *  offer then: your own calories and protein (the calorie floors as everywhere), or No goal. */
function OwnTargets({ d, set }: { d: F.DietDraft; set: SetDiet }): ReactNode {
  return (
    <>
      <p className="m0 muted qlead">The calculator is for ages 18 to 100. Enter your own numbers, or choose No goal.</p>
      <Grp>
        <div data-q="targets">
          <Seg
            label="A daily goal for calories and protein"
            wrap
            items={[
              { v: 'own' as const, l: 'I know my numbers' },
              { v: 'none' as const, l: 'No goal' },
            ]}
            value={d.targets === 'own' || d.targets === 'none' ? d.targets : null}
            onPick={(v) => set({ ...d, targets: v })}
          />
        </div>
        {d.targets === 'own' ? (
          <>
            <div data-q="kcal">
              <Num
                label="Calories"
                value={d.kcal ?? 0}
                blank
                onChange={(v) => set({ ...d, kcal: Math.round(v) })}
                max={20000}
                invalid={kcalCheck(d.kcal ?? 0, cfg().settings.sex, kcalRuleNow()) === 'stop' && (d.kcal ?? 0) >= 100}
                describedBy="qt-kcal-floor"
              />
            </div>
            <div data-q="protein">
              <Num
                label="Protein (g)"
                value={d.protein ?? 0}
                blank
                onChange={(v) => set({ ...d, protein: Math.round(v) })}
                max={1000}
              />
            </div>
          </>
        ) : null}
      </Grp>
      {d.targets === 'own' && d.kcal ? (
        <KcalAsk kcal={d.kcal} ok={d.kcalOk} onOk={(n) => set({ ...d, kcalOk: n })} id="qt-kcal-floor" />
      ) : null}
    </>
  );
}

/** "Your targets": height and weight, day to day (and exercise sessions only when Exercise isn't planned), the aim,
 *  and the targets as they are worked out. */
export function QuickTargets({ d, set }: { d: F.DietDraft; set: SetDiet }): ReactNode {
  const fromPlan = F.planSessions(),
    held = noLossNow(),
    q = F.quickDiet(d),
    r = F.calcResult(q);
  if (F.calcOutOfAge(d)) return <OwnTargets d={d} set={set} />;
  return (
    <>
      <Grp>
        <div data-q="body">
          <BodyUnits d={d} set={set} />
        </div>
      </Grp>
      <Grp>
        <div data-q="day">
          <Seg
            label="Day to day"
            wrap
            items={(Object.keys(DAY) as DayKind[]).map((v) => ({ v, l: DAY[v].l }))}
            value={d.day}
            onPick={(v) => set({ ...d, day: v })}
          />
        </div>
        {fromPlan ? null : (
          <div data-q="sessions">
            <Seg
              label="Exercise sessions a week"
              wrap
              items={SESSIONS.map((x) => ({ v: x.v as Sessions, l: x.l }))}
              value={d.sessions}
              onPick={(v) => set({ ...d, sessions: v })}
            />
          </div>
        )}
        <div data-q="aim">
          <Seg
            label="Your weight"
            wrap
            items={aimsFor(held, d).map((v) => ({ v, l: AIM[v].l }))}
            value={d.aim === 'lose' && noLossFor(held, d) ? null : d.aim}
            onPick={(v) => set({ ...d, aim: v, pace: null })}
          />
        </div>
        {noLossFor(held, d) ? <small className="fhint">{noLossText(holdFloor(cfg().settings.sex))}</small> : null}
      </Grp>
      {r && q.aim ? (
        <CalcResult r={r} b={{ aim: q.aim, lifts: F.liftsNow(), age: q.age ?? 0, weight: q.weight ?? 0 }} kcal />
      ) : null}
    </>
  );
}
