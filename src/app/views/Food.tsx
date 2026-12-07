import type { ReactNode } from 'react';
import { dayFull, dayName, dow, fmtD, today } from '../../shared/model/dates.ts';
import { SLOTN, SLOTS } from '../../shared/model/defaults.ts';
import { PROTEIN_OK, foodTotals, mealFor } from '../lib/plan.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { openSheet, ui } from '../lib/ui.ts';
import * as A from '../lib/actions.ts';
import { macroRows, proteinWeek, tipOfDay, weekLine } from '../lib/eat.ts';
import { Acc, MoreIcon, TickBox } from '../components/ui.tsx';
import { DayStrip } from '../components/TopBar.tsx';

const macLine = (q: { c?: number; f?: number; fi?: number }): string =>
  (['c', 'f', 'fi'] as const)
    .filter((k) => q[k] != null)
    .map((k) => `${q[k]} g ${({ c: 'carbs', f: 'fat', fi: 'fibre' } as const)[k]}`)
    .join(' · ');

/** A bar for each day of the week against the protein target. The bars and the target line share one plot box, so
 *  the line sits exactly at the target whatever the text size. */
function ProteinWeek({ d }: { d: string }): ReactNode {
  const w = proteinWeek(d),
    PLOT = 96,
    top = Math.max(w.target * 1.25, ...w.days.map((x) => x.v ?? 0), 1),
    h = (v: number): string => `${Math.round((v / top) * PLOT)}px`;
  return (
    <section className="card top" aria-labelledby="pw-h">
      <div className="row1">
        <h2 id="pw-h">Protein this week</h2>
        {w.target > 0 ? <span className="muted num">{w.target} g a day</span> : null}
      </div>
      <p className="weekline">{weekLine(w)}</p>
      <ol className="pweek">
        {w.days.map((x) => (
          <li key={x.d} className={`${x.state}${x.ok ? ' ok' : ''}${x.v == null ? ' none' : ''}`}>
            <span className="plot" aria-hidden="true" style={{ height: `${PLOT}px` }}>
              {w.target > 0 ? <i className="tl" style={{ bottom: h(w.target) }} /> : null}
              <b style={{ height: x.v == null ? undefined : h(x.v) }} />
              {x.v == null ? null : (
                // Floats just above its bar, so it never takes height from the bar; whole grams keep it narrow.
                <span className="pv num" style={{ bottom: `calc(${h(x.v)} + 3px)` }}>
                  {x.ok ? <span className="ck">✓</span> : null}
                  {Math.round(x.v)}
                </span>
              )}
            </span>
            <span className="pd" aria-hidden="true">
              {dayName(dow(x.d)).slice(0, 1)}
            </span>
            <span className="sr">
              {dayFull(dow(x.d))}
              {x.state === 'today' ? ', today' : ''}:{' '}
              {x.v == null
                ? x.state === 'future'
                  ? 'still to come'
                  : 'nothing logged'
                : `${x.v} g${x.ok ? ', on target' : ''}`}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Food(): ReactNode {
  const d = ui.date,
    rec = readDay(d),
    ft = foodTotals(d),
    tips = cfg().copy.foodTips,
    tip = tipOfDay(d, tips),
    isToday = d === today();
  return (
    <>
      <DayStrip />
      <ProteinWeek d={d} />
      <section className="card" aria-label={isToday ? 'Today’s totals' : `Totals for ${fmtD(d)}`}>
        <div className="row1">
          <h2>{isToday ? 'Today' : fmtD(d)}</h2>
          {ft.any ? <small>{ft.mfp ? 'From MyFitnessPal' : 'From what you logged'}</small> : null}
        </div>
        <ul className="macros">
          {macroRows(d).map((r) => (
            <li key={r.k} className="macro" data-k={r.k}>
              <span className="ml">{r.label}</span>
              <span className="v num">
                {r.v == null ? (
                  <span className="muted">Not entered</span>
                ) : (
                  <>
                    {r.v}
                    <i>{r.t ? ` / ${r.t}${r.unit}` : r.unit}</i>
                  </>
                )}
              </span>
              <span className="mbar" aria-hidden="true">
                {r.v != null && r.t ? (
                  <b
                    className={r.k === 'p' && r.v >= r.t * PROTEIN_OK ? 'ok' : ''}
                    style={{ width: `${Math.min(100, Math.round((r.v / r.t) * 100))}%` }}
                  />
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        {ft.est && !ft.mfp ? <small>An estimate. At least one meal today has no macros entered.</small> : null}
        {ft.mfp ? <small>Protein and calories matter most. Carbs and fat are guides.</small> : null}
        {/* For MyFitnessPal mode, or to change or clear totals a day already has. */}
        {cfg().settings.track.food === 'mfp' || ft.mfp ? (
          <button type="button" className={`btn wide${ft.mfp ? ' ghost' : ''}`} onClick={() => openSheet({ k: 'mfp' })}>
            {ft.mfp ? 'Update MyFitnessPal totals' : 'Enter MyFitnessPal totals'}
          </button>
        ) : null}
      </section>
      <section className="card" aria-labelledby="mp-h">
        <h2 id="mp-h">{isToday ? 'Your plan today' : 'Your plan'}</h2>
        <ul className="rows meals">
          {SLOTS.map((sl) => {
            const m = mealFor(d, sl),
              on = !!m.done,
              mac = macLine(m);
            const line = m.out
              ? 'Protein-first dish. Do not skip earlier meals to make up for it.'
              : m.nomac
                ? 'No macros entered'
                : `${m.kcal} kcal · ${m.p} g protein${mac ? ` · ${mac}` : ''}`;
            return (
              <li key={sl} className={`row meal${on ? ' done' : ''}`}>
                <span className="lbl">
                  <span className="time">
                    {SLOTN[sl]}
                    {on ? '' : ' · suggested'}
                  </span>
                  <span className="what">{m.n}</span>
                  <small className="num">{line}</small>
                </span>
                <button
                  type="button"
                  className="hadbtn"
                  aria-pressed={on}
                  aria-label={`Had this: ${SLOTN[sl]}`}
                  onClick={() => A.toggleMeal(sl)}
                >
                  <TickBox on={on} />
                  <span>Had this</span>
                </button>
                <button
                  type="button"
                  className="dots"
                  onClick={() => openSheet({ k: 'meal', slot: sl })}
                  aria-label={`Change ${SLOTN[sl]}`}
                >
                  <MoreIcon />
                </button>
              </li>
            );
          })}
        </ul>
      </section>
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
      {tip ? (
        <p className="tip">
          <b>Tip for today. </b>
          {tip}
        </p>
      ) : null}
      {tips.length > 1 ? (
        <Acc k="tips" title={cfg().copy.tipsTitle || 'All tips'}>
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
