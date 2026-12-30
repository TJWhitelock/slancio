// Sheets for the day on screen: a day off, a schedule row's menu, a schedule block or an extra, and adding things.
// Moving a workout or study is in plan.tsx.
import { unitsNow } from '../../lib/units.ts';
import { WeightInput } from '../UnitInputs.tsx';
import { useState, type ReactNode } from 'react';
import { addD, dayFull, dow, fmtD, hm, num, today } from '../../../shared/model/dates.ts';
import { CLASS_ID, KINDS, OFFS } from '../../../shared/model/defaults.ts';
import { nextExtraId } from '../../../shared/model/cardio.ts';
import type { When } from '../../lib/workplan.ts';
import type { Block, Extra, Kind } from '../../../shared/model/types.ts';
import { templateOn } from '../../lib/history.ts';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { blockMinutes, hiddenKind, isReminder, isWorkout } from '../../lib/plan.ts';
import { dayLocked, isFrozen, plannedTimes, startsLine, trackingOn } from '../../lib/dated.ts';
import { timesMode } from '../../lib/areas.ts';
import { logsFood } from '../../lib/foodlog.ts';
import { macroBy } from '../../lib/macroby.ts';
import { closeSheet, go, openSheet, setUi, type Sheet, ui } from '../../lib/ui.ts';
import { ChoiceRows, Input, RowBtn } from '../ui.tsx';
import { ChoiceField, DateField, TimeField, TimeWheelsField } from '../pickers.tsx';
import { DayChips, WEEK_DAYS } from '../DayChips.tsx';
import { daysWords } from '../../lib/studyview.ts';
import { SheetPage, Step } from './frame.tsx';
import { ClearsSets, Gone, KindSelect } from './parts.tsx';

/** A way of adding: a sheet of its own, or (the body log) a page, with a short line saying what it adds. */
type AddPath = { l: string; meta: string } & ({ to: Sheet } | { page: string });
/**
 * The ways of adding to day `d`, for Today's add button: something to do (not on a day off, where nothing is), exercise
 * that wasn't planned (Exercise's "Log something else"), food (or the day's totals), a weigh-in, the body log and study
 * time, each only while its area is tracked, and only up to today. Every row has a short line (end-to-end review #18).
 */
export function addPaths(d: string): AddPath[] {
  // What the day tracked (I-int r3): a day gone by offers what it had then.
  const tr = trackingOn(d),
    rec = readDay(d),
    todo: AddPath[] = rec.off ? [] : [{ l: 'To-do', meta: 'Just this day, or every week', to: { k: 'addItem' } }];
  // A day to come has had no exercise, food, weigh-in or study yet: only something to do can be added to it.
  if (d > today()) return todo;
  const xid = tr.train ? nextExtraId(rec.cardio) : null;
  return [
    ...todo,
    ...(xid
      ? [
          {
            l: 'Exercise',
            meta: 'A run, swim, ride, walk, class or something else',
            to: { k: 'cardioLog', d, id: xid } as Sheet,
          },
        ]
      : []),
    // Food follows how it is tracked (batch E): the day's totals, or food added (ticking meals, or meal by meal); none
    // with Just show my targets.
    ...(tr.food === 'mfp' && macroBy(d) === 'day'
      ? [{ l: 'Food', meta: 'The day’s totals', to: { k: 'mfp' } as Sheet }]
      : logsFood(tr)
        ? [{ l: 'Food', meta: 'A snack, drink or meal out', to: { k: 'food' } as Sheet }]
        : []),
    ...(tr.weight
      ? [{ l: 'Weigh-in', meta: d === today() ? 'Today’s weight' : 'The day’s weight', to: { k: 'weigh', d } as Sheet }]
      : []),
    ...(tr.body ? [{ l: 'Body log', meta: 'Measurements', page: 'body' }] : []),
    ...(tr.study ? [{ l: 'Study time', meta: 'Time you’ve already done', to: { k: 'logStudy' } as Sheet }] : []),
  ];
}

/** Today's add button opens this: one row per way of adding to the day, each opening its own sheet in its place. */
export function AddSheet(): ReactNode {
  const d = ui.date;
  return (
    <SheetPage title={d === today() ? 'Add to today' : `Add to ${fmtD(d)}`} close>
      <div className="list">
        {addPaths(d).map((x) => (
          <RowBtn
            key={x.l}
            title={x.l}
            meta={x.meta}
            chevron
            onClick={() => {
              if ('to' in x) openSheet(x.to);
              else {
                closeSheet();
                go('more', x.page);
              }
            }}
          />
        ))}
      </div>
    </SheetPage>
  );
}

/**
 * "This day" (combined review, 14 Dec), from Today's top bar: what was under the habits (editing this weekday for every
 * week and the day off; period days moved to Body log, 15 Dec), so the day's screen is the day only.
 */
export function DaySheet(): ReactNode {
  const d = ui.date,
    rec = readDay(d),
    // A day saved as it was (review r1 M2): only the weekday to edit, as its day off and period can't change. So too a
    // day before the plan's start (Tom, 30 Dec), which says when the plan starts.
    saved = dayLocked(d);
  return (
    <SheetPage title={fmtD(d)} done>
      {saved ? <p className="m0 hsub">{isFrozen(d) ? 'Saved as it was' : startsLine()}</p> : null}
      {/* A saved day off says so (polish review M3): never a blank sheet. */}
      {saved && rec.off ? <p className="m0">Day off: {rec.off}</p> : null}
      <div className="list">
        {rec.off && !saved ? null : (
          <RowBtn
            title={`Edit ${dayFull(dow(d))}s…`}
            chevron
            onClick={() => {
              setUi({ editingWeekday: dow(d) });
              // Back from the page puts the focus on This day, which opened the sheet (the sheet's row goes with it).
              document.querySelector<HTMLElement>('#app [data-opener="tb-day"]')?.focus({ preventScroll: true });
              go('more', 'weekday');
            }}
          />
        )}
        {saved ? null : (
          <RowBtn
            title="Day off"
            value={rec.off || 'No'}
            label={rec.off ? `Day off: ${rec.off}` : 'Day off'}
            chevron
            haspopup
            onClick={() => openSheet({ k: 'dayOff' })}
          />
        )}
      </div>
    </SheetPage>
  );
}

export function DayOffSheet(): ReactNode {
  const cur = readDay(ui.date).off;
  return (
    <SheetPage title={`Day off on ${fmtD(ui.date)}`} done>
      <small>Nothing is required on a day off, and this week's study and gym targets shrink to match.</small>
      <ChoiceRows label={`Day off on ${fmtD(ui.date)}`}>
        {OFFS.map((t) => (
          <RowBtn key={t} title={t} checked={cur === t} onClick={() => A.setOff(t)} />
        ))}
      </ChoiceRows>
      {cur ? (
        <div className="list">
          <RowBtn title="Not a day off after all" onClick={() => A.setOff('')} />
        </div>
      ) : null}
    </SheetPage>
  );
}

/** Start and end times. Either can be left empty: an untimed item, or a moment with no end. */
function Times(p: {
  s: string;
  e: string;
  setS: (v: string) => void;
  setE: (v: string) => void;
  startOptional?: boolean;
}): ReactNode {
  return (
    <div className="grid2">
      <TimeField label="Start" value={p.s} onChange={p.setS} optional={p.startOptional} />
      <TimeField label="End" value={p.e} onChange={p.setE} optional />
    </div>
  );
}

/** Something added to the day on screen only. */
export function ExtraSheet({ id }: { id: string }): ReactNode {
  const extra = (readDay(ui.date).extra ?? []).find((x) => x.id === id);
  const [label, setLabel] = useState(extra?.label ?? ''),
    [s, setS] = useState(extra?.s ?? ''),
    [e, setE] = useState(extra?.e ?? '');
  if (!extra) return <Gone />;
  return (
    <SheetPage
      title="Edit this item"
      save={{ l: 'Save', on: () => A.saveExtra(extra.id, { label, s, e }) }}
      size="full"
    >
      {extra.kind === 'study' && extra.done ? <StudyTime id={extra.id} cur={extra.mins} full={0} /> : null}
      {/* The hero's "···" leads here for something added to the day: it can be ticked here too (L1 r1a #3). */}
      {extra.done || extra.kind === 'gym' || isReminder(extra.kind) ? null : (
        <button
          type="button"
          className="btn tonal"
          onClick={() => {
            A.tickExtra(extra.id);
            closeSheet();
          }}
        >
          Mark as done
        </button>
      )}
      <Input label="Name" value={label} onChange={setLabel} max={80} />
      {/* Just the days (26 Dec): a planned workout or study has no time here; the one it has is kept. */}
      {(extra.kind === 'gym' || extra.kind === 'study') && !extra.done && !plannedTimes(ui.date) ? null : (
        <Times s={s} e={e} setS={setS} setE={setE} startOptional />
      )}
      <button type="button" className="btn text bad" onClick={() => A.removeExtra(extra.id)}>
        Remove from today
      </button>
    </SheetPage>
  );
}

/**
 * The "···" menu of a schedule row on Today. Everything here is about today only, except "Edit every Tuesday…",
 * which opens the weekly block's editor, and Delete, which asks first: nothing changes every week in one tap.
 */
export function BlockMenuSheet({ id }: { id: string }): ReactNode {
  const day = dow(ui.date),
    // The day's own plan (Phase I): a day gone by has the blocks it had then.
    block = templateOn(cfg(), ui.date).find((x) => x.id === id),
    moved = block ? undefined : (readDay(ui.date).extra ?? []).find((x) => x.id === id && x.kind === 'gym'),
    [step, setStep] = useState<'' | 'time' | 'delete' | 'rest' | 'when'>('');
  if (moved) return <GymExtraMenu x={moved} />;
  if (!block) return <Gone />;
  const rec = readDay(ui.date),
    DAY = dayFull(day),
    tickable = block.kind !== 'gym' && !isReminder(block.kind),
    studied = block.kind === 'study' ? rec.t?.[block.id] : undefined,
    // Said of the day it is about: "today" only on today.
    rest = ui.date === today() ? 'Not training today' : 'No workout this day',
    // A workout chosen for a day to come (only older versions did that) can be taken off before its day (L1 r1b #5).
    ahead = block.kind === 'gym' && ui.date > today() && isWorkout(rec.gym?.choice),
    // Phase L3: "When did you go?" for something ticked off without a timer (study has its own: the timer and Log
    // time), and for the class or a workout finished without the app's timer.
    tk = rec.t?.[block.id],
    g = rec.gym,
    when: When | null =
      tk && tickable && block.kind !== 'study'
        ? { k: 'tick', id: block.id, mins: blockMinutes(block) }
        : block.kind === 'gym' && g?.done && g.choice !== 'none' && (g.choice === CLASS_ID || !(g.s && g.e))
          ? { k: 'gym', mins: blockMinutes(block) || 60 }
          : null,
    // Just the days: no planned time to start from (26 Dec).
    wentAt = when ? ((when.k === 'tick' ? tk?.s : g?.s) ?? (plannedTimes(ui.date) ? block.s : '')) : '',
    // A workout or study with no time, not done yet, today or later, by Days and times: one can be added for the day.
    anyTime =
      (block.kind === 'gym' || block.kind === 'study') &&
      !block.s &&
      !rec.at?.[block.id] &&
      plannedTimes(ui.date) &&
      ui.date >= today() &&
      !dayLocked(ui.date) &&
      (block.kind === 'gym' ? !g?.done && g?.choice !== 'none' : !tk);
  return (
    <SheetPage title={block.label}>
      <div className="list">
        {studied ? <RowBtn title="Time studied" value={hm(studied.m)} chevron onClick={() => setStep('time')} /> : null}
        {when ? (
          <RowBtn title="When did you go?" value={wentAt || 'Not set'} chevron onClick={() => setStep('when')} />
        ) : null}
        {/* The hero's "···" leads here, so its block can be ticked here too (L1 r1a #3). */}
        {tickable && !rec.t?.[block.id] ? (
          <RowBtn
            title="Mark as done"
            onClick={() => {
              A.tick(block.id);
              closeSheet();
            }}
          />
        ) : null}
        {/* Any time that day (point 8, 30 Dec): a time for that day only, which puts it in the schedule. */}
        {anyTime ? (
          <RowBtn
            title="Add a time"
            chevron
            haspopup
            onClick={() => openSheet({ k: 'planAt', d: ui.date, key: `b${block.id}` })}
          />
        ) : null}
        {ahead ? <RowBtn title="Clear the chosen workout" onClick={() => A.train('')} /> : null}
        {block.kind === 'gym' && !ahead ? (
          <>
            {/* A workout starts only on today: another day's menu offers no other one to start. */}
            {ui.date === today() ? (
              <RowBtn title="Different workout today" chevron onClick={() => openSheet({ k: 'changeSession' })} />
            ) : null}
            <RowBtn
              title={rest}
              // Sets already logged would go: ask first.
              onClick={() => (A.setsLogged() ? setStep('rest') : A.train('none'))}
            />
          </>
        ) : null}
        {tickable ? <RowBtn title="Skip today" onClick={() => A.skipToday(block.id)} /> : null}
        {block.kind === 'study' || block.kind === 'gym' ? (
          <RowBtn
            title="Move…"
            meta="Just this week, or every week"
            chevron
            onClick={() => openSheet({ k: 'move', id: block.id, d: ui.date })}
          />
        ) : null}
        <RowBtn title={`Edit ${DAY}s…`} chevron onClick={() => openSheet({ k: 'block', id: block.id, weekday: day })} />
        <RowBtn title="Delete" bad onClick={() => setStep('delete')} />
      </div>
      <Step open={step === 'time'} title="Time studied" onBack={() => setStep('')}>
        <StudyTime id={block.id} cur={studied?.m ?? 0} full={blockMinutes(block)} />
      </Step>
      <Step open={step === 'when'} title="When did you go?" onBack={() => setStep('')}>
        {when ? <WhenBody what={when} at={wentAt} /> : null}
      </Step>
      <Step open={step === 'rest'} title={rest} onBack={() => setStep('')}>
        <ClearsSets />
        <button type="button" className="btn text bad" onClick={() => A.train('none')}>
          {rest}
        </button>
      </Step>
      <Step open={step === 'delete'} title="Delete" onBack={() => setStep('')}>
        <DeleteBody block={block} day={day} />
      </Step>
    </SheetPage>
  );
}

/** The menu of a workout moved to the day (or added for it): it is the day's workout, so the workout's own options,
 *  Move…, and putting it back on its own day (or, added for the day, taking it off). */
function GymExtraMenu({ x }: { x: Extra }): ReactNode {
  const [step, setStep] = useState<'' | 'rest'>(''),
    on = ui.date === today(),
    rest = on ? 'Not training today' : 'No workout this day',
    home = x.from && x.src ? x.from : '';
  return (
    <SheetPage title={x.label}>
      <div className="list">
        {on ? (
          <RowBtn title="Different workout today" chevron onClick={() => openSheet({ k: 'changeSession' })} />
        ) : null}
        <RowBtn title={rest} onClick={() => (A.setsLogged() ? setStep('rest') : A.train('none'))} />
        <RowBtn
          title="Move…"
          meta="Just this week, or every week"
          chevron
          onClick={() => openSheet({ k: 'move', id: x.id, d: ui.date })}
        />
        <RowBtn
          title={home ? `Put it back on ${dayFull(dow(home))}` : 'Remove from today'}
          bad={!home}
          onClick={() => A.removeGymExtra(x.id)}
        />
      </div>
      <Step open={step === 'rest'} title={rest} onBack={() => setStep('')}>
        <ClearsSets />
        <button type="button" className="btn text bad" onClick={() => A.train('none')}>
          {rest}
        </button>
      </Step>
    </SheetPage>
  );
}

/** The weekdays of a block's group (a to-do added to several days at once, batch O6), when it is on more than one. */
const groupOf = (b: Block): { g: string; days: number[] } | null => {
  const days = b.g ? A.groupDays(b.g) : [];
  return b.g && days.length > 1 ? { g: b.g, days } : null;
};
/** Delete from all of a group's days, with Undo after. */
const DeleteAll = ({ g }: { g: string }): ReactNode => (
  <button type="button" className="btn text bad" onClick={() => A.deleteGroup(g)}>
    Delete from all its days
  </button>
);

/** What Delete says before a block comes off every week, and the button that does it (with Undo after). A block in a
 *  group says the days it is on, and can come off all of them too. */
function DeleteBody({ block, day }: { block: Block; day: number }): ReactNode {
  const tickable = block.kind !== 'gym' && !isReminder(block.kind),
    DAY = dayFull(day),
    group = groupOf(block);
  return (
    <>
      <p className="m0">
        {group ? `“${block.label}” is ${daysWords(group.days)}.` : `“${block.label}” comes off every ${DAY}.`}
        {tickable ? ' To leave it out just today, skip it instead.' : ''}
      </p>
      <button type="button" className="btn text bad" onClick={() => A.deleteBlock(day, block.id)}>
        {`Delete from every ${DAY}`}
      </button>
      {group ? <DeleteAll g={group.g} /> : null}
    </>
  );
}

/** Delete from a row's swipe: the same question as the row menu's Delete, in a sheet of its own (Cancel keeps it). */
export function DeleteBlockSheet({ id }: { id: string }): ReactNode {
  const day = dow(ui.date),
    block = templateOn(cfg(), ui.date).find((x) => x.id === id);
  if (!block) return <Gone />;
  return (
    <SheetPage title="Delete">
      <DeleteBody block={block} day={day} />
    </SheetPage>
  );
}

/** A block of the weekly schedule, for every week on its weekday (from the row menu, or the schedule editor). */
export function BlockSheet({ id, weekday }: { id: string; weekday?: number }): ReactNode {
  const day = weekday ?? dow(ui.date);
  const block = (cfg().schedule[day] ?? []).find((x) => x.id === id);
  const [label, setLabel] = useState(block?.label ?? ''),
    [s, setS] = useState(block?.s ?? ''),
    [e, setE] = useState(block?.e ?? '');
  const [kind, setKind] = useState<Kind>(block?.kind ?? 'routine');
  if (!block) return <Gone />;
  const DAY = `every ${dayFull(day)}`,
    group = groupOf(block);
  return (
    <SheetPage
      title={block.label}
      save={{ l: 'Save', on: () => A.saveBlock(day, block.id, { label, s, e, kind }) }}
      size="full"
    >
      <p className="over">Changes {DAY}</p>
      <Input label="Name" value={label} onChange={setLabel} max={80} />
      {/* Just the days (26 Dec): a workout or study has no time here; the one it has is kept for Days and times. */}
      {(block.kind === 'gym' || block.kind === 'study') && !plannedTimes(ui.date) ? null : (
        <Times s={s} e={e} setS={setS} setE={setE} startOptional />
      )}
      <KindSelect
        value={kind}
        onChange={setKind}
        kinds={(Object.keys(KINDS) as Kind[]).filter((k) => k === kind || !hiddenKind(k))}
      />
      {group ? <p className="m0">{`“${block.label}” is ${daysWords(group.days)}.`}</p> : null}
      <button type="button" className="btn text bad" onClick={() => A.deleteBlock(day, block.id)}>
        {`Delete from ${DAY}`}
      </button>
      {group ? <DeleteAll g={group.g} /> : null}
    </SheetPage>
  );
}

/** How long a ticked study block (or extra study) really took: nudge by 15 minutes, put back the full block, or type it. */
function StudyTime({ id, cur, full }: { id: string; cur: number; full: number }): ReactNode {
  const [v, setV] = useState('');
  return (
    <section className="studytime" aria-labelledby={`st-${id}`}>
      <h3 id={`st-${id}`}>How long did you study?</h3>
      <p className="m0 num">
        Logged: <b>{hm(cur)}</b>
      </p>
      <div className="btns fill">
        <button
          type="button"
          className="btn tonal"
          disabled={cur <= 15}
          onClick={() => A.setStudyMinutes(id, cur - 15)}
        >
          −15 min
        </button>
        <button
          type="button"
          className="btn tonal"
          disabled={cur + 15 > 1440}
          onClick={() => A.setStudyMinutes(id, cur + 15)}
        >
          +15 min
        </button>
        {full > 0 && full !== cur ? (
          <button type="button" className="btn tonal" onClick={() => A.setStudyMinutes(id, full)}>
            Full block ({full} min)
          </button>
        ) : null}
      </div>
      <Input label="Or type the minutes" type="number" mode="numeric" step="1" value={v} onChange={setV} />
      <button type="button" className="btn" disabled={!v.trim()} onClick={() => A.setStudyMinutes(id, Number(v))}>
        Save the time
      </button>
    </section>
  );
}

/** Repeat's days (batch O6): Every day and Weekdays as quick picks, then a chip for each weekday. A quick pick that is
 *  on, tapped again, goes back to just `home` (the day on screen's weekday). */
function RepeatDays({
  value,
  home,
  onChange,
}: {
  value: readonly number[];
  home: number;
  onChange: (v: number[]) => void;
}): ReactNode {
  const all = value.length === 7,
    weekdays = value.length === 5 && WEEKDAYS.every((d) => value.includes(d));
  const quick = (l: string, on: boolean, to: readonly number[]): ReactNode => (
    <button
      type="button"
      className={`chip${on ? ' on' : ''}`}
      aria-pressed={on}
      onClick={() => onChange(on ? [home] : [...to])}
    >
      {l}
    </button>
  );
  return (
    <div className="stack">
      <div className="chips tap">
        {quick('Every day', all, WEEK_DAYS)}
        {quick('Weekdays', weekdays, WEEKDAYS)}
      </div>
      <DayChips
        label="Repeat on"
        value={value}
        onTap={(d, on) => onChange(on ? value.filter((x) => x !== d) : [...value, d])}
      />
    </div>
  );
}
const WEEKDAYS = [1, 2, 3, 4, 5] as const;

/**
 * Add to the day on screen, or to a weekday of the schedule when opened from the editor. From the day (batch O6): just
 * that day, repeating on the weekdays picked (only the day on screen's weekday ticked to start), or on another date.
 */
export function AddItemSheet({ weekday: day, study }: { weekday?: number; study?: true }): ReactNode {
  const fixed = day != null;
  const [label, setLabel] = useState(''),
    [s, setS] = useState(''),
    [e, setE] = useState(''),
    [m, setM] = useState('');
  const [kind, setKind] = useState<Kind>(study ? 'study' : 'routine'),
    [when, setWhen] = useState<'once' | 'repeat' | 'date'>('once'),
    [days, setDays] = useState<number[]>(() => [dow(ui.date)]),
    [on, setOn] = useState('');
  // Nothing from an area that is switched off: it wouldn't show.
  const kinds = (
    fixed
      ? (['routine', 'optional', 'study', 'note', 'gym', 'free'] as const)
      : (['routine', 'optional', 'study'] as const)
  ).filter((k) => !hiddenKind(k));
  // Just the days (Plan by, 26 Dec): a workout or study has no planned time, so none is asked; its minutes are.
  const untimed =
    (kind === 'gym' || kind === 'study') && !(fixed ? timesMode() : plannedTimes(when === 'date' && on ? on : ui.date));
  const t = today();
  return (
    <SheetPage
      title={fixed ? `Add a block to every ${dayFull(day)}` : 'Add to your day'}
      save={{
        l: 'Add',
        on: () =>
          A.addItem({
            label,
            s: untimed ? '' : s,
            e: untimed ? '' : e,
            kind,
            mins: num(m),
            weekly: !fixed && when === 'repeat',
            ...(fixed ? { day } : when === 'repeat' ? { days } : when === 'date' ? { on } : {}),
          }),
      }}
      size="full"
    >
      <Input
        label="What is it"
        value={label}
        onChange={setLabel}
        placeholder="e.g. Call mum, dentist, meal prep"
        max={80}
      />
      {untimed ? null : (
        <div className="grid2">
          <TimeField label="Start" value={s} onChange={setS} optional />
          <TimeField label="End" value={e} onChange={setE} optional />
        </div>
      )}
      <KindSelect value={kind} onChange={setKind} kinds={kinds} />
      {kind === 'study' || (untimed && kind === 'gym') ? (
        <Input
          type="number"
          label={untimed ? 'Minutes' : 'Study minutes (if you have not set times)'}
          value={m}
          onChange={setM}
          mode="numeric"
        />
      ) : null}
      {fixed ? null : (
        <>
          <ChoiceField
            label="When"
            value={when}
            items={[
              { v: 'once', l: `Just ${fmtD(ui.date)}` },
              { v: 'repeat', l: 'Repeat…' },
              { v: 'date', l: 'On a date…' },
            ]}
            onChange={setWhen}
          />
          {when === 'repeat' ? <RepeatDays value={days} home={dow(ui.date)} onChange={setDays} /> : null}
          {when === 'date' ? <DateField label="Date" value={on} onChange={setOn} min={t} max={addD(t, 365)} /> : null}
        </>
      )}
    </SheetPage>
  );
}

/** The last weight logged on or before `d` (looking back up to a year), for starting the weigh-in box. */
function lastWeight(d: string): number | null {
  for (let i = 0; i <= 365; i++) {
    const w = readDay(addD(d, -i)).w;
    if (w != null) return w;
  }
  return null;
}

/** Logging the body: today's weigh-in, or the Body log page for measurements. */
export function BodySheet(): ReactNode {
  const tr = trackingOn(today()),
    more = tr.body;
  return (
    <SheetPage title="Log body" done>
      <div className="list">
        {tr.weight ? <RowBtn title="Weigh-in" chevron onClick={() => openSheet({ k: 'weigh', d: today() })} /> : null}
        <RowBtn
          title={more ? 'Measurements' : 'Body log'}
          meta={more ? undefined : 'Every weigh-in, by week'}
          chevron
          onClick={() => {
            closeSheet();
            go('more', 'body');
          }}
        />
      </div>
    </SheetPage>
  );
}

/** The morning weigh-in for day `d`: one box, started from that day's weight or the last one logged, with steps of
 *  0.1 kg. Used from Today and Progress. */
export function WeighSheet({ d }: { d: string }): ReactNode {
  const cur = readDay(d).w,
    u = unitsNow().w;
  // Held in kg; the boxes are in the person's units (Settings → Units, 16 Dec).
  const [kg, setKg] = useState<number | null>(() => cur ?? lastWeight(d) ?? null);
  const stepBy = u === 'kg' ? 0.1 : 0.5 / 2.20462262,
    stepWord = u === 'kg' ? '0.1 kg' : '½ lb';
  const step = (n: number): void => {
    if (kg != null) setKg(Math.round((kg + n) * 100) / 100);
  };
  return (
    <SheetPage
      title="Morning weigh-in"
      save={{ l: 'Save', on: () => A.saveWeighIn(d, kg == null ? null : Math.round(kg * 10) / 10) }}
    >
      <small>{fmtD(d)}</small>
      <WeightInput kg={kg} onChange={setKg} label="Weight" />
      <div className="btns fill">
        <button type="button" className="btn tonal" disabled={kg == null} onClick={() => step(-stepBy)}>
          −{stepWord}
        </button>
        <button type="button" className="btn tonal" disabled={kg == null} onClick={() => step(stepBy)}>
          +{stepWord}
        </button>
      </div>
      {cur != null ? (
        <button type="button" className="btn text bad" onClick={() => A.clearWeighIn(d)}>
          Clear this weigh-in
        </button>
      ) : null}
    </SheetPage>
  );
}

/** "When did you go?" (Phase L3): the time something ticked off without a timer really happened, so its row moves
 *  there. It starts at the planned time. */
function WhenBody({ what, at }: { what: When; at: string }): ReactNode {
  const [v, setV] = useState(at);
  return (
    <>
      <TimeWheelsField label="Time" value={v} onChange={setV} />
      <small>Its row moves to this time. Nothing else changes.</small>
      <button
        type="button"
        className="btn"
        onClick={() => {
          if (A.setWhen(what, v)) closeSheet();
        }}
      >
        Save
      </button>
    </>
  );
}
