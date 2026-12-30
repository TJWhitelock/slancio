// A number with minus and plus (44px each). Moved out of set-up's QuickSteps (H6, 30 Dec) so the work editor can use it.
import { type ReactNode, useId } from 'react';
import { Minus, Plus } from './icons.tsx';

/** A number with minus and plus (44px each), for an amount the person sets or changes. With no value yet (null) it
 *  shows "Not set": plus starts it at the lowest, and minus waits until there is a number (H6: nothing assumed). */
export function Stepper(p: {
  label: string;
  value: number | null;
  step: number;
  min: number;
  max: number;
  show?: (n: number) => string;
  onChange: (n: number) => void;
}): ReactNode {
  const show = p.show ?? ((n: number) => n.toLocaleString('en-GB')),
    // An id without spaces: aria-labelledby reads a space as a list of ids.
    lab = useId(),
    v = p.value;
  return (
    <div className="f stepper">
      <span className="flab" id={lab}>
        {p.label}
      </span>
      <div className="stepbtns" role="group" aria-labelledby={lab}>
        <button
          type="button"
          className="iconbtn"
          aria-label={`Fewer, ${p.label.toLowerCase()}`}
          disabled={v === null || v - p.step < p.min}
          onClick={() => v !== null && p.onChange(Math.max(p.min, v - p.step))}
        >
          <Minus />
        </button>
        <output className={`num${v === null ? ' unset' : ''}`} aria-live="polite">
          {v === null ? 'Not set' : show(v)}
        </output>
        <button
          type="button"
          className="iconbtn"
          aria-label={`More, ${p.label.toLowerCase()}`}
          disabled={v !== null && v + p.step > p.max}
          onClick={() => p.onChange(v === null ? p.min : Math.min(p.max, v + p.step))}
        >
          <Plus />
        </button>
      </div>
    </div>
  );
}
