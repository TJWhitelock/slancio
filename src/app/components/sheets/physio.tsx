// "My physio's exercises" (owner, 21 Dec; approved mockups 1 to 3): an entry's sheet (the whole instruction read back,
// the note, "Make a habit for this", Edit, Remove from the list), the add or change sheet (from the library with its
// demo, or a typed name; reps, seconds or both; each side; times a day, days a week or with gym sessions; kit; a note;
// the read-back sentence above Save), and the timer for a hold. An entry is held exactly as given: nothing here offers
// to change it, and nothing is said about why or what it does.
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { demoFor } from '../../../shared/content/demos.ts';
import { EXERCISES, LIBRARY_IDS } from '../../../shared/model/library.ts';
import {
  type HoldState,
  type HoldStep,
  holdStart,
  holdSteps,
  stepHold,
  holdAway,
  type PhysioItem,
  type PxUnit,
  PX_KIT,
  PX_NAME,
  PX_NOTE,
  PX_RANGE,
  physioOf,
  readBack,
  timed,
} from '../../../shared/model/physio.ts';
import { num } from '../../../shared/model/dates.ts';
import * as A from '../../lib/actions.ts';
import { formItem, type PxForm } from '../../lib/changes/physio.ts';
import { cfg } from '../../lib/docs.ts';
import { type HabitFill, openSheet } from '../../lib/ui.ts';
import { ChoiceField } from '../pickers.tsx';
import { Check, Input, RadioGrid, RowBtn } from '../ui.tsx';
import { Moving } from './demo.tsx';
import { SheetPage, Step } from './frame.tsx';
import { Gone } from './parts.tsx';
import { useEverySecond } from '../useEverySecond.ts';
import { buzzNow, canBuzz, soundOn, tone } from '../../lib/cues.ts';
import { holdScreen } from '../../lib/wake.ts';

const entry = (id: string): PhysioItem | undefined => physioOf(cfg()).find((x) => x.id === id);

/** "Make a habit for this": the habit sheet with the name, and days a week as times a week (every day otherwise). */
export function habitFill(it: PhysioItem): HabitFill {
  const label = it.n.slice(0, 60);
  return typeof it.often === 'object' && 'week' in it.often && it.often.week < 7
    ? { label, when: { times: it.often.week } }
    : { label };
}

/** An entry: the instruction read back, the note, and what can be done with it (mockup 1, "Tap an entry"). */
export function PhysioSheet({ id }: { id: string }): ReactNode {
  const it = entry(id);
  if (!it) return <Gone />;
  const make = (): void => openSheet({ k: 'habit', id: null, fill: habitFill(it) });
  return (
    <SheetPage title={it.n} done>
      <p className="callout pxread">
        <b>{readBack(it)}</b>
      </p>
      {it.kit ? <p className="m0 muted">{`Kit: ${it.kit}`}</p> : null}
      {it.note ? <p className="m0 muted">{`Your note: “${it.note}”`}</p> : null}
      <div className="list group">
        {timed(it) ? (
          <RowBtn title="Start timer" chevron haspopup onClick={() => openSheet({ k: 'physioHold', id })} />
        ) : null}
        <RowBtn title="Make a habit for this" chevron haspopup onClick={make} />
        <RowBtn title="Edit" chevron haspopup onClick={() => openSheet({ k: 'physioEdit', id })} />
      </div>
      <button type="button" className="btn text bad self-start" onClick={() => A.removePhysio(id)}>
        Remove from the list
      </button>
    </SheetPage>
  );
}

const UNITS: { v: PxUnit; l: string }[] = [
  { v: 'reps', l: 'Reps' },
  { v: 'sec', l: 'Seconds' },
  { v: 'both', l: 'Both' },
];
type OftenKind = 'day' | 'week' | 'gym';
const OFTEN: { v: OftenKind; l: string }[] = [
  { v: 'day', l: 'Times a day' },
  { v: 'week', l: 'Days a week' },
  { v: 'gym', l: 'With gym' },
];
const nums = ([lo, hi]: readonly [number, number]): { v: string; l: string }[] =>
  Array.from({ length: hi - lo + 1 }, (_, i) => ({ v: String(lo + i), l: String(lo + i) }));
/** The library, by name, for "From the library". */
const LIBRARY = LIBRARY_IDS.map((id) => ({ id, n: EXERCISES[id]?.n ?? id })).sort((a, b) => a.n.localeCompare(b.n));

/** Each side: a switch row. */
function SideSwitch({ on, flip }: { on: boolean; flip: () => void }): ReactNode {
  return (
    <button type="button" className="row rowb" role="switch" aria-checked={on} onClick={flip}>
      <span className="lbl">
        <span className="what">Each side</span>
      </span>
      <span className={`switch${on ? ' on' : ''}`} aria-hidden="true" />
    </button>
  );
}

/** Adding (null) or changing an entry (mockup 2). The whole instruction is read back above Save. */
export function PhysioEditSheet({ id }: { id: string | null }): ReactNode {
  const it = id ? entry(id) : undefined,
    o = it?.often,
    [src, setSrc] = useState<'lib' | 'type'>(it && !it.lib ? 'type' : 'lib'),
    [lib, setLib] = useState<string | null>(it?.lib ?? null),
    [name, setName] = useState(it?.n ?? ''),
    // Counted in and How often (with its number) start unset for a new entry too (31 Dec): Save asks for them.
    [u, setU] = useState<PxUnit | null>(it?.u ?? null),
    // A new entry's sets, reps and seconds start unset (fine comb 31 Dec): Save asks for them.
    [sets, setSets] = useState(it?.sets != null ? String(it.sets) : ''),
    [reps, setReps] = useState(it?.reps != null ? String(it.reps) : ''),
    [hold, setHold] = useState(it?.hold != null ? String(it.hold) : ''),
    [side, setSide] = useState(!!it?.side),
    [kind, setKind] = useState<OftenKind | null>(!o ? null : o === 'gym' ? 'gym' : 'week' in o ? 'week' : 'day'),
    [perDay, setPerDay] = useState(o && o !== 'gym' && 'day' in o ? String(o.day) : ''),
    [perWeek, setPerWeek] = useState(o && o !== 'gym' && 'week' in o ? String(o.week) : ''),
    [kit, setKit] = useState(it?.kit ?? ''),
    [note, setNote] = useState(it?.note ?? ''),
    [picking, setPicking] = useState(false),
    [q, setQ] = useState('');
  const demo = useMemo(() => (src === 'lib' && lib ? demoFor(lib) : null), [src, lib]);
  if (id && !it) return <Gone />;
  const often: PxForm['often'] =
      kind === 'gym'
        ? 'gym'
        : kind === 'week'
          ? perWeek
            ? { week: num(perWeek) ?? 0 }
            : 'week'
          : kind === 'day'
            ? perDay
              ? { day: num(perDay) ?? 0 }
              : 'day'
            : null,
    form: PxForm = {
      n: src === 'lib' ? (lib ? name : '') : name,
      ...(src === 'lib' && lib ? { lib } : {}),
      sets: num(sets),
      u,
      reps: num(reps),
      hold: num(hold),
      side,
      often,
      kit,
      note,
    },
    shown = formItem(form, 'x'),
    found = LIBRARY.filter((x) => !q.trim() || x.n.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <SheetPage title={it ? 'Change exercise' : 'Add an exercise'} size="full">
      <div className="q">
        <span className="ql" aria-hidden="true">
          Where it comes from
        </span>
        <RadioGrid
          label="Where it comes from"
          items={[
            { v: 'lib', l: 'From the library' },
            { v: 'type', l: 'Type a name' },
          ]}
          value={src}
          onPick={setSrc}
        />
      </div>
      {src === 'lib' ? (
        <>
          <div className="list group">
            <RowBtn
              title="Exercise"
              value={lib ? name : 'Choose'}
              chevron
              onClick={() => {
                setQ('');
                setPicking(true);
              }}
            />
          </div>
          <Step open={picking} title="Exercise" onBack={() => setPicking(false)}>
            <Input label="Search" value={q} onChange={setQ} placeholder="e.g. calf" />
            <div className="list">
              {found.map((x) => (
                <RowBtn
                  key={x.id}
                  title={x.n}
                  checked={x.id === lib}
                  onClick={() => {
                    setLib(x.id);
                    setName(x.n);
                    setPicking(false);
                  }}
                />
              ))}
            </div>
          </Step>
          {lib ? (
            <>
              {demo ? <Moving d={demo} label={name} /> : null}
              <small>Your physio may teach this differently. Go with their version.</small>
            </>
          ) : null}
        </>
      ) : (
        <Input label="Name" value={name} onChange={setName} max={PX_NAME} />
      )}
      <div className="q">
        <span className="ql" aria-hidden="true">
          Counted in
        </span>
        <RadioGrid label="Counted in" items={UNITS} value={u} onPick={setU} />
        {/* A held library exercise only says so (31 Dec): it may be done as Both, so nothing is chosen for the person. */}
        {src === 'lib' && lib && EXERCISES[lib]?.sec ? (
          <small className="fhint">Usually timed in seconds.</small>
        ) : null}
      </div>
      <ChoiceField label="Sets" value={sets} items={nums(PX_RANGE.sets)} onChange={setSets} />
      {u && u !== 'sec' ? (
        <ChoiceField label="Reps" value={reps} items={nums(PX_RANGE.reps)} onChange={setReps} />
      ) : null}
      {u && u !== 'reps' ? (
        <Input
          label={u === 'both' ? 'Seconds held each rep' : 'Seconds'}
          type="number"
          mode="numeric"
          step="1"
          value={hold}
          onChange={setHold}
        />
      ) : null}
      <div className="list group">
        <SideSwitch on={side} flip={() => setSide(!side)} />
      </div>
      <div className="q">
        <span className="ql" aria-hidden="true">
          How often
        </span>
        <RadioGrid label="How often" items={OFTEN} value={kind} onPick={setKind} />
      </div>
      {kind === 'day' ? (
        <ChoiceField label="Times a day" value={perDay} items={nums(PX_RANGE.day)} onChange={setPerDay} />
      ) : kind === 'week' ? (
        <ChoiceField label="Days a week" value={perWeek} items={nums(PX_RANGE.week)} onChange={setPerWeek} />
      ) : null}
      <Input label="Kit (optional)" value={kit} onChange={setKit} max={PX_KIT} placeholder="Not set" />
      <Input label="Note (optional)" value={note} onChange={setNote} max={PX_NOTE} placeholder="Not set" />
      {typeof shown === 'string' ? null : (
        <p className="callout pxread" aria-live="polite">
          <b>{readBack(shown)}</b>
        </p>
      )}
      <button type="button" className="btn wide" onClick={() => A.savePhysio(id, form)}>
        Save
      </button>
    </SheetPage>
  );
}

const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const sideWord = (x?: 'left' | 'right'): string => (x === 'left' ? 'Left side' : x === 'right' ? 'Right side' : '');
/** The ring: full while getting ready, then what is left of the hold. */
function Ring({ part, children }: { part: number; children: ReactNode }): ReactNode {
  const R = 44,
    C = 2 * Math.PI * R;
  return (
    <div className="pxring">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="bg" cx="50" cy="50" r={R} />
        <circle
          className="fg"
          cx="50"
          cy="50"
          r={R}
          strokeDasharray={C.toFixed(2)}
          strokeDashoffset={(C * (1 - Math.max(0, Math.min(1, part)))).toFixed(2)}
        />
      </svg>
      <div className="mid">{children}</div>
    </div>
  );
}
function CueSwitch({ l, on, set }: { l: string; on: boolean; set: (v: boolean) => void }): ReactNode {
  return (
    <button type="button" className="row rowb" role="switch" aria-checked={on} onClick={() => set(!on)}>
      <span className="lbl">
        <span className="what">{l}</span>
      </span>
      <span className={`switch${on ? ' on' : ''}`} aria-hidden="true" />
    </button>
  );
}
/** What the timer shows (mockup 3): the side in words, the ring, Pause or Carry on, each set and side, the switches. */
export function HoldView(p: {
  it: PhysioItem;
  st: HoldState;
  sound: boolean;
  vib: boolean;
  setSound: (v: boolean) => void;
  setVib: (v: boolean) => void;
  flip: () => void;
  /** Workout mode (23 Dec): the timer is for this one set of the workout, numbered as there. */
  setNo?: number;
}): ReactNode {
  const { it, st } = p,
    steps = holdSteps(it),
    cur = steps[st.i],
    end = st.phase === 'end',
    head = end ? '' : [sideWord(cur?.side), cur?.reps ? `Rep ${st.r + 1} of ${cur.reps}` : ''].filter(Boolean),
    // With no side or reps to name, the set: so each step is still said (23 Dec review).
    said = end ? 'Logged' : (head as string[]).join(' · ') || `Set ${p.setNo ?? cur?.set ?? 1}`,
    each = it.side ? ' each side' : '',
    // Workout mode's timer is for one set, named in the list below: no count of sets.
    sets = p.setNo ? '' : `${it.sets} ${it.sets === 1 ? 'set' : 'sets'} · `,
    sub =
      it.u === 'both' ? `${sets}${it.reps ?? 0}${each} · ${it.hold ?? 0} s hold` : `${sets}${it.hold ?? 0} s${each}`,
    curSet = cur?.set ?? 0,
    // A set's line: what it holds, "logged" once held.
    held = (x: HoldStep): string => (x.reps ? `${x.reps} × ${x.secs} s` : `${x.secs} s`);
  return (
    <>
      <p className="m0 hsub">{sub}</p>
      <section className="pxhold" aria-label="Timer">
        {/* One announcement a step: the side and rep, never each second. */}
        <p className="pxwho" aria-live="polite">
          {said}
        </p>
        <Ring part={end ? 1 : st.phase === 'ready' ? 1 : st.left / (cur?.secs || 1)}>
          {end ? (
            <span className="big pxdone">
              <Check />
            </span>
          ) : st.phase === 'ready' ? (
            <>
              <span className="big num">{st.left}</span>
              <span className="of">{st.paused ? 'Paused' : 'Get ready'}</span>
            </>
          ) : (
            <>
              <span className="big num">{mmss(st.left)}</span>
              <span className="of">{st.paused ? 'Paused' : `of ${mmss(cur?.secs ?? 0)}`}</span>
            </>
          )}
        </Ring>
        {end ? null : (
          <button type="button" className={st.paused ? 'btn' : 'btn tonal'} onClick={p.flip}>
            {st.paused ? 'Carry on' : 'Pause'}
          </button>
        )}
        <div className="list pxsteps">
          {[...new Set(steps.map((x) => x.set))].map((set) => {
            const of = steps.map((x, i) => ({ x, i })).filter((y) => y.x.set === set);
            // The set under way is shown side by side; the others as one line.
            if (set === curSet && !end && of.length > 1)
              return of.map(({ x, i }) => (
                <div key={`${set}-${x.side}`} className="row">
                  <span className="lbl">
                    <span className="what">{`Set ${p.setNo ?? set} · ${sideWord(x.side)}`}</span>
                  </span>
                  <span className={`val num${i < st.i ? ' ok' : ''}`}>{i < st.i ? `${held(x)} logged` : held(x)}</span>
                </div>
              ));
            const done = end || (of[of.length - 1]?.i ?? 0) < st.i,
              first = of[0]?.x;
            return (
              <div key={set} className="row">
                <span className="lbl">
                  <span className="what">{`Set ${p.setNo ?? set}`}</span>
                </span>
                <span className={`val num${done ? ' ok' : ''}`}>
                  {done ? 'Logged' : it.side ? 'Both sides' : first ? held(first) : ''}
                </span>
              </div>
            );
          })}
        </div>
      </section>
      <div className="list group">
        <CueSwitch l="Sound" on={p.sound} set={p.setSound} />
        {canBuzz() ? <CueSwitch l="Vibration" on={p.vib} set={p.setVib} /> : null}
      </div>
    </>
  );
}

/** The timer for a hold (mockup 3), from an entry's sheet or workout mode: finishing ticks one go for today. */
export function PhysioHoldSheet({ id }: { id: string }): ReactNode {
  const it = entry(id);
  if (!it || !timed(it)) return <Gone />;
  return (
    <SheetPage title={it.n} done size="full">
      <HoldTimer it={it} onEnd={() => A.physioGo(it.id)} />
    </SheetPage>
  );
}

/** The running timer (the physio list's, and workout mode's for one set, 23 Dec): `onEnd` once, at the end. */
export function HoldTimer({ it, onEnd, setNo }: { it: PhysioItem; onEnd: () => void; setNo?: number }): ReactNode {
  const steps = useMemo(() => holdSteps(it), [it]),
    [st, setSt] = useState<HoldState>(holdStart),
    // Off until switched on, every time (as the meditation timer): nothing is assumed about the phone.
    [sound, setSound] = useState<AudioContext | null>(null),
    [vib, setVib] = useState(false),
    logged = useRef(false),
    cuedAt = useRef(0),
    end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => holdScreen(), []);
  // Paused when the page goes out of view (the phone locked): "Carry on" on return, nothing logged while away.
  useEverySecond(
    st.phase !== 'end' && !st.paused,
    (n) => setSt((s) => stepHold(s, steps, n)),
    () => setSt(holdAway),
  );
  // A hold has ended (the side change, the next rep, the end): the cue, when switched on.
  useEffect(() => {
    if (st.cued <= cuedAt.current) return;
    cuedAt.current = st.cued;
    if (sound) tone(sound);
    if (vib) buzzNow(st.phase === 'end' ? [80, 80, 80] : 80);
  }, [st.cued, st.phase, sound, vib]);
  useEffect(() => {
    if (st.phase !== 'end' || logged.current) return;
    logged.current = true;
    end.current();
  }, [st.phase]);
  useEffect(() => () => void sound?.close().catch(() => undefined), [sound]);
  return (
    <HoldView
      it={it}
      st={st}
      sound={!!sound}
      vib={vib}
      setSound={(v) => setSound(v ? soundOn() : null)}
      setVib={setVib}
      flip={() => setSt((s) => ({ ...s, paused: !s.paused }))}
      {...(setNo ? { setNo } : {})}
    />
  );
}
