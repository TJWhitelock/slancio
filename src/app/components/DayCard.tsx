// A day as a small card (Welcome's example, 17 Dec; the last look's "Your Monday", onboarding redesign, 20 Dec; Fable's
// review S9): the day's name, an optional tag, and a row per item with its time, a ring and its words.
import { type ReactNode, useId } from 'react';

export interface DayCardRow {
  at: string;
  label: string;
  /** The area's colour class (s-eat, s-train, s-study). */
  cls: string;
  done?: boolean;
}

export function DayCard(p: {
  title: string;
  /** A tag at the end of the title ("Example"). */
  tag?: string;
  rows: readonly DayCardRow[];
  /** Read out in one line instead of the rows (a made-up example is a picture, not a list). */
  label?: string;
  className?: string;
}): ReactNode {
  const id = useId(),
    pic = !!p.label;
  return (
    <div
      className={`exday${p.className ? ` ${p.className}` : ''}`}
      {...(pic ? { role: 'img', 'aria-label': p.label } : { role: 'group', 'aria-labelledby': id })}
    >
      <div className="exhead" aria-hidden={pic || undefined}>
        {pic ? <b>{p.title}</b> : <h2 id={id}>{p.title}</h2>}
        {p.tag ? <span className="extag">{p.tag}</span> : null}
      </div>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul role="list" aria-hidden={pic || undefined}>
        {p.rows.map((r, i) => (
          <li key={`${r.at}${r.label}${i}`} className={r.cls}>
            <span className="tm">{r.at}</span>
            <i className={r.done ? 'on' : undefined} aria-hidden="true" />
            {r.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
