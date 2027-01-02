// Weigh-ins on a chosen day (owner, 16 Dec, the recommended option): how often first, every day, once a week or never,
// with nothing picked until the person picks; once a week then asks for one day, Saturday offered first. A plan from
// before with other days (Mon, Wed, Fri) shows them as "Your days" until another choice is made. Used in set-up and on
// the Weigh-ins page.
import type { ReactNode } from 'react';
import { RadioGrid } from './ui.tsx';
import { daysFor, WEIGH_FIRST_DAY, type WeighFreq, weighText } from '../lib/weighins.ts';
import { DayChip } from './DayChips.tsx';

export function WeighInChoice({
  freq,
  days,
  onPick,
  title = 'How often',
  chips = false,
}: {
  /** Set-up (Fable's review S2): chips, as nothing is picked to start and an empty segmented row reads as off. */
  chips?: boolean;
  /** The words above the first question ("How often" on the Weigh-ins page). */
  title?: string;
  /** null: not answered yet (set-up). */
  freq: WeighFreq | null;
  days: readonly number[];
  onPick: (days: number[], freq: Exclude<WeighFreq, 'custom'>) => void;
}): ReactNode {
  const items: { v: WeighFreq; l: string }[] = [
    { v: 'daily', l: 'Every day' },
    { v: 'weekly', l: 'Once a week' },
    { v: 'never', l: 'Never' },
  ];
  if (freq === 'custom') items.push({ v: 'custom', l: weighText(days) });
  return (
    <>
      <div className="f">
        <span aria-hidden="true">{title}</span>
        <RadioGrid
          label="How often you weigh in"
          className={chips ? 'chips tap' : 'seg tap'}
          wrap={chips || freq === 'custom'}
          items={items}
          value={freq}
          onPick={(f) => {
            if (f !== 'custom') onPick(daysFor(f), f);
          }}
        />
      </div>
      {freq === 'weekly' ? (
        <div className="f">
          <span aria-hidden="true">Which day</span>
          {/* One weekday control (walkthrough F6 leftover): the round letters. */}
          <DayChip
            label="Weigh-in day"
            value={days[0] ?? WEIGH_FIRST_DAY}
            onPick={(d: number) => onPick([d], 'weekly')}
          />
        </div>
      ) : null}
      {freq === 'daily' || freq === 'weekly' ? (
        <small>
          First thing in the morning, before eating.{' '}
          {freq === 'weekly'
            ? 'With weigh-ins about once a week, the trend uses your last 4.'
            : 'The trend is the 7-day average.'}
        </small>
      ) : null}
    </>
  );
}
