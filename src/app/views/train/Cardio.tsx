// Phase L4, the cardio plan (owner's design, Cardio.png): Exercise → Your plan → Cardio plan. It is ongoing, with no end
// date: what it is in one line, this week's sessions (fixed ones pinned, the rest suggested), the coach's cards for
// clashes ("Saturday and Sunday are both hard sessions": move it, make it easy, or not now), and its set-up (activities,
// sessions a week, fixed sessions, the legs rules). Sessions are ticked off on Exercise and the day pages (CardioTicks),
// with an optional time or distance: runs live in Strava, so nothing is timed here. Every change applies from today,
// with Undo; days gone by keep the sessions they had (exerciseplan.ts cardioWeek).
import type { ReactNode } from 'react';
import { dayFull, DN, dow, hm, today } from '../../../shared/model/dates.ts';
import {
  type Activity,
  type CardioPlan,
  type CardioSession,
  defaultCardio,
  type Planned,
  sessionName,
} from '../../../shared/model/cardio.ts';
import { BIG_JUMP } from '../../../shared/model/cardiocards.ts';
import {
  cardioCalendar,
  cardioCardsNow,
  cardioDone,
  cardioPlannedOn,
  cardioWeekOf,
  EXERCISE_READ_ONLY,
  exercisePlan,
  exercisePlanOn,
} from '../../lib/exercise.ts';
import { isFrozen } from '../../lib/dated.ts';
import { readDay } from '../../lib/docs.ts';
import { go, openSheet } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { RowBtn, TickRow } from '../../components/ui.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { Pin } from '../../components/icons.tsx';
import { CardList } from '../../components/Coach.tsx';

/** What each activity is called, as a noun ("Running") and its sessions ("runs"). */
export const ACT_WORDS: Record<Exclude<Activity, 'class'>, { n: string; one: string; many: string }> = {
  run: { n: 'Running', one: 'run', many: 'runs' },
  cycle: { n: 'Cycling', one: 'ride', many: 'rides' },
  swim: { n: 'Swimming', one: 'swim', many: 'swims' },
  row: { n: 'Rowing', one: 'row', many: 'rows' },
};
const lower = (s: string): string => (s === 'HIIT class' ? s : s.charAt(0).toLowerCase() + s.slice(1));
/** The plan's own activities (classes come only from fixed sessions). */
const actsOf = (p: CardioPlan): Exclude<Activity, 'class'>[] =>
  p.acts.filter((a): a is Exclude<Activity, 'class'> => a !== 'class');
/** "runs" for a running plan, "sessions" for a mix. */
function sessionsWord(p: CardioPlan, n: number): string {
  const acts = actsOf(p),
    w = acts.length === 1 && acts[0] ? ACT_WORDS[acts[0]] : null;
  return w ? (n === 1 ? w.one : w.many) : n === 1 ? 'session' : 'sessions';
}
/** "Runs a week" (the set-up row's name). */
export const perWeekLabel = (p: CardioPlan): string => {
  const w = sessionsWord(p, 2);
  return `${w.charAt(0).toUpperCase()}${w.slice(1)} a week`;
};
/** A session's name with its distance when it has one: "10 km long run", "Intervals", "Spin class". */
export function sessionTitle(s: Pick<CardioSession, 'act' | 'type' | 'cls' | 'km'>): string {
  const n = sessionName(s);
  return s.km && s.act !== 'class' ? `${s.km} km ${lower(n)}` : n;
}
/** "3 runs a week, plus spin": the plan in one line (fixed classes said apart). */
export function planTitle(p: CardioPlan): string {
  const cls = p.fixed.filter((x) => x.act === 'class'),
    n = Math.max(0, p.perWeek - cls.length),
    plus = cls.map((x) => (x.cls === 'hiit' ? 'HIIT' : x.cls && x.cls !== 'other' ? x.cls : 'a class'));
  const main = n ? `${n} ${sessionsWord(p, n)} a week` : '';
  return [main, plus.length ? `${main ? 'plus ' : ''}${[...new Set(plus)].join(' and ')}` : '']
    .filter(Boolean)
    .join(', ');
}
/** The set-up row's value for the fixed sessions: "Sat 10 km, Sun intervals". */
export function fixedText(p: CardioPlan): string {
  if (!p.fixed.length) return 'None';
  const order = (d: number): number => (d + 6) % 7;
  return [...p.fixed]
    .sort((a, b) => order(a.day) - order(b.day))
    .map((s) => `${DN[s.day]} ${s.km && s.act !== 'class' ? `${s.km} km` : lower(sessionName(s))}`)
    .join(', ');
}
/** The Exercise tab's and Settings' row value: "3 a week", or "None" (the plan in effect today). */
export function cardioValue(): string {
  const p = exercisePlanOn(today())?.cardio;
  return p ? `${p.perWeek} a week` : 'None';
}

/** A planned session's second line: what to do, then fixed or suggested, the big-jump and same-day notes. */
function sessionSub(s: Planned, done: boolean): string {
  return [
    s.desc,
    s.fixed ? 'your fixed day' : 'suggested',
    s.easier ? 'easier week' : '',
    done ? 'done' : '',
    s.sameDayLegs ? 'keep 3 hours from legs' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** This week's sessions, Monday to Sunday, keyed by date and id (ids can repeat across a mid-week change). */
function WeekList({ sessions }: { sessions: Planned[] }): ReactNode {
  if (!sessions.length) return <p className="m0 hsub">No sessions planned this week.</p>;
  return (
    // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
    <ul className="rows group cwk" role="list">
      {sessions.map((s) => {
        const done = cardioDone(s.date, s.id);
        return (
          <li key={`${s.date}:${s.id}`} className={`row${done ? ' done' : ''}`}>
            <span className="cday num" aria-hidden="true">
              {DN[s.day]}
            </span>
            <span className="dot a-move" aria-hidden="true" />
            <span className="lbl">
              <span className="sr">{`${dayFull(s.day)}: `}</span>
              <span className="what">{sessionTitle(s)}</span>
              <small>{sessionSub(s, done)}</small>
              {s.over ? <small>{BIG_JUMP}</small> : null}
            </span>
            {s.fixed ? (
              <span className="pin" role="img" aria-label="Fixed">
                <Pin />
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** A switch row in the set-up group. */
function SwitchRow({ on, title, flip }: { on: boolean; title: string; flip: () => void }): ReactNode {
  return (
    <button type="button" className="row rowb" role="switch" aria-checked={on} onClick={flip}>
      <span className="lbl">
        <span className="what">{title}</span>
      </span>
      <span className={`switch${on ? ' on' : ''}`} aria-hidden="true" />
    </button>
  );
}

/** Exercise → Your plan → Cardio plan. */
export function CardioPlanPage(): ReactNode {
  const { plan, readOnly } = exercisePlan(),
    p = plan?.cardio,
    t = today();
  if (readOnly)
    return (
      <>
        <NavBar title="Cardio plan" />
        <p className="callout">{EXERCISE_READ_ONLY}</p>
      </>
    );
  if (!p)
    return (
      <>
        <NavBar title="Cardio plan" />
        <section className="card hero cphero" aria-labelledby="cp-none">
          <p className="over">Ongoing · no end date</p>
          <h2 id="cp-none" className="exn">
            No cardio plan yet
          </h2>
          <p className="hsub">
            Pick what you do and how often. The app suggests the week around any sessions you fix to a day: mostly easy,
            one hard, a long one at the weekend.
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => A.saveCardioPlan(defaultCardio(t), 'Cardio plan started')}
          >
            Start a cardio plan
          </button>
        </section>
      </>
    );
  const cal = plan ? cardioCalendar(plan) : null,
    week = cardioWeekOf(t),
    cards = cardioCardsNow(t),
    km = Math.round(week?.totals.km ?? 0),
    mins = week?.totals.mins ?? 0;
  const save = (next: CardioPlan, msg: string): void => {
    A.saveCardioPlan(next, msg);
  };
  return (
    <>
      <NavBar title="Cardio plan" />
      <section className="card hero cphero" aria-labelledby="cp-h">
        <p className="over hl-move">Ongoing · no end date</p>
        <h2 id="cp-h" className="exn">
          {planTitle(p)}
        </h2>
        <p className="hsub">
          {`${cal?.cadence ?? p.cadence} weeks building, then 1 easier week, and repeat.`}
          {week?.easier ? ' This is an easier week.' : ''}
          {km ? ` About ${km} km this week.` : mins ? ` About ${hm(mins)} this week.` : ''}
        </p>
      </section>
      <section className="sgroup" aria-labelledby="cp-week">
        <h2 className="sect" id="cp-week">
          This week
        </h2>
        {week?.changed ? <small>{`Your plan changed on ${dayFull(dow(week.changed))}.`}</small> : null}
        <WeekList sessions={week?.sessions ?? []} />
      </section>
      {cards.length ? (
        <section className="coach" aria-labelledby="cp-cards">
          <h2 className="sect" id="cp-cards">
            From your trainer
          </h2>
          <CardList all={cards} first={3} after="cp-setup" />
        </section>
      ) : null}
      <section className="sgroup" aria-labelledby="cp-setup">
        <h2 className="sect" id="cp-setup">
          Set-up
        </h2>
        <div className="list group">
          <RowBtn
            title="Activities"
            value={actsOf(p)
              .map((a) => ACT_WORDS[a].n)
              .join(', ')}
            chevron
            haspopup
            onClick={() => openSheet({ k: 'cardioActs' })}
          />
          <RowBtn
            title={perWeekLabel(p)}
            value={String(p.perWeek)}
            chevron
            haspopup
            onClick={() => openSheet({ k: 'cardioCount' })}
          />
          <RowBtn
            title="Fixed sessions"
            value={<span className="clip">{fixedText(p)}</span>}
            chevron
            opener="page-cardiofixed"
            onClick={() => go('more', 'cardiofixed')}
          />
          <SwitchRow
            on={p.noHardBeforeLegs}
            title="No hard run the day before legs"
            flip={() =>
              save(
                { ...p, noHardBeforeLegs: !p.noHardBeforeLegs },
                p.noHardBeforeLegs ? 'Hard runs the day before legs allowed' : 'No hard run the day before legs',
              )
            }
          />
          <SwitchRow
            on={p.noHardAfterLegs}
            title="No hard run the day after legs"
            flip={() =>
              save(
                { ...p, noHardAfterLegs: !p.noHardAfterLegs },
                p.noHardAfterLegs ? 'Hard runs the day after legs allowed' : 'No hard run the day after legs',
              )
            }
          />
        </div>
        <small className="foot">
          A common approach: about four in five sessions easy, no two hard days in a row, and the long session growing
          by about a tenth after each block. General guidance, not medical advice.
        </small>
      </section>
      <div className="list group">
        <RowBtn title="Stop the cardio plan" bad onClick={() => A.saveCardioPlan(null, 'Cardio plan stopped')} />
      </div>
      <small className="foot">Changes apply from today. Days gone by keep the sessions they had.</small>
    </>
  );
}

/** Exercise → Cardio plan → Fixed sessions: each session set to a day, to change or remove, and one to add. */
export function CardioFixedPage(): ReactNode {
  const { plan, readOnly } = exercisePlan(),
    p = plan?.cardio,
    order = (d: number): number => (d + 6) % 7;
  return (
    <>
      <NavBar title="Fixed sessions" />
      {readOnly ? <p className="callout">{EXERCISE_READ_ONLY}</p> : null}
      {p && !readOnly ? (
        <>
          <p className="m0 hsub">
            Sessions on set days stay as you set them. The app plans the rest of the week around them.
          </p>
          {p.fixed.length ? (
            <div className="list group">
              {[...p.fixed]
                .sort((a, b) => order(a.day) - order(b.day))
                .map((s) => (
                  <RowBtn
                    key={s.id}
                    title={sessionTitle(s)}
                    meta={[dayFull(s.day), s.mins ? `${s.mins} min` : '', s.at ?? ''].filter(Boolean).join(' · ')}
                    chevron
                    haspopup
                    onClick={() => openSheet({ k: 'cardioFixed', id: s.id })}
                  />
                ))}
            </div>
          ) : (
            <p className="m0 hsub">None yet.</p>
          )}
          <button
            type="button"
            className="btn tonal"
            aria-haspopup="dialog"
            disabled={p.fixed.length >= 7}
            onClick={() => openSheet({ k: 'cardioFixed', id: null })}
          >
            Add a fixed session
          </button>
        </>
      ) : null}
    </>
  );
}

/**
 * The cardio sessions planned on a day, each ticked off with one tap (Day.cardio), with "···" for its time and
 * distance. Ticked on the day or after it, never before; a day saved as it was only shows what was ticked.
 */
export function CardioTicks({ d }: { d: string }): ReactNode {
  const planned = cardioPlannedOn(d),
    logs = readDay(d).cardio ?? [],
    frozen = isFrozen(d),
    later = d > today();
  if (!planned.length && !logs.length) return null;
  // Logged sessions not in the plan (an older plan's, or one added another way) show too.
  const extra = logs.filter((l) => !planned.some((s) => s.id === l.id));
  // What was logged: minutes, distance and when it was done (as Today shows it). Never the Planner's suggested time:
  // this is no timeline, and a plan shown here would read as what happened.
  const logText = (id: string): string => {
    const l = logs.find((x) => x.id === id);
    return l
      ? [l.mins ? `${l.mins} min` : '', l.km ? `${l.km} km` : '', l.at ? `at ${l.at}` : ''].filter(Boolean).join(', ')
      : '';
  };
  return (
    <section className="sgroup" aria-labelledby={`ct-${d}`}>
      <h2 className="sect" id={`ct-${d}`}>
        Cardio
      </h2>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group" role="list">
        {planned.map((s) => {
          const on = logs.some((l) => l.id === s.id),
            got = logText(s.id),
            name = sessionTitle(s);
          return frozen || later ? (
            <li key={`${s.date}:${s.id}`} className={`row${on ? ' done' : ''}`}>
              <span className="lbl">
                <span className="what">{name}</span>
                <small>
                  {[s.desc, got, on ? 'done' : later ? 'planned' : 'not ticked'].filter(Boolean).join(' · ')}
                </small>
              </span>
            </li>
          ) : (
            <TickRow
              key={`${s.date}:${s.id}`}
              on={on}
              label={name}
              sub={[s.desc, got].filter(Boolean).join(' · ')}
              onTap={() => A.toggleCardio(d, { id: s.id, act: s.act, type: s.type })}
              onMenu={() => openSheet({ k: 'cardioLog', d, id: s.id })}
              menuLabel={`Time and distance: ${name}`}
            />
          );
        })}
        {extra.map((l) => (
          <li key={`${d}:${l.id}`} className="row done">
            <span className="lbl">
              <span className="what">{sessionName({ act: l.act, type: l.type ?? 'easy' })}</span>
              <small>{[logText(l.id), 'done'].filter(Boolean).join(' · ')}</small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
