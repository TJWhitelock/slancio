import type { ReactNode } from 'react';
import { SLOTN, SLOTS } from '../../shared/model/defaults.ts';
import { foodTotals, mealFor } from '../lib/plan.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { openSheet, ui } from '../lib/ui.ts';
import * as A from '../lib/actions.ts';
import { Acc, Check, Meter } from '../components/ui.tsx';
import { DayStrip } from '../components/TopBar.tsx';

const macLine = (q: { c?: number; f?: number; fi?: number }): string =>
  (['c', 'f', 'fi'] as const)
    .filter((k) => q[k] != null)
    .map((k) => `${q[k]} g ${({ c: 'carbs', f: 'fat', fi: 'fibre' } as const)[k]}`)
    .join(' · ');

export function Food(): ReactNode {
  const d = ui.date,
    rec = readDay(d),
    s = cfg().settings,
    ft = foodTotals(d),
    tips = cfg().copy.foodTips;
  return (
    <>
      <DayStrip />
      <section className="card" aria-label="Today's totals">
        <div className="meters">
          <Meter label="Protein" v={ft.p} t={s.protein} unit=" g" />
          <Meter label="Calories" v={ft.kcal} t={s.kcal} />
          {ft.c != null ? <Meter label="Carbs" v={ft.c} t={s.carbs} unit=" g" /> : null}
          {ft.f != null ? <Meter label="Fat" v={ft.f} t={s.fat} unit=" g" /> : null}
          {ft.fi != null ? <Meter label="Fibre" v={ft.fi} t={s.fibre} unit=" g" /> : null}
        </div>
        <small>
          {ft.mfp
            ? 'From your MyFitnessPal totals. Protein and calories matter most. Carbs and fat are guides.'
            : ft.est
              ? 'An estimate. At least one meal today has no macros entered.'
              : 'Added up from the meals you ticked.'}
        </small>
        <button type="button" className={`btn wide${ft.mfp ? ' ghost' : ''}`} onClick={() => openSheet({ k: 'mfp' })}>
          {ft.mfp ? 'Edit MyFitnessPal totals' : 'Enter MyFitnessPal totals'}
        </button>
      </section>
      {SLOTS.map((sl) => {
        const m = mealFor(d, sl),
          on = !!m.done,
          mac = macLine(m);
        const line = m.out
          ? 'Protein-first dish. Do not skip earlier meals to make up for it.'
          : m.nomac
            ? 'No macros entered'
            : `About ${m.kcal} kcal · ${m.p} g protein${mac ? ` · ${mac}` : ''}`;
        return (
          <section className="card" key={sl}>
            <div className="mrow">
              <div className="lbl">
                <h2 className="eyebrow">
                  {SLOTN[sl]}
                  {on ? ' · what you had' : ' · suggested'}
                </h2>
                <b>{m.n}</b>
                <small className="num">{line}</small>
              </div>
              {on ? (
                <button
                  type="button"
                  className="bigtick on"
                  onClick={() => A.toggleMeal(sl)}
                  aria-pressed="true"
                  aria-label={`Untick ${SLOTN[sl]}`}
                >
                  <Check />
                </button>
              ) : null}
            </div>
            {on ? (
              <div className="btns">
                <button type="button" className="mini" onClick={() => openSheet({ k: 'ate', slot: sl })}>
                  Edit what I had
                </button>
              </div>
            ) : (
              <>
                <div className="btns fill">
                  <button type="button" className="btn" onClick={() => A.toggleMeal(sl)}>
                    Had this
                  </button>
                  <button type="button" className="btn ghost" onClick={() => openSheet({ k: 'ate', slot: sl })}>
                    Had something else
                  </button>
                </div>
                <div className="btns">
                  <button type="button" className="mini" onClick={() => openSheet({ k: 'meal', slot: sl })}>
                    Swap suggestion
                  </button>
                </div>
              </>
            )}
          </section>
        );
      })}
      <section className="card">
        <div className="head">
          <h2>Anything else</h2>
        </div>
        {rec.food?.length ? (
          <table>
            <tbody>
              {rec.food.map((f, i) => (
                <tr key={i}>
                  <td>{f.n}</td>
                  <td className="r">{f.kcal || 0} kcal</td>
                  <td className="r">{f.p || 0} g</td>
                  <td className="r">
                    <button type="button" className="x" onClick={() => A.deleteFood(i)} aria-label={`Remove ${f.n}`}>
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        <button type="button" className="addrow" onClick={() => openSheet({ k: 'food' })}>
          + Add a snack, drink or meal out
        </button>
      </section>
      {tips.length ? (
        <Acc k="tips" title={cfg().copy.tipsTitle || 'Tips'}>
          <ul className="rows">
            {tips.map((b, i) => (
              <li key={i} className="row plain">
                <span className="lbl">
                  <span>{b}</span>
                </span>
              </li>
            ))}
          </ul>
        </Acc>
      ) : null}
    </>
  );
}
