// Yoga batch C (owner, 19 Dec: recommended answers Q9, Q10 and Q12, and the mockups). Stretch at the end of sessions:
// the optional last step in workout mode and on a cardio session (once a size is chosen; none after a yoga or pilates
// class), a session's stretch read first (each stretch and its hold, "Anything to leave out?", the size when none was
// chosen) and then the routines' player, timed or at your own pace. Holds are 30 s at most with a session coming up
// (no held-stretch routine before a session). Finishing asks once, with a Stretch habit, "Tick Stretch for today too?"
// and remembers the answer; no Stretch habit is made for anyone. The stretch library: the four routines and the week's
// minutes per area, plainly, with no target. "What stretching does", opened only by choice. "For flexibility.
// Optional." and nothing more is said for it: no claims, never required, nothing marked when skipped.
import { type ReactNode, useState } from 'react';
import type { PoseKind } from '../../../shared/content/poses.ts';
import { positionFor } from '../../../shared/content/poses.ts';
import type { Step } from '../../../shared/content/routines.ts';
import {
  AFTER,
  type AfterId,
  CAP,
  afterFor,
  minsWords,
  type StretchSize,
  stretchSteps,
} from '../../../shared/content/stretch.ts';
import { today } from '../../../shared/model/dates.ts';
import * as A from '../../lib/actions.ts';
import { cfg } from '../../lib/docs.ts';
import { sessionSoon, stretchSize, stretchWeek } from '../../lib/stretch.ts';
import { openSheet, type Sheet } from '../../lib/ui.ts';
import { RowBtn } from '../ui.tsx';
import { SheetPage } from './frame.tsx';
import { Gone } from './parts.tsx';
import { CAP_LINE, LeaveOut, Player } from './routines.tsx';

/** "What stretching does" (item 21, Q12): the research's agreed lines, opened only by choice. */
export const STRETCH_HELP: Sheet = {
  k: 'about',
  title: 'What stretching does',
  lines: [
    'Stretching builds range.',
    'It makes little difference to soreness.',
    'It isn’t needed before training: a warm-up is easy movement and lighter sets.',
  ],
};

const leaveNow = (): PoseKind[] => [...(cfg().settings.leaveOut ?? [])];

/** A stretch's hold in words: "30 s each side", "2 × 30 s each side", "60 s". */
function holdWords(group: readonly Step[]): string {
  const first = group[0];
  if (!first) return '';
  const sets = first.side ? group.length / 2 : group.length,
    n = sets > 1 ? `${sets} × ` : '';
  return `${n}${first.secs} s${first.side ? ' each side' : ''}`;
}
/** The steps by stretch: each stretch's steps (its sides, and its second hold at 10 minutes) together. */
function byStretch(steps: readonly Step[]): Step[][] {
  const out: Step[][] = [];
  for (const s of steps) {
    const last = out.at(-1);
    if (last && last[0]?.pose === s.pose) last.push(s);
    else out.push([s]);
  }
  return out;
}

/** The last step in a session: "Stretch, 5 minutes", the session's routine (or the person's pick), optional. None
 *  until a size is chosen. */
export function StretchStep({ after }: { after: AfterId | null }): ReactNode {
  const size = stretchSize();
  if (!size) return null;
  const a = after ? afterFor(after) : null;
  return (
    <div className="list group">
      <RowBtn
        title={`Stretch, ${size} minutes`}
        meta={a ? `${a.name}. Optional.` : 'Pick a routine. Optional.'}
        chevron
        haspopup
        onClick={() => openSheet(a ? { k: 'stretch', id: a.id, size } : { k: 'stretches' })}
      />
    </div>
  );
}

/** A session's stretch: the list first, then the player; the end asks once about the Stretch habit. */
export function StretchSheet({ id, size: s0 }: { id: string; size?: StretchSize }): ReactNode {
  const a = afterFor(id),
    [size, setSize] = useState<StretchSize | null>(s0 ?? null),
    [leave, setLeave] = useState<PoseKind[]>(leaveNow),
    [mode, setMode] = useState<'list' | 'leave' | 'timed' | 'own' | 'end'>('list'),
    [end, setEnd] = useState<ReturnType<typeof A.stretchDone> | null>(null),
    // A session coming up: holds 30 s at most (item 18). Read when the sheet opens.
    [cap] = useState(sessionSoon);
  if (!a) return <Gone />;
  const { steps, notes } = stretchSteps(a, size ?? 5, leave, cap),
    // Said only when it changed a hold.
    capped = cap && stretchSteps(a, size ?? 5, leave).steps.some((x) => x.secs > CAP),
    back: Sheet = { k: 'stretch', id, ...(size ? { size } : {}) };
  if ((mode === 'timed' || mode === 'own') && size)
    return (
      <Player
        r={a}
        steps={steps}
        timed={mode === 'timed'}
        cap={cap}
        stop={() => setMode('list')}
        done={() => {
          setEnd(A.stretchDone());
          setMode('end');
        }}
      />
    );
  if (mode === 'end' && end)
    return (
      <SheetPage title={a.name} done size="full">
        <StretchEnd end={end} />
      </SheetPage>
    );
  if (mode === 'leave') return <LeaveOut leave={leave} set={setLeave} back={() => setMode('list')} />;
  return (
    <SheetPage title={a.name} done size="full">
      {s0 ? <p className="m0 muted">{`Stretch, ${s0} minutes. Optional.`}</p> : null}
      {s0 ? null : (
        // From the library: the size, none chosen; a second tap clears it.
        <div className="chips" role="group" aria-label="How long">
          {([5, 10] as const).map((v) => (
            <button
              key={v}
              type="button"
              className={`chip${size === v ? ' on' : ''}`}
              aria-pressed={size === v}
              onClick={() => setSize(size === v ? null : v)}
            >
              {`${v} min`}
            </button>
          ))}
        </div>
      )}
      {notes.length ? <p className="m0">{notes.join(' ')}</p> : null}
      {capped ? <p className="m0">{CAP_LINE}</p> : null}
      <ol className="list group rtlist">
        {byStretch(steps).map((g, i) => {
          const p = g[0] ? positionFor(g[0].pose) : null;
          if (!p || !g[0]) return null;
          return (
            <li key={`${g[0].pose}-${i}`}>
              <RowBtn
                title={`${i + 1}. ${p.name}`}
                meta={size ? holdWords(g) : `${g[0].secs} s${g[0].side ? ' each side' : ''}`}
                chevron
                onClick={() => openSheet({ k: 'pose', id: g[0]?.pose ?? '', back })}
              />
            </li>
          );
        })}
      </ol>
      <div className="list group">
        <RowBtn
          title="Anything to leave out?"
          value={leave.length ? String(leave.length) : 'None'}
          chevron
          onClick={() => setMode('leave')}
        />
      </div>
      <div className="btns fill">
        <button type="button" className="btn" disabled={!size || !steps.length} onClick={() => setMode('timed')}>
          Start
        </button>
        <button type="button" className="btn tonal" disabled={!size || !steps.length} onClick={() => setMode('own')}>
          At my own pace
        </button>
      </div>
      <div className="list group">
        <RowBtn title="Choose another" chevron onClick={() => openSheet({ k: 'stretches' })} />
      </div>
    </SheetPage>
  );
}

/** The end of a session's stretch: "Done.", and with a Stretch habit its tick as remembered, or the question, asked
 *  until answered "Yes, always" or "No, keep them separate" (item 19, Q10). */
export function StretchEnd({ end }: { end: ReturnType<typeof A.stretchDone> }): ReactNode {
  const [said, setSaid] = useState<'always' | 'once' | 'never' | null>(null),
    [ticked, setTicked] = useState(end.ticked);
  const ask = end.ask && !said;
  return (
    <>
      <p className="m0" aria-live="polite">
        <b>Done.</b>
        {ticked && end.label ? ` ${end.label} is ticked for today.` : ''}
      </p>
      {ask && end.label ? (
        <div className="tickask" role="group" aria-labelledby="ta-q">
          <p className="m0" id="ta-q">
            <b>{`Tick ${end.label} for today too?`}</b>
          </p>
          <div className="btns col">
            {(
              [
                ['always', 'Yes, always', 'btn'],
                ['once', 'Not this time', 'btn tonal'],
                ['never', 'No, keep them separate', 'btn tonal'],
              ] as const
            ).map(([v, l, c]) => (
              <button
                key={v}
                type="button"
                className={`${c} wide`}
                onClick={() => {
                  setTicked(A.answerStretchTick(v));
                  setSaid(v);
                }}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

/** The stretch library (item 22): the four routines and, with a size chosen, the week's minutes per area, worked out
 *  from the week's sessions: a plain figure, with no target and no comment. */
export function StretchesSheet(): ReactNode {
  const size = stretchSize(),
    week = stretchWeek(today());
  return (
    <SheetPage title="Stretches" done size="full">
      <h2 className="sect">Routines</h2>
      <div className="list group">
        {AFTER.map((a) => (
          <RowBtn
            key={a.id}
            title={a.name}
            meta={`${a.steps.length} stretches`}
            chevron
            onClick={() => openSheet({ k: 'stretch', id: a.id, ...(size ? { size } : {}) })}
          />
        ))}
      </div>
      {week.length ? (
        <>
          <h2 className="sect">Minutes a week by area</h2>
          {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
          <ul className="rows group" role="list">
            {week.map((x) => (
              <li key={x.area} className="row">
                <span className="lbl">
                  <span className="what">{x.area}</span>
                </span>
                <span className="val num">{minsWords(x.secs)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <div className="list group">
        <RowBtn title="What stretching does" chevron haspopup onClick={() => openSheet(STRETCH_HELP)} />
      </div>
    </SheetPage>
  );
}
