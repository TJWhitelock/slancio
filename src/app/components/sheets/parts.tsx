// Pieces shared by several sheets.
import type { ReactNode } from 'react';
import { num } from '../../../shared/model/dates.ts';
import { KINDS } from '../../../shared/model/defaults.ts';
import type { Kind } from '../../../shared/model/types.ts';
import { closeSheet } from '../../lib/ui.ts';
import { Input } from '../ui.tsx';

export const Cancel = ({ l = 'Cancel' }: { l?: string }): ReactNode => (
  <button type="button" className="btn ghost" onClick={closeSheet}>
    {l}
  </button>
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
  <label className="f">
    Type
    <select value={value} onChange={(e) => onChange(e.target.value as Kind)}>
      {kinds.map((k) => (
        <option key={k} value={k}>
          {KINDS[k]}
        </option>
      ))}
    </select>
  </label>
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
export function MacroFields({ v, set }: { v: MacroText; set: (v: MacroText) => void }): ReactNode {
  const f = (k: keyof MacroText, l: string) => (
    <Input type="number" key={k} label={l} value={v[k]} onChange={(x) => set({ ...v, [k]: x })} mode="numeric" />
  );
  return (
    <div className="grid2">
      {f('kcal', 'Calories')}
      {f('p', 'Protein (g)')}
      {f('c', 'Carbs (g)')}
      {f('f', 'Fat (g)')}
      {f('fi', 'Fibre (g)')}
    </div>
  );
}
