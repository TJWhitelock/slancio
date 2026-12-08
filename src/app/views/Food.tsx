import type { ReactNode } from 'react';
import { dayFull, dayName, dow, fmtD, today } from '../../shared/model/dates.ts';
import { SLOTN, SLOTS } from '../../shared/model/defaults.ts';
import { PROTEIN_OK, foodTotals, mealFor } from '../lib/plan.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { go, isOpen, openSheet, toggleOpen, ui } from '../lib/ui.ts';
import * as A from '../lib/actions.ts';
import { macroRows, proteinWeek, recentFoods, tipOfDay, weekLine } from '../lib/eat.ts';
import { Acc, RowLink, TickRow } from '../components/ui.tsx';
import { DayStrip } from '../components/TopBar.tsx';
import { Plus } from '../components/icons.tsx';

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
    <section className="card" aria-labelledby="pw-h">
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

/** One tap to log protein: +10, +20 or +30 g, and the last few things logged here, to add again. */
function QuickAdd({ d }: { d: string }): ReactNode {
  const recent = recentFoods(d);
  return (
    <>
      <div className="chips" role="group" aria-label="Quick protein">
        {[10, 20, 30].map((g) => (
          <button type="button" key={g} className="chip" onClick={() => A.quickFood(`Protein +${g} g`, g * 4, g)}>
            +{g} g protein
          </button>
        ))}
      </div>
      {recent.length ? (
        <div className="chips" role="group" aria-label="Add again">
          {recent.map((f) => (
            <button
              type="button"
              key={f.n}
              className="chip"
              aria-label={`Add ${f.n} again`}
              onClick={() => A.quickFood(f.n, f.kcal, f.p)}
            >
              {f.n}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}

export function Food(): ReactNode {
  const d = ui.date,
    rec = readDay(d),
    ft = foodTotals(d),
    tips = cfg().copy.foodTips,
    tip = tipOfDay(d, tips),
    isToday = d === today(),
    kcalOn = cfg().settings.track.kcal,
    more = isOpen('eat-more', false);
  const planCard = (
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
              : `${kcalOn ? `${m.kcal} kcal · ` : ''}${m.p} g protein${mac ? ` · ${mac}` : ''}`;
          return (
            <TickRow
              key={sl}
              on={on}
              onTap={() => A.toggleMeal(sl)}
              time={`${SLOTN[sl]}${on ? '' : ' · suggested'}`}
              label={m.n}
              sub={line}
              onMenu={() => openSheet({ k: 'meal', slot: sl })}
              menuLabel={`Change ${SLOTN[sl]}`}
            />
          );
        })}
      </ul>
      {ft.mfp ? (
        <small>Your MyFitnessPal totals are what counts today; ticks here are for your own record.</small>
      ) : null}
      {cfg().settings.track.food === 'meals' ? (
        <button type="button" className="btn ghost sm" onClick={() => go('more', 'shopping')}>
          Shopping list for this week
        </button>
      ) : null}
    </section>
  );
  const totalsCard = (
    <section className="card" aria-label={isToday ? 'Today’s totals' : `Totals for ${fmtD(d)}`}>
      <div className="row1">
        <h2>{isToday ? 'Today' : fmtD(d)}</h2>
        {ft.any ? <small>{ft.mfp ? 'From MyFitnessPal' : 'From what you logged'}</small> : null}
      </div>
      <ul className="macros">
        {macroRows(d)
          .filter((r) => (r.k === 'kcal' ? kcalOn : r.k === 'p' || more))
          .map((r) => (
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
      <RowLink expanded={more} onClick={() => toggleOpen('eat-more', more)}>
        {more ? 'Hide carbs, fat and fibre' : 'Show carbs, fat and fibre'}
      </RowLink>
      {ft.est && !ft.mfp ? <small>An estimate. At least one meal today has no macros entered.</small> : null}
      {ft.mfp ? (
        <small>
          {kcalOn ? 'Protein and calories matter most.' : 'Protein matters most.'} Carbs and fat are guides.
        </small>
      ) : null}
      {/* For MyFitnessPal mode, or to change or clear totals a day already has. */}
      {cfg().settings.track.food === 'mfp' || ft.mfp ? (
        <button type="button" className={`btn wide${ft.mfp ? ' ghost' : ''}`} onClick={() => openSheet({ k: 'mfp' })}>
          {ft.mfp ? 'Update MyFitnessPal totals' : 'Enter MyFitnessPal totals'}
        </button>
      ) : null}
    </section>
  );
  // In MyFitnessPal mode the totals are what gets entered, so they come first; otherwise the meals do.
  const mfpFirst = cfg().settings.track.food === 'mfp';
  return (
    <>
      <DayStrip />
      {mfpFirst ? totalsCard : planCard}
      {mfpFirst ? planCard : totalsCard}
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
                  {kcalOn ? <td className="r">{f.kcal || 0} kcal</td> : null}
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
        {ft.mfp ? (
          <small>Your MyFitnessPal totals count for this day, so food added here isn't counted.</small>
        ) : (
          <>
            <QuickAdd d={d} />
            <button type="button" className="addrow" onClick={() => openSheet({ k: 'food' })}>
              <Plus />
              Add a snack, drink or meal out
            </button>
          </>
        )}
      </section>
      <ProteinWeek d={d} />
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
