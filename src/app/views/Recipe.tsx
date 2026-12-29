// Nutrition → Recipes (the book icon) → a recipe (P5, 21 Dec 2026; the approved mockup, screen 3): "Your dinner"
// figures for your portion, Smaller | Larger through the sizes within your caps, Portions 1 · 2 · 4 (times and pan sizes
// stay for one portion), the allergens from its ingredients and "Check labels", the ingredients, method, storage and
// what to do with the rest of a pack, the Slancio kitchen and CoFID licence credit, and Log it fixed at the bottom (food
// rework PR 3, 22 Dec: one of today's meals, the size shown). Opened from a row of the Recipes list, or from a meal's
// sheet ("See the recipe", a recipe added to a day before PR 3) with the size and portions added; an added recipe opens
// from this phone's copy when there is no connection.
import { type ReactNode, useEffect, useReducer, useRef, useState } from 'react';
import { today } from '../../shared/model/dates.ts';
import { slotName } from '../../shared/model/defaults.ts';
import { FUEL } from '../../shared/recipes/browse.ts';
import type { Meal } from '../../shared/recipes/types.ts';
import { LINE_PORTIONS, LIST_WORDS, RECIPE_WORDS } from '../../shared/recipes/words.ts';
import { NavBar } from '../components/NavBar.tsx';
import { Bookmark, Info, Minus, Plus, Tick } from '../components/icons.tsx';
import { RadioGrid } from '../components/ui.tsx';
import * as A from '../lib/actions.ts';
import { answersNow } from '../lib/diet.ts';
import { cfg } from '../lib/docs.ts';
import {
  allergenLines,
  type Cooking,
  cookNow,
  durationParts,
  fetchRecipe,
  figures,
  headline,
  isFuel,
  metaLine,
  nearestIndex,
  pageSizes,
  type RecipeData,
  type RecipeResult,
  recipeLogged,
  rememberRecipe,
  setRecipeLogged,
  otherFigures,
  rendered,
  setCook,
  yourMeal,
} from '../lib/recipepage.ts';
import { logItOn, logMeals, noteRecent, savedNow, setSaved } from '../lib/recipes.ts';
import { keptRecipe } from '../lib/recipestore.ts';
import { openSheet, type RecipeView, ui } from '../lib/ui.ts';
import { holdScreen } from '../lib/wake.ts';

export function RecipePage(): ReactNode {
  const v = ui.recipe,
    code = v?.code ?? '';
  const [res, setRes] = useState<RecipeResult | null>(null),
    [tries, setTries] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `tries` asks again (Try again)
  useEffect(() => {
    if (!code) return undefined;
    const stop = new AbortController();
    setRes(null);
    void fetchRecipe(code, stop.signal).then((r) => {
      if (stop.signal.aborted) return;
      // No connection (or a problem): this phone's copy of a recipe added to a day.
      const kept = r.k === 'offline' || r.k === 'error' ? keptRecipe(code) : null;
      const out: RecipeResult = kept ? { k: 'ok', r: kept } : r;
      if (out.k === 'ok') {
        rememberRecipe(out.r);
        // First in Recent once it is shown, with its own meal (only these are kept on the phone).
        noteRecent(out.r.code, out.r.body.meal);
      }
      setRes(out);
    });
    return () => stop.abort();
  }, [code, tries]);
  const d = res?.k === 'ok' ? res.r : null;
  return (
    <>
      <NavBar title="Recipe" trailing={d ? <SaveButton code={d.code} meal={d.body.meal} /> : null} />
      {!v ? (
        <p className="muted rcstate">{RECIPE_WORDS.gone}</p>
      ) : res === null ? (
        <p className="muted rcstate" role="status">
          {RECIPE_WORDS.loading}
        </p>
      ) : res.k === 'ok' ? (
        <RecipeShown key={`${res.r.code}-${res.r.imp}`} d={res.r} v={v} />
      ) : (
        <div className="callout rcstate">
          <p>
            {res.k === 'offline' ? RECIPE_WORDS.offline : res.k === 'gone' ? RECIPE_WORDS.gone : RECIPE_WORDS.error}
          </p>
          {res.k === 'gone' ? null : (
            <button type="button" className="btn tonal sm self-start" onClick={() => setTries((n) => n + 1)}>
              Try again
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** Save (28 Dec): its own button in the top bar, pressed once saved ("Saved", the icon filled); the same button takes
 *  it off. One list, no folders; it goes with the account. */
function SaveButton({ code, meal }: { code: string; meal: Meal }): ReactNode {
  const on = savedNow(code);
  return (
    <button type="button" className="btn text sm rcsave" aria-pressed={on} onClick={() => setSaved(code, meal, !on)}>
      <Bookmark on={on} />
      <span className="rcsavet">{on ? LIST_WORDS.savedOn : LIST_WORDS.save}</span>
    </button>
  );
}

const PORTIONS = [1, 2, 4] as const;

function RecipeShown({ d, v }: { d: RecipeData; v: RecipeView }): ReactNode {
  const b = d.body,
    meal = v.meal ?? b.meal,
    ps = pageSizes(d, meal, v.sw),
    many = b.portions.length > 1;
  const [i, setI] = useState(() => (v.pct !== undefined && !ps.over ? nearestIndex(ps, v.pct) : ps.at)),
    [portions, setPortions] = useState<1 | 2 | 4>(() => (many && v.portions ? v.portions : 1));
  // Ticked ingredients and the method's step, kept on this phone for today (UX review, 23 Dec). A page left open past
  // midnight starts the new day with nothing ticked: the day is read again as it is drawn, and when the phone is back
  // in view.
  const day = today(),
    [held, setHeld] = useState<Cooking & { day: string }>(() => ({ day, ...cookNow(d.code, day) })),
    cook: Cooking = held.day === day ? held : cookNow(d.code, day),
    [, seen] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const back = (): void => {
      if (document.visibilityState === 'visible') seen();
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
  const keepCook = (c: Cooking): void => {
    setHeld({ day, ...c });
    setCook(d.code, day, c);
  };
  // Log it's result stays on the bar, with Undo, until the page is left; the focus follows it to Undo and back.
  const done = recipeLogged(d.code, today()),
    logBtn = useRef<HTMLButtonElement>(null),
    undoBtn = useRef<HTMLButtonElement>(null),
    wasDone = useRef(!!done);
  useEffect(() => () => setRecipeLogged(null), []);
  // The screen stays on while a recipe is open, as it does in a workout (UX review, 23 Dec).
  useEffect(() => holdScreen(), []);
  useEffect(() => {
    if (wasDone.current === !!done) return;
    wasDone.current = !!done;
    (done ? undoBtn : logBtn).current?.focus({ preventScroll: true });
  }, [done]);
  const at = Math.min(i, ps.list.length - 1),
    size = ps.list[at];
  if (!size) return <p className="muted rcstate">{RECIPE_WORDS.error}</p>;
  const line = ps.line(at),
    r = rendered(d, size, portions),
    al = allergenLines(b, answersNow(cfg()).allergens),
    figs = figures(size),
    step = Math.min(cook.step, r.steps.length);
  return (
    <>
      <div className="rchead">
        <h2 className="rcname">{b.name}</h2>
        <small>{metaLine(b)}</small>
        {isFuel(b) ? <small>{FUEL[b.fuel].name}</small> : null}
      </div>
      <section className="card rcfig" aria-labelledby="rc-your">
        <h3 className="over" id="rc-your">
          {yourMeal(meal)}
        </h3>
        <p className="rchero num" aria-live="polite">
          {headline(figs, isFuel(b))}
        </p>
        {/* − and + step through the sizes, the line between them saying why this one; none for a dish made as written. */}
        {ps.list.length > 1 ? (
          <div className="rcsize">
            <button
              type="button"
              className="btn tonal"
              aria-label={RECIPE_WORDS.smaller}
              disabled={at <= 0}
              onClick={() => setI(at - 1)}
            >
              <Minus />
            </button>
            {line ? (
              <p className={`rcwhy${line.sized ? ' sized' : ''}`}>
                {line.sized ? <Tick /> : <Info />}
                <span>{line.t}</span>
              </p>
            ) : (
              <span />
            )}
            <button
              type="button"
              className="btn tonal"
              aria-label={RECIPE_WORDS.larger}
              disabled={at >= ps.list.length - 1}
              onClick={() => setI(at + 1)}
            >
              <Plus />
            </button>
          </div>
        ) : line ? (
          <p className={`rcwhy${line.sized ? ' sized' : ''}`}>
            {line.sized ? <Tick /> : <Info />}
            <span>{line.t}</span>
          </p>
        ) : null}
        {many ? (
          <>
            <h3 className="rcph">{RECIPE_WORDS.portions}</h3>
            <div className="rcsegbox">
              <RadioGrid
                className="seg tap"
                label={RECIPE_WORDS.portions}
                items={PORTIONS.map((n) => ({ v: n, l: String(n) }))}
                value={portions}
                onPick={(n) => setPortions(n as 1 | 2 | 4)}
              />
            </div>
            {portions > 1 ? <small>{b.portions_line ?? LINE_PORTIONS}</small> : null}
          </>
        ) : null}
        <details className="rcnut">
          <summary>
            <span>{RECIPE_WORDS.nutrition}</span>
            <small>{otherFigures(figs, isFuel(b))}</small>
          </summary>
          {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
          <ul className="rcgrid" role="list">
            {figs.map((f) => (
              <li key={f.key}>
                <b className="num">{f.value}</b>
                <small>{f.label}</small>
              </li>
            ))}
          </ul>
        </details>
      </section>
      <div className="callout warn rcallergens">
        <p>
          {al.contains ? (
            <>
              <b>{RECIPE_WORDS.contains}</b> {al.contains}
            </>
          ) : (
            RECIPE_WORDS.containsNone
          )}
        </p>
        <p>{al.check}</p>
      </div>
      <section className="card" aria-labelledby="rc-ing">
        <h3 id="rc-ing">{RECIPE_WORDS.ingredients}</h3>
        {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
        <ul className="rows rcing" role="list">
          {r.ingredients.map((x) => {
            const on = cook.ing.includes(x.key);
            return (
              <li className={`row${on ? ' done' : ''}`} key={x.key}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  className="rctick"
                  onClick={() =>
                    keepCook({ ...cook, ing: on ? cook.ing.filter((k) => k !== x.key) : [...cook.ing, x.key] })
                  }
                >
                  <span className="rcbox" aria-hidden="true">
                    {on ? <Tick /> : null}
                  </span>
                  <b className="rcamt">{x.measure}</b>
                  <span className="what">{x.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="card" aria-labelledby="rc-method">
        <div className="rcmhead">
          <h3 id="rc-method">{RECIPE_WORDS.method}</h3>
          {/* Read out as it moves on (always there, so a reader hears the change). */}
          <small aria-live="polite">{step < r.steps.length ? RECIPE_WORDS.stepOf(step + 1, r.steps.length) : ''}</small>
        </div>
        {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
        <ol className="rcmethod" role="list">
          {r.steps.map((t, n) => (
            <li
              key={n}
              className={n < step ? 'done' : n === step ? 'now' : undefined}
              aria-current={n === step ? 'step' : undefined}
            >
              {/* Tap a step once it is done (the ones before it too); tap a done one to go back to it. */}
              <button
                type="button"
                role="checkbox"
                aria-checked={n < step}
                className="rctick"
                onClick={() => keepCook({ ...cook, step: n < step ? n : n + 1 })}
              >
                <span className="rcbox" aria-hidden="true">
                  {n < step ? <Tick /> : n + 1}
                </span>
                <span>{durationParts(t).map((p, k) => (p.b ? <b key={k}>{p.t}</b> : <span key={k}>{p.t}</span>))}</span>
              </button>
            </li>
          ))}
        </ol>
      </section>
      <section className="card" aria-labelledby="rc-store">
        <h3 id="rc-store">{RECIPE_WORDS.storage}</h3>
        <p className="m0">{b.storage}</p>
        {r.rest.map((t) => (
          <p className="m0 muted rcrest" key={t}>
            {t}
          </p>
        ))}
      </section>
      <p className="rccredit">
        <b>{RECIPE_WORDS.creditHead}</b> {RECIPE_WORDS.creditBody}
      </p>
      {/* Only with food tracked (the page can stay open as tracking is switched off, here or on another phone). */}
      {logItOn() ? (
        <div className="rcadd">
          {done ? (
            <div className="rclogged">
              <p className="m0" role="status">
                <Tick />
                <span>
                  {done.slot
                    ? RECIPE_WORDS.loggedAs(slotName(done.slot, logMeals()).toLowerCase())
                    : RECIPE_WORDS.addedTotals}
                </span>
              </p>
              <button type="button" className="btn tonal" ref={undoBtn} onClick={() => A.unlogRecipe(done.undo)}>
                {RECIPE_WORDS.undo}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn"
              ref={logBtn}
              aria-haspopup="dialog"
              disabled={ps.over}
              onClick={() => openSheet({ k: 'logRecipe', code: d.code, meal, pct: size.pct })}
            >
              {RECIPE_WORDS.logIt}
            </button>
          )}
        </div>
      ) : null}
    </>
  );
}
