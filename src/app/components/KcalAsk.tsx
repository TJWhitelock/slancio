// Calorie floors in set-up (17 Dec): under the box where calories are typed. Under the floor it says so (Next then
// refuses); under the lowest suggested it asks, with "Use 1,300", which confirms that number only. The words sit in a
// live region that is always there, and only once three digits are typed, so typing "2000" doesn't announce "2".
import type { ReactNode } from 'react';
import { cfg } from '../lib/docs.ts';
import { kcalCheck, kcalCheckText, kcalStopText, kcalUseText } from '../lib/kcalfloor.ts';
import { kcalRuleNow } from '../lib/health.ts';

export function KcalAsk(p: {
  kcal: number;
  ok: number | undefined;
  onOk: (n: number) => void;
  id: string;
  /** The target the plan has now: left as it is, it isn't asked about or refused again. */
  kept?: number;
}): ReactNode {
  const sex = cfg().settings.sex,
    // Health answers (20 Dec): what they add to the floors, and the hold with no "use anyway".
    r = kcalRuleNow(),
    c = p.kcal === p.kept || p.kcal < 100 ? 'ok' : kcalCheck(p.kcal, sex, r),
    ask = c === 'check' && p.ok !== p.kcal;
  return (
    <div className="kcalask">
      <p id={p.id} role="status" className={c === 'stop' ? 'err' : ask ? undefined : 'sr'}>
        {c === 'stop' ? kcalStopText(sex, r) : ask ? kcalCheckText(p.kcal, sex, r) : ''}
      </p>
      {ask ? (
        <div className="acts">
          <button type="button" className="btn tonal" onClick={() => p.onOk(p.kcal)}>
            {kcalUseText(p.kcal)}
          </button>
        </div>
      ) : null}
    </div>
  );
}
