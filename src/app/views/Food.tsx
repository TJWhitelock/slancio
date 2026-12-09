import type { CSSProperties, ReactNode } from 'react';
import { dayFull, dayName, dow, fmtD, today, wkStart } from '../../shared/model/dates.ts';
import { SLOTN, SLOTS } from '../../shared/model/defaults.ts';
import { PROTEIN_OK, foodTotals, mealFor } from '../lib/plan.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { go, isOpen, openSheet, toggleOpen, ui } from '../lib/ui.ts';
import * as A from '../lib/actions.ts';
import { macroRows, proteinWeek, recentFoods, tipOfDay, weekLine } from '../lib/eat.ts';
import { Acc, RowBtn, TickRow, Tile } from '../components/ui.tsx';
import { Group } from './more/parts.tsx';
import { Ghost, NumberTiles, type NumTile } from '../components/Charts.tsx';
import { DayStrip } from '../components/TopBar.tsx';
import { Basket, Lightbulb, Plus } from '../components/icons.tsx';

const macLine = (q: { c?: number; f?: number; fi?: number }): string =>
  (['c', 'f', 'fi'] as const)
    .filter((k) => q[k] != null)
    .map((k) => `${q[k]} g ${({ c: 'carbs', f: 'fat', fi: 'fibre' } as const)[k]}`)
    .join(' · ');

/** The week's protein: a line on how it went, and a bar a day (or a faint example on a new week). */
function ProteinWeek({ d }: { d: string }): ReactNode {
  const w = proteinWeek(d),
    empty = w.days.every((x) => x.v == null);
  return (
    <section className="tsec" aria-labelledby="pw-h">
      <div className="secth">
        <h2 id="pw-h">Protein this week</h2>
        {w.target > 0 ? <span className="cnt num">{w.target} g a day</span> : null}
      </div>
      <div className="surf">
        {empty && d >= wkStart(today()) ? (
          <Ghost
            line="Each day’s protein shows here as you log it."
            action={
              // Adding food is the hero's button; ideas are the next useful step on an empty week (when meals are
              // planned here: MyFitnessPal mode has no meal ideas).
              cfg().settings.track.food === 'meals' ? (
                <button type="button" className="btn sm tonal" onClick={() => go('more', 'mealplan')}>
                  See meal ideas
                </button>
              ) : undefined
            }
          >
            <WeekBars w={{ ...w, days: w.days.map((x, i) => ({ ...x, v: GHOST_PROTEIN[i] ?? 0, ok: false })) }} />
          </Ghost>
        ) : (
          <>
            <p className="pwline">{weekLine(w)}</p>
            <WeekBars w={w} />
          </>
        )}
      </div>
    </section>
  );
}

/** Made-up protein grams for the faint example on a new week. */
const GHOST_PROTEIN = [70, 95, 85, 105, 90, 100, 80];

/** A bar for each day of the week against the protein target. The bars and the target line share one plot box, so
 *  the line sits exactly at the target whatever the text size. */
function WeekBars({ w }: { w: ReturnType<typeof proteinWeek> }): ReactNode {
  const PLOT = 96,
    target = w.target > 0 ? w.target : 100,
    top = Math.max(target * 1.25, ...w.days.map((x) => x.v ?? 0), 1),
    h = (v: number): string => `${Math.round((v / top) * PLOT)}px`;
  return (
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

/** Meal ideas and the shopping list, under the day's meals (review N1: they used to be in Settings). */
function MealRows(): ReactNode {
  return (
    <Group id="eat-more">
      <RowBtn
        title="Meal ideas"
        lead={
          <Tile>
            <Lightbulb />
          </Tile>
        }
        chevron
        opener="page-mealplan"
        onClick={() => go('more', 'mealplan')}
      />
      <RowBtn
        title="Shopping list"
        meta="What this week's meals need"
        lead={
          <Tile>
            <Basket />
          </Tile>
        }
        chevron
        opener="page-shopping"
        onClick={() => go('more', 'shopping')}
      />
    </Group>
  );
}

/**
 * Eat's hero (one per tab, like Today's): protein so far against the target as its title, calories under it, and the
 * one button: add food, or enter the MyFitnessPal totals in that mode.
 */
function EatHero({ d }: { d: string }): ReactNode {
  const s = cfg().settings,
    ft = foodTotals(d),
    isToday = d === today(),
    kcalOn = s.track.kcal,
    mfpMode = s.track.food === 'mfp',
    p = Math.round(ft.p),
    f = s.protein > 0 ? Math.min(1, p / s.protein) : 0,
    // MyFitnessPal totals can leave out protein or calories: say so, rather than show them as 0.
    mfp = readDay(d).mfp,
    noP = mfp != null && mfp.p == null,
    noK = mfp != null && mfp.kcal == null;
  const sub = [
    kcalOn ? (noK ? 'Calories not entered' : `${Math.round(ft.kcal)}${s.kcal > 0 ? ` of ${s.kcal}` : ''} kcal`) : '',
    ft.mfp ? 'From MyFitnessPal' : ft.est ? 'An estimate: a meal has no macros' : '',
  ].filter(Boolean);
  return (
    <section className="card hero tabhero eathero" aria-labelledby="eh-o">
      <div className="herotext">
        <p id="eh-o" className="over hl">
          {isToday ? 'Protein today' : `Protein · ${fmtD(d)}`}
        </p>
        <h2 className="daytitle num">
          {noP ? 'Protein not entered' : s.protein > 0 ? `${p} of ${s.protein} g` : `${p} g`}
        </h2>
        {s.protein > 0 && !noP ? (
          <span
            className={`herobar s-eat${p >= s.protein * PROTEIN_OK ? ' ok' : ''}`}
            aria-hidden="true"
            style={{ '--p': `${Math.round(f * 100)}%` } as CSSProperties}
          />
        ) : null}
        {sub.length ? <p className="hsub num">{sub.join(' · ')}</p> : null}
      </div>
      {mfpMode || ft.mfp ? (
        <button type="button" className="btn wide" onClick={() => openSheet({ k: 'mfp' })}>
          {ft.mfp ? 'Update MyFitnessPal totals' : 'Enter MyFitnessPal totals'}
        </button>
      ) : (
        <button type="button" className="btn wide" onClick={() => openSheet({ k: 'food' })}>
          Add food
        </button>
      )}
    </section>
  );
}

export function Food(): ReactNode {
  const d = ui.date,
    rec = readDay(d),
    ft = foodTotals(d),
    tips = cfg().copy.foodTips,
    tip = tipOfDay(d, tips),
    isToday = d === today(),
    kcalOn = cfg().settings.track.kcal;
  // Carbs, fat and fibre as number tiles, on request: protein and calories (the hero) matter most.
  const open = isOpen('eat-more', false);
  const tiles: NumTile[] = macroRows(d)
    .filter((r) => r.k !== 'p' && r.k !== 'kcal')
    .map((r) => ({
      k: r.k,
      l: r.label,
      v: r.v == null ? '–' : String(Math.round(r.v)),
      of: r.t ? `/ ${r.t} ${r.unit.trim()}` : r.unit.trim(),
      area: 'eat',
      ...(r.v != null && r.t ? { f: r.v / r.t } : {}),
    }));
  return (
    <>
      <DayStrip />
      <EatHero d={d} />
      <button
        type="button"
        className="btn text sm self-start macmore"
        aria-expanded={open}
        onClick={() => toggleOpen('eat-more', open)}
      >
        {open ? 'Hide carbs, fat and fibre' : 'Show carbs, fat and fibre'}
      </button>
      {open ? <NumberTiles tiles={tiles} label="Carbs, fat and fibre" /> : null}
      <section className="tsec" aria-labelledby="mp-h">
        <div className="secth">
          <h2 id="mp-h">{isToday ? 'Meals today' : 'Meals'}</h2>
        </div>
        <ul className="rows group meals">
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
                time={SLOTN[sl]}
                label={m.n}
                sub={line}
                onMenu={() => openSheet({ k: 'meal', slot: sl })}
                menuLabel={`Change ${SLOTN[sl]}`}
              />
            );
          })}
        </ul>
        {ft.mfp ? (
          <small className="foot">Your MyFitnessPal totals count today; ticks here are your own record.</small>
        ) : null}
      </section>
      {/* Phase I slot: the day's meal idea (with shuffle) goes here, above the rows for ideas and shopping. */}
      {cfg().settings.track.food === 'meals' ? <MealRows /> : null}
      <section className="tsec" aria-labelledby="ae-h">
        <div className="secth">
          <h2 id="ae-h">Anything else</h2>
        </div>
        {rec.food?.length ? (
          // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
          <ul className="rows group foods" role="list">
            {rec.food.map((f, i) => (
              <li key={i} className="row">
                <span className="lbl">
                  <span className="what">{f.n}</span>
                  <small className="num">
                    {[kcalOn ? `${f.kcal || 0} kcal` : '', `${f.p || 0} g protein`].filter(Boolean).join(' · ')}
                  </small>
                </span>
                <button
                  type="button"
                  className="iconbtn x"
                  onClick={() => A.deleteFood(i)}
                  aria-label={`Remove ${f.n}`}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {ft.mfp ? (
          <small className="foot">Your MyFitnessPal totals count for this day, so food added here isn't counted.</small>
        ) : (
          <>
            <QuickAdd d={d} />
            <button type="button" className="btn text sm self-start" onClick={() => openSheet({ k: 'food' })}>
              <Plus />
              Add a snack, drink or meal out
            </button>
          </>
        )}
      </section>
      <ProteinWeek d={d} />
      {tip ? (
        <p className="callout tipday">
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
