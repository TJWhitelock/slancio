// A stepped scale (cardio experience, Tom's decision 1 Jan; review §4.2): looks like a slider, works as a group of
// radio buttons. Nothing picked to start with (an empty track, no thumb, and a line saying what to do); each stop is a
// 44×48px target named in full for screen readers, and the arrow keys move between them as radios do. The box under
// it says the step's name and line, and is read out when it changes. "See all levels" shows the same steps as a list,
// and the list shows in place of the track when the text is large (a container query in styles.css).
import { type ReactNode, useId, useState } from 'react';
import { Check } from './ui.tsx';

export interface Step<T extends string> {
  v: T;
  name: string;
  line: string;
}
export function StepScale<T extends string>(p: {
  /** The question ("Running experience"). */
  label: string;
  /** The box's heading ("Your running so far, at your best"). */
  head: string;
  steps: readonly Step<T>[];
  value: T | null;
  onPick: (v: T) => void;
  /** data-q, for the page's gaps. */
  q?: string;
}): ReactNode {
  const id = useId(),
    [all, setAll] = useState(false),
    at = p.steps.findIndex((s) => s.v === p.value),
    cur = at >= 0 ? p.steps[at] : undefined,
    n = p.steps.length;
  return (
    <div className={`f stepscale${all ? ' all' : ''}`} {...(p.q ? { 'data-q': p.q } : {})}>
      <div className="sshead">
        <span className="flab" id={`${id}l`}>
          {p.label}
        </span>
        {cur ? (
          <small className="ssval" aria-hidden="true">
            {cur.name}
          </small>
        ) : null}
      </div>
      <div
        className={`sstrack${cur ? '' : ' unset'}`}
        role="radiogroup"
        aria-labelledby={`${id}l`}
        aria-describedby={`${id}b`}
        style={{ '--n': n, '--at': Math.max(0, at) } as React.CSSProperties}
      >
        {p.steps.map((s, i) => (
          <label key={s.v} className={`ssstop${i === at ? ' on' : i < at ? ' done' : ''}`}>
            <input
              type="radio"
              name={`${id}r`}
              value={s.v}
              checked={i === at}
              aria-label={`${s.name}: ${s.line}`}
              onChange={() => p.onPick(s.v)}
            />
            <span className="ssdot" aria-hidden="true" />
          </label>
        ))}
      </div>
      <div className="ssends" aria-hidden="true">
        <span>{p.steps[0]?.name}</span>
        <span>{p.steps[n - 1]?.name}</span>
      </div>
      {/* The same steps as a list: "See all levels", and the large-text fallback (styles.css). */}
      <div className="sslist list group" role="radiogroup" aria-labelledby={`${id}l`}>
        {p.steps.map((s, i) => (
          <label key={s.v} className="row rowb ssrow">
            <input
              type="radio"
              className="ssrowin"
              name={`${id}x`}
              value={s.v}
              checked={i === at}
              aria-label={`${s.name}: ${s.line}`}
              onChange={() => p.onPick(s.v)}
            />
            <span className="lbl">
              <span className="what">{s.name}</span>
              <small>{s.line}</small>
            </span>
            {i === at ? (
              <span className="mark">
                <Check />
              </span>
            ) : null}
          </label>
        ))}
      </div>
      <div className={`ssbox${cur ? '' : ' empty'}`} id={`${id}b`} aria-live="polite">
        {cur ? (
          <>
            <p className="over m0">{p.head}</p>
            <p className="ssname m0">{cur.name}</p>
            <p className="m0">{cur.line}</p>
          </>
        ) : (
          <p className="m0">Tap the step that fits you.</p>
        )}
      </div>
      <button type="button" className="btn text sm ssall" aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? 'Show the scale' : `See all ${n} levels`}
      </button>
    </div>
  );
}
