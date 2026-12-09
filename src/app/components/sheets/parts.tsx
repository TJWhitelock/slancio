// Pieces shared by several sheets.
import type { ReactNode } from 'react';
import { num } from '../../../shared/model/dates.ts';
import { KINDS } from '../../../shared/model/defaults.ts';
import type { Kind } from '../../../shared/model/types.ts';
import { cfg } from '../../lib/docs.ts';
import { Input } from '../ui.tsx';
import { ChoiceField } from '../pickers.tsx';
import { SheetPage } from './frame.tsx';

/** What a confirm step says before the day's workout goes with sets logged in it. */
export const ClearsSets = (): ReactNode => <p className="m0">This clears the sets you logged.</p>;

/** What a sheet shows when the thing it was opened for has gone (deleted on another phone, say). */
export const Gone = (): ReactNode => (
  <SheetPage title="Nothing here" done>
    <small>This has been removed.</small>
  </SheetPage>
);

export const KindSelect = ({
  value,
  onChange,
  kinds,
}: {
  value: Kind;
  onChange: (k: Kind) => void;
  kinds: Kind[];
}): ReactNode => (
  <ChoiceField label="Type" value={value} items={kinds.map((k) => ({ v: k, l: KINDS[k] }))} onChange={onChange} />
);

/** The five macro boxes, as typed text. */
export type MacroText = { kcal: string; p: string; c: string; f: string; fi: string };
export const macroText = (o: Partial<Record<keyof MacroText, number | null | undefined>>): MacroText => ({
  kcal: o.kcal?.toString() ?? '',
  p: o.p?.toString() ?? '',
  c: o.c?.toString() ?? '',
  f: o.f?.toString() ?? '',
  fi: o.fi?.toString() ?? '',
});
export const macroNums = (o: MacroText) => ({
  kcal: num(o.kcal),
  p: num(o.p),
  c: num(o.c),
  f: num(o.f),
  fi: num(o.fi),
});
/** The macro boxes. Calories are left out when they're switched off; any number already there is kept as it is. */
export function MacroFields({ v, set }: { v: MacroText; set: (v: MacroText) => void }): ReactNode {
  const f = (k: keyof MacroText, l: string) => (
    <Input type="number" key={k} label={l} value={v[k]} onChange={(x) => set({ ...v, [k]: x })} mode="numeric" />
  );
  return (
    <div className="grid2">
      {cfg().settings.track.kcal ? f('kcal', 'Calories') : null}
      {f('p', 'Protein (g)')}
      {f('c', 'Carbs (g)')}
      {f('f', 'Fat (g)')}
      {f('fi', 'Fibre (g)')}
    </div>
  );
}
