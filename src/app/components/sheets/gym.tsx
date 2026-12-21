// Sheets for training and for editing the plan's workouts and meal options.
import { useState, type ReactNode } from 'react';
import { num, today } from '../../../shared/model/dates.ts';
import { macrosOnDay } from '../../lib/dated.ts';
import { CLASS_ID, meta } from '../../../shared/model/defaults.ts';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { blkChoices, cap, classNoun, exFor, homeForDay, setsDone, target, workoutUnderWay } from '../../lib/plan.ts';
import { kitNow } from '../../lib/exercise.ts';
import { gatesNow } from '../../lib/health.ts';
import { KitList } from '../KitList.tsx';
import type { HomeKit } from '../../../shared/model/library.ts';
import { warmText } from '../../lib/train.ts';
import { goalShape, hurtCard } from '../../lib/coaching.ts';
import { closeSheet, fail, go, openSheet, setUi, ui } from '../../lib/ui.ts';
import { ChoiceRows, Input, RowBtn } from '../ui.tsx';
import type { Allergen } from '../../../shared/model/prefs.ts';
import { AllergenTicks, HasTicks } from './food.tsx';
import type { FoodTag } from '../../../shared/model/diet.ts';
import { SheetPage, Step } from './frame.tsx';
import { ClearsSets, Gone } from './parts.tsx';
import { ChoiceField } from '../pickers.tsx';
import { nextFree, plannedId, swapChoices } from '../../../shared/model/swaps.ts';
import { gymBlockOn } from '../../views/train/Home.tsx';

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
    [step, setStep] = useState<'' | 'tips' | 'cancel' | 'hurts' | 'swap' | 'home'>(''),
    [kitPick, setKitPick] = useState<HomeKit[] | null>(null),
    [pick, setPick] = useState('');
  if (!g || !e) return <Gone />;
  // Swaps (owner, 18 Dec 23:08): from the planned exercise, at the gym or at home as today is done.
  const planned = plannedId(g, e.id, cfg().workouts[g.choice]?.items, homeForDay(g)),
    place = g.home || cfg().settings.progPlace === 'home' ? 'home' : 'gym',
    ids = all.map((x) => x.id),
    kit = place === 'home' ? (g.home ? g.homeKit : kitNow()) : undefined,
    // Question 3 or 4 Yes: no timed hold offered.
    l8 = gatesNow().lift8,
    choices = swapChoices(
      planned,
      place,
      ids.filter((x) => x !== e.id),
      kit,
      l8,
    ).filter((x) => x.id !== e.id),
    free = nextFree(e.id, place, ids, kit, l8),
    planHome = cfg().settings.progPlace === 'home';
  const cue = meta(e).cue,
    warm = warmText(e, target(e, ui.date).w),
    on = ui.date === today(),
    // Phase K: if it hurts, stop and swap (never a diagnosis, never a referral: owner's rule).
    hurt = on && step === 'hurts' ? hurtCard(today(), e.id, l8) : null;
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
        {on ? <RowBtn title="Swap workout" chevron onClick={() => openSheet({ k: 'changeSession' })} /> : null}
        {on ? (
          <RowBtn
            title="This hurts"
            meta={e.n}
            chevron
            onClick={() => {
              A.hurts(e.id);
              setStep('hurts');
            }}
          />
        ) : null}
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
      <Step open={step === 'hurts'} title={hurt?.title ?? `Stop ${e.n}`} onBack={() => setStep('')}>
        <p className="m0">{hurt?.body ?? `Stop ${e.n} for today.`}</p>
        <div className="btns">
          {hurt ? (
            <button type="button" className="btn sm" onClick={() => A.acceptCard(hurt)}>
              Swap it
            </button>
          ) : null}
          {/* Stop it for today only: on to the next exercise, with nothing changed for next time (r1a #3). */}
          <button type="button" className="btn tonal sm" onClick={() => A.skipExercise(e.id)}>
            Skip it today
          </button>
          <button type="button" className="btn tonal sm" onClick={closeSheet}>
            Close
          </button>
        </div>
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
  };
  const [v, setV] = useState(start);
  // Leaving for the demo would lose unsaved edits, so the button shows only while nothing has changed.
  const edited = (Object.keys(start) as (keyof typeof start)[]).some((k) => v[k] !== start[k]);
  if (!e) return <Gone />;
  const f = (k: 'sets' | 'lo' | 'hi' | 'w' | 'step', l: string) => (
    <Input type="number" key={k} label={l} value={v[k]} onChange={(x) => setV({ ...v, [k]: x })} step="0.5" />
  );
  const save = (): void => {
    A.saveExercise(i, {
      n: v.n,
      sets: num(v.sets),
      lo: num(v.lo),
      hi: num(v.hi),
      w: num(v.w),
      step: num(v.step),
      blk: v.blk,
      cue: v.cue,
    });
  };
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
      <div className="grid3">
        {f('sets', 'Sets')}
        {f('lo', 'Reps from')}
        {f('hi', 'Reps to')}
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

export function MealOptionSheet({ i }: { i: number }): ReactNode {
  const m = cfg().meals[ui.editingSlot][i];
  const [n, setN] = useState(m?.n ?? ''),
    [k, setK] = useState(String(m?.kcal ?? '')),
    [p, setP] = useState(String(m?.p ?? '')),
    [al, setAl] = useState<{ on: Allergen[]; none: boolean }>({ on: m?.allergens ?? [], none: !!m?.none }),
    // Phase L6: what's in it, as ticked before, or null (its name is read) until a tick changes.
    [has, setHas] = useState<FoodTag[] | null>(m?.has ?? null);
  if (!m) return <Gone />;
  return (
    <SheetPage
      title="Edit meal option"
      size="full"
      save={{
        l: 'Save',
        on: () => A.saveMealOption(i, n, num(k), num(p), { allergens: al.on, none: al.none }, has ?? undefined),
      }}
    >
      <Input label="Meal" value={n} onChange={setN} />
      {/* Tick it's done (18 Dec): no macros; the stored ones are kept as they are. */}
      {macrosOnDay(today()) ? (
        <div className={cfg().settings.track.kcal ? 'grid2' : undefined}>
          {cfg().settings.track.kcal ? (
            <Input type="number" label="Calories" value={k} onChange={setK} mode="numeric" />
          ) : null}
          <Input type="number" label="Protein (g)" value={p} onChange={setP} mode="numeric" />
        </div>
      ) : null}
      <HasTicks n={n} on={has} allergens={al.on} none={al.none} set={setHas} />
      <AllergenTicks on={al.on} none={al.none} set={(on, none) => setAl({ on, none })} />
      <button type="button" className="btn text bad" onClick={() => A.deleteMealOption(i)}>
        Delete option
      </button>
    </SheetPage>
  );
}
