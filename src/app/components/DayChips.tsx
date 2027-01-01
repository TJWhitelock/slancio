// One day control (Fable's review M3, the approved mockup 8, 20 Dec): the letters M T W T F S S, each read out as its
// full name, 44px to tap, wrapping onto a second line when they don't fit (320px with large text). One day is a radio
// group (the arrow keys move the choice); several days are buttons that are pressed or not. A word under a chip (the
// gym workout on that day) sits on its own line under it, never inside it.
import type { ReactNode } from 'react';
import { dayFull } from '../../shared/model/dates.ts';
import { RadioGrid } from './ui.tsx';

/** Monday first, as the week is shown everywhere in Slancio. */
export const WEEK_DAYS = [1, 2, 3, 4, 5, 6, 0] as const;
/** A day's letter, Sunday = 0. */
export const DAY_LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
const letter = (d: number): string => DAY_LETTER[((d % 7) + 7) % 7] ?? '';

type Common = {
  /** The group's name, read out with it. */
  label: string;
  /** An error or hint read with the group. */
  describedBy?: string;
};

/** One day, or a choice after the days ("Any day"). */
export function DayChip<T extends number | string>(
  p: Common & {
    /** Days that can't be picked (a day that already has a session). */
    off?: ReadonlySet<number>;
    value: number | T | null;
    onPick: (v: number | T) => void;
    /** A choice after the seven days ("Any day"). */
    extra?: { v: T; l: string };
  },
): ReactNode {
  return (
    <RadioGrid<number | T>
      label={p.label}
      wrap
      className="chips daychips"
      items={[
        ...WEEK_DAYS.map((d) => ({ v: d as number | T, l: letter(d), aria: dayFull(d), off: !!p.off?.has(d) })),
        ...(p.extra ? [{ v: p.extra.v, l: p.extra.l }] : []),
      ]}
      value={p.value}
      onPick={p.onPick}
      {...(p.describedBy ? { describedBy: p.describedBy } : {})}
    />
  );
}

/** Several days, each pressed or not. */
export function DayChips(
  p: Common & {
    /** The days on. */
    value: readonly number[];
    /** A day tapped (on or off): the caller decides what changes. */
    onTap: (day: number, on: boolean) => void;
    /** The group is named by this element instead of `label`. */
    labelledBy?: string;
    /** A short word under a chip that is on (the workout on that day), read out after the day's name. */
    word?: (day: number) => string | undefined;
    /** A choice after the seven days ("Every day"). */
    extra?: { l: string; on: boolean; onTap: () => void };
    /** Choices after the seven days ("Every day", "My days off", set-up audit F10 and C19). */
    extras?: readonly { l: string; on: boolean; onTap: () => void }[];
  },
): ReactNode {
  const more = [...(p.extra ? [p.extra] : []), ...(p.extras ?? [])];
  const words = !!p.word;
  return (
    <div
      className={`chips daychips${words ? ' words' : ''}`}
      role="group"
      {...(p.labelledBy ? { 'aria-labelledby': p.labelledBy } : { 'aria-label': p.label })}
      {...(p.describedBy ? { 'aria-describedby': p.describedBy } : {})}
    >
      {WEEK_DAYS.map((d) => {
        const on = p.value.includes(d),
          w = on ? p.word?.(d) : undefined,
          b = (
            <button
              key={d}
              type="button"
              className={`chip${on ? ' on' : ''}`}
              aria-pressed={on}
              aria-label={w ? `${dayFull(d)}, ${w}` : dayFull(d)}
              onClick={() => p.onTap(d, on)}
            >
              <span aria-hidden="true">{letter(d)}</span>
            </button>
          );
        return words ? (
          <span key={d} className="cell">
            {b}
            <small aria-hidden="true">{w ?? ''}</small>
          </span>
        ) : (
          b
        );
      })}
      {more.map((x) => (
        <button
          key={x.l}
          type="button"
          className={`chip wide${x.on ? ' on' : ''}`}
          aria-pressed={x.on}
          onClick={x.onTap}
        >
          {x.l}
        </button>
      ))}
    </div>
  );
}
