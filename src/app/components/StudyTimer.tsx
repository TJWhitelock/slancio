// The study timer: start a session (for the next study block, with a subject), see it count up, stop it to log the
// time. The running timer is saved on the day, so it carries on after closing the app and shows on the other phone.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fmtD, today } from '../../shared/model/dates.ts';
import { RUN_MAX } from '../lib/changes/day.ts';
import * as A from '../lib/actions.ts';
import { cfg } from '../lib/docs.ts';
import { lastSubject, runs, type Running } from '../lib/study.ts';
import { timeline } from '../lib/today.ts';
import { ChoiceField } from './pickers.tsx';
import { FormError, Input } from './ui.tsx';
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

/** The first study on today's plan that isn't done or skipped: what a new session counts towards. */
export function nextStudy(t: string): { id: string; label: string; s: string } | null {
  for (const x of timeline(t)) {
    if (x.k === 'block' && x.b.kind === 'study' && !x.done && !x.skip)
      return { id: x.b.id, label: x.b.label, s: x.b.s };
    if (x.k === 'extra' && x.x.kind === 'study' && !x.done) return { id: x.x.id, label: x.x.label, s: x.x.s };
  }
  return null;
}

const NONE = { v: '', l: 'No subject' };

/** "Mon 7 Dec at 19:30" for when a timer started. */
export const startedAt = (r: Running): string => {
  const d = new Date(r.at);
  return `${fmtD(r.day)} at ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Pick a subject, or add one in the same place. With `keepGone` (the running timer), a subject since removed from the
 *  list stays as a choice while it's chosen. */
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

/**
 * The Study tab's hero (design review 3.3): the timer as its one big figure, the subject, and the one button. Running,
 * it counts up, with Stop and log; the time is kept if the app closes, and Today's hero can stop it too.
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
  const [picked, setSub] = useState(() => lastSubject(t)),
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
    const long = now - r.at > RUN_MAX * 60000;
    const item = r.id
        ? timeline(r.day).find((x) => (x.k === 'block' ? x.b.id : x.k === 'extra' ? x.x.id : '') === r.id)
        : undefined,
      what = r.sub || (item?.k === 'block' ? item.b.label : item?.k === 'extra' ? item.x.label : '');
    return (
      <section className="card hero tabhero timer on" aria-labelledby="tm-h">
        <h2 id="tm-h" className="over hl">
          Studying{what ? ` · ${what}` : ''}
        </h2>
        <p className="bigtime num" role="timer" aria-live="off">
          <span className="sr">Time so far: </span>
          {runText(now - r.at)}
        </p>
        {long || r.day !== t ? (
          <p className="hsub">
            Started {startedAt(r)}.{long ? ' A session logs 12 hours at most; you can correct it afterwards.' : ''}
          </p>
        ) : null}
        <SubjectField value={r.sub ?? ''} onChange={(v) => A.setStudySubject(v)} keepGone />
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
  const next = nextStudy(t);
  return (
    <section className="card hero tabhero timer" aria-labelledby="tm-h">
      <h2 id="tm-h" className="over hl">
        Study timer
      </h2>
      <p className="bigtime num">
        <span className="sr">Not started: </span>0:00
      </p>
      <p className="hsub">
        {next ? `Counts towards ${next.label}${next.s ? ` at ${next.s}` : ''}` : 'Counts as extra study today'}
      </p>
      <SubjectField value={sub} onChange={setSub} />
      <button type="button" className="btn wide" ref={main} onClick={mine(() => A.startStudy(next?.id, sub))}>
        Start the study timer
      </button>
    </section>
  );
}
