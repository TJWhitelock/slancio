// Nutrition → Recipes (P4, 21 Dec 2026; the approved mockup, screen 1): a search box, the filters on as chips,
// and the recipes sized for your portion of the meal: "610 kcal · 38 g protein · 25 min" (calories off: no kcal). Its
// states: loading, offline (with Try again), nothing matches, diet and allergies leaving out most, and a figure not
// known. Opened from the Nutrition tab's book icon (food rework PR 3), which shows only once an import is live. A row opens the recipe's
// page (P5) at the size the list picked.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { NutrientFilter } from '../../shared/recipes/rules.ts';
import { FILTER_WORDS, LINE_MODERATE, LIST_WORDS, MEAL_WORDS, NUTRIENT_WORDS } from '../../shared/recipes/words.ts';
import { NavBar } from '../components/NavBar.tsx';
import { ChevronRight, Search } from '../components/icons.tsx';
import { answersNow, dietNow } from '../lib/diet.ts';
import { cfg } from '../lib/docs.ts';
import {
  aimNow,
  caloriesOn,
  cappedLine,
  dietLine,
  dietMost,
  type FilterNutrient,
  filterCount,
  keepList,
  keptList,
  type ListFilters,
  listFilters,
  listQuery,
  noFilters,
  rowParts,
  type SearchResult,
  searchBody,
  searchRecipes,
  setListFilters,
  setListQuery,
} from '../lib/recipes.ts';
import { noteLargest } from '../lib/largest.ts';
import { go, openRecipe, openSheet } from '../lib/ui.ts';

const cap = (t: string): string => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;
/** A nutrient filter in words: "Protein at least 30 g", "Calories at most 600 kcal". */
export function nutrientText(f: NutrientFilter, lower = true): string {
  const name = NUTRIENT_WORDS[f.key as FilterNutrient] ?? f.key,
    unit = f.key === 'kcal' ? ' kcal' : ' g',
    at = f.atLeast !== undefined ? `${FILTER_WORDS.atLeast} ${f.atLeast}` : `${FILTER_WORDS.atMost} ${f.atMost}`;
  return `${name} ${lower ? at.toLowerCase() : at}${unit}`;
}
/** Each filter on, as a chip that takes it off (the meal is always on: its chip opens the Filters sheet). */
function chipsOf(f: ListFilters): { key: string; text: string; off: ListFilters }[] {
  const out: { key: string; text: string; off: ListFilters }[] = [];
  if (f.readyIn)
    out.push({ key: 'ready', text: `${FILTER_WORDS.readyIn} ${f.readyIn} min`, off: { ...f, readyIn: null } });
  for (const n of f.nutrients)
    out.push({
      key: `n-${n.key}`,
      text: nutrientText(n),
      off: { ...f, nutrients: f.nutrients.filter((x) => x !== n) },
    });
  if (f.equipment)
    out.push({
      key: 'eq',
      text: f.equipment === 'no-cook' ? FILTER_WORDS.noCook : FILTER_WORDS.microwaveOnly,
      off: { ...f, equipment: null },
    });
  for (const k of f.keeps)
    out.push({
      key: `k-${k}`,
      text: k === 'freezes' ? FILTER_WORDS.freezes : FILTER_WORDS.packedLunch,
      off: { ...f, keeps: f.keeps.filter((x) => x !== k) },
    });
  return out;
}

export function RecipesPage(): ReactNode {
  const f = listFilters(),
    q = listQuery(),
    body = searchBody(f, q),
    key = JSON.stringify(body),
    kcalOn = caloriesOn(),
    meal = body.filters.meal,
    asWritten = aimNow(meal).by === 'none';
  // Back from a recipe: the list as it was, drawn at once (so it comes back where it was scrolled to), not asked again.
  const [res, setRes] = useState<SearchResult | null>(() => keptList(key)),
    [busy, setBusy] = useState(() => keptList(key) === null),
    [tries, setTries] = useState(0),
    [text, setText] = useState(q),
    shownFor = useRef(keptList(key) ? key : '');
  // Each change asks again (words after a short pause); what was found stays on screen until the answer comes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `tries` asks again with the same body (Try again)
  useEffect(() => {
    if (shownFor.current === key && !tries) return undefined;
    const stop = new AbortController();
    setBusy(true);
    const t = setTimeout(
      async () => {
        const r = await searchRecipes(JSON.parse(key) as typeof body, stop.signal);
        if (stop.signal.aborted) return;
        shownFor.current = key;
        keepList(key, r);
        // "Another snack" (PR 8): a meal whose recipes are all at their largest size is remembered on this phone.
        if (r.k === 'ok') noteLargest(JSON.parse(key) as typeof body, r.a);
        setRes(r);
        setBusy(false);
      },
      text.trim() ? 250 : 0,
    );
    return () => {
      clearTimeout(t);
      stop.abort();
    };
  }, [key, tries]);
  const again = (): void => {
    setRes(null);
    setTries((n) => n + 1);
  };
  const chips = chipsOf(f),
    a = res?.k === 'ok' ? res.a : null,
    most = dietMost(a),
    prefs = answersNow(cfg()),
    unknown = !!a?.rows.some((r) => r.figure_unknown || r.kcal === null || r.protein === null);
  return (
    <>
      <NavBar title={LIST_WORDS.title} />
      <div className="frfind rcfind">
        <Search />
        <input
          type="search"
          aria-label={LIST_WORDS.search}
          placeholder={LIST_WORDS.search}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={60}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setListQuery(e.target.value);
          }}
        />
      </div>
      <div className="chips tap rcchips">
        <button
          type="button"
          className="chip"
          aria-haspopup="dialog"
          data-opener="rfilters"
          onClick={() => openSheet({ k: 'recipeFilters' })}
        >
          {LIST_WORDS.filters(filterCount(f))}
        </button>
        <button
          type="button"
          className="chip"
          aria-haspopup="dialog"
          aria-label={`${cap(MEAL_WORDS[meal])}: change in Filters`}
          onClick={() => openSheet({ k: 'recipeFilters' })}
        >
          {cap(MEAL_WORDS[meal])}
        </button>
        {chips.map((c) => (
          <button
            type="button"
            key={c.key}
            className="chip"
            aria-label={`Remove ${c.text}`}
            onClick={() => setListFilters(c.off)}
          >
            {c.text} <span aria-hidden="true">×</span>
          </button>
        ))}
      </div>
      <p className="sr" role="status">
        {busy && !res ? LIST_WORDS.loading : a ? LIST_WORDS.sized(a.matched) : ''}
      </p>
      {res === null ? (
        <p className="muted rcstate">{LIST_WORDS.loading}</p>
      ) : res.k !== 'ok' ? (
        <div className="callout rcstate">
          <p>{res.k === 'offline' ? LIST_WORDS.offline : LIST_WORDS.error}</p>
          <button type="button" className="btn tonal sm self-start" onClick={again}>
            {LIST_WORDS.tryAgain}
          </button>
        </div>
      ) : !res.live ? (
        <p className="muted rcstate">{LIST_WORDS.notYet}</p>
      ) : (
        <>
          {most ? (
            <div className="callout rcstate">
              <p>
                <b>{LIST_WORDS.dietMost(most.out, most.total)}</b>
              </p>
              <p>
                {LIST_WORDS.left(most.left)} {dietLine(dietNow(cfg()), prefs.allergens)}
              </p>
              <button
                type="button"
                className="btn tonal sm self-start"
                data-opener="page-nutrition"
                onClick={() => go('more', 'nutrition')}
              >
                {LIST_WORDS.mealPrefs}
              </button>
            </div>
          ) : null}
          {a?.rows.length ? (
            <section className="sgroup" aria-labelledby="rc-h">
              <h2 className="over" id="rc-h">
                {LIST_WORDS.sized(a.matched)}
              </h2>
              {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
              <ul className="rows group rclist" role="list">
                {a.rows.map((r) => (
                  <li className="row" key={r.code}>
                    <button
                      type="button"
                      className="rowbtn"
                      data-opener={`rc-${r.code}`}
                      onClick={() => openRecipe({ code: r.code, meal, ...(r.pct !== null ? { pct: r.pct } : {}) })}
                    >
                      <span className="lbl">
                        <span className="what">{r.name}</span>
                        <small className="num">
                          {rowParts(r, kcalOn).map((p, i) => (
                            <span key={p.t} className={p.unknown ? 'rcunk' : undefined}>
                              {i ? ' · ' : ''}
                              {p.t}
                            </span>
                          ))}
                        </small>
                        {r.over_moderate ? <small>{LINE_MODERATE}</small> : null}
                      </span>
                      <ChevronRight />
                    </button>
                  </li>
                ))}
              </ul>
              {cappedLine(a) ? <small className="foot">{cappedLine(a)}</small> : null}
              <small className="foot">
                {asWritten ? LIST_WORDS.footerAsWritten : LIST_WORDS.footer(MEAL_WORDS[meal])}
              </small>
              {unknown ? <small className="foot">{LIST_WORDS.notKnownNote}</small> : null}
            </section>
          ) : (
            <div className="callout rcstate">
              <p>{LIST_WORDS.none}</p>
              {filterCount(f) > 1 ? (
                <button
                  type="button"
                  className="btn tonal sm self-start"
                  onClick={() => setListFilters(noFilters(f.meal))}
                >
                  {LIST_WORDS.clear}
                </button>
              ) : null}
            </div>
          )}
        </>
      )}
    </>
  );
}

/** Diet and allergies, always on, in the Filters sheet: "Vegetarian, no peanuts. Change them in Settings ›
 *  Nutrition." */
export function dietAlways(): string {
  const prefs = answersNow(cfg()),
    line = dietLine(dietNow(cfg()), prefs.allergens) || 'Anything.';
  return `${line} ${LIST_WORDS.changeThem}`;
}
