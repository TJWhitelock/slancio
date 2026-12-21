import type { ReactNode } from 'react';
import { DIET_NAME } from '../../../shared/model/diet.ts';
import type { Diet } from '../../../shared/model/prefs.ts';
import type { SetupArea } from '../../../shared/model/types.ts';
import { RadioGrid } from '../../components/ui.tsx';

export const NAME: Record<SetupArea, string> = {
  exercise: 'Exercise',
  diet: 'Nutrition',
  study: 'Study',
  planner: 'Your week',
};
export const DIET_ORDER: readonly Diet[] = ['any', 'pescatarian', 'vegetarian', 'vegan'];
export const dietLabel = (d: Diet): string => (d === 'any' ? 'Everything' : DIET_NAME[d]);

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

/** A list of numbers as a picker's choices ("3"). */
export const nums = (xs: readonly number[], l: (n: number) => string = String): { v: string; l: string }[] =>
  xs.map((n) => ({ v: String(n), l: l(n) }));
