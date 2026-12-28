// A habit's row (owner, 28 Dec: the corrected habits set-up): its name, what is set ("4,500 a day · Every day · After
// lunch", or "Tap to set up"), and Edit or Set up. One tap opens the habit sheet. The same rows in set-up's "Your
// habits" and in Settings › Habits. No source lines, no streaks.
import { type ReactNode, useId } from 'react';
import type { Habit } from '../../shared/model/types.ts';
import { notSetUp, rowText } from '../lib/habitstarts.ts';
import { openSheet } from '../lib/ui.ts';
import { TickBox } from './ui.tsx';

export function HabitRows(p: {
  habits: readonly Habit[];
  /** Goals left out while numbers are hidden (Settings). */
  hide?: boolean;
  /** Under a row's line (Settings: how it has gone lately). */
  more?: (h: Habit) => ReactNode;
}): ReactNode {
  return (
    // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
    <ul className="rows group hrows" role="list">
      {p.habits.map((h) => {
        const fresh = notSetUp(h),
          act = fresh ? 'Set up' : 'Edit';
        return (
          <li key={h.k} className="row">
            <button
              type="button"
              className="rowbtn"
              aria-haspopup="dialog"
              data-opener={`habit-${h.k}`}
              onClick={() => openSheet({ k: 'habit', id: h.k })}
            >
              <span className="lbl">
                <span className="what">
                  <span className="sr">{act} </span>
                  {h.label}
                </span>
                <small>{rowText(h, p.hide)}</small>
                {p.more?.(h)}
              </span>
              <span className="hact" aria-hidden="true">
                {act}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** "Which habits?" as one list (Tom's review, 28 Dec, the approved mockup): each ready-made start with the one line of
 *  what it asks for, as rows pressed or not, with a ring that ticks. The name is the button's name; its line is read
 *  after it. The same rows in set-up (pick any) and on Settings' "Add a habit" (pick one). */
export function PickRows(p: {
  label: string;
  rows: readonly { k: string; l: string; note: string; on: boolean }[];
  onTap: (k: string) => void;
}): ReactNode {
  const id = useId();
  return (
    <div className="list group hbopts" role="group" aria-label={p.label}>
      {p.rows.map((r, i) => (
        <button
          key={r.k}
          type="button"
          className="row rowb"
          aria-pressed={r.on}
          aria-labelledby={`${id}${i}`}
          aria-describedby={`${id}${i}d`}
          onClick={() => p.onTap(r.k)}
        >
          <span className="lbl">
            <span className="what" id={`${id}${i}`}>
              {r.l}
            </span>
            <small id={`${id}${i}d`}>{r.note}</small>
          </span>
          <TickBox on={r.on} />
        </button>
      ))}
    </div>
  );
}
