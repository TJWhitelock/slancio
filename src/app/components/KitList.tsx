// "What do you have at home?" (home-kit plan, 20 Dec, section 3; owner's answer 1; mockups 1, 3, 6 and 10): the eight
// rows, nothing picked, pick all that apply. Nothing clears the others and any other clears Nothing. The rows are
// buttons that are pressed or not, read out as one group named by the question. With Dumbbells ticked, the optional
// "Heaviest dumbbell (each), kg" (answer 5). Used by set-up's page, Settings and "Home workout today".
import { type ReactNode, useId } from 'react';
import { HOME_KITS, type HomeKit, KIT_WORDS } from '../../shared/model/library.ts';
import { flipKit } from '../lib/kit.ts';
import { Check } from './ui.tsx';

export function KitList(p: {
  kit: readonly HomeKit[] | null;
  onChange: (kit: HomeKit[] | null) => void;
  /** The id of the question's heading. */
  labelledBy: string;
  /** The heaviest dumbbell, with Dumbbells ticked; left out: not asked here. */
  db?: { value: string; onChange: (v: string) => void };
}): ReactNode {
  const id = useId(),
    rows: { v: HomeKit | 'none'; l: string; on: boolean }[] = [
      { v: 'none', l: 'Nothing', on: !!p.kit && !p.kit.length },
      ...HOME_KITS.map((k) => ({ v: k, l: KIT_WORDS[k].l, on: !!p.kit?.includes(k) })),
    ];
  return (
    <>
      <div className="list group optlist" role="group" aria-labelledby={p.labelledBy} data-q="kit">
        {rows.map((r) => (
          <button
            key={r.v}
            type="button"
            className="row rowb"
            aria-pressed={r.on}
            onClick={() => p.onChange(flipKit(p.kit, r.v))}
          >
            <span className="lbl">
              <span className="what">{r.l}</span>
            </span>
            {r.on ? (
              <span className="mark">
                <Check />
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {p.db && p.kit?.includes('dumbbells') ? (
        <label className="f" htmlFor={`${id}db`}>
          Heaviest dumbbell (each), kg
          <input
            id={`${id}db`}
            type="number"
            inputMode="decimal"
            step="0.5"
            min="1"
            max="100"
            placeholder="Optional"
            value={p.db.value}
            onChange={(e) => p.db?.onChange(e.target.value)}
          />
        </label>
      ) : null}
    </>
  );
}
