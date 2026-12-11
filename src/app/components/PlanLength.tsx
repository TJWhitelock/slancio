// How long training runs: ongoing (no end date, the default since Phase K), a few common lengths, or until the exam when
// there is one. Rows with a check in Settings → Goals and the trainer's sheet (review: no single-choice chips); a field
// that opens them in a sheet on set-up's page. A length is a dated block of whole weeks from the Monday of `start`.
import type { ReactNode } from 'react';
import { fmtD, today, wkStart } from '../../shared/model/dates.ts';
import { planEndFrom, weeksUntil } from '../lib/setup.ts';
import { ChoiceRows, RowBtn } from './ui.tsx';
import { ChoiceField } from './pickers.tsx';
import { words } from '../lib/words.ts';

export const LENGTHS = [8, 12, 16, 26, 52] as const;

interface Props {
  /** Weeks, or 0 for ongoing (with `ongoing`). */
  weeks: number;
  start: string;
  exam: string;
  onPick: (w: number) => void;
  /** Offer "Ongoing" (0) first. */
  ongoing?: boolean;
  label?: string;
  /** Under a heading that already names it (Settings → Goals): the rows and the line under them only. */
  bare?: boolean;
  /** The end of a dated goal already running: offered first as "Keep: ends …" (-1), so choosing something else
   *  never drops it silently (r1a #7). */
  keep?: string;
}
/** The lengths on offer, and how many weeks away the exam is (null without one). */
function lengths({ weeks, start, exam, ongoing, keep }: Props): {
  items: { v: number; l: string }[];
  ex: number | null;
} {
  const from = wkStart(start || today()),
    ex = exam ? weeksUntil(from, exam) : null;
  const items = [
    ...(keep ? [{ v: -1, l: `Keep: ends ${fmtD(keep)}` }] : []),
    ...(ongoing ? [{ v: 0, l: 'Ongoing' }] : []),
    ...(ex ? [{ v: ex, l: `Until the exam (${ex} weeks)` }] : []),
    ...LENGTHS.filter((w) => w !== ex).map((w) => ({ v: w, l: `${w} weeks` })),
  ];
  // A length set some other way (an older plan, say) still shows as chosen.
  if (!items.some((x) => x.v === weeks)) items.push({ v: weeks, l: `${weeks} weeks` });
  return { items, ex };
}
/** The line under the choices: when it ends, or that it doesn't. */
const endLine = (start: string, weeks: number, keep = ''): string =>
  weeks < 0
    ? `Ends ${fmtD(keep)}, as now.`
    : weeks
      ? `Ends ${fmtD(planEndFrom(start, weeks))}.`
      : 'No end date: no week count and no phases.';

/** On set-up's page: a field showing the length, opening the choices in a sheet. */
export function PlanLengthField(p: Props): ReactNode {
  const { items } = lengths(p);
  return (
    <>
      <ChoiceField
        label={p.label ?? 'Plan length'}
        value={String(p.weeks)}
        items={items.map((x) => ({ v: String(x.v), l: x.l }))}
        onChange={(v) => p.onPick(Number(v))}
      />
      <small className="num">{endLine(p.start, p.weeks, p.keep)}</small>
    </>
  );
}

export function PlanLength(p: Props): ReactNode {
  const { weeks, start } = p,
    onPick = p.onPick,
    label = p.label ?? 'Plan length',
    { items, ex } = lengths(p);
  const rows = (
    <ChoiceRows label={label} className="group">
      {items.map((x) => (
        <RowBtn key={x.v} title={x.l} checked={x.v === weeks} onClick={() => onPick(x.v)} />
      ))}
    </ChoiceRows>
  );
  const line = (
    <small>
      {endLine(start, weeks, p.keep)}
      {ex && weeks > 0 && ex !== weeks ? ` Your exam is now ${words(ex)} ${ex === 1 ? 'week' : 'weeks'} away.` : ''}
    </small>
  );
  if (p.bare)
    return (
      <>
        {rows}
        {line}
      </>
    );
  return (
    <div className="f">
      <span aria-hidden="true">{label}</span>
      {rows}
      {line}
    </div>
  );
}
