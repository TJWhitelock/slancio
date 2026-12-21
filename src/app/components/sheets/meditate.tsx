// Yoga and meditation batch B (owner, 19 Dec: recommended answers Q5 to Q8, and the mockups). Meditate's techniques,
// from its menu on Today or Settings › Habits: length chips (none chosen), six techniques, "Not for me right now", and
// the plain tick. A technique shows its steps first, then Start: a 10-second lead-in, the time (which can be hidden),
// Stop always in view, Pause and Carry on. Slow breathing has the pacer: the word and a count, with a shape that grows
// and shrinks (text only under reduced motion) and one line on feeling light-headed. Cues are off until switched on:
// vibration (only where the phone can), one soft generated tone at the end (no sound files), a dark screen for eyes
// closed. An iPhone on silent gives neither, so the screen always says what to do. The end waits for the person's tap
// to tick Meditate; stopping early says how long it ran, with Tick and Close. Wind-down is read, then ticked: no timer.
// Nothing is said about what a practice does for you, and no practice history is kept.
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import {
  breathAt,
  PATTERNS,
  type Pattern,
  patternFor,
  practiceAt,
  practiceSecs,
  ringAt,
  SETTLE,
  SIZES,
  scanPart,
  sizesFor,
  TECHNIQUES,
  type Technique,
  techniqueFor,
} from '../../../shared/content/meditate.ts';
import { today } from '../../../shared/model/dates.ts';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { closeSheet, openSheet, type Sheet } from '../../lib/ui.ts';
import { holdScreen } from '../../lib/wake.ts';
import { lastNight } from '../../lib/stretch.ts';
import { ChevronLeft } from '../icons.tsx';
import { ChoiceRows, RowBtn } from '../ui.tsx';
import { SheetPage } from './frame.tsx';
import { Gone } from './parts.tsx';

const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const canBuzz = (): boolean => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
const buzz = (p: number | number[]): void => {
  try {
    navigator.vibrate?.(p);
  } catch {
    /* no vibration: the screen says it */
  }
};
/** Sound for the end tone, made on the tap that starts: phones only play sound started by a tap (as the run timer). */
function soundOn(): AudioContext | null {
  try {
    const W = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
    if (!W) return null;
    const ctx = new W();
    void ctx.resume().catch(() => undefined);
    return ctx;
  } catch {
    return null;
  }
}
/** One soft tone, faded in and out, made on the phone (no sound file). Phones without Web Audio stay quiet. */
function softTone(ctx: AudioContext): void {
  try {
    // A phone may have suspended it since the tap that made it (review).
    void ctx.resume().catch(() => undefined);
    const o = ctx.createOscillator(),
      g = ctx.createGain(),
      t = ctx.currentTime;
    o.type = 'sine';
    o.frequency.value = 528;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.08);
    g.gain.linearRampToValueAtTime(0, t + 1.2);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 1.25);
  } catch {
    // no sound: the screen still says it
  }
}

/** Length chips, none chosen; a second tap clears one (toggle buttons, as the routines' chips). */
function Sizes({
  sizes,
  mins,
  pick,
}: {
  sizes: readonly number[];
  mins: number | null;
  pick: (m: number | null) => void;
}): ReactNode {
  return (
    <div className="chips" role="group" aria-label="How long">
      {sizes.map((v) => (
        <button
          key={v}
          type="button"
          className={`chip${mins === v ? ' on' : ''}`}
          aria-pressed={mins === v}
          onClick={() => pick(mins === v ? null : v)}
        >
          {`${v} min`}
        </button>
      ))}
    </div>
  );
}

/** Meditate's techniques (from its menu on Today, or Settings › Habits): length chips, the six, the pause, the tick. */
export function TechniquesSheet({ habit, mins: m0 }: { habit: string; mins?: number }): ReactNode {
  const h = cfg().habits.find((x) => x.k === habit),
    [mins, setMins] = useState<number | null>(m0 ?? null);
  if (!h) return <Gone />;
  const on = !!readDay(today()).hab?.[habit];
  return (
    <SheetPage title={h.label} done size="full">
      <Sizes sizes={SIZES} mins={mins} pick={setMins} />
      <h2 className="sect">Pick a technique</h2>
      <div className="list group medlist">
        {TECHNIQUES.map((t) => (
          <RowBtn
            key={t.id}
            title={t.name}
            {...(t.meta ? { meta: t.meta } : {})}
            chevron
            onClick={() => openSheet({ k: 'technique', id: t.id, habit, ...(mins ? { mins } : {}) })}
          />
        ))}
      </div>
      <button type="button" className="btn tonal" aria-pressed={on} onClick={() => A.toggleHabitToday(habit)}>
        {on ? `${h.label}: ticked for today` : `Tick ${h.label} for today`}
      </button>
      <div className="list group">
        <RowBtn
          title="Not for me right now"
          meta={`Pauses ${h.label} and its reminder. Bring it back in Settings › Habits.`}
          onClick={() => A.pauseHabit(habit)}
        />
        {/* Yoga batch C (item 21, Q12): opened only by choice, never a card. */}
        <RowBtn title="What the research says" chevron haspopup onClick={() => openSheet(RESEARCH_HELP)} />
      </div>
    </SheetPage>
  );
}

/** Yoga batch C (item 21, Q12's mockup): what the research says about meditating, in three plain lines. */
export const RESEARCH_HELP: Sheet = {
  k: 'about',
  title: 'What the research says',
  lines: [
    'Effects are small on average, and differ a lot between people.',
    'Any length counts. Short and regular is fine.',
    'It isn’t for everyone. Stopping is fine.',
  ],
};

/** Meditate's own menu on Today (Q8, review): its techniques, and "Not for me right now". */
export function HabitMenuSheet({ habit }: { habit: string }): ReactNode {
  const h = cfg().habits.find((x) => x.k === habit);
  if (!h) return <Gone />;
  return (
    <SheetPage title={h.label}>
      <div className="list">
        <RowBtn title="Techniques" chevron onClick={() => openSheet({ k: 'techniques', habit })} />
        <RowBtn
          title="Not for me right now"
          meta={`Pauses ${h.label} and its reminder.`}
          onClick={() => A.pauseHabit(habit)}
        />
      </div>
    </SheetPage>
  );
}

type Cues = { vib: boolean; tone: boolean; dark: boolean };
const NO_CUES: Cues = { vib: false, tone: false, dark: false };

/** One technique: its steps first, then Start (Wind-down: read, then tick). */
export function TechniqueSheet({ id, habit, mins: m0 }: { id: string; habit: string; mins?: number }): ReactNode {
  const t = techniqueFor(id),
    h = cfg().habits.find((x) => x.k === habit),
    [mins, setMins] = useState<number | null>(m0 ?? null),
    [pat, setPat] = useState<Pattern | null>(null),
    // Off until switched on, every time (Q7): nothing is assumed about the phone or the person.
    [cues, setCues] = useState<Cues>(NO_CUES),
    // The day it started (review): the tick goes to that day, even if it ends after midnight.
    [run, setRun] = useState<{ ctx: AudioContext | null; day: string } | null>(null),
    [end, setEnd] = useState<{ at: number; early: boolean; day: string; offer: boolean } | null>(null),
    [ticked, setTicked] = useState(false),
    [night, setNight] = useState(false);
  if (!t || !h) return <Gone />;
  const sizes = sizesFor(t, pat),
    tick = (): void => setTicked(end ? A.tickHabitOn(end.day, habit) : A.tickHabitToday(habit)),
    back = (
      <button
        type="button"
        className="iconbtn"
        aria-label="Back to the techniques"
        onClick={() => openSheet({ k: 'techniques', habit, ...(mins ? { mins } : {}) })}
      >
        <ChevronLeft />
      </button>
    );
  if (run && mins)
    return (
      <Practice
        t={t}
        mins={mins}
        pat={pat}
        cues={cues}
        ctx={run.ctx}
        stop={(at) => {
          const day = run.day;
          setRun(null);
          // Stopped while settling in: nothing happened, so back to the steps. "Not for me right now" is offered after
          // a Stop the first time only (Q8, review).
          if (at != null) {
            const offer = !cfg().settings.pauseOffered;
            if (offer) A.markPauseOffered();
            setEnd({ at, early: true, day, offer });
          }
        }}
        done={(at) => {
          const day = run.day;
          setRun(null);
          setEnd({ at, early: false, day, offer: false });
        }}
      />
    );
  if (end) {
    const m = Math.floor(end.at / 60);
    return (
      <SheetPage title={t.name} done size="full">
        <p className="m0 medword" aria-live="polite">
          {end.early
            ? m < 1
              ? 'Stopped in the first minute.'
              : `Stopped at ${m} ${m === 1 ? 'minute' : 'minutes'}.`
            : 'Done.'}
        </p>
        {ticked ? (
          <p className="m0">{`${h.label} is ticked for today.`}</p>
        ) : end.early ? (
          <div className="btns fill">
            <FocusBtn className="btn tonal" onClick={tick}>{`Tick ${h.label}`}</FocusBtn>
            <button type="button" className="btn tonal" onClick={closeSheet}>
              Close
            </button>
          </div>
        ) : (
          <FocusBtn className="btn" onClick={tick}>{`Tick ${h.label}`}</FocusBtn>
        )}
        {end.offer ? (
          <div className="list group">
            <RowBtn
              title="Not for me right now"
              meta={`Pauses ${h.label} and its reminder.`}
              onClick={() => A.pauseHabit(habit)}
            />
          </div>
        ) : null}
      </SheetPage>
    );
  }
  const ready = !!mins && sizes.includes(mins) && (!t.pacer || !!pat);
  return (
    <SheetPage title={t.name} done size="full" lead={back}>
      <p className="m0">
        <b>{t.line}</b>
      </p>
      <ol className="points">
        {t.steps.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ol>
      <small>{t.ifLine}</small>
      {t.pacer ? (
        <>
          <ChoiceRows label="Breathing count" className="group">
            {PATTERNS.map((p) => (
              <RowBtn
                key={p.id}
                title={p.label}
                checked={pat?.id === p.id}
                onClick={() => {
                  setPat(p);
                  // Box is 2 or 5 minutes only: a longer pick is cleared, never changed for the person.
                  if (mins && p.sizes && !p.sizes.includes(mins)) setMins(null);
                }}
              />
            ))}
          </ChoiceRows>
          {pat?.note ? <small>{pat.note}</small> : null}
        </>
      ) : null}
      {t.timed ? (
        <>
          <Sizes sizes={sizes} mins={mins} pick={setMins} />
          <div className="list group">
            {canBuzz() ? (
              <Switch
                l={t.pacer ? 'Vibrate with the breath' : 'Vibrate at the end'}
                on={cues.vib}
                set={(v) => setCues({ ...cues, vib: v })}
              />
            ) : null}
            <Switch l="Soft tone at the end" on={cues.tone} set={(v) => setCues({ ...cues, tone: v })} />
            <Switch l="Dark screen, eyes closed" on={cues.dark} set={(v) => setCues({ ...cues, dark: v })} />
          </div>
          {cues.tone ? (
            <button
              type="button"
              className="btn text sm self-start"
              onClick={() => {
                const c = soundOn();
                if (c) {
                  softTone(c);
                  setTimeout(() => void c.close().catch(() => undefined), 1500);
                }
              }}
            >
              Hear it
            </button>
          ) : null}
          <small>An iPhone on silent, or a locked screen, gives no tone or vibration. The screen shows the time.</small>
          <button
            type="button"
            className="btn wide"
            disabled={!ready}
            onClick={() => {
              setTicked(false);
              setRun({ ctx: cues.tone ? soundOn() : null, day: today() });
            }}
          >
            Start
          </button>
          {ready ? null : <small>{t.pacer ? 'Pick a breathing count and how long.' : 'Pick how long.'}</small>}
        </>
      ) : ticked ? (
        <p className="m0">{night ? `${h.label} is ticked for last night.` : `${h.label} is ticked for today.`}</p>
      ) : (
        // Yoga batch C (item 20, Q11): read, then done with the phone down, so it can be ticked the next morning too,
        // until midday, for last night.
        <div className="btns col">
          <button type="button" className="btn wide" onClick={tick}>
            {`Tick ${h.label}`}
          </button>
          {lastNight(habit) ? (
            <button
              type="button"
              className="btn tonal wide"
              onClick={() => {
                const ok = A.tickLastNight(habit);
                setNight(ok);
                setTicked(ok);
              }}
            >
              {`Tick ${h.label} for last night`}
            </button>
          ) : null}
        </div>
      )}
    </SheetPage>
  );
}

/** A button that takes the focus when it appears (review: the end screen's Tick, as the practice's Stop). */
function FocusBtn({ className, onClick, children }: { className: string; onClick: () => void; children: ReactNode }) {
  const r = useRef<HTMLButtonElement>(null);
  useEffect(() => r.current?.focus(), []);
  return (
    <button ref={r} type="button" className={className} onClick={onClick}>
      {children}
    </button>
  );
}

function Switch({ l, on, set }: { l: string; on: boolean; set: (v: boolean) => void }): ReactNode {
  return (
    <button type="button" className="row rowb" role="switch" aria-checked={on} onClick={() => set(!on)}>
      <span className="lbl">
        <span className="what">{l}</span>
      </span>
      <span className={`switch${on ? ' on' : ''}`} aria-hidden="true" />
    </button>
  );
}

/**
 * The practice: settle in for 10 seconds, then the time counts down to the stored end (never below 0; a phone that was
 * out of view past the end just shows the end). Stop is first, always in view. Read out at the start and the end only.
 */
function Practice({
  t,
  mins,
  pat,
  cues,
  ctx,
  stop,
  done,
}: {
  t: Technique;
  mins: number;
  pat: Pattern | null;
  cues: Cues;
  ctx: AudioContext | null;
  /** With the seconds practised, or null when stopped while settling in. */
  stop: (at: number | null) => void;
  done: (at: number) => void;
}): ReactNode {
  const total = practiceSecs(mins, t.pacer ? pat : null),
    [start, setStart] = useState(() => Date.now()),
    [paused, setPaused] = useState<number | null>(null),
    [now, setNow] = useState(() => Date.now()),
    [hide, setHide] = useState(false),
    lastIn = useRef(-1),
    ended = useRef(false),
    stopRef = useRef<HTMLButtonElement>(null),
    endT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    p = pat && t.pacer ? patternFor(pat.id) : null;
  useEffect(() => holdScreen(), []);
  // Stop has the focus from the start (review), the first thing a screen reader meets.
  useEffect(() => stopRef.current?.focus(), []);
  useEffect(() => () => void ctx?.close().catch(() => undefined), [ctx]);
  useEffect(() => {
    if (paused != null) return;
    const h = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(h);
  }, [paused]);
  const el = ((paused ?? now) - start) / 1000,
    w = practiceAt(el, total),
    b = p && w.k === 'on' ? breathAt(p, w.at) : null;
  // A pulse at the start of each in-breath, when switched on and the phone can.
  useEffect(() => {
    if (!b || !cues.vib || b.w !== 'In' || b.n !== 1 || lastIn.current === w.at) return;
    lastIn.current = w.at;
    buzz(40);
  });
  // The end, once: three pulses and the tone when switched on, only if it is the end now (not one long passed out of
  // view); then, after the tone has sounded, the end screen.
  useEffect(() => {
    if (w.k !== 'done' || ended.current) return;
    ended.current = true;
    if (el - SETTLE - total < 3) {
      if (cues.vib) buzz([40, 80, 40, 80, 40]);
      if (ctx) softTone(ctx);
    }
    endT.current = setTimeout(() => done(total), ctx ? 1300 : 0);
  });
  useEffect(() => () => clearTimeout(endT.current), []);
  const pause = (): void => {
    if (paused == null) setPaused(Date.now());
    else {
      setStart(start + (Date.now() - paused));
      setNow(Date.now());
      setPaused(null);
    }
  };
  const say = `${t.name}, ${mins} minutes${p ? `: ${p.say}` : ''}.`;
  const body = (
    <>
      {/* Read out once at the start and once at the end, never each second or each breath. */}
      <p className="sr" aria-live="polite">
        {w.k === 'settle' ? '' : w.k === 'on' ? `Started. ${say}` : 'Done.'}
      </p>
      {w.k === 'settle' ? (
        <p className="medword">
          Settle in <span className="num">{w.left}</span>
        </p>
      ) : w.k === 'done' ? (
        <p className="medword">Done.</p>
      ) : b ? (
        <div className={`pacer ${p ? ringAt(p, w.at) : 'grow'}`} aria-hidden="true">
          <span className="ring" style={{ '--d': `${b.s}s` } as CSSProperties} />
          <span className="pw">
            {b.w}
            <span className="num"> · {b.n}</span>
          </span>
        </div>
      ) : (
        <p className="medword">{t.scan ? scanPart(mins, w.at) : t.line}</p>
      )}
      {w.k === 'on' && !hide ? (
        <p className="medtime num" role="timer">
          {mmss(w.left)}
          <span className="sr"> left</span>
        </p>
      ) : null}
      {t.pacer ? <small>If you feel light-headed or tingly, breathe normally.</small> : null}
      {t.scan && w.k === 'on' ? <small>{t.line}</small> : null}
      <div className="btns fill">
        <button type="button" className="btn tonal" disabled={w.k === 'done'} onClick={pause}>
          {paused == null ? 'Pause' : 'Carry on'}
        </button>
        <button type="button" className="btn tonal" onClick={() => setHide(!hide)}>
          {hide ? 'Show the time' : 'Hide the time'}
        </button>
      </div>
    </>
  );
  const stopBtn = (
    <button
      ref={stopRef}
      type="button"
      className="btn text sm"
      onClick={() => {
        // Stopped while the end tone sounds: it was finished (review).
        if (w.k === 'done') {
          clearTimeout(endT.current);
          done(total);
        } else stop(w.k === 'settle' ? null : w.at);
      }}
    >
      Stop
    </button>
  );
  // No Cancel while it runs (review): Stop is the way out; pulling the sheet down still closes it, with no tick.
  return (
    <SheetPage title={`${t.name} · ${mins} min`} size="full" cancel={false} {...(cues.dark ? {} : { lead: stopBtn })}>
      {cues.dark ? (
        // Near-black for eyes closed, the time dim; Stop first, always there.
        <div className="meddark">
          {stopBtn}
          {body}
        </div>
      ) : (
        body
      )}
    </SheetPage>
  );
}
