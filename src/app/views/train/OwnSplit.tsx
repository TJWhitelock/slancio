// Phase L4, "Your own" split (owner's decision, 9 Dec): it starts from a prebuilt split, then exercises are dragged in
// from the library, out to remove them, between days and up and down, and days are added, renamed, moved and removed.
// Every drag has a button way too, for the keyboard and screen readers: Move up and Move down on each exercise, and its
// "···" for moving it to another day or taking it out; "Add exercise" on each day for the library. Dragging is done
// with pointer events (touch, pen or mouse; no library): the handle takes the pointer, so the page doesn't scroll under
// the finger, and the page scrolls itself near the top and bottom edges. Nothing is stored until "Use this split"; the
// pure changes are in ownsplit.ts and the draft in lib/ownedit.ts.
import { type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { library, notes, type OwnDay, type OwnSplit } from '../../../shared/model/ownsplit.ts';
import {
  addDay,
  addExercise,
  moveExercise,
  moveExerciseDown,
  moveExerciseTo,
  moveExerciseUp,
  removeExercise,
} from '../../../shared/model/ownsplit.ts';
import { SPLIT_KEYS, SPLITS, type SplitKey } from '../../../shared/model/splits.ts';
import { exerciseOf } from '../../../shared/model/exerciseplan.ts';
import { cfg } from '../../lib/docs.ts';
import { dropOwn, editOwn, ownDraft, ownProblem, restoreOwn, setOwnDays, startOwn } from '../../lib/ownedit.ts';
import { openSheet, toast } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { Acc, Input } from '../../components/ui.tsx';
import { ChoiceField } from '../../components/pickers.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { ChevronDown, ChevronUp, Grip } from '../../components/icons.tsx';
import { MoreIcon } from '../../components/ui.tsx';
import { DayPicker } from '../onboarding/fields.tsx';
import { daysText } from '../settings/trainer.tsx';

/** Where a drag came from: an exercise of a day, or the library. */
type Src = { day: string; i: number } | { lib: string };
/** Where it would land: before position `at` of a day's list, or out (taken out of the split). */
type Over = { day: string; at: number } | 'out' | null;
interface Drag {
  src: Src;
  label: string;
  x: number;
  y: number;
  over: Over;
}
const fromDay = (s: Src): s is { day: string; i: number } => 'day' in s;
const nameOf = (own: OwnSplit, key: string): string => own.days.find((d) => d.key === key)?.name ?? 'that day';
/** "8–12 reps" or "30–45 s". */
const reps = (e: { lo: number; hi: number; u?: 'sec' }): string =>
  `${e.lo === e.hi ? e.lo : `${e.lo}–${e.hi}`}${e.u === 'sec' ? ' s' : ' reps'}`;
const muscles = (ws: readonly string[]): string => ws.map((m) => m.charAt(0).toUpperCase() + m.slice(1)).join(', ');

/** Where a point is over: the remove area, a day's list and the place in it (by the rows' middles), or nothing. */
function overAt(x: number, y: number, src: Src): Over {
  const els = typeof document.elementsFromPoint === 'function' ? document.elementsFromPoint(x, y) : [];
  if (fromDay(src) && els.some((el) => el.closest('[data-drop-out]'))) return 'out';
  const box = els.map((el) => el.closest<HTMLElement>('[data-drop-day]')).find((el) => !!el);
  const day = box?.dataset.dropDay;
  if (!box || !day) return null;
  let at = 0;
  for (const r of box.querySelectorAll<HTMLElement>('li.ownex')) {
    const b = r.getBoundingClientRect();
    if (y > b.top + b.height / 2) at++;
  }
  return { day, at };
}

/** Drops a drag where it is over: a move within a day or to another, an exercise added from the library, or taken
 *  out. Says what happened for screen readers. */
function drop(own: OwnSplit, d: Drag): void {
  const o = d.over;
  if (!o) return;
  const s = d.src;
  if (o === 'out') {
    if (fromDay(s)) editOwn((x) => removeExercise(x, s.day, s.i), `${d.label} taken out of ${nameOf(own, s.day)}`);
    return;
  }
  if (!fromDay(s)) {
    editOwn((x) => addExercise(x, o.day, s.lib, o.at), `${d.label} added to ${nameOf(own, o.day)}`);
    return;
  }
  if (s.day === o.day) {
    const to = o.at > s.i ? o.at - 1 : o.at;
    if (to === s.i) return;
    editOwn((x) => moveExercise(x, s.day, s.i, to), `${d.label} moved to place ${to + 1} in ${nameOf(own, s.day)}`);
    return;
  }
  editOwn(
    (x) => moveExerciseTo(x, s.day, s.i, o.day, o.at),
    `${d.label} moved to ${nameOf(own, o.day)}, place ${o.at + 1}`,
  );
}

/** Dragging with any pointer: the handle captures it, so moves and the let-go come to it wherever the finger goes. */
function useDrag(own: OwnSplit) {
  const [drag, setDrag] = useState<Drag | null>(null),
    cur = useRef<Drag | null>(null),
    frame = useRef(0);
  const set = (d: Drag | null): void => {
    cur.current = d;
    setDrag(d);
  };
  // Near the top or bottom edge the page scrolls by itself, a little each frame, so a far day can be reached.
  const edge = (): void => {
    const d = cur.current;
    if (!d) return;
    const h = window.innerHeight,
      dy = d.y < 80 ? -12 : d.y > h - 80 ? 12 : 0;
    if (dy) {
      window.scrollBy(0, dy);
      set({ ...d, over: overAt(d.x, d.y, d.src) });
    }
    frame.current = requestAnimationFrame(edge);
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const handle = (src: Src, label: string) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      set({ src, label, x: e.clientX, y: e.clientY, over: null });
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(edge);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const d = cur.current;
      if (!d) return;
      set({ ...d, x: e.clientX, y: e.clientY, over: overAt(e.clientX, e.clientY, d.src) });
    },
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
      const d = cur.current;
      cancelAnimationFrame(frame.current);
      set(null);
      if (d) drop(own, { ...d, over: overAt(e.clientX, e.clientY, d.src) });
    },
    onPointerCancel: () => {
      cancelAnimationFrame(frame.current);
      set(null);
    },
  });
  return { drag, handle };
}
type Handle = ReturnType<typeof useDrag>['handle'];

/** One day: its name and options, its exercises (each with a handle, Move up, Move down and "···"), and Add. */
function DayCard({ d, di, drag, handle }: { d: OwnDay; di: number; drag: Drag | null; handle: Handle }): ReactNode {
  const h = `od-${d.key}`,
    over = drag?.over && drag.over !== 'out' && drag.over.day === d.key ? drag.over.at : null,
    sets = d.items.reduce((n, e) => n + e.sets, 0),
    wd = ownDraft().weekdays[di];
  return (
    <section className={`card ownday${over != null ? ' over' : ''}`} aria-labelledby={h}>
      <div className="odhead">
        <div className="lbl">
          <h2 id={h} className="exn">
            {d.name}
          </h2>
          <small className="num">
            {[
              `${d.items.length} ${d.items.length === 1 ? 'exercise' : 'exercises'}`,
              sets ? `${sets} sets` : '',
              wd != null ? daysText([wd]) : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </div>
        <button
          type="button"
          className="iconbtn dots"
          aria-haspopup="dialog"
          aria-label={`Day options: ${d.name}`}
          onClick={() => openSheet({ k: 'ownDay', day: d.key })}
        >
          <MoreIcon />
        </button>
      </div>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ol className={`ownlist${d.items.length ? '' : ' empty'}`} data-drop-day={d.key} role="list">
        {d.items.map((e, i) => {
          const lifted = !!drag && fromDay(drag.src) && drag.src.day === d.key && drag.src.i === i;
          return (
            <li
              key={e.id}
              className={`ownex${lifted ? ' lifted' : ''}${over === i ? ' dropbefore' : ''}${
                over === d.items.length && i === d.items.length - 1 ? ' dropafter' : ''
              }`}
            >
              <span className="grab" aria-hidden="true" {...handle({ day: d.key, i }, e.n)}>
                <Grip />
              </span>
              <span className="lbl">
                <span className="what">{e.n}</span>
                <small className="num">{`${e.sets} × ${reps(e)}`}</small>
              </span>
              <span className="oxbtns">
                <button
                  type="button"
                  className="iconbtn"
                  aria-label={`Move ${e.n} up`}
                  disabled={i === 0}
                  onClick={() => editOwn((x) => moveExerciseUp(x, d.key, i), `${e.n} moved up to place ${i}`)}
                >
                  <ChevronUp />
                </button>
                <button
                  type="button"
                  className="iconbtn"
                  aria-label={`Move ${e.n} down`}
                  disabled={i === d.items.length - 1}
                  onClick={() => editOwn((x) => moveExerciseDown(x, d.key, i), `${e.n} moved down to place ${i + 2}`)}
                >
                  <ChevronDown />
                </button>
                <button
                  type="button"
                  className="iconbtn dots"
                  aria-haspopup="dialog"
                  aria-label={`More for ${e.n}: move to another day or take out`}
                  onClick={() => openSheet({ k: 'ownEx', day: d.key, i })}
                >
                  <MoreIcon />
                </button>
              </span>
            </li>
          );
        })}
        {d.items.length ? null : <li className="ownempty">{over != null ? 'Drop it here' : 'No exercises yet'}</li>}
      </ol>
      <button
        type="button"
        className="btn tonal sm self-start"
        aria-haspopup="dialog"
        aria-label={`Add exercise to ${d.name}`}
        onClick={() => openSheet({ k: 'ownAdd', day: d.key })}
      >
        Add exercise
      </button>
    </section>
  );
}

/** The library, to drag exercises into a day (each day's "Add exercise" is the button way). */
function Library({ own, handle }: { own: OwnSplit; handle: Handle }): ReactNode {
  const [q, setQ] = useState(''),
    list = library(own.place).filter((x) => !q.trim() || x.n.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Acc k="own-lib" title="Exercise library" sum={`${list.length}`}>
      <small>Drag an exercise into a day by its handle. Or use Add exercise on the day.</small>
      <Input label="Search" value={q} onChange={setQ} placeholder="e.g. row" />
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="ownlib" role="list">
        {list.map((x) => (
          <li key={x.id} className="ownex">
            <span className="grab" aria-hidden="true" {...handle({ lib: x.id }, x.n)}>
              <Grip />
            </span>
            <span className="lbl">
              <span className="what">{x.n}</span>
              {x.works.length ? <small>{muscles(x.works)}</small> : null}
            </span>
          </li>
        ))}
      </ul>
    </Acc>
  );
}

/** Exercise → Your split → Your own split. */
export function OwnSplitPage(): ReactNode {
  const d = ownDraft(),
    own = d.own,
    { drag, handle } = useDrag(own),
    blocking = ownProblem(d),
    inUse = exerciseOf(cfg()).plan?.split?.id === 'own',
    n = own.days.length,
    kind = notes(own, n);
  return (
    <>
      <NavBar title="Your own split" />
      <p className="m0 hsub">
        Drag exercises by their handle to reorder them, move them to another day, or out to take them out. The arrows
        and the ··· button do the same.
      </p>
      {/* What the last change did, for screen readers. */}
      <p className="sr" aria-live="polite">
        {d.said}
      </p>
      <ChoiceField
        label="Start from"
        value={own.base}
        items={SPLIT_KEYS.map((k) => ({ v: k, l: SPLITS[k].name }))}
        onChange={(k: SplitKey) => {
          const prev = ownDraft();
          startOwn(k, exerciseOf(cfg()).plan?.split ?? {});
          toast(`Started again from ${SPLITS[k].name}`, () => {
            restoreOwn(prev);
            return undefined;
          });
        }}
      />
      {own.days.map((day, di) => (
        <DayCard key={day.key} d={day} di={di} drag={drag} handle={handle} />
      ))}
      <button
        type="button"
        className="btn tonal"
        disabled={n >= 6}
        onClick={() => editOwn((x) => addDayNamed(x), 'Day added at the end')}
      >
        Add a day
      </button>
      <DayPicker label={`Days you train (pick ${n})`} value={d.weekdays} onChange={(v) => setOwnDays(v)} />
      {kind.length ? (
        <div className="callout">
          {kind.map((k) => (
            <p key={k} className="m0">
              {k}
            </p>
          ))}
        </div>
      ) : null}
      {d.problem || blocking ? (
        <p className="err" role="alert">
          {d.problem ?? blocking}
        </p>
      ) : null}
      <div className="btns">
        <button type="button" className="btn" onClick={() => A.applyOwnSplit()}>
          {inUse ? 'Save your split' : 'Use this split'}
        </button>
        {d.dirty ? (
          <button type="button" className="btn tonal" onClick={dropOwn}>
            Discard changes
          </button>
        ) : null}
      </div>
      <small className="foot">Changes apply from today. Days gone by keep the workouts you logged.</small>
      <Library own={own} handle={handle} />
      {drag ? (
        <>
          <div className="dragghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
            {drag.label}
          </div>
          {fromDay(drag.src) ? (
            <div className={`dropout${drag.over === 'out' ? ' on' : ''}`} data-drop-out aria-hidden="true">
              Drop here to take it out
            </div>
          ) : null}
        </>
      ) : null}
    </>
  );
}

/** A new day at the end, named "Day 4" after the days there are. */
const addDayNamed = (own: OwnSplit) => addDay(own, `Day ${own.days.length + 1}`);
