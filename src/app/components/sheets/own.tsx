// Phase L4, "Your own" split's sheets: the library to add an exercise to a day, a day's options (its name, whether it
// is mostly lower body, moving it up or down, taking it out), and an exercise's (its sets, moving it to another day,
// taking it out). These are the button ways of everything the editor's drag and drop does. They change the draft
// (lib/ownedit.ts), never the plan: "Use this split" on the page stores it.
import { muscleName } from '../../../shared/model/splits.ts';
import { type ReactNode, useState } from 'react';
import {
  addExercise,
  library,
  moveDayDown,
  moveDayUp,
  moveExerciseTo,
  OWN_MAX_SETS,
  removeDay,
  removeExercise,
  setDay,
  setForm,
  setNumbers,
} from '../../../shared/model/ownsplit.ts';
import { HOLD_CHOICES } from './gym.tsx';
import { editOwn, ownDraft } from '../../lib/ownedit.ts';
import { closeSheet, fail, openSheet } from '../../lib/ui.ts';
import { type RaceAdd, raceAddChoose, raceTarget } from '../../lib/raceadd.ts';
import { addD, dayFull, dow, fmtS } from '../../../shared/model/dates.ts';
import { exercisePlan, raceAsk, raceToAsk } from '../../lib/exercise.ts';
import { eventWord } from '../../../shared/model/goalplan.ts';
import { Input, RadioGrid, RowBtn } from '../ui.tsx';
import { SheetPage } from './frame.tsx';

const gone = <SheetPage title="Your own split">That is no longer in your split.</SheetPage>;
/** Applies a change and closes the sheet, or shows its refusal beside the form. */
function apply(f: Parameters<typeof editOwn>[0], said: string): void {
  if (editOwn(f, said)) closeSheet();
  else fail(ownDraft().problem ?? 'That can’t be done.');
}

/** The library, for one day: tap an exercise to add it at the end. Those already in the day are shown dimmed. */
export function OwnAddSheet({ day }: { day: string }): ReactNode {
  const own = ownDraft().own,
    d = own.days.find((x) => x.key === day),
    [q, setQ] = useState('');
  if (!d) return gone;
  const list = library(own.place).filter((x) => !q.trim() || x.n.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <SheetPage title={`Add to ${d.name}`} size="full">
      <Input label="Search" value={q} onChange={setQ} placeholder="e.g. row" />
      <div className="list">
        {list.map((x) => {
          const has = d.items.some((e) => e.id === x.id);
          return (
            <RowBtn
              key={x.id}
              title={x.n}
              meta={has ? 'Already in this day' : x.works.map(muscleName).join(', ')}
              disabled={has}
              onClick={() => addOrAsk(day, x.id, `${x.n} added to ${d.name}`)}
            />
          );
        })}
      </div>
    </SheetPage>
  );
}

/** Adds an exercise to a day, or (race plans 6a, C) a leg exercise near a race asks first: Add after the race · Add
 *  now. `at`: its place in the day (dragged in). */
export function addOrAsk(day: string, id: string, said: string, at?: number): void {
  if (raceAsk({ id })) {
    openSheet({ k: 'raceAdd', day, id, ...(at != null ? { at } : {}) });
    return;
  }
  if (at == null) apply((o) => addExercise(o, day, id), said);
  else editOwn((o) => addExercise(o, day, id, at), said);
}
/**
 * Race plans 6a, C (Q8, mockup 3, Recommended): a leg exercise added in the last three weeks to a race, from the own
 * split's editor or Settings › Workouts. "Add after the race" puts it in the workout now and keeps it out until the
 * day after the race (the goal remembers it); "Add now" adds it as usual. Equal buttons; Cancel adds nothing. No claim
 * about the legs (owner, 21 Dec).
 */
export function RaceAddSheet({ sh }: { sh: RaceAdd }): ReactNode {
  const t = raceTarget(sh),
    race = raceToAsk();
  if (!t || !race) return gone;
  const after = addD(race, 1),
    // Review of 6b: a ride or swim plan's day is the event.
    ev = eventWord(exercisePlan().plan?.cardio?.goal);
  return (
    <SheetPage title={t.name} cancel>
      <p className="m0">{`Your ${ev} is on ${dayFull(dow(race))} ${fmtS(race)}. “Add after the ${ev}” puts it in your workouts from ${dayFull(dow(after))} ${fmtS(after)}.`}</p>
      <div className="btns col">
        <button type="button" className="btn tonal wide" onClick={() => raceAddChoose(sh, true)}>
          {`Add after the ${ev}`}
        </button>
        <button type="button" className="btn tonal wide" onClick={() => raceAddChoose(sh, false)}>
          Add now
        </button>
      </div>
    </SheetPage>
  );
}

/** A day's options: its name and whether it is mostly lower body (Save), moving it, and taking it out. */
export function OwnDaySheet({ day }: { day: string }): ReactNode {
  const own = ownDraft().own,
    at = own.days.findIndex((x) => x.key === day),
    d = own.days[at],
    [name, setName] = useState(d?.name ?? ''),
    [lower, setLower] = useState(!!d?.lower);
  if (!d) return gone;
  return (
    <SheetPage
      title={d.name}
      save={{ l: 'Save', on: () => apply((o) => setDay(o, day, { name, lower }), `${name.trim() || d.name} saved`) }}
    >
      <Input label="Name" value={name} onChange={setName} max={40} />
      <div className="list">
        <button type="button" className="row rowb" role="switch" aria-checked={lower} onClick={() => setLower(!lower)}>
          <span className="lbl">
            <span className="what">Mostly lower body</span>
            <small>The app keeps a day between this and another legs day where it can.</small>
          </span>
          <span className={`switch${lower ? ' on' : ''}`} aria-hidden="true" />
        </button>
        <RowBtn
          title="Move day up"
          disabled={at === 0}
          onClick={() => apply((o) => moveDayUp(o, day), `${d.name} moved up to place ${at}`)}
        />
        <RowBtn
          title="Move day down"
          disabled={at === own.days.length - 1}
          onClick={() => apply((o) => moveDayDown(o, day), `${d.name} moved down to place ${at + 2}`)}
        />
        <RowBtn
          title="Remove this day"
          bad
          disabled={own.days.length <= 1}
          onClick={() => apply((o) => removeDay(o, day), `${d.name} removed`)}
        />
      </div>
    </SheetPage>
  );
}

/** An exercise's options: its sets, moving it to another day (at the end), and taking it out of the day. */
export function OwnExSheet({ day, i }: { day: string; i: number }): ReactNode {
  const own = ownDraft().own,
    d = own.days.find((x) => x.key === day),
    e = d?.items[i];
  if (!d || !e) return gone;
  return (
    <SheetPage title={e.n}>
      <div className="f">
        <span aria-hidden="true">Sets</span>
        <RadioGrid
          label="Sets"
          items={Array.from({ length: OWN_MAX_SETS }, (_, k) => ({ v: k + 1, l: String(k + 1) }))}
          value={e.sets}
          onPick={(sets) => apply((o) => setNumbers(o, day, i, { sets }), `${e.n}: ${sets} sets`)}
        />
      </div>
      {/* Workout extras (23 Dec): a hold on each rep (reps exercises) and each side; the unit is the library's. */}
      {e.u === 'sec' ? null : (
        <div className="f segbox">
          <span aria-hidden="true">Hold each rep</span>
          <RadioGrid
            className="seg five"
            label="Hold each rep"
            items={HOLD_CHOICES}
            value={String(e.hold ?? 0)}
            onPick={(v) =>
              apply(
                (o) => setForm(o, day, i, { hold: v === '0' ? null : Number(v) }),
                v === '0' ? `${e.n}: no hold` : `${e.n}: ${v} s hold`,
              )
            }
          />
        </div>
      )}
      <div className="list">
        <button
          type="button"
          className="row rowb"
          role="switch"
          aria-checked={!!e.side}
          onClick={() =>
            apply((o) => setForm(o, day, i, { side: !e.side }), e.side ? `${e.n}: not each side` : `${e.n}: each side`)
          }
        >
          <span className="lbl">
            <span className="what">Each side</span>
          </span>
          <span className={`switch${e.side ? ' on' : ''}`} aria-hidden="true" />
        </button>
      </div>
      <div className="list">
        {own.days
          .filter((x) => x.key !== day)
          .map((x) => (
            <RowBtn
              key={x.key}
              title={`Move to ${x.name}`}
              disabled={x.items.some((y) => y.id === e.id)}
              meta={x.items.some((y) => y.id === e.id) ? 'Already in that day' : undefined}
              onClick={() =>
                apply((o) => moveExerciseTo(o, day, i, x.key, x.items.length), `${e.n} moved to ${x.name}`)
              }
            />
          ))}
        <RowBtn
          title={`Take out of ${d.name}`}
          bad
          onClick={() => apply((o) => removeExercise(o, day, i), `${e.n} taken out of ${d.name}`)}
        />
      </div>
    </SheetPage>
  );
}
