// The study timer: start a session (for a study plan, with a subject), see it count up, stop it to log the time. The
// running timer is saved on the day, so it carries on after closing the app and shows on the other phone.
// Phase L5: the plan is the hero's chip, the subject and Log time are behind its "···", and an optional 25/5 mode
// (25 minutes of study, then a 5-minute break; only the study parts count) is a switch on the card.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fmtD, today } from '../../shared/model/dates.ts';
import { STUDY_TYPES, type StudyType } from '../../shared/model/studyplans.ts';
import { RUN_MAX } from '../lib/changes/day.ts';
import * as A from '../lib/actions.ts';
import { cfg } from '../lib/docs.ts';
import { emit } from '../lib/events.ts';
import { lastSubject, runs, type Running } from '../lib/study.ts';
import { plansOn } from '../lib/studyplans.ts';
import { clockAt, POM_LENS, POM_SET, type PomLen, pomAt } from '../lib/studylog.ts';
import { defaultPlan, fig, shadeClass, studyAhead, timerFor } from '../lib/studyview.ts';
import { timeline } from '../lib/today.ts';
import { openSheet } from '../lib/ui.ts';
import { ChoiceField } from './pickers.tsx';
import { FormError, HeroActions, Input, RadioGrid } from './ui.tsx';
import { Plus } from './icons.tsx';

/** Redraws every second while `on`. */
export function useTick(on: boolean): void {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [on]);
}

/** "12:04" or "1:02:09", from milliseconds. */
export function runText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)),
    h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    p = (n: number): string => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`;
}

const NONE = { v: '', l: 'No subject' };

/** "Mon 7 Dec at 19:30" for when a timer started. */
export const startedAt = (r: Running): string => {
  const d = new Date(r.at);
  return `${fmtD(r.day)} at ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Pick a subject, or add one in the same place. With `keepGone` (the running timer), a subject since removed from the
 *  list stays as a choice while it's chosen. (Before it starts, the subject is in the hero's "···", Phase L5.) */
function SubjectField({
  value,
  onChange,
  keepGone = false,
}: {
  value: string;
  onChange: (v: string) => void;
  keepGone?: boolean;
}): ReactNode {
  const list = cfg().settings.subjects,
    subjects = keepGone && value && !list.includes(value) ? [...list, value] : list,
    [adding, setAdding] = useState(false),
    [name, setName] = useState('');
  return (
    <>
      {subjects.length ? (
        <ChoiceField
          label="Subject"
          value={subjects.includes(value) ? value : ''}
          items={[NONE, ...subjects.map((x) => ({ v: x, l: x }))]}
          onChange={onChange}
        />
      ) : null}
      {adding ? (
        <div className="addsub">
          <Input label="New subject" value={name} onChange={setName} placeholder="e.g. Subject A" max={40} />
          <FormError at="subject-t" />
          <div className="btns">
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                const n = name.trim();
                if (A.addSubject(n, 'subject-t')) {
                  onChange(n);
                  setName('');
                  setAdding(false);
                }
              }}
            >
              Add
            </button>
            <button type="button" className="btn sm tonal" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn text sm self-start addsubj" onClick={() => setAdding(true)}>
          <Plus />
          Add a subject
        </button>
      )}
    </>
  );
}

/** What the next session is for, chosen on the hero (the plan) and in its "···" (the subject). Null: not chosen yet, so
 *  the plan of the next study planned today, and the subject studied last. Kept while the app is open. */
export const timerPick: { p: string | null; sub: string | null; ty?: StudyType | null; tp?: string | null } = {
  p: null,
  sub: null,
};
/** The plan the next session is for: the one picked, else the plan of the next study planned today. */
export function timerPlan(t = today()): string {
  return timerPick.p !== null && plansOn(t).some((p) => p.id === timerPick.p) ? timerPick.p : defaultPlan(t);
}
export function setTimerPick(v: Partial<typeof timerPick>): void {
  Object.assign(timerPick, v);
  emit();
}

/** A switch on the hero: the mode with breaks, remembered for the next session; once on, its preset (study round two,
 *  AR 33: 15, 25 or 45 minutes, none labelled best). */
function PomSwitch(): ReactNode {
  const s = cfg().settings,
    on = !!s.pom,
    len: PomLen = s.pomLen ?? 25;
  return (
    <>
      <button
        type="button"
        className="pomrow"
        role="switch"
        aria-checked={on}
        aria-labelledby="pom-t"
        onClick={() => A.setStudyPom(!on)}
      >
        <span className="lbl">
          {/* Spelled out (combined review, 14 Dec): "25/5" meant nothing to a new person. */}
          <span id="pom-t">
            Breaks: {len} min study, {POM_SET[len].rest} min rest
          </span>
        </span>
        <span className={`switch${on ? ' on' : ''}`} aria-hidden="true" />
      </button>
      {on ? (
        <RadioGrid
          label="Study block"
          items={POM_LENS.map((v) => ({ v, l: `${v} min` }))}
          value={len}
          onPick={(v) => A.setStudyPomLen(v)}
        />
      ) : null}
    </>
  );
}

/** "Study part 2", "Short break", "Long break": what a 25/5 timer is on, said once when it changes. */
const PHASE = { study: 'Study part', break: 'Short break', long: 'Long break' } as const;

/**
 * The Study tab's hero (design review 3.3): the timer as its one big figure, the plan as a chip, and one Start button
 * with "···" beside it. Running, it counts up (in 25/5 mode, down to the end of each part), with Stop and log; the
 * time is kept if the app closes, and Today's hero can stop it too.
 */
export function StudyTimer(): ReactNode {
  const t = today(),
    all = runs(t),
    r = all[0] ?? null,
    stray = all.slice(1),
    main = useRef<HTMLButtonElement>(null),
    was = useRef(!!r),
    want = useRef(false);
  useTick(!!r);
  const plans = plansOn(t),
    planId = timerPick.p !== null && plans.some((p) => p.id === timerPick.p) ? timerPick.p : defaultPlan(t),
    plan = plans.find((p) => p.id === planId),
    picked = timerPick.sub ?? lastSubject(t),
    sub = cfg().settings.subjects.includes(picked) ? picked : '';
  // Starting or stopping here swaps the card, taking the focused button with it: focus the new card's main button.
  // Only after a tap here (not when the other phone starts or stops it), and without scrolling the page.
  const mine = (f: () => void) => (): void => {
    want.current = true;
    f();
  };
  useEffect(() => {
    if (want.current) {
      want.current = false;
      if (was.current !== !!r && (document.activeElement === document.body || !document.activeElement))
        main.current?.focus({ preventScroll: true });
    }
    was.current = !!r;
  });
  const now = Date.now(),
    capped = (x: Running): string => (now - x.at > RUN_MAX * 60000 ? ' (12 h, the most a session logs)' : '');
  const strays = stray.map((x) => (
    <div className="callout warn" key={x.day}>
      <p className="m0">
        <b>A study timer from {startedAt(x)} is still running.</b>
      </p>
      <div className="btns">
        <button
          type="button"
          className="btn sm"
          onClick={() => {
            A.stopStudy(x.day);
            main.current?.focus({ preventScroll: true });
          }}
        >
          Log it{capped(x)}
        </button>
        <button
          type="button"
          className="btn sm tonal"
          onClick={() => {
            A.discardStudy(x.day);
            main.current?.focus({ preventScroll: true });
          }}
        >
          Throw it away
        </button>
      </div>
    </div>
  ));
  if (r) {
    const long = now - r.at > RUN_MAX * 60000,
      item = r.id
        ? timeline(r.day).find((x) => (x.k === 'block' ? x.b.id : x.k === 'extra' ? x.x.id : '') === r.id)
        : undefined,
      runPlan = plans.find((p) => p.id === r.p),
      what = runPlan?.name || r.sub || (item?.k === 'block' ? item.b.label : item?.k === 'extra' ? item.x.label : ''),
      pom = r.pom ? pomAt(now - r.at, r.pl ?? 25, r.plus) : null,
      hide = !!cfg().settings.hideClock;
    return (
      <section className={`card hero tabhero timer on ${shadeClass(runPlan ?? { shade: 0 })}`} aria-labelledby="tm-h">
        <h2 id="tm-h" className="over hl">
          {pom && pom.phase !== 'study' ? 'Break' : 'Studying'}
          {what ? ` · ${what}` : ''}
        </h2>
        {pom ? (
          <>
            {hide ? null : (
              <p className="bigtime num" role="timer" aria-live="off">
                <span className="sr">Time left in this part: </span>
                {runText(pom.left)}
              </p>
            )}
            <p className="hsub num">
              {pom.phase === 'study' ? `${PHASE.study} ${pom.part}` : PHASE[pom.phase]}
              {hide ? '' : ` · ${fig(pom.studied / 60000)} studied`}
            </p>
            {/* One quiet line when a block ends (AR 34): no sound, no buzz. */}
            {pom.phase === 'study' ? null : (
              <p className="hsub num">Block done. Break until {clockAt(now + pom.left)}.</p>
            )}
            {/* Said once when a part or break begins, not every second. */}
            <p className="sr" aria-live="polite">
              {pom.phase === 'study' ? `${PHASE.study} ${pom.part}` : PHASE[pom.phase]}
            </p>
          </>
        ) : hide ? null : (
          <p className="bigtime num" role="timer" aria-live="off">
            <span className="sr">Time so far: </span>
            {runText(now - r.at)}
          </p>
        )}
        {long || r.day !== t ? (
          <p className="hsub">
            Started {startedAt(r)}.{long ? ' A session logs 12 hours at most; you can correct it afterwards.' : ''}
          </p>
        ) : null}
        <SubjectField value={r.sub ?? ''} onChange={(v) => A.setStudySubject(v)} keepGone />
        {/* AR 33: "add 5 minutes" (to a study part, with breaks on) and "hide clock". */}
        <div className="btns">
          {pom?.phase === 'study' ? (
            <button type="button" className="btn sm tonal" onClick={A.addStudyFive}>
              Add 5 minutes
            </button>
          ) : null}
          <button type="button" className="btn sm tonal" onClick={() => A.setStudyHideClock(!hide)}>
            {hide ? 'Show the clock' : 'Hide the clock'}
          </button>
        </div>
        <div className="btns fill">
          <button type="button" className="btn" ref={main} onClick={mine(() => A.stopStudy())}>
            Stop and log
          </button>
          <button type="button" className="btn tonal" onClick={mine(() => A.discardStudy())}>
            Stop without logging
          </button>
        </div>
        {strays}
      </section>
    );
  }
  // The timer is for a block only when it is under way or about to start (owner's rule, as Log time): otherwise the
  // session is placed by its real times.
  const hhmm = clockAt(now),
    next = timerFor(t, planId, hhmm),
    ahead = next ? null : studyAhead(t, planId, hhmm),
    pomOn = !!cfg().settings.pom,
    len: PomLen = cfg().settings.pomLen ?? 25,
    ty = timerPick.ty ?? undefined,
    tyName = STUDY_TYPES.find((x) => x.v === ty)?.l,
    // A topic counts only for the plan it belongs to.
    tp = timerPick.tp && (cfg().settings.topics?.[planId] ?? []).includes(timerPick.tp) ? timerPick.tp : undefined;
  return (
    <section className={`card hero tabhero timer ${shadeClass(plan ?? { shade: 0 })}`} aria-labelledby="tm-h">
      {/* The plan is a chip in the corner (design): the card's one button is Start. */}
      <div className="tmhead">
        <h2 id="tm-h" className="over hl">
          <span className="sr">Study </span>timer
        </h2>
        {plans.length ? (
          <ChoiceField
            label="Plan"
            chip
            value={planId}
            items={plans.map((p) => ({ v: p.id, l: p.name }))}
            onChange={(v) => setTimerPick({ p: v })}
          />
        ) : null}
      </div>
      <p className="bigtime num">
        <span className="sr">Not started: </span>
        {pomOn ? `${len}:00` : '0:00'}
      </p>
      <p className="hsub">
        {next
          ? `For ${next.label}${next.at ? ` at ${next.at}` : ''}`
          : ahead
            ? `Next: ${ahead.label}${ahead.at ? ` at ${ahead.at}` : ''}`
            : 'Logs as a session of its own'}
        {sub ? ` · ${sub}` : ''}
        {tyName ? ` · ${tyName}` : ''}
        {tp ? ` · ${tp}` : ''}
      </p>
      <PomSwitch />
      <HeroActions menuLabel="More for the study timer" onMenu={() => openSheet({ k: 'studyMenu' })}>
        <button
          type="button"
          className="btn"
          ref={main}
          onClick={mine(() =>
            A.startStudy(next?.id, sub, planId || undefined, undefined, {
              ...(ty ? { ty } : {}),
              ...(tp ? { tp } : {}),
            }),
          )}
        >
          Start timer
        </button>
      </HeroActions>
      {strays}
    </section>
  );
}
