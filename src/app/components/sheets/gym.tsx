// Sheets for training and for editing the plan's workouts.
import { useState, type ReactNode } from 'react';
import { num, today } from '../../../shared/model/dates.ts';
import { CLASS_ID, meta } from '../../../shared/model/defaults.ts';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import {
  blkChoices,
  cap,
  classNoun,
  exFor,
  homeForDay,
  lastSets,
  liteCuts,
  setsDone,
  setVals,
  target,
  workoutUnderWay,
} from '../../lib/plan.ts';
import { kitNow } from '../../lib/exercise.ts';
import { KitList } from '../KitList.tsx';
import type { HomeKit } from '../../../shared/model/library.ts';
import { warmText } from '../../lib/train.ts';
import { goalShape } from '../../lib/coaching.ts';
import { closeSheet, fail, go, openSheet, setUi, ui } from '../../lib/ui.ts';
import { ChoiceRows, Input, RadioGrid, RowBtn } from '../ui.tsx';
import { SheetPage, Step } from './frame.tsx';
import { ClearsSets, Gone } from './parts.tsx';
import { ChoiceField } from '../pickers.tsx';
import { nextFree, plannedId, swapChoices } from '../../../shared/model/swaps.ts';
import { gymBlockOn } from '../../views/train/Home.tsx';
import { HOLDS } from '../../../shared/model/types.ts';
import type { PhysioItem } from '../../../shared/model/physio.ts';
import { unitFixed } from '../../lib/changes/plan.ts';
import { HoldTimer } from './physio.tsx';

/** Switch today's session to another workout or the class, or have no workout today. Either loses the sets logged,
 *  so with sets logged it asks first; it can be undone either way. */
export function ChangeSessionSheet(): ReactNode {
  const c = cfg(),
    W = c.workouts,
    cur = readDay(ui.date).gym?.choice,
    // A workout changes only on today; on another day it can only be taken off.
    on = ui.date === today(),
    none = on ? 'No workout today' : 'No workout this day',
    // The choice waiting to be confirmed: a workout, or '' for no workout that day.
    [ask, setAsk] = useState<string | null>(null);
  const pick = (x: string): void => {
    if (x !== cur && A.setsLogged()) setAsk(x);
    else A.train(x);
  };
  return (
    <SheetPage title={on ? 'Choose another workout' : 'Cancel workout'}>
      {on ? (
        <ChoiceRows label="Choose another workout">
          {[...c.order.filter((x) => W[x]), CLASS_ID].map((x) => (
            <RowBtn
              key={x}
              title={x === CLASS_ID ? cap(classNoun()) : (W[x]?.name ?? '')}
              checked={cur === x}
              onClick={() => pick(x)}
            />
          ))}
        </ChoiceRows>
      ) : null}
      <button type="button" className="btn text bad" onClick={() => pick('')}>
        {none}
      </button>
      <Step open={ask !== null} title={ask ? 'Different workout' : none} onBack={() => setAsk(null)}>
        <ClearsSets />
        <button type="button" className="btn text bad" onClick={() => A.train(ask ?? '')}>
          {ask ? 'Switch workout' : none}
        </button>
      </Step>
    </SheetPage>
  );
}

/** Exercise's "···" beside Start workout (Phase L1): what the hero's other buttons did, one main button now. */
export function TrainMenuSheet(): ReactNode {
  const t = today(),
    rest = readDay(t).gym?.choice === 'none',
    id = gymBlockOn(t);
  return (
    <SheetPage title="Today's workout">
      <div className="list">
        <RowBtn title="Choose another" chevron onClick={() => openSheet({ k: 'changeSession' })} />
        {rest ? null : <RowBtn title="Not training today" onClick={() => A.train('none')} />}
        {id ? (
          <RowBtn
            title="Move…"
            meta="Just this week, or every week"
            chevron
            onClick={() => openSheet({ k: 'move', id, d: t })}
          />
        ) : null}
        <RowBtn title="Change your week" chevron onClick={() => go('more', 'schedule')} />
      </div>
    </SheetPage>
  );
}

/** Finish with sets still to do: it asks first ("Finish with 2 of 17 sets?"), as finishing counts the workout. */
export function FinishSheet(): ReactNode {
  const g = workoutUnderWay(ui.date);
  if (!g) return <Gone />;
  const exs = exFor(g.choice, ui.date),
    done = exs.reduce((n, e) => n + setsDone(e, g), 0),
    planned = exs.reduce((n, e) => n + e.sets, 0);
  return (
    <SheetPage title={`Finish with ${done} of ${planned} sets?`} cancel={false}>
      <button type="button" className="btn" onClick={A.toggleGymDone}>
        Finish
      </button>
      <button type="button" className="btn tonal" onClick={closeSheet}>
        Keep going
      </button>
    </SheetPage>
  );
}

/**
 * Workout mode's "···": the form tips and warm-up for the exercise on screen, editing the workout's exercises, swapping
 * it for another (on today only, as a workout changes only on its day) and cancelling it (on any day), which asks
 * first when sets are logged. Either can be undone.
 */
export function WorkoutMenuSheet({ id }: { id: string }): ReactNode {
  const g = readDay(ui.date).gym,
    all = g ? exFor(g.choice, ui.date) : [],
    e = all.find((x) => x.id === id),
    [step, setStep] = useState<'' | 'tips' | 'cancel' | 'swap' | 'home'>(''),
    [kitPick, setKitPick] = useState<HomeKit[] | null>(null),
    [pick, setPick] = useState('');
  if (!g || !e) return <Gone />;
  // Swaps (owner, 18 Dec 23:08): from the planned exercise, at the gym or at home as today is done.
  const planned = plannedId(g, e.id, cfg().workouts[g.choice]?.items, homeForDay(g), ui.date),
    place = g.home || cfg().settings.progPlace === 'home' ? 'home' : 'gym',
    ids = all.map((x) => x.id),
    kit = place === 'home' ? (g.home ? g.homeKit : kitNow()) : undefined,
    choices = swapChoices(
      planned,
      place,
      ids.filter((x) => x !== e.id),
      kit,
    ).filter((x) => x.id !== e.id),
    free = nextFree(e.id, place, ids, kit),
    planHome = cfg().settings.progPlace === 'home';
  const cue = meta(e).cue,
    warm = warmText(e, target(e, ui.date).w),
    on = ui.date === today();
  return (
    <SheetPage title={cfg().workouts[g.choice]?.name ?? 'Workout'}>
      <div className="list">
        <RowBtn title="Form tips and warm-up" meta={e.n} chevron onClick={() => setStep('tips')} />
        <RowBtn
          title="Edit exercises"
          chevron
          onClick={() => {
            setUi({ editingWorkout: g.choice });
            go('more', 'workouts');
          }}
        />
        {on && choices.length ? (
          <RowBtn title="Swap this exercise" meta={e.n} chevron onClick={() => setStep('swap')} />
        ) : null}
        {on && free && place === 'gym' ? (
          <RowBtn
            title="Equipment not free?"
            meta={`Swap for ${free.n} today`}
            onClick={() => A.swapToday(planned, free.id)}
          />
        ) : null}
        {on && !planHome ? (
          <RowBtn
            title={g.home ? 'Back to the gym version' : 'Home workout today'}
            meta={g.home ? undefined : 'Today only'}
            // The first time, the kit is asked here (home-kit plan, answer 10), then kept.
            onClick={() => (g.home || cfg().settings.homeKit ? A.homeToday(!g.home) : setStep('home'))}
            {...(g.home || cfg().settings.homeKit ? {} : { chevron: true })}
          />
        ) : null}
        {/* Workout extras (23 Dec, exercise reference 1-L): today only, half the sets at the same weights. */}
        {on && (g.lite || liteCuts(g.choice, ui.date)) ? (
          <RowBtn
            title={g.lite ? 'Back to all sets' : 'Lighter today'}
            meta={g.lite ? undefined : 'Today only'}
            onClick={() => A.liteToday(!g.lite)}
          />
        ) : null}
        {on ? <RowBtn title="Swap workout" chevron onClick={() => openSheet({ k: 'changeSession' })} /> : null}
        <RowBtn title="Cancel workout" bad onClick={() => (A.setsLogged() ? setStep('cancel') : A.train(''))} />
      </div>
      <Step open={step === 'swap'} title={`Swap ${e.n}`} onBack={() => setStep('')}>
        <ChoiceRows label={`Swap ${e.n} for`}>
          {choices.map((x) => (
            <RowBtn key={x.id} title={x.n} checked={pick === x.id} onClick={() => setPick(x.id)} />
          ))}
        </ChoiceRows>
        <div className="btns">
          <button type="button" className="btn sm" disabled={!pick} onClick={() => pick && A.swapToday(planned, pick)}>
            Today only
          </button>
          <button
            type="button"
            className="btn tonal sm"
            disabled={!pick}
            onClick={() => pick && A.swapFromNow(planned, pick)}
          >
            From now on
          </button>
        </div>
      </Step>
      <Step open={step === 'home'} title="Home workout today" onBack={() => setStep('')}>
        <p className="m0 muted" id="hk-q">
          What do you have at home? Pick all that apply. Kept for next time.
        </p>
        <KitList kit={kitPick} onChange={setKitPick} labelledBy="hk-q" />
        <button
          type="button"
          className="btn wide"
          onClick={() => (kitPick ? A.homeTodayWith(kitPick) : fail('Choose what you have at home'))}
        >
          Start at home
        </button>
      </Step>
      <Step open={step === 'tips'} title="Form tips and warm-up" onBack={() => setStep('')}>
        {cue ? <p className="m0">{cue}</p> : null}
        {warm ? <p className="m0 num">{warm}</p> : null}
        {cue || warm ? null : <p className="m0">No tips for this one.</p>}
      </Step>
      <Step open={step === 'cancel'} title="Cancel workout" onBack={() => setStep('')}>
        <ClearsSets />
        <button type="button" className="btn text bad" onClick={() => A.train('')}>
          Cancel workout
        </button>
      </Step>
    </SheetPage>
  );
}

export function ExerciseSheet({ i }: { i: number }): ReactNode {
  const e = cfg().workouts[ui.editingWorkout]?.items[i];
  const str = (v: number | null | undefined) => (v == null ? '' : String(v));
  // Blocks come from training's dated goal (r1b #3); none while it is ongoing.
  const shape = goalShape();
  const start = {
    n: e?.n ?? '',
    sets: str(e?.sets),
    lo: str(e?.lo),
    hi: str(e?.hi),
    w: str(e?.w),
    step: str(e?.step),
    blk: e?.blk?.join(',') ?? '',
    cue: e ? meta(e).cue : '',
    u: e?.u === 'sec' ? 'sec' : 'reps',
    hold: String(e?.hold ?? 0),
    side: e?.side ? '1' : '',
  };
  const [v, setV] = useState(start);
  // Leaving for the demo would lose unsaved edits, so the button shows only while nothing has changed.
  const edited = (Object.keys(start) as (keyof typeof start)[]).some((k) => v[k] !== start[k]);
  if (!e) return <Gone />;
  const f = (k: 'sets' | 'lo' | 'hi' | 'w' | 'step', l: string) => (
    <Input type="number" key={k} label={l} value={v[k]} onChange={(x) => setV({ ...v, [k]: x })} step="0.5" />
  );
  const save = (): void => {
    A.saveExerciseOrAsk(i, {
      n: v.n,
      sets: num(v.sets),
      lo: num(v.lo),
      hi: num(v.hi),
      w: num(v.w),
      step: num(v.step),
      blk: v.blk,
      cue: v.cue,
      u: v.u === 'sec' ? 'sec' : 'reps',
      hold: v.u === 'sec' || v.hold === '0' ? null : num(v.hold),
      side: v.side === '1',
    });
  };
  // Workout extras (23 Dec): reps or seconds (left as it is once sets are logged), a hold on each rep, each side.
  const fixed = unitFixed(e.id),
    sec = v.u === 'sec';
  return (
    <SheetPage title="Edit exercise" save={{ l: 'Save', on: save }} size="full">
      {edited ? null : (
        <button
          type="button"
          className="btn tonal sm self-start"
          onClick={() => openSheet({ k: 'demo', id: e.id, name: e.n, cue: meta(e).cue, back: { k: 'exercise', i } })}
        >
          How to do it
        </button>
      )}
      <Input label="Name" value={v.n} onChange={(x) => setV({ ...v, n: x })} max={80} />
      <div className="q segbox">
        <span className="ql" aria-hidden="true">
          Counted in
        </span>
        <RadioGrid
          className="seg tap"
          label="Counted in"
          items={[
            { v: 'reps', l: 'Reps', off: fixed && sec },
            { v: 'sec', l: 'Seconds', off: fixed && !sec },
          ]}
          value={v.u}
          onPick={(u) => setV({ ...v, u })}
        />
      </div>
      <div className="grid3">
        {f('sets', 'Sets')}
        {f('lo', sec ? 'Seconds from' : 'Reps from')}
        {f('hi', sec ? 'Seconds to' : 'Reps to')}
      </div>
      {sec ? null : (
        <div className="q segbox">
          <span className="ql" aria-hidden="true">
            Hold each rep
          </span>
          <RadioGrid
            className="seg tap five"
            label="Hold each rep"
            items={HOLD_CHOICES}
            value={v.hold}
            onPick={(hold) => setV({ ...v, hold })}
          />
        </div>
      )}
      <div className="list group">
        <button
          type="button"
          className="row rowb"
          role="switch"
          aria-checked={v.side === '1'}
          onClick={() => setV({ ...v, side: v.side === '1' ? '' : '1' })}
        >
          <span className="lbl">
            <span className="what">Each side</span>
          </span>
          <span className={`switch${v.side === '1' ? ' on' : ''}`} aria-hidden="true" />
        </button>
      </div>
      <div className="grid2">
        {f('w', 'Starting weight (kg)')}
        {f('step', 'Add when ready (kg)')}
      </div>
      <small>
        When every set hits the top of the range two sessions running, your trainer suggests adding this much.
      </small>
      <ChoiceField
        label="Which weeks"
        value={v.blk as '' | '1,3' | '2'}
        items={blkChoices(shape)}
        onChange={(x) => setV({ ...v, blk: x })}
      />
      {shape ? null : <small>Blocks come with a dated training goal (Your programme, How long it runs).</small>}
      <Input label="Form cue" value={v.cue} onChange={(x) => setV({ ...v, cue: x })} max={240} />
      <button type="button" className="btn text bad" onClick={() => A.deleteExercise(i)}>
        Delete exercise
      </button>
    </SheetPage>
  );
}

/** Hold each rep: none, or 2, 3, 5 or 10 seconds (workout extras, 23 Dec). Shared with Your own's exercise sheet. */
export const HOLD_CHOICES: readonly { v: string; l: string }[] = [
  { v: '0', l: 'None' },
  ...HOLDS.map((n) => ({ v: String(n), l: `${n} s` })),
];

/** Workout mode's timer for one set of a held exercise (workout extras, 23 Dec; physio list item 1): the physio list's
 *  hold timer, for that set alone (both sides for each side). At the end the set is ticked with its seconds or reps,
 *  so the rest timer starts as it does for a tick. Today only. */
export function SetHoldSheet({ id, i }: { id: string; i: number }): ReactNode {
  const [it] = useState<{ x: PhysioItem; w: number | null; r: number } | null>(() => {
    const g = readDay(ui.date).gym,
      e = g && ui.date === today() ? exFor(g.choice, ui.date).find((x) => x.id === id) : undefined;
    if (!g || !e || (e.u !== 'sec' && !e.hold)) return null;
    const v = setVals(e, i, target(e, ui.date), g, lastSets(e.id, ui.date)),
      x: PhysioItem = {
        id: e.id,
        n: e.n,
        sets: 1,
        u: e.u === 'sec' ? 'sec' : 'both',
        hold: e.u === 'sec' ? v.r : (e.hold ?? 0),
        often: 'gym',
      };
    if (e.u !== 'sec') x.reps = v.r;
    if (e.side) x.side = true;
    return { x, w: v.w, r: v.r };
  });
  if (!it || it.r < 1) return <Gone />;
  return (
    <SheetPage title={it.x.n} done size="full">
      <HoldTimer
        it={it.x}
        setNo={i + 1}
        onEnd={() => {
          const s = readDay(ui.date).gym?.sets?.[id]?.[i];
          if (!((s?.r ?? 0) > 0)) A.toggleSet(id, i, it.r, it.w);
        }}
      />
    </SheetPage>
  );
}
