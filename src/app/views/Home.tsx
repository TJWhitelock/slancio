// Home: a greeting, today's ring, what's next, this month's changes and this week.
import type { ReactNode } from 'react';
import { dayFull, dayName, dow, pad, pd, today } from '../../shared/model/dates.ts';
import { CLASS_ID } from '../../shared/model/defaults.ts';
import {
  blocksFor,
  classLabel,
  dayCounts,
  gymSettled,
  nowItem,
  suggestion,
  tracking,
  weekOnPlan,
} from '../lib/plan.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { greeting, monthChanges } from '../lib/home.ts';
import { studyLine } from '../lib/study.ts';
import { go, setUi, ui } from '../lib/ui.ts';
import { DayRing, MiniRing, RingKey } from '../components/Rings.tsx';
import { SyncBar } from '../components/SyncBar.tsx';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** Home is always about today, so its buttons open today, even if another screen was left on a different day. */
const open = (tab: 'gym' | 'today'): void => {
  // Only move when the day differs, so a workout in progress keeps its place.
  if (ui.date !== today()) setUi({ date: today(), gymStep: 0 });
  go(tab);
};

/** What's next today. The workout comes first while it is still to do, because it needs the most planning. */
function UpNext({ d }: { d: string }): ReactNode {
  const rec = readDay(d);
  if (rec.off)
    return (
      <section className="card hero" aria-labelledby="next-h">
        <span className="eyebrow">Day off</span>
        <h2 id="next-h">{rec.off}</h2>
        <small>Nothing is required today and your streak is paused.</small>
      </section>
    );
  const n = new Date(),
    hhmm = `${pad(n.getHours())}:${pad(n.getMinutes())}`,
    it = nowItem(d, hhmm),
    b = blocksFor(d),
    gymBlock = b.base.find((x) => x.kind === 'gym' && !b.skip[x.id]),
    gymDue = !!gymBlock && !gymSettled(rec.gym);
  if (gymDue && gymBlock) {
    const choice = rec.gym?.choice || suggestion(d).choice,
      w = cfg().workouts[choice],
      name = choice === CLASS_ID ? `${classLabel()} class` : (w?.name ?? 'Workout');
    return (
      <section className="card hero" aria-labelledby="next-h">
        <span className="eyebrow">
          {it?.current && it.blockKind === 'gym' ? 'Now' : gymBlock.s && gymBlock.s < hhmm ? 'Still to do' : 'Up next'}
          {gymBlock.s ? ` · ${gymBlock.s}` : ''}
        </span>
        <h2 id="next-h">{name}</h2>
        {w ? (
          <small>
            {w.items.length} {w.items.length === 1 ? 'exercise' : 'exercises'} · about {w.mins} min
          </small>
        ) : null}
        <button type="button" className="btn" onClick={() => open('gym')}>
          {choice === CLASS_ID
            ? 'Open Train'
            : Object.values(rec.gym?.sets ?? {}).some((x) => x.some((y) => (y.r ?? 0) > 0))
              ? 'Carry on with the workout'
              : 'Start workout'}
        </button>
      </section>
    );
  }
  return (
    <section className="card hero" aria-labelledby="next-h">
      <span className="eyebrow">
        {it ? `${it.current ? 'Now' : 'Up next'} · ${it.s}${it.e ? `–${it.e}` : ''}` : 'Today'}
      </span>
      <h2 id="next-h">{it ? it.label : 'Nothing else is timed today'}</h2>
      <button type="button" className="btn" onClick={() => open('today')}>
        Open Today
      </button>
    </section>
  );
}

function ThisMonth({ d }: { d: string }): ReactNode {
  const ch = monthChanges(d);
  return (
    <section className="card" aria-labelledby="month-h">
      <div className="row1">
        <h2 id="month-h">This month</h2>
        <button type="button" className="link" onClick={() => go('progress')}>
          See progress
        </button>
      </div>
      {ch.length ? (
        <dl className="changes">
          {ch.map((x) => (
            <div key={x.l}>
              <dt>{x.l}</dt>
              <dd className="num">{x.v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <small>
          {tracking().train ? 'Log measurements and lifts' : 'Log measurements'}, and the changes show here.
        </small>
      )}
    </section>
  );
}

function ThisWeek({ d }: { d: string }): ReactNode {
  const w = weekOnPlan(d),
    study = studyLine(d);
  return (
    <section className="card" aria-labelledby="week-h">
      <h2 id="week-h">This week</h2>
      <p className="weekline">
        {w.of ? `On plan ${w.on} of ${w.of} ${w.of === 1 ? 'day' : 'days'} so far` : 'Nothing to count yet this week'}
      </p>
      {study ? <p className="studyline num">{study}</p> : null}
      <ol className="weekdots" aria-label="Each day this week">
        {w.days.map((x) => (
          <li key={x.d} className={x.state}>
            <MiniRing f={x.state === 'future' || x.state === 'before' ? 0 : x.f} future={x.state === 'future'} />
            <span aria-hidden="true">{dayName(dow(x.d)).slice(0, 1)}</span>
            <span className="sr">
              {dayFull(dow(x.d))}:{' '}
              {x.state === 'on'
                ? 'on plan'
                : x.state === 'missed'
                  ? 'not on plan'
                  : x.state === 'today'
                    ? 'today, still going'
                    : x.state === 'before'
                      ? 'before your plan started'
                      : 'still to come'}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Home(): ReactNode {
  const d = today(),
    dt = pd(d),
    c = dayCounts(d);
  return (
    <>
      <SyncBar />
      <header className="homehead">
        <p className="eyebrow">
          {dayFull(dow(d))} {dt.getDate()} {MONTHS[dt.getMonth()]}
        </p>
        <h1>{greeting(new Date().getHours())}</h1>
      </header>
      <section className="card ringcard" aria-label="Today so far">
        <DayRing c={c} big />
        <RingKey c={c} />
      </section>
      <UpNext d={d} />
      <ThisMonth d={d} />
      <ThisWeek d={d} />
    </>
  );
}
