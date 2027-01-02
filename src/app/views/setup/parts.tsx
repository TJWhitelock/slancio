import { type ReactNode, useId, useRef } from 'react';
import { DIET_NAME } from '../../../shared/model/diet.ts';
import type { Diet } from '../../../shared/model/prefs.ts';
import type { SetupArea } from '../../../shared/model/types.ts';
import { TimeField } from '../../components/pickers.tsx';
import { RadioGrid } from '../../components/ui.tsx';
import { BODY_LINE } from '../settings/track.tsx';

export const NAME: Record<SetupArea, string> = {
  exercise: 'Exercise',
  diet: 'Nutrition',
  study: 'Study',
  planner: 'Your day',
};
export const DIET_ORDER: readonly Diet[] = ['any', 'pescatarian', 'vegetarian', 'vegan'];
/** A diet's name in set-up: the same word as Settings (review #28: "No limits" for no restriction). */
export const dietLabel = (d: Diet): string => DIET_NAME[d];

/** Questions that belong together as one surface split by hairlines, as in Settings, with an optional overline
 *  (owner, 17 Dec: the recommended mockup, "setup-grouped-rows"). A picker is a row, its answer on the right; chips and
 *  segmented choices sit full width inside the group. */
export function Grp({
  title,
  area,
  children,
}: {
  title?: string;
  area?: 'gym' | 'move';
  children: ReactNode;
}): ReactNode {
  return (
    <div className="fsec">
      {/* Gym and Cardio carry the Exercise tab's colours (owner, 18 Dec): lifts and cardio told apart the same way. */}
      {title ? (
        <h2 className={`over${area ? ` secdot a-${area}` : ''}`}>
          {area ? <span className="sdot" aria-hidden="true" /> : null}
          {title}
        </h2>
      ) : null}
      <div className="group fgroup">{children}</div>
    </div>
  );
}

/** Body measurements in set-up (batch F, 28 Dec; mockup "body-mocks"): one choice, never ticked to start, beside the
 *  weigh-in question (or on Nutrition's last page when the calculator isn't asked), with its one line. */
export function BodyChoice({ on, onFlip }: { on: boolean; onFlip: () => void }): ReactNode {
  const id = useId();
  return (
    // No overline: the choice's own title says it (an overline's capitals split "measurements" at 200% text).
    <div className="fsec" data-q="body-meas">
      <div className="areapick bodyask">
        <button
          type="button"
          role="checkbox"
          aria-checked={on}
          aria-labelledby={`${id}t`}
          aria-describedby={`${id}d`}
          className={`s-plan${on ? ' on' : ''}`}
          onClick={onFlip}
        >
          <span className="lbl">
            <b id={`${id}t`}>Body measurements</b>
            <small id={`${id}d`}>{BODY_LINE}</small>
          </span>
          <span className="box" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** A one-of choice laid out as a full-width segmented row (44px or more to tap). */
export function Seg<T extends string | number>(p: {
  label: string;
  items: readonly { v: T; l: string }[];
  value: T | null;
  onPick: (v: T) => void;
  wrap?: boolean;
}): ReactNode {
  return (
    <div className="f" data-label={p.label}>
      <span className="flab" aria-hidden="true">
        {p.label}
      </span>
      {/* Many or long choices wrap as chips (as About you's Sex); a few short ones are a segmented row. */}
      <RadioGrid
        label={p.label}
        items={p.items}
        value={p.value}
        onPick={p.onPick}
        {...(p.wrap ? { wrap: true } : { className: 'seg tap' })}
      />
    </div>
  );
}

/** A Change row (Your first week; the split line on the slim Your week): what is planned, and Change, which opens what
 *  changes it. `value` is what Change says (Add, before there is anything). */
export function ChangeRow({
  what,
  line,
  open,
  value = 'Change',
  haspopup,
}: {
  what: string;
  line: string;
  open: () => void;
  value?: string;
  haspopup?: boolean;
}): ReactNode {
  return (
    <button
      type="button"
      className="row rowb chgrow"
      aria-label={`${value} ${what.toLowerCase()}${line ? `. ${line}` : ''}`}
      {...(haspopup ? { 'aria-haspopup': 'dialog' as const } : {})}
      onClick={open}
    >
      <span className="lbl">
        <span className="what">{what}</span>
        {line ? <small>{line}</small> : null}
      </span>
      <span className="accent">{value}</span>
    </button>
  );
}

/** "Different time at weekends" (point 3, 30 Dec; the gym's, then cardio's and study's, 31 Dec): a switch, off to start
 *  (`value` null); on, the "Weekend <noun>", empty until picked and optional ('' is any time at weekends, said under it
 *  while blank). `q` names it: `${q}-weekend` for the switch and `${q}-time-weekend` for the time. Turned off and on
 *  again while the page is open, the time typed comes back (walkthrough, 31 Dec); off when saved, it goes. */
export function WeekendTime({
  q,
  value,
  onChange,
  noun = 'start time',
}: {
  q: string;
  value: string | null;
  onChange: (v: string | null) => void;
  /** "start time" (the gym), "cardio start time", "study time": the main field reads "Weekday <noun>" while it's on. */
  noun?: string;
}): ReactNode {
  const on = value != null,
    hint = useId(),
    kept = useRef('');
  return (
    <>
      <div className="list group" data-q={`${q}-weekend`}>
        <button
          type="button"
          className="row rowb wkndrow"
          role="switch"
          aria-checked={on}
          onClick={() => {
            if (on) kept.current = value;
            onChange(on ? null : kept.current);
          }}
        >
          <span className="lbl">
            <span className="what">Different time at weekends</span>
          </span>
          <span className={`switch${on ? ' on' : ''}`} aria-hidden="true" />
        </button>
      </div>
      {on ? (
        <div className="f" data-q={`${q}-time-weekend`}>
          <TimeField
            label={`Weekend ${noun} (optional)`}
            value={value}
            optional
            onChange={onChange}
            recall
            {...(value ? {} : { describedBy: hint })}
          />
          {value ? null : (
            <small className="fhint" id={hint}>
              Leave blank for any time at weekends.
            </small>
          )}
        </div>
      ) : null}
    </>
  );
}
