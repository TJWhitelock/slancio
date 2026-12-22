import type { CSSProperties, ReactNode } from 'react';
import { fmtWeight, fmtWeightChange } from '../lib/units.ts';
import { addD, dayFull, dayName, dow, fmtD, today } from '../../shared/model/dates.ts';
import { SLOTN, SLOTS } from '../../shared/model/defaults.ts';
import { PROTEIN_OK, foodTotals } from '../lib/plan.ts';
import { dayCounts, dayTargets, isFrozen, trackingOn } from '../lib/dated.ts';
import { aimLine, aimsFoot, aimsOn } from '../lib/aims.ts';
import { MealRow } from './today/Timeline.tsx';
import { allDays, cfg, readDay } from '../lib/docs.ts';
import { go, openSheet, ui } from '../lib/ui.ts';
import * as A from '../lib/actions.ts';
import { macroRows, proteinWeek, recentFoods, tipOfDay, weekLine } from '../lib/eat.ts';
import { words } from '../lib/words.ts';
import { Acc, RadioGrid } from '../components/ui.tsx';
import { Spark } from './Progress.tsx';
import { rolling7, weeklyTrend } from '../lib/progress.ts';
import { RowBtn } from '../components/ui.tsx';
import { type MacroBy, macroBy, macroPref, mealsWords, setMacroBy } from '../lib/macroby.ts';
import { NavBar } from '../components/NavBar.tsx';
import { Plus } from '../components/icons.tsx';

/** This week (combined review, 14 Dec): a line on how it went and a dot a day, filled on a day at the protein target. */
function ProteinWeek({ d }: { d: string }): ReactNode {
  const w = proteinWeek(d);
  return (
    <section className="tsec" aria-labelledby="pw-h">
      <div className="secth">
        <h2 id="pw-h">This week</h2>
        {w.target > 0 ? <span className="cnt num">{w.target} g a day</span> : null}
      </div>
      <div className="surf">
        <p className="pwline">{weekLine(w)}</p>
        {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
        <ol className="pdots" role="list">
          {w.days.map((x) => (
            <li key={x.d} className={`${x.state}${x.ok ? ' ok' : ''}${x.v == null ? ' none' : ''}`}>
              <span className="dot" aria-hidden="true" />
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
                  : `${Math.round(x.v)} g${x.ok ? ', on target' : ''}`}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** The body (combined review, 14 Dec): the weight's 7-day average, its change over four weeks with a small line, and
 *  Weigh in. Today only, while weigh-ins are tracked. */
function BodyCard(): ReactNode {
  const t = today(),
    from = addD(t, -27),
    pts = rolling7(from, t),
    last = pts.at(-1),
    // Nothing in four weeks: the last weigh-in ever, said as when (review r1 #6).
    older = last
      ? null
      : allDays()
          .filter((d) => d < t && (readDay(d).w ?? 0) > 0)
          .sort()
          .at(-1),
    now = last?.y ?? (older ? readDay(older).w : undefined),
    when = last ? addD(from, last.x) : older,
    // Weigh-ins about once a week (16 Dec): the last 4 weigh-ins, and a week and a bit before it reads as old.
    weekly = weeklyTrend(t),
    stale = when != null && when < addD(t, weekly ? -9 : -6),
    first = pts[0],
    // A change only over three weeks or more, so "in 4 weeks" is near enough true.
    change = last && first && last.x - first.x >= 21 ? Math.round((last.y - first.y) * 10) / 10 : null;
  return (
    <section className="tsec" aria-labelledby="bd-h">
      <div className="secth">
        <h2 id="bd-h">Body</h2>
      </div>
      <div className="surf bodycard">
        <div className="lbl">
          <span className="what num">{now != null ? fmtWeight(now) : 'No weigh-ins yet'}</span>
          {now != null ? (
            <small className="num">
              {stale && when
                ? `Last weighed ${fmtD(when)}`
                : weekly
                  ? 'Average of your last 4 weigh-ins'
                  : '7-day average'}
              {change != null && !stale
                ? ` · ${change > 0 ? '+' : change < 0 ? '−' : '±'}${fmtWeightChange(change)} in 4 weeks`
                : ''}
            </small>
          ) : null}
        </div>
        <Spark pts={pts.map((x) => x.y)} />
        <button type="button" className="btn tonal sm" onClick={() => openSheet({ k: 'weigh', d: t })}>
          Weigh in
        </button>
      </div>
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

/**
 * Eat's hero (one per tab, like Today's): protein so far against the target as its title, calories under it, and the
 * one button: add food, or enter the MyFitnessPal totals in that mode.
 */
function EatHero({ d }: { d: string }): ReactNode {
  // "Tick it's done" (owner, 18 Dec): the meals ticked, no protein or calories.
  if (dayTargets(d).track.food === 'meals') return <TickHero d={d} />;
  // The targets in effect that day (Phase I): a day gone by keeps the one it had, from the ledger once it is frozen
  // (I-int r3 #2).
  const s = dayTargets(d),
    ft = foodTotals(d),
    isToday = d === today(),
    kcalOn = s.track.kcal,
    // Track macros (18 Dec): the day's total, or meal by meal (Add food then, as when ticking meals).
    mfpMode = s.track.food === 'mfp' && macroBy(d) === 'day',
    p = Math.round(ft.p),
    f = s.protein > 0 ? Math.min(1, p / s.protein) : 0,
    // MyFitnessPal totals can leave out protein or calories: say so, rather than show them as 0.
    mfp = readDay(d).mfp,
    noP = mfp != null && mfp.p == null,
    noK = mfp != null && mfp.kcal == null,
    // Phase L6: meals logged from a protein-only idea have no calories, so the day's calories are short by them;
    // that is said apart from meals with no numbers at all.
    meals = SLOTS.map((x) => readDay(d).meals?.[x]).filter((m) => m?.done),
    unknown = ft.nokcal ? meals.filter((m) => m?.nokcal).length : 0,
    noMacros = meals.some((m) => m?.nomac || m?.out);
  // Carbs, fat and fibre on the same line as the calories (combined review, 14 Dec: no tiles to open).
  const macs = macroRows(d)
    .filter((r) => r.k !== 'p' && r.k !== 'kcal' && r.v != null)
    .map((r) => `${r.label} ${Math.round(r.v ?? 0)} g`)
    .join(' · ');
  const sub = [
    kcalOn ? (noK ? 'Calories not entered' : `${Math.round(ft.kcal)}${s.kcal > 0 ? ` of ${s.kcal}` : ''} kcal`) : '',
    macs,
    ft.mfp ? 'The day’s totals' : '',
    !ft.mfp && unknown && kcalOn ? `Calories not known for ${words(unknown)} ${unknown === 1 ? 'meal' : 'meals'}` : '',
    !ft.mfp && (unknown ? noMacros : ft.est) ? 'An estimate: a meal has no macros' : '',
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
      {isFrozen(d) ? null : mfpMode || ft.mfp ? (
        <button type="button" className="btn wide" onClick={() => openSheet({ k: 'mfp' })}>
          {ft.mfp ? 'Change today’s totals' : 'Enter today’s totals'}
        </button>
      ) : (
        <button type="button" className="btn wide" onClick={() => openSheet({ k: 'food' })}>
          Add food
        </button>
      )}
    </section>
  );
}

/** Eat's hero with "Tick it's done" (owner, 18 Dec): how many of the day's meals are ticked, and nothing weighed. */
function TickHero({ d }: { d: string }): ReactNode {
  const m = dayCounts(d).meals,
    isToday = d === today();
  return (
    <section className="card hero tabhero eathero" aria-labelledby="eh-o">
      <div className="herotext">
        <p id="eh-o" className="over hl">
          {isToday ? 'Today' : fmtD(d)}
        </p>
        <h2 className="daytitle num">{mealsWords(m)}</h2>
        {m.total ? (
          <span
            className={`herobar s-eat${m.done >= m.total ? ' ok' : ''}`}
            aria-hidden="true"
            style={{ '--p': `${Math.round((m.done / m.total) * 100)}%` } as CSSProperties}
          />
        ) : null}
      </div>
    </section>
  );
}

/**
 * Diet on a day other than today (#diet/day/2026-12-07, L1 r1b #1), opened from Today: the tab shows today only, so a
 * day gone by is seen and corrected here (its meals, its foods with Remove, the totals). Back goes to Today.
 */
export function DietDayPage(): ReactNode {
  return (
    <>
      <NavBar title={`Nutrition · ${fmtD(ui.date)}`} />
      <Food day />
    </>
  );
}

/** Diet: today on the tab; with `day`, the day on its own page, without the parts that are about today (the
 *  shopping list, the food by week and the tips). */
export function Food({ day = false }: { day?: boolean }): ReactNode {
  const d = ui.date,
    // A day saved as it was (Phase I): shown, not changed.
    frozen = isFrozen(d),
    rec = readDay(d),
    ft = foodTotals(d),
    isToday = d === today(),
    // What the day tracked, not the plan as it is now (I-int r3).
    tr = trackingOn(d),
    kcalOn = tr.kcal,
    macros = tr.food === 'mfp',
    by = macroBy(d),
    // The switch shows the choice from today on (dated); a day with its totals entered counts them whatever it says.
    pref = macroPref(),
    // Aims per meal (food rework, 22 Dec): today and the days ahead, in place of the ideas; none on a day gone by.
    aimDay = d >= today() && !frozen,
    aims = SLOTS.map((sl) => (aimDay ? aimsOn(d, sl) : null)),
    aimShown = SLOTS.some((sl, i) => aims[i] && !rec.meals?.[sl]?.done);
  return (
    <>
      <EatHero d={d} />
      {/* The shared order (combined review, 14 Dec): now, this week, the meals, quick add, the body, your plan. */}
      {/* Protein by day only with Track macros (18 Dec). */}
      {macros ? <ProteinWeek d={d} /> : null}
      <section className="tsec" aria-labelledby="mp-h">
        <div className="secth">
          <h2 id="mp-h">{isToday ? 'Meals today' : 'Meals'}</h2>
        </div>
        {frozen ? <p className="m0 hsub saved">Saved as it was</p> : null}
        {/* Track macros (owner, 18 Dec): the day's total or meal by meal, switched on any day. */}
        {macros && !frozen && isToday ? (
          <RadioGrid
            label="How you log today"
            items={[
              { v: 'day', l: 'Daily total' },
              { v: 'meal', l: 'Per meal' },
            ]}
            value={pref}
            onPick={(v: MacroBy) => setMacroBy(v)}
            className="seg tap macroby"
          />
        ) : null}
        {macros && by === 'day' && !frozen ? (
          <div className="list group">
            <button type="button" className="row rowb" aria-haspopup="dialog" onClick={() => openSheet({ k: 'mfp' })}>
              <span className="lbl">
                <span className="what">{isToday ? 'Today’s totals' : 'The day’s totals'}</span>
                <small className="num">
                  {rec.mfp
                    ? [
                        rec.mfp.kcal != null && kcalOn ? `${rec.mfp.kcal} kcal` : '',
                        rec.mfp.p != null ? `${rec.mfp.p} g protein` : '',
                        rec.mfp.c != null ? `carbs ${rec.mfp.c} g` : '',
                        rec.mfp.f != null ? `fat ${rec.mfp.f} g` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : 'Calories, protein, carbs and fat'}
                </small>
              </span>
              <span className="val">{rec.mfp ? 'Change' : 'Add'}</span>
            </button>
          </div>
        ) : (
          // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
          <ul className="rows group meals" role="list">
            {SLOTS.map((sl, i) => {
              const a = aims[i];
              return <MealRow key={sl} slot={sl} d={d} aim={a ? aimLine(a) : null} readOnly={frozen} />;
            })}
          </ul>
        )}
        {aimShown && !(macros && by === 'day') ? <small className="foot">{aimsFoot()}</small> : null}
        {ft.mfp && macros && pref === 'meal' ? (
          <small className="foot">
            This day’s totals are entered, so they count. Clear them to count meal by meal.
          </small>
        ) : null}
      </section>
      {macros && by === 'day' && !frozen && aimDay ? <AimTable d={d} /> : null}
      {/* Meal ideas and the shopping list are the top bar's (13 Dec: the one way in, no copy here). */}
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
                  {/* Its macros only with Track macros (18 Dec). */}
                  {macros ? (
                    <small className="num">
                      {[kcalOn ? `${f.kcal || 0} kcal` : '', `${f.p || 0} g protein`].filter(Boolean).join(' · ')}
                    </small>
                  ) : null}
                </span>
                {/* A day saved as it was keeps what it had: no Remove (the store refuses it). */}
                {frozen ? null : (
                  <button
                    type="button"
                    className="iconbtn x"
                    onClick={() => A.deleteFood(i)}
                    aria-label={`Remove ${f.n}`}
                  >
                    ×
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        {ft.mfp ? (
          <small className="foot">This day’s totals count, so food added here isn’t counted.</small>
        ) : frozen ? null : (
          <>
            {/* "+20 g protein" and the like only with Track macros (18 Dec). */}
            {macros ? <QuickAdd d={d} /> : null}
            <button type="button" className="btn text sm self-start" onClick={() => openSheet({ k: 'food' })}>
              <Plus />
              Add a snack, drink or meal out
            </button>
          </>
        )}
      </section>
      {day || !isToday ? null : (
        <>
          {tr.weight ? <BodyCard /> : null}
          <Tips d={d} />
          {/* The tab's last row: Diet and meals, the one way to its settings (calories by week moved to Trends). */}
          <div className="list group">
            <RowBtn title="Diet and meals" chevron opener="page-nutrition" onClick={() => go('more', 'nutrition')} />
          </div>
        </>
      )}
    </>
  );
}

/** Daily total (food rework, 22 Dec): no meal rows to carry the aims, so a small table of each meal's kcal and protein
 *  (protein alone with calories off; no snack eating 3 times a day). */
function AimTable({ d }: { d: string }): ReactNode {
  const list = SLOTS.flatMap((sl) => {
    const a = aimsOn(d, sl);
    return a ? [{ sl, a }] : [];
  });
  if (!list.length) return null;
  const kcal = list.some((x) => x.a.kcal !== null),
    protein = list.some((x) => x.a.protein !== null),
    cols = Number(kcal) + Number(protein);
  return (
    <section className="tsec" aria-labelledby="ap-h">
      <div className="secth">
        <h2 id="ap-h">Aim per meal</h2>
      </div>
      {/* At 320 px with very large text each meal's name goes above its figures (CSS, by the card's width), so the
          table always fits its card and nothing scrolls. The roles keep it a table to screen readers when the rows are
          laid out that way (Safari drops a table's own roles once its display changes). */}
      <div className="surf aimsbox">
        {/* biome-ignore lint/a11y/noRedundantRoles: kept when the narrow layout changes the table's display */}
        <table className="aims" role="table" aria-labelledby="ap-h" style={{ '--cols': cols } as CSSProperties}>
          {/* biome-ignore lint/a11y/noRedundantRoles: as above */}
          <thead role="rowgroup">
            {/* biome-ignore lint/a11y/noRedundantRoles: as above */}
            <tr role="row">
              <td />
              {kcal ? (
                // biome-ignore lint/a11y/noRedundantRoles: as above
                <th scope="col" role="columnheader" className="r">
                  kcal
                </th>
              ) : null}
              {protein ? (
                // biome-ignore lint/a11y/noRedundantRoles: as above
                <th scope="col" role="columnheader" className="r">
                  Protein
                </th>
              ) : null}
            </tr>
          </thead>
          {/* biome-ignore lint/a11y/noRedundantRoles: as above */}
          <tbody role="rowgroup">
            {list.map(({ sl, a }) => (
              // biome-ignore lint/a11y/noRedundantRoles: as above
              <tr key={sl} role="row">
                {/* biome-ignore lint/a11y/noRedundantRoles: as above */}
                <th scope="row" role="rowheader">
                  {SLOTN[sl]}
                </th>
                {kcal ? (
                  // biome-ignore lint/a11y/noRedundantRoles: as above
                  <td role="cell" className="r num">
                    {a.kcal ?? ''}
                  </td>
                ) : null}
                {protein ? (
                  // biome-ignore lint/a11y/noRedundantRoles: as above
                  <td role="cell" className="r num">
                    {a.protein !== null ? `${a.protein} g` : ''}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** The tip of the day, and all of them. */
function Tips({ d }: { d: string }): ReactNode {
  const tips = cfg().copy.foodTips,
    tip = tipOfDay(d, tips);
  return (
    <>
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
