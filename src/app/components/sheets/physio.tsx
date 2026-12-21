// "My physio's exercises" (owner, 21 Dec; approved mockups 1 to 3): an entry's sheet (the whole instruction read back,
// the note, "Make a habit for this", Edit, Remove from the list), the add or change sheet (from the library with its
// demo, or a typed name; reps, seconds or both; each side; times a day, days a week or with gym sessions; kit; a note;
// the read-back sentence above Save), and the timer for a hold. An entry is held exactly as given: nothing here offers
// to change it, and nothing is said about why or what it does.
import { type ReactNode, useMemo, useState } from 'react';
import { demoFor } from '../../../shared/content/demos.ts';
import { EXERCISES, LIBRARY_IDS } from '../../../shared/model/library.ts';
import {
  type PhysioItem,
  type PxOften,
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
import { Input, RadioGrid, RowBtn } from '../ui.tsx';
import { Moving } from './demo.tsx';
import { SheetPage, Step } from './frame.tsx';
import { Gone } from './parts.tsx';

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
        <RowBtn
          title="Make a habit for this"
          chevron
          haspopup
          onClick={() => openSheet({ k: 'habit', id: null, fill: habitFill(it) })}
        />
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
    [u, setU] = useState<PxUnit>(it?.u ?? 'reps'),
    [sets, setSets] = useState(String(it?.sets ?? 3)),
    [reps, setReps] = useState(String(it?.reps ?? 10)),
    [hold, setHold] = useState(String(it?.hold ?? 30)),
    [side, setSide] = useState(!!it?.side),
    [kind, setKind] = useState<OftenKind>(o === 'gym' ? 'gym' : o && 'week' in o ? 'week' : 'day'),
    [perDay, setPerDay] = useState(String(o && o !== 'gym' && 'day' in o ? o.day : 1)),
    [perWeek, setPerWeek] = useState(String(o && o !== 'gym' && 'week' in o ? o.week : 3)),
    [kit, setKit] = useState(it?.kit ?? ''),
    [note, setNote] = useState(it?.note ?? ''),
    [picking, setPicking] = useState(false),
    [q, setQ] = useState('');
  const demo = useMemo(() => (src === 'lib' && lib ? demoFor(lib) : null), [src, lib]);
  if (id && !it) return <Gone />;
  const often: PxOften =
      kind === 'gym' ? 'gym' : kind === 'week' ? { week: num(perWeek) ?? 0 } : { day: num(perDay) ?? 0 },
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
                    if (EXERCISES[x.id]?.sec && !lib) setU('sec');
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
      </div>
      <ChoiceField label="Sets" value={sets} items={nums(PX_RANGE.sets)} onChange={setSets} />
      {u !== 'sec' ? <ChoiceField label="Reps" value={reps} items={nums(PX_RANGE.reps)} onChange={setReps} /> : null}
      {u !== 'reps' ? (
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

/** The timer for a hold (built in the next change). */
export function PhysioHoldSheet({ id }: { id: string }): ReactNode {
  const it = entry(id);
  if (!it) return <Gone />;
  return (
    <SheetPage title={it.n} done>
      {null}
    </SheetPage>
  );
}
