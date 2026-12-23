// Nutrition → Recipes (the book icon) → a recipe (P5, 21 Dec 2026; the approved mockup, screen 3): "Your dinner"
// figures for your portion, Smaller | Larger through the sizes within your caps, Portions 1 · 2 · 4 (times and pan sizes
// stay for one portion), the allergens from its ingredients and "Check labels", the ingredients, method, storage and
// what to do with the rest of a pack, the Slancio kitchen and CoFID licence credit, and Log it fixed at the bottom (food
// rework PR 3, 22 Dec: one of today's meals, the size shown). Opened from a row of the Recipes list, or from a meal's
// sheet ("See the recipe", a recipe added to a day before PR 3) with the size and portions added; an added recipe opens
// from this phone's copy when there is no connection.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { today } from '../../shared/model/dates.ts';
import { slotName } from '../../shared/model/defaults.ts';
import { LINE_PORTIONS, RECIPE_WORDS } from '../../shared/recipes/words.ts';
import { NavBar } from '../components/NavBar.tsx';
import { Info, Tick } from '../components/icons.tsx';
import { RadioGrid } from '../components/ui.tsx';
import * as A from '../lib/actions.ts';
import { answersNow } from '../lib/diet.ts';
import { cfg } from '../lib/docs.ts';
import {
  allergenLines,
  fetchRecipe,
  figures,
  metaLine,
  nearestIndex,
  pageSizes,
  type RecipeData,
  type RecipeResult,
  recipeLogged,
  rememberRecipe,
  setRecipeLogged,
  rendered,
  yourMeal,
} from '../lib/recipepage.ts';
import { logItOn, logMeals } from '../lib/recipes.ts';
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
      if (out.k === 'ok') rememberRecipe(out.r);
      setRes(out);
    });
    return () => stop.abort();
  }, [code, tries]);
  return (
    <>
      <NavBar title="Recipe" />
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

const PORTIONS = [1, 2, 4] as const;

function RecipeShown({ d, v }: { d: RecipeData; v: RecipeView }): ReactNode {
  const b = d.body,
    meal = v.meal ?? b.meal,
    ps = pageSizes(d, meal, v.sw),
    many = b.portions.length > 1;
  const [i, setI] = useState(() => (v.pct !== undefined && !ps.over ? nearestIndex(ps, v.pct) : ps.at)),
    [portions, setPortions] = useState<1 | 2 | 4>(() => (many && v.portions ? v.portions : 1));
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
    figs = figures(size);
  return (
    <>
      <div className="rchead">
        <h2 className="rcname">{b.name}</h2>
        <small>{metaLine(b)}</small>
      </div>
      <section className="card rcfig" aria-labelledby="rc-your">
        <h3 className="over" id="rc-your">
          {yourMeal(meal)}
        </h3>
        {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
        <ul className="rcgrid" role="list" aria-live="polite">
          {figs.map((f) => (
            <li key={f.key}>
              <b className="num">{f.value}</b>
              <small>{f.label}</small>
            </li>
          ))}
        </ul>
        {line ? (
          <p className={`rcwhy${line.sized ? ' sized' : ''}`}>
            {line.sized ? <Tick /> : <Info />}
            <span>{line.t}</span>
          </p>
        ) : null}
        <div className="rcstep">
          <button type="button" className="btn tonal" disabled={at <= 0} onClick={() => setI(at - 1)}>
            {RECIPE_WORDS.smaller}
          </button>
          <button type="button" className="btn tonal" disabled={at >= ps.list.length - 1} onClick={() => setI(at + 1)}>
            {RECIPE_WORDS.larger}
          </button>
        </div>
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
          {r.ingredients.map((x) => (
            <li className="row" key={x.key}>
              <span className="lbl">
                <span className="what">{x.name}</span>
                <small>{x.measure}</small>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="card" aria-labelledby="rc-method">
        <h3 id="rc-method">{RECIPE_WORDS.method}</h3>
        <ol className="rcmethod">
          {r.steps.map((s, n) => (
            <li key={n}>{s}</li>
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
