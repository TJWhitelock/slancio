// Sheets for the day on screen: a day off, a schedule block or an extra, moving study, and adding things.
import { useState, type ReactNode } from 'react';
import { addD, dayFull, dow, fmtD, hm, num, today, wkStart } from '../../../shared/model/dates.ts';
import { KINDS, OFFS } from '../../../shared/model/defaults.ts';
import type { Kind } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { blockMinutes, hiddenKind, isReminder } from '../../lib/plan.ts';
import { openSheet, ui } from '../../lib/ui.ts';
import { Input } from '../ui.tsx';
import { ChoiceField, TimeField } from '../pickers.tsx';
import { Cancel, KindSelect } from './parts.tsx';

export function DayOffSheet(): ReactNode {
  const cur = readDay(ui.date).off;
  return (
    <>
      <h2>Day off on {fmtD(ui.date)}</h2>
      <small>Nothing is required on a day off, and this week's study and gym targets shrink to match.</small>
      {OFFS.map((t) => (
        <button type="button" key={t} className={`opt${cur === t ? ' on' : ''}`} onClick={() => A.setOff(t)}>
          <span className="lbl">
            <b>{t}</b>
          </span>
        </button>
      ))}
      {cur ? (
        <button type="button" className="btn ghost" onClick={() => A.setOff('')}>
          Not a day off after all
        </button>
      ) : null}
      <Cancel l="Close" />
    </>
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
  if (!extra) return <Cancel l="Close" />;
  return (
    <>
      <h2>Edit this item</h2>
      {extra.kind === 'study' && extra.done ? <StudyTime id={extra.id} cur={extra.mins} full={0} /> : null}
      <Input label="Name" value={label} onChange={setLabel} max={80} />
      <Times s={s} e={e} setS={setS} setE={setE} startOptional />
      <button type="button" className="btn" onClick={() => A.saveExtra(extra.id, { label, s, e })}>
        Save
      </button>
      <button type="button" className="btn danger ghost" onClick={() => A.removeExtra(extra.id)}>
        Remove from today
      </button>
      <Cancel />
    </>
  );
}

/** A block of the weekly schedule. From Today it can also be skipped or moved for just that day;
 *  from the schedule editor (weekday given) it only edits the weekly schedule. */
export function BlockSheet({ id, weekday }: { id: string; weekday?: number }): ReactNode {
  const fixed = weekday != null,
    day = weekday ?? dow(ui.date);
  const block = (cfg().schedule[day] ?? []).find((x) => x.id === id);
  const [label, setLabel] = useState(block?.label ?? ''),
    [s, setS] = useState(block?.s ?? ''),
    [e, setE] = useState(block?.e ?? '');
  const [kind, setKind] = useState<Kind>(block?.kind ?? 'routine');
  if (!block) return <Cancel l="Close" />;
  const tickable = block.kind !== 'gym' && !isReminder(block.kind),
    DAY = `every ${dayFull(day)}`;
  return (
    <>
      <h2>{block.label}</h2>
      {!fixed && block.kind === 'study' && readDay(ui.date).t?.[block.id] ? (
        <StudyTime id={block.id} cur={readDay(ui.date).t?.[block.id]?.m ?? 0} full={blockMinutes(block)} />
      ) : null}
      {!fixed && block.kind === 'gym' ? (
        <>
          {/* Every choice about today's session in one place. */}
          <div className="btns fill">
            <button type="button" className="btn ghost" onClick={() => openSheet({ k: 'changeSession' })}>
              Do a different workout
            </button>
            <button type="button" className="btn ghost" onClick={() => A.train('none')}>
              Not training today
            </button>
          </div>
          <h3>Change it every {dayFull(day)}</h3>
        </>
      ) : null}
      {!fixed && tickable ? (
        <>
          <div className="btns fill">
            {block.kind === 'study' ? (
              <button type="button" className="btn ghost" onClick={() => openSheet({ k: 'moveStudy', id: block.id })}>
                Move to another day
              </button>
            ) : null}
            <button type="button" className="btn ghost" onClick={() => A.skipToday(block.id)}>
              Skip just today
            </button>
          </div>
          <h3>Change it every {dayFull(day)}</h3>
        </>
      ) : null}
      <Input label="Name" value={label} onChange={setLabel} max={80} />
      <Times s={s} e={e} setS={setS} setE={setE} startOptional />
      <KindSelect
        value={kind}
        onChange={setKind}
        kinds={(Object.keys(KINDS) as Kind[]).filter((k) => k === kind || !hiddenKind(k))}
      />
      <button type="button" className="btn" onClick={() => A.saveBlock(day, block.id, { label, s, e, kind })}>
        Save for {DAY}
      </button>
      <button type="button" className="btn danger ghost" onClick={() => A.deleteBlock(day, block.id)}>
        {`Delete from ${DAY}`}
      </button>
      <Cancel />
    </>
  );
}

export function MoveStudySheet({ id }: { id: string }): ReactNode {
  const ws = wkStart(ui.date),
    opts: string[] = [];
  for (let i = 0; i < 7; i++) {
    const x = addD(ws, i);
    if (x !== ui.date && x >= today() && !readDay(x).off) opts.push(x);
  }
  return (
    <>
      <h2>Move this study block</h2>
      <small>It stays on this week's list until it is done.</small>
      {opts.length ? (
        opts.map((x) => (
          <button type="button" key={x} className="opt" onClick={() => A.moveStudy(id, x)}>
            <span className="lbl">
              <b>{fmtD(x)}</b>
            </span>
          </button>
        ))
      ) : (
        <small>No days left this week.</small>
      )}
      <button type="button" className="btn ghost" onClick={() => A.moveStudy(id, '')}>
        Skip it without moving
      </button>
      <Cancel />
    </>
  );
}

/** Plan extra study for the day on screen, or (log) record study already done, which counts straight away. */
export function AddStudySheet({ log = false }: { log?: boolean }): ReactNode {
  const [v, setV] = useState('');
  const isDone = log && ui.date <= today();
  return (
    <>
      <h2>
        {log ? 'Log study for' : 'Add study to'} {fmtD(ui.date)}
      </h2>
      <div className="grid2">
        {[30, 60, 90, 120].map((m) => (
          <button type="button" key={m} className="btn ghost" onClick={() => A.addStudy(m, isDone)}>
            {hm(m)}
          </button>
        ))}
      </div>
      <Input label="Or type the minutes" type="number" mode="numeric" step="1" value={v} onChange={setV} />
      <button type="button" className="btn" onClick={() => A.addStudy(Number(v), isDone)} disabled={!v.trim()}>
        {log ? 'Log' : 'Add'} {v.trim() && Number(v) >= 1 ? `${Math.round(Number(v))} min` : 'study'}
      </button>
      <Cancel />
    </>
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
          className="btn ghost"
          disabled={cur <= 15}
          onClick={() => A.setStudyMinutes(id, cur - 15)}
        >
          −15 min
        </button>
        <button
          type="button"
          className="btn ghost"
          disabled={cur + 15 > 1440}
          onClick={() => A.setStudyMinutes(id, cur + 15)}
        >
          +15 min
        </button>
        {full > 0 && full !== cur ? (
          <button type="button" className="btn ghost" onClick={() => A.setStudyMinutes(id, full)}>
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

/** Add to the day on screen (or every week), or to a weekday of the schedule when opened from the editor. */
export function AddItemSheet({ weekday: day }: { weekday?: number }): ReactNode {
  const fixed = day != null;
  const [label, setLabel] = useState(''),
    [s, setS] = useState(''),
    [e, setE] = useState(''),
    [m, setM] = useState('');
  const [kind, setKind] = useState<Kind>('routine'),
    [weekly, setWeekly] = useState(false);
  // Nothing from an area that is switched off: it wouldn't show.
  const kinds = (
    fixed
      ? (['routine', 'optional', 'study', 'note', 'gym', 'free'] as const)
      : (['routine', 'optional', 'study'] as const)
  ).filter((k) => !hiddenKind(k));
  return (
    <>
      <h2>{fixed ? `Add a block to every ${dayFull(day)}` : 'Add to your day'}</h2>
      <Input
        label="What is it"
        value={label}
        onChange={setLabel}
        placeholder="e.g. Call mum, dentist, meal prep"
        max={80}
      />
      <div className="grid2">
        <TimeField label="Start (optional)" value={s} onChange={setS} optional />
        <TimeField label="End (optional)" value={e} onChange={setE} optional />
      </div>
      <KindSelect value={kind} onChange={setKind} kinds={kinds} />
      {kind === 'study' ? (
        <Input
          type="number"
          label="Study minutes (if you have not set times)"
          value={m}
          onChange={setM}
          mode="numeric"
        />
      ) : null}
      {fixed ? null : (
        <ChoiceField
          label="When"
          value={weekly ? 'weekly' : 'once'}
          items={[
            { v: 'once', l: `Just ${fmtD(ui.date)}` },
            { v: 'weekly', l: `Every ${dayFull(dow(ui.date))}` },
          ]}
          onChange={(v) => setWeekly(v === 'weekly')}
        />
      )}
      <button
        type="button"
        className="btn"
        onClick={() => A.addItem({ label, s, e, kind, mins: num(m), weekly, ...(fixed ? { day } : {}) })}
      >
        Add it
      </button>
      <Cancel />
    </>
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

/** The morning weigh-in for day `d`: one box, started from that day's weight or the last one logged, with steps of
 *  0.1 kg. Used from Today and Progress. */
export function WeighSheet({ d }: { d: string }): ReactNode {
  const cur = readDay(d).w;
  const [v, setV] = useState(() => {
    const start = cur ?? lastWeight(d);
    return start != null ? String(start) : '';
  });
  const x = num(v);
  const step = (n: number): void => {
    if (x != null) setV((Math.round((x + n) * 10) / 10).toFixed(1));
  };
  return (
    <>
      <h2>Morning weigh-in</h2>
      <small>
        {fmtD(d)}. Before eating, after the loo. Only the weekly average counts, so one high day doesn't matter.
      </small>
      <Input label="Weight in kg" type="number" step="0.1" mode="decimal" value={v} onChange={setV} />
      <div className="btns fill">
        <button type="button" className="btn ghost" disabled={x == null} onClick={() => step(-0.1)}>
          −0.1 kg
        </button>
        <button type="button" className="btn ghost" disabled={x == null} onClick={() => step(0.1)}>
          +0.1 kg
        </button>
      </div>
      <button type="button" className="btn" onClick={() => A.saveWeighIn(d, x)}>
        Save
      </button>
      {cur != null ? (
        <button type="button" className="btn danger ghost" onClick={() => A.clearWeighIn(d)}>
          Clear this weigh-in
        </button>
      ) : null}
      <Cancel />
    </>
  );
}
