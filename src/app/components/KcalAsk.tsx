// Calorie floors in set-up (17 Dec): under the box where calories are typed. Under the floor it says so (Next then
// refuses); under the lowest suggested it asks, with "Use 1,300", which confirms that number only.
import type { ReactNode } from 'react';
import { cfg } from '../lib/docs.ts';
import { kcalCheck, kcalCheckText, kcalStopText, kcalUseText } from '../lib/kcalfloor.ts';

export function KcalAsk(p: {
  kcal: number;
  ok: number | undefined;
  onOk: (n: number) => void;
  id: string;
  /** The target the plan has now: left as it is, it isn't asked about again. */
  kept?: number;
}): ReactNode {
  const sex = cfg().settings.sex,
    c = kcalCheck(p.kcal, sex);
  if (c === 'stop')
    return (
      <p className="err" id={p.id} role="status">
        {kcalStopText(sex)}
      </p>
    );
  if (c !== 'check' || p.ok === p.kcal || p.kcal === p.kept) return null;
  return (
    <div className="kcalask">
      <p id={p.id} role="status">
        {kcalCheckText(p.kcal, sex)}
      </p>
      <div className="acts">
        <button type="button" className="btn tonal" onClick={() => p.onOk(p.kcal)}>
          {kcalUseText(p.kcal)}
        </button>
      </div>
    </div>
  );
}
