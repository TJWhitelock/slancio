// Nutrition → Recipes (P4, 21 Dec 2026; the approved mockup, screen 1; the cookbook pass, UX review 23 Dec): a search
// box, the meal, quick chips (30 min, Vegetarian, Vegan, No-cook, Freezes, and Before training once the live recipes
// have one) beside Filters, the other filters on as chips, the Dish row (the meal's dish families with their counts,
// one at a time; 24 Dec), and the recipes sized for your portion of the meal: "25 min · 610 kcal · 38 g protein · Vegan" (calories off: no kcal). Its
// states: loading, offline (with Try again), nothing matches, diet and allergies leaving out most, and a figure not
// known. Opened from the Nutrition tab's book icon (food rework PR 3), which shows only once an import is live. A row opens the recipe's
// page (P5) at the size the list picked. The list comes 20 at a time, with Show 20 more (24 Dec).
import { type ReactNode, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { DIET_NAME } from '../../shared/model/diet.ts';
import { FOOD_SWITCHES } from '../../shared/model/foodprefs.ts';
import { CUISINES, FUEL } from '../../shared/recipes/browse.ts';
import type { DietFilter, NutrientFilter } from '../../shared/recipes/rules.ts';
import {
  FILTER_WORDS,
  LINE_MODERATE,
  LIST_WORDS,
  MEAL_WORDS,
  NUTRIENT_WORDS,
  SWITCH_WORDS,
} from '../../shared/recipes/words.ts';
import { NavBar } from '../components/NavBar.tsx';
import { ChevronRight, Search } from '../components/icons.tsx';
import { RadioGrid } from '../components/ui.tsx';
import { answersNow, dietNow } from '../lib/diet.ts';
import { leaveOutNow } from '../lib/foodprefs.ts';
import { cfg } from '../lib/docs.ts';
import {
  aimNow,
  caloriesOn,
  clearedFilters,
  dietChoices,
  dietLine,
  dietMost,
  dishChoices,
  type FilterNutrient,
  filterCount,
  footLine,
  keepList,
  keptList,
  type ListFilters,
  listFilters,
  listQuery,
  listSwitches,
  mealsNow,
  nextPage,
  PAGE,
  pruneCuisines,
  pruneFamily,
  recentCodes,
  recentRows,
  rowParts,
  type SearchAnswer,
  type SearchOk,
  type SearchResult,
  searchBody,
  searchRecipes,
  setListFilters,
  setListQuery,
  withMeal,
} from '../lib/recipes.ts';
import { LARGEST_ROWS, largestBy, largestNeedsMore, noteLargest } from '../lib/largest.ts';
import { fetchRecipe, rememberRecipe, shownRecipe } from '../lib/recipepage.ts';
import { fuelLive } from '../lib/recipestatus.ts';
import { keptRecipe } from '../lib/recipestore.ts';
import { go, openRecipe, openSheet } from '../lib/ui.ts';

const cap = (t: string): string => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;
/** Recent codes already fetched once this visit (one that failed isn't asked again until the app opens again). */
const triedRecent = new Set<string>();
/** The row last opened and where it was on screen, for Back to a kept list (see RecipesPage). */
let opened: { key: string; top: number } | null = null;
const noteOpened = (el: Element): void => {
  opened = { key: el.getAttribute('data-opener') ?? '', top: el.getBoundingClientRect().top };
};
/** A nutrient filter in words: "Protein at least 30 g", "Calories at most 600 kcal". */
export function nutrientText(f: NutrientFilter, lower = true): string {
  const name = NUTRIENT_WORDS[f.key as FilterNutrient] ?? f.key,
    unit = f.key === 'kcal' ? ' kcal' : ' g',
    at = f.atLeast !== undefined ? `${FILTER_WORDS.atLeast} ${f.atLeast}` : `${FILTER_WORDS.atMost} ${f.atMost}`;
  return `${name} ${lower ? at.toLowerCase() : at}${unit}`;
}
/** The quick chips beside Filters (UX review, 23 Dec): the common narrowings, each on and off in one tap. */
interface Quick {
  key: string;
  text: string;
  on: boolean;
  flip: () => ListFilters;
}
function quickOf(f: ListFilters, diets: readonly DietFilter[], fuel = fuelLive()): Quick[] {
  return [
    {
      key: 'q-30',
      text: `${QUICK_READY} min`,
      on: f.readyIn === QUICK_READY,
      flip: () => ({ ...f, readyIn: f.readyIn === QUICK_READY ? null : QUICK_READY }),
    },
    ...diets.map((d) => ({
      key: `q-${d}`,
      text: DIET_NAME[d],
      on: f.diet === d,
      flip: () => ({ ...f, diet: f.diet === d ? null : d }),
    })),
    {
      key: 'q-nocook',
      text: FILTER_WORDS.noCook,
      on: f.equipment === 'no-cook',
      flip: () => ({ ...f, equipment: f.equipment === 'no-cook' ? null : 'no-cook' }),
    },
    {
      key: 'q-freezes',
      text: FILTER_WORDS.freezes,
      on: f.keeps.includes('freezes'),
      flip: () => ({
        ...f,
        keeps: f.keeps.includes('freezes') ? f.keeps.filter((k) => k !== 'freezes') : [...f.keeps, 'freezes'],
      }),
    },
    // Before training (23 Dec): only once the live import has a pre-training recipe.
    ...(fuel
      ? [
          {
            key: 'q-fuel',
            text: FILTER_WORDS.beforeTraining,
            on: f.fuel,
            flip: () => ({ ...f, fuel: !f.fuel }),
          },
        ]
      : []),
  ];
}
const QUICK_READY = 30;
/** Each other filter on, as a chip that takes it off: the ones the quick chips don't show, and the list's switches. */
function chipsOf(f: ListFilters): { key: string; text: string; off: ListFilters }[] {
  const out: { key: string; text: string; off: ListFilters }[] = [];
  if (f.readyIn && f.readyIn !== QUICK_READY)
    out.push({ key: 'ready', text: `${FILTER_WORDS.readyIn} ${f.readyIn} min`, off: { ...f, readyIn: null } });
  for (const n of f.nutrients)
    out.push({
      key: `n-${n.key}`,
      text: nutrientText(n),
      off: { ...f, nutrients: f.nutrients.filter((x) => x !== n) },
    });
  for (const c of f.cuisines)
    out.push({ key: `c-${c}`, text: CUISINES[c], off: { ...f, cuisines: f.cuisines.filter((x) => x !== c) } });
  if (f.equipment === 'microwave-only')
    out.push({ key: 'eq', text: FILTER_WORDS.microwaveOnly, off: { ...f, equipment: null } });
  if (f.keeps.includes('packed-lunch'))
    out.push({
      key: 'k-packed-lunch',
      text: FILTER_WORDS.packedLunch,
      off: { ...f, keeps: f.keeps.filter((x) => x !== 'packed-lunch') },
    });
  const sw = listSwitches(f);
  for (const k of FOOD_SWITCHES)
    if (sw[k]) out.push({ key: `s-${k}`, text: SWITCH_WORDS[k].label, off: { ...f, sw: { ...f.sw, [k]: false } } });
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
    shownFor = useRef(keptList(key) ? key : ''),
    fromKept = useRef(keptList(key) !== null),
    answeredMeal = useRef(meal),
    // Show 20 more: asking, what went wrong, or that the list started again (a page came from another order); the row
    // to move the focus to once the page is drawn; which ask is the current one (a new search drops any before it).
    [more, setMore] = useState<'busy' | 'offline' | 'error' | 'again' | null>(null),
    focusRow = useRef<string | null>(null),
    asking = useRef(0),
    [, redraw] = useReducer((n: number) => n + 1, 0);
  // Recent, from the codes kept now and each recipe's copy on the phone (the page drawn this visit, or one added to a
  // day), within your diet and allergies. A recipe with no copy yet is fetched once, then shown.
  const codes = recentCodes(),
    recent = recentRows(
      codes,
      (c) => shownRecipe(c) ?? keptRecipe(c),
      dietNow(cfg()),
      answersNow(cfg()).allergens,
      leaveOutNow(),
    );
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked again only when the codes change
  useEffect(() => {
    const stop = new AbortController();
    for (const c of codes)
      if (!shownRecipe(c) && !keptRecipe(c) && !triedRecent.has(c)) {
        triedRecent.add(c);
        void fetchRecipe(c, stop.signal).then((r) => {
          if (r.k !== 'ok') return;
          rememberRecipe(r.r);
          if (!stop.signal.aborted) redraw();
        });
      }
    return () => stop.abort();
  }, [codes.join(' ')]);
  // Back to a kept list: the row opened goes back where it was on screen, whatever changed above it (Recent). After
  // the screen's own scroll is put back (App.tsx), hence the next frames.
  useLayoutEffect(() => {
    if (!fromKept.current) return;
    fromKept.current = false;
    const o = opened;
    if (!o) return;
    const fix = (): void => {
      const el = document.querySelector(`[data-opener="${o.key}"]`);
      if (el) window.scrollBy(0, el.getBoundingClientRect().top - o.top);
    };
    requestAnimationFrame(() => {
      fix();
      requestAnimationFrame(fix);
    });
  }, []);
  // Each change asks again (words after a short pause); what was found stays on screen until the answer comes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `tries` asks again with the same body (Try again)
  useEffect(() => {
    // Back to what is on screen (a change undone before its answer came): nothing to ask, nothing on its way.
    if (shownFor.current === key && !tries) {
      setBusy(false);
      return undefined;
    }
    const stop = new AbortController();
    setBusy(true);
    asking.current++;
    setMore(null);
    const t = setTimeout(
      async () => {
        const r = await searchRecipes(JSON.parse(key) as typeof body, stop.signal, { offset: 0 });
        if (stop.signal.aborted) return;
        // A new meal: the cuisines and the dish picked that it has none of go, quietly (with no words searched for),
        // before this answer is drawn: the list for what is left is asked for at once, and "No recipes match." for
        // the ones dropped never shows in between.
        const askedMeal = (JSON.parse(key) as typeof body).filters.meal;
        if (r.k === 'ok' && askedMeal !== answeredMeal.current) {
          answeredMeal.current = askedMeal;
          const was = listFilters(),
            c = listQuery().trim() ? null : pruneCuisines(was, r.a.cuisines),
            next = listQuery().trim() ? null : (pruneFamily(c ?? was, r.a.families) ?? c);
          if (next) {
            setListFilters(next);
            return;
          }
        }
        // Only an answer that is drawn is what the screen shows for this key (and what Back keeps).
        shownFor.current = key;
        keepList(key, r);
        // "Another snack" (PR 8): a meal whose recipes are all at their largest size is remembered on this phone. It
        // looks at the first 50, as before the list came 20 at a time: when this page can't settle it, it asks for them
        // itself, with the codes this list was asked with (the list's own pages don't change). Its answer is dropped
        // if the diet, allergens, switches or eating times change while it is on its way.
        if (r.k === 'ok') {
          const asked = JSON.parse(key) as typeof body;
          if (largestNeedsMore(asked, r.a)) {
            const by = largestBy();
            void searchRecipes(asked, undefined, { offset: 0, limit: LARGEST_ROWS, seen: r.seen }).then((x) => {
              if (x.k === 'ok') noteLargest(asked, x.a, by);
            });
          } else noteLargest(asked, r.a);
        }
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
  // Show 20 more: the next page, asked with the opened codes the list was asked with (so the order under it stays),
  // added to the list and kept for Back; the focus goes to the first new row. Not while a new search is on its way.
  // A page from another order (a new import, or a new week) starts the list again from the top, with a short line.
  const showMore = async (): Promise<void> => {
    if (busy || res?.k !== 'ok' || more === 'busy') return;
    const id = ++asking.current,
      asked = JSON.parse(key) as typeof body,
      from = res.a.rows.length;
    setMore('busy');
    const r = await searchRecipes(asked, undefined, { offset: from, seen: res.seen });
    // Another search since (the list changed, or Try again): this page isn't for it.
    if (id !== asking.current) return;
    if (r.k !== 'ok') {
      setMore(r.k);
      return;
    }
    const added = nextPage(res, r.a);
    let next: SearchOk;
    if (added) next = added;
    else {
      const top = await searchRecipes(asked, undefined, { offset: 0 });
      if (id !== asking.current) return;
      if (top.k !== 'ok') {
        setMore(top.k);
        return;
      }
      next = top;
    }
    keepList(key, next);
    focusRow.current = next.a.rows[added ? from : 0]?.code ?? null;
    setRes(next);
    setMore(added ? null : 'again');
  };
  useLayoutEffect(() => {
    const c = focusRow.current;
    if (!c) return;
    focusRow.current = null;
    document.querySelector<HTMLButtonElement>(`[data-opener="rc-${CSS.escape(c)}"]`)?.focus();
  });
  const chips = chipsOf(f),
    a = res?.k === 'ok' ? res.a : null,
    most = dietMost(a),
    prefs = answersNow(cfg()),
    unknown = !!a?.rows.some((r) => r.figure_unknown || r.kcal === null || r.protein === null),
    // What Show 20 more has to say: it couldn't load, or the list started again.
    moreLine =
      more === 'offline'
        ? LIST_WORDS.offline
        : more === 'error'
          ? LIST_WORDS.error
          : more === 'again'
            ? LIST_WORDS.listChanged
            : null;
  return (
    <>
      <NavBar title={LIST_WORDS.title} />
      <div className="frfind rcfind">
        <Search />
        <input
          type="search"
          aria-label={LIST_WORDS.search}
          placeholder={LIST_WORDS.searchShort}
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
      <div className="rcsegbox rcmeal">
        <RadioGrid
          className="seg tap"
          label={FILTER_WORDS.meal}
          items={mealsNow().map((m) => ({ v: m, l: cap(MEAL_WORDS[m]) }))}
          value={meal}
          onPick={(m) => setListFilters(withMeal(f, m))}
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
        {quickOf(f, dietChoices()).map((c) => (
          <button
            type="button"
            key={c.key}
            className={`chip${c.on ? ' on' : ''}`}
            aria-pressed={c.on}
            onClick={() => setListFilters(c.flip())}
          >
            {c.text}
            {c.on ? <span aria-hidden="true"> ×</span> : null}
          </button>
        ))}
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
      {a && (a.families.length || f.family) ? <DishRow f={f} families={a.families} /> : null}
      <p className="sr" role="status">
        {busy && !res
          ? LIST_WORDS.loading
          : moreLine
            ? moreLine
            : a
              ? a.rows.length > PAGE
                ? LIST_WORDS.shownOf(a.rows.length, a.matched)
                : LIST_WORDS.sized(a.matched)
              : ''}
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
                {LIST_WORDS.left(most.left)} {dietLine(dietNow(cfg()), prefs.allergens, leaveOutNow())}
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
          {recent.length && !q.trim() ? (
            <section className="sgroup" aria-labelledby="rc-recent">
              <h2 className="over" id="rc-recent">
                {LIST_WORDS.recent}
              </h2>
              {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
              <ul className="rows group rcrecent" role="list">
                {recent.map((r) => (
                  <li className="row" key={r.code}>
                    <button
                      type="button"
                      className="rowbtn"
                      data-opener={`rr-${r.code}`}
                      onClick={(e) => {
                        noteOpened(e.currentTarget);
                        openRecipe({ code: r.code, meal: r.meal, sw: listSwitches(f) });
                      }}
                    >
                      <span className="lbl">
                        <span className="what">{r.name}</span>
                      </span>
                      <ChevronRight />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {a?.rows.length ? (
            <section className="sgroup" aria-labelledby="rc-h">
              <h2 className="over" id="rc-h">
                {LIST_WORDS.sized(a.matched)}
              </h2>
              {more === 'again' ? <small className="foot">{moreLine}</small> : null}
              {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
              <ul className="rows group rclist" role="list">
                {a.rows.map((r) => (
                  <li className="row" key={r.code}>
                    <button
                      type="button"
                      className="rowbtn"
                      data-opener={`rc-${r.code}`}
                      onClick={(e) => {
                        noteOpened(e.currentTarget);
                        openRecipe({
                          code: r.code,
                          meal,
                          sw: listSwitches(f),
                          ...(r.pct !== null ? { pct: r.pct } : {}),
                        });
                      }}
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
                        {r.fuel ? <small>{FUEL[r.fuel].name}</small> : null}
                      </span>
                      <ChevronRight />
                    </button>
                  </li>
                ))}
              </ul>
              {a.rows.length < a.matched ? (
                <button
                  type="button"
                  className="btn tonal wide rcmore"
                  aria-disabled={more === 'busy' || busy ? true : undefined}
                  onClick={() => void showMore()}
                >
                  {LIST_WORDS.more(Math.min(PAGE, a.matched - a.rows.length))}
                </button>
              ) : null}
              {more === 'offline' || more === 'error' ? <small className="foot">{moreLine}</small> : null}
              {footLine(a) ? <p className="foot rcfoot">{footLine(a)}</p> : null}
              {body.filters.fuel ? <small className="foot">{FILTER_WORDS.beforeTrainingLine}</small> : null}
              <small className="foot">
                {asWritten ? LIST_WORDS.footerAsWritten : LIST_WORDS.footer(MEAL_WORDS[meal])}
              </small>
              {unknown ? <small className="foot">{LIST_WORDS.notKnownNote}</small> : null}
            </section>
          ) : (
            <div className="callout rcstate">
              <p>{LIST_WORDS.none}</p>
              {q.trim() ? (
                <button
                  type="button"
                  className="btn tonal sm self-start"
                  onClick={() => {
                    setText('');
                    setListQuery('');
                  }}
                >
                  {LIST_WORDS.clearSearch}
                </button>
              ) : null}
              {filterCount(f) > 0 ? (
                <button
                  type="button"
                  className="btn tonal sm self-start"
                  onClick={() => setListFilters({ ...clearedFilters(f.meal), family: f.family })}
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

/** The Dish row (owner's mockup, 24 Dec): All, then the dish families the meal has under everything else asked, each
 *  with how many recipes, biggest first; one at a time. One picked that the list no longer has stays, so it can be
 *  taken off. */
function DishRow({ f, families }: { f: ListFilters; families: SearchAnswer['families'] }): ReactNode {
  const items = dishChoices(f, families);
  // The dish picked is in sight: after Back, a new meal or new counts the row is drawn from its start, and one near the
  // end would be out of view. The row itself scrolls, never the page.
  const ref = useRef<HTMLDivElement>(null),
    order = items.map((x) => x.v).join(' ');
  // biome-ignore lint/correctness/useExhaustiveDependencies: again when the choice or the chips' order changes
  useLayoutEffect(() => {
    const row = ref.current?.querySelector<HTMLElement>('[role="radiogroup"]'),
      on = row?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!row || !on) return;
    const r = row.getBoundingClientRect(),
      c = on.getBoundingClientRect();
    // Out of sight, even in part: to the middle of the row.
    if (c.left < r.left || c.right > r.right) row.scrollLeft += c.left - r.left - (r.width - c.width) / 2;
  }, [f.family, order]);
  return (
    <div className="rcdish" ref={ref}>
      <p className="over" aria-hidden="true">
        {LIST_WORDS.dish}
      </p>
      <RadioGrid
        wrap
        className="chips scroll tap"
        label={LIST_WORDS.dish}
        items={items}
        value={f.family ?? 'all'}
        onPick={(v) => setListFilters({ ...f, family: v === 'all' ? null : v })}
      />
    </div>
  );
}

/** Diet and allergies, always on, in the Filters sheet: "Vegetarian, no peanuts. Change them in Settings ›
 *  Nutrition."; null when there are none. */
export function dietAlways(): string | null {
  const prefs = answersNow(cfg()),
    line = dietLine(dietNow(cfg()), prefs.allergens, leaveOutNow());
  // Nothing to say with diet Anything and no allergies (UX review, 23 Dec).
  return line ? `${line} ${LIST_WORDS.changeThem}` : null;
}
