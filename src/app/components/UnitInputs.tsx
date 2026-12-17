// Boxes for a body weight in the person's units (Settings → Units, 16 Dec): kg, stone and pounds, or pounds. The value
// is always kg; what is typed stays as typed until the weight changes from outside (the ± buttons).
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { num } from '../../shared/model/dates.ts';
import { kgFrom, toStLb, unitsNow } from '../lib/units.ts';
import { Input } from './ui.tsx';

const KG_LB = 2.20462262;
const boxesFor = (kg: number | null, u: 'kg' | 'st' | 'lb'): [string, string] => {
  if (kg == null) return ['', ''];
  if (u === 'kg') return [kg.toFixed(1), ''];
  if (u === 'lb') return [(Math.round(kg * KG_LB * 10) / 10).toFixed(1), ''];
  const x = toStLb(kg, 1);
  return [String(x.st), String(x.lb)];
};

export function WeightInput({
  kg,
  onChange,
  label,
}: {
  kg: number | null;
  onChange: (kg: number | null) => void;
  label: string;
}): ReactNode {
  const u = unitsNow().w,
    [box, setBox] = useState<[string, string]>(() => boxesFor(kg, u)),
    mine = useRef<number | null>(kg);
  // A change from outside (the ± buttons): the boxes follow it.
  useEffect(() => {
    if (kg !== mine.current) {
      mine.current = kg;
      setBox(boxesFor(kg, u));
    }
  }, [kg, u]);
  const put = (a: string, b: string): void => {
    setBox([a, b]);
    const v = kgFrom(u, num(a), num(b));
    mine.current = v;
    onChange(v);
  };
  if (u === 'st')
    return (
      <div className="grid2">
        <Input label={`${label}, stone`} type="number" mode="numeric" value={box[0]} onChange={(a) => put(a, box[1])} />
        <Input label={`${label}, pounds`} type="number" step="0.1" value={box[1]} onChange={(b) => put(box[0], b)} />
      </div>
    );
  return (
    <Input
      label={`${label} in ${u}`}
      type="number"
      step="0.1"
      mode="decimal"
      value={box[0]}
      onChange={(a) => put(a, '')}
    />
  );
}
