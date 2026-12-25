// Nutrition → Recipes (P4, 21 Dec 2026; the cookbook pass, UX review 23 Dec; the owner's mockup, 25 Dec: pick first,
// then the list; search behind the magnifier). Three screens, each an entry of its own so Back walks them:
//  * the Recipes page: the meal, one line of what already applies from your settings (with Change), a tile for All and
//    one for each dish family the meal has for your diet and allergies (biggest first; the small ones folded into
//    Something different), Or start from (30 min or less, Freezes, Before training: only those with a recipe; and Cook
//    with what I have, a sheet of things you have now, once the live import has its shop names), and Recent;
//  * the list (from a tile or a start chip): the filters on as chips with ×, the quick chips, "+ Add filter" (the Filters
//    sheet) and Clear all, then the recipes sized for your portion of the meal, "25 min · 610 kcal · 38 g protein"
//    (calories off: no kcal), 20 at a time with Show 20 more. The filters carry over between the page, its dishes and
//    the search (Filters, 25 Dec), and the page and the search show their chips too;
//  * the search (from the magnifier): names and ingredients, the meal on the Recipes page first, then the other meals.
// Their states: loading, offline (with Try again), nothing matches, diet and allergies leaving out most, and a figure
// not known. Opened from the Nutrition tab's book icon (food rework PR 3), which shows only once an import is live. A
// row opens the recipe's page (P5) at the size the list picked.
import { type ReactNode, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { FAMILIES, FUEL } from '../../shared/recipes/browse.ts';
import type { Meal } from '../../shared/recipes/types.ts';
import { FILTER_WORDS, LINE_MODERATE, LIST_WORDS, MEAL_WORDS } from '../../shared/recipes/words.ts';
import { NavBar } from '../components/NavBar.tsx';
import { ChevronLeft, ChevronRight, Search } from '../components/icons.tsx';
import { RadioGrid } from '../components/ui.tsx';
import { answersNow, dietNow } from '../lib/diet.ts';
import { leaveOutNow } from '../lib/foodprefs.ts';
import { cfg } from '../lib/docs.ts';
import {
  appliedChips,
  pageLine,
  caloriesOn,
  clearedFor,
  dietLine,
  dietMost,
  dishFilters,
  filterCount,
  footLine,
  keepList,
  keepOther,
  keptList,
  keptOther,
  type ListFilters,
  type ListRow,
  listFilters,
  listFrom,
  listSwitches,
  listTitle,
  listView,
  mealsNow,
  nextPage,
  noFilters,
  PAGE,
  pageFilters,
  pickTiles,
  recentCodes,
  recentRows,
  restoreList,
  rowParts,
  type SearchBody,
  type SearchOk,
  type SearchResult,
  keptIngredients,
  loadIngredients,
  searchBody,
  searchRecipes,
  searchWords,
  setListFilters,
  setListFrom,
  setPageMeal,
  setSearchWords,
  startChips,
} from '../lib/recipes.ts';
import { LARGEST_ROWS, largestBy, largestNeedsMore, noteLargest } from '../lib/largest.ts';
import { fetchRecipe, rememberRecipe, shownRecipe } from '../lib/recipepage.ts';
import { fuelLive } from '../lib/recipestatus.ts';
import { keptRecipe } from '../lib/recipestore.ts';
import { back, backTitle, claimFocus, go, openRecipe, openRecipeList, openSheet, ui } from '../lib/ui.ts';

const cap = (t: string): string => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;
/** Recent codes already fetched once this visit (one that failed isn't asked again until the app opens again). */
const triedRecent = new Set<string>();
/** The row last opened and where it was on screen, for Back to a kept list (see useList). */
let opened: { key: string; top: number } | null = null;
const noteOpened = (el: Element): void => {
  opened = { key: el.getAttribute('data-opener') ?? '', top: el.getBoundingClientRect().top };
};
// --- the filters: the chips over the list, the quick chips, Add filter and Clear all (Filters, 25 Dec) ---------------

/** The quick chips (UX review, 23 Dec; fewer since the Recipes page, 25 Dec): each on and off in one tap, in step with
 *  the Filters sheet. */
interface Quick {
  key: string;
  text: string;
  on: boolean;
  flip: () => ListFilters;
}
const QUICK_READY = 30;
function quickOf(f: ListFilters, fuel = fuelLive()): Quick[] {
  return [
    {
      key: 'q-30',
      text: LIST_WORDS.start.ready30,
      on: f.readyIn === QUICK_READY,
      flip: () => ({ ...f, readyIn: f.readyIn === QUICK_READY ? null : QUICK_READY }),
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
/** Where the focus goes once the row is drawn again: the button now at the place of the chip taken off (the next
 *  one, or "+ Add filter"), or "+ Add filter" after Clear all. Never nothing. */
let rowFocus: number | 'add' | null = null;
/** After the row is drawn: the button rowFocus names; with no row left (the Recipes page shows it only while a filter
 *  is on), the page's Change. */
function takeRowFocus(): void {
  const at = rowFocus;
  if (at === null) return;
  rowFocus = null;
  const all = [...document.querySelectorAll<HTMLButtonElement>('#app .rcchips button')],
    add = document.querySelector<HTMLButtonElement>('#app .rcchips .rfadd');
  const el = at === 'add' ? add : (all[Math.min(at, all.length - 1)] ?? add);
  (el ?? document.querySelector<HTMLButtonElement>('#app .rcapplied .textbtn'))?.focus();
}
/** The filters on, each a chip with × that takes it off (a leave-out word as "No mushroom"), the quick chips on the
 *  list, "+ Add filter" (the Filters sheet), and Clear all while anything was added. */
function FilterRow({ f, quick }: { f: ListFilters; quick: boolean }): ReactNode {
  const chips = appliedChips(f, quick),
    on = chips.length > 0 || filterCount(f) > 0;
  useLayoutEffect(takeRowFocus);
  return (
    <div className="rcfilters">
      <div className="chips tap rcchips">
        {chips.map((c, i) => (
          <button
            type="button"
            key={c.key}
            className={`chip on${c.avoid ? ' rfavoid' : ''}`}
            aria-label={`Remove ${c.text}`}
            onClick={() => {
              rowFocus = i;
              setListFilters(c.off);
            }}
          >
            {/* The × never on a line of its own (a long Cook with chip wraps). */}
            {c.text}
            {'\u00a0'}
            <span aria-hidden="true">×</span>
          </button>
        ))}
        {quick
          ? quickOf(f).map((c) => (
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
            ))
          : null}
        <button
          type="button"
          className="chip rfadd"
          aria-haspopup="dialog"
          aria-label={FILTER_WORDS.addFilter}
          data-opener="rfilters"
          onClick={() => openSheet({ k: 'recipeFilters' })}
        >
          <span aria-hidden="true">+ </span>
          {FILTER_WORDS.addFilter}
        </button>
      </div>
      {on ? (
        <button
          type="button"
          className="textbtn rcclearall"
          onClick={() => {
            rowFocus = 'add';
            setListFilters(clearedFor(f));
          }}
        >
          {FILTER_WORDS.clearAll}
        </button>
      ) : null}
    </div>
  );
}

// --- one search on screen: asked again on each change, kept for Back, 20 at a time ----------------------------------

interface Listed {
  res: SearchResult | null;
  busy: boolean;
  /** The answer on screen is for what is asked now (not the last meal's or words' while the new one is on its way). */
  current: boolean;
  /** Show 20 more: asking, what went wrong, or that the list started again (a page came from another order). */
  more: 'busy' | 'offline' | 'error' | 'again' | null;
  moreLine: string | null;
  showMore: () => Promise<void>;
  again: () => void;
}
/** The search for `key` (a search body as JSON; null asks nothing). Back from a recipe: the list as it was, drawn at
 *  once (so it comes back where it was scrolled to), not asked again. Each change asks again (words after a short
 *  pause); what was found stays on screen until the answer comes. */
function useList(key: string | null, pin = false): Listed {
  const kept = key ? keptList(key) : null;
  const [res, setRes] = useState<SearchResult | null>(() => kept),
    [busy, setBusy] = useState(() => !!key && kept === null),
    [tries, setTries] = useState(0),
    shownFor = useRef(kept ? key : ''),
    fromKept = useRef(kept !== null),
    [more, setMore] = useState<Listed['more']>(null),
    // The row to move the focus to once the page is drawn; which ask is the current one (a new search drops any
    // before it).
    focusRow = useRef<string | null>(null),
    asking = useRef(0);
  // Back to a kept list: the row opened goes back where it was on screen, whatever changed above it (Recent). After
  // the screen's own scroll is put back (App.tsx), hence the next frames.
  useLayoutEffect(() => {
    if (!fromKept.current) return;
    fromKept.current = false;
    // Used once: a later visit to a kept list (a tile tapped again) starts at its top.
    const o = opened;
    opened = null;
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
  // `tries` asks again with the same body (Try again).
  useEffect(() => {
    if (!key) {
      shownFor.current = '';
      setRes(null);
      setBusy(false);
      return undefined;
    }
    // Back to what is on screen (a change undone before its answer came): nothing to ask, nothing on its way.
    if (shownFor.current === key && !tries) {
      setBusy(false);
      return undefined;
    }
    const stop = new AbortController(),
      asked = JSON.parse(key) as SearchBody;
    setBusy(true);
    asking.current++;
    setMore(null);
    const t = setTimeout(
      async () => {
        const r = await searchRecipes(asked, stop.signal, { offset: 0 });
        if (stop.signal.aborted) return;
        // Only an answer that is drawn is what the screen shows for this key (and what Back keeps).
        shownFor.current = key;
        keepList(key, r, Date.now(), pin);
        // "Another snack" (PR 8): a meal whose recipes are all at their largest size is remembered on this phone. It
        // looks at the first 50, as before the list came 20 at a time: when this page can't settle it, it asks for them
        // itself, with the codes this list was asked with (the list's own pages don't change). Only a plain list for a
        // meal (the Recipes page's) says anything (largest.ts). Its answer is dropped if the diet, allergens, switches
        // or eating times change while it is on its way.
        if (r.k === 'ok') {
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
      asked.q ? 250 : 0,
    );
    return () => {
      clearTimeout(t);
      stop.abort();
    };
  }, [key, tries, pin]);
  const again = (): void => {
    setRes(null);
    setTries((n) => n + 1);
  };
  // Show 20 more: the next page, asked with the opened codes the list was asked with (so the order under it stays),
  // added to the list and kept for Back; the focus goes to the first new row. Not while a new search is on its way.
  // A page from another order (a new import, or a new week) starts the list again from the top, with a short line.
  const showMore = async (): Promise<void> => {
    if (!key || busy || res?.k !== 'ok' || more === 'busy') return;
    const id = ++asking.current,
      asked = JSON.parse(key) as SearchBody,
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
    keepList(key, next, Date.now(), pin);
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
  // What Show 20 more has to say: it couldn't load, or the list started again.
  const moreLine =
    more === 'offline'
      ? LIST_WORDS.offline
      : more === 'error'
        ? LIST_WORDS.error
        : more === 'again'
          ? LIST_WORDS.listChanged
          : null;
  return { res, busy, current: !!key && shownFor.current === key, more, moreLine, showMore, again };
}

/** Loading, offline (with Try again) or no recipes yet; null once there is a live list to draw. */
function ListState({ l }: { l: Listed }): ReactNode {
  const { res } = l;
  if (res === null) return <p className="muted rcstate">{LIST_WORDS.loading}</p>;
  if (res.k !== 'ok')
    return (
      <div className="callout rcstate">
        <p>{res.k === 'offline' ? LIST_WORDS.offline : LIST_WORDS.error}</p>
        <button type="button" className="btn tonal sm self-start" onClick={l.again}>
          {LIST_WORDS.tryAgain}
        </button>
      </div>
    );
  if (!res.live) return <p className="muted rcstate">{LIST_WORDS.notYet}</p>;
  return null;
}

/** One recipe's row: its name and figures for your portion; opens its page at the size the list picked. */
function RecipeRow({ r, sw, prefix, name }: { r: ListRow; sw: ListFilters['sw']; prefix: string; name?: string }) {
  const kcalOn = caloriesOn();
  return (
    <li className="row">
      <button
        type="button"
        className="rowbtn"
        data-opener={`${prefix}-${r.code}`}
        onClick={(e) => {
          noteOpened(e.currentTarget);
          openRecipe({
            code: r.code,
            meal: r.meal,
            sw: listSwitches(noFilters(r.meal, sw)),
            ...(r.pct !== null ? { pct: r.pct } : {}),
          });
        }}
      >
        <span className="lbl">
          <span className="what">{name ?? r.name}</span>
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
          {r.cook ? <small className="rccook">{LIST_WORDS.uses(r.cook.uses, r.cook.more)}</small> : null}
        </span>
        <ChevronRight />
      </button>
    </li>
  );
}

/** The rows of a list, Show 20 more, and the lines under them. */
function Rows({ l, a, body, sw }: { l: Listed; a: SearchOk['a']; body: SearchBody; sw: ListFilters['sw'] }) {
  const meal = body.filters.meal,
    asWritten = body.aim.by === 'none',
    unknown = a.rows.some((r) => r.figure_unknown || r.kcal === null || r.protein === null);
  return (
    <>
      {l.more === 'again' ? <small className="foot">{l.moreLine}</small> : null}
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group rclist" role="list">
        {a.rows.map((r) => (
          <RecipeRow key={r.code} r={r} sw={sw} prefix="rc" />
        ))}
      </ul>
      {a.rows.length < a.matched ? (
        <button
          type="button"
          className="btn tonal wide rcmore"
          aria-disabled={l.more === 'busy' || l.busy ? true : undefined}
          onClick={() => void l.showMore()}
        >
          {LIST_WORDS.more(Math.min(PAGE, a.matched - a.rows.length))}
        </button>
      ) : null}
      {l.more === 'offline' || l.more === 'error' ? <small className="foot">{l.moreLine}</small> : null}
      {footLine(a) ? <p className="foot rcfoot">{footLine(a)}</p> : null}
      {body.filters.fuel ? <small className="foot">{FILTER_WORDS.beforeTrainingLine}</small> : null}
      <small className="foot">{asWritten ? LIST_WORDS.footerAsWritten : LIST_WORDS.footer(MEAL_WORDS[meal])}</small>
      {unknown ? <small className="foot">{LIST_WORDS.notKnownNote}</small> : null}
    </>
  );
}

/** What the status line says for a list: loading, Show 20 more's line, or how many. */
function statusOf(l: Listed, count: (a: SearchOk['a']) => string): string {
  const a = l.res?.k === 'ok' ? l.res.a : null;
  if (l.busy && !l.res) return LIST_WORDS.loading;
  if (l.moreLine) return l.moreLine;
  if (!a) return '';
  return a.rows.length > PAGE ? LIST_WORDS.shownOf(a.rows.length, a.matched) : count(a);
}

/** The meal the Recipes page is on (the list's, picked by the time of day the first time), among the meals offered. */
const pageMeal = (): Meal => searchBody(listFilters(), '').filters.meal;
/** Cook with what I have: the meal's list (All, no start chip) with the things picked, the other filters on kept. */
export function openCookList(meal: Meal, cookWith: string[]): void {
  openList({ ...dishFilters(meal, {}, null), cookWith: [...cookWith] }, null);
}
/** Opens the list for a tile or a start chip, from the start. */
function openList(f: ListFilters, from: Parameters<typeof setListFrom>[1]): void {
  // A list opened afresh starts at its top, not at a recipe opened from it before.
  opened = null;
  setListFrom(f, from);
  openRecipeList(listView(f, from));
}

// --- the Recipes page -----------------------------------------------------------------------------------------------

export function RecipesPage(): ReactNode {
  const meal = pageMeal(),
    // The meal, with the filters on (Filters, 25 Dec: they carry over) and no dish; with none on, a plain list (for
    // Another snack).
    f = pageFilters(meal),
    body = searchBody(f, ''),
    key = JSON.stringify(body),
    l = useList(key, true),
    // Only the answer for this meal: the last meal's tiles go as soon as another is picked, so none is tapped by
    // mistake while its own answer is on its way.
    a = l.current && l.res?.k === 'ok' ? l.res.a : null,
    [, redraw] = useReducer((n: number) => n + 1, 0);
  // The last chip taken off the page's row (the row goes with it): the focus to Change.
  useLayoutEffect(takeRowFocus);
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
  const prefs = answersNow(cfg()),
    most = dietMost(a),
    tiles = a ? pickTiles(a.families, a.matched) : null,
    starts = a ? startChips(a.quick) : [],
    // Cook with what I have: once the live import's shop names are here (asked once a visit), and the meal has a recipe.
    [cookOn, setCookOn] = useState(() => !!keptIngredients()?.some((x) => !x.out)),
    cook = cookOn && !!a?.matched;
  useEffect(() => {
    let live = true;
    void loadIngredients().then((x) => {
      if (live) setCookOn(!!x?.some((y) => !y.out));
    });
    return () => {
      live = false;
    };
  }, []);
  return (
    <>
      <NavBar
        title={LIST_WORDS.title}
        trailing={
          <button
            type="button"
            className="iconbtn"
            aria-label={LIST_WORDS.search}
            data-opener="rsearch"
            onClick={() => {
              setSearchWords('');
              go('more', 'recipesearch');
            }}
          >
            <Search />
          </button>
        }
      />
      <div className="rcsegbox rcmeal">
        <RadioGrid
          className="seg tap"
          label={FILTER_WORDS.meal}
          items={mealsNow().map((m) => ({ v: m, l: cap(MEAL_WORDS[m]) }))}
          value={meal}
          onPick={(m) => setPageMeal(m)}
        />
      </div>
      <p className="rcapplied">
        <span>{pageLine(f)}</span>
        <button
          type="button"
          className="textbtn"
          aria-label={LIST_WORDS.changeLabel}
          data-opener="page-nutrition"
          onClick={() => go('more', 'nutrition')}
        >
          {LIST_WORDS.change}
        </button>
      </p>
      {appliedChips(f, false).length || filterCount(f) ? <FilterRow f={f} quick={false} /> : null}
      <p className="sr" role="status">
        {a ? LIST_WORDS.count(a.matched) : l.busy ? LIST_WORDS.loading : ''}
      </p>
      {l.res?.k === 'ok' && l.res.live && a && tiles ? (
        <>
          {most ? (
            <div className="callout rcstate">
              <p>
                <b>{LIST_WORDS.dietMost(most.out, most.total)}</b>
              </p>
              <p>
                {LIST_WORDS.left(most.left)} {dietLine(dietNow(cfg()), prefs.allergens, leaveOutNow())}
              </p>
            </div>
          ) : null}
          {a.matched ? (
            <section className="sgroup rckinds" aria-labelledby="rc-kind">
              <h2 className="over" id="rc-kind">
                {LIST_WORDS.whatKind(meal)}
              </h2>
              {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
              <ul className="rctiles" role="list">
                <li className="all">
                  <Tile
                    opener="rt-all"
                    name={LIST_WORDS.allOf(meal)}
                    n={tiles.all}
                    onOpen={() => openList(dishFilters(meal, {}, null), null)}
                  />
                </li>
                {tiles.tiles.map((t) => (
                  <li key={t.family}>
                    <Tile
                      opener={`rt-${t.family}`}
                      name={FAMILIES[t.family].name}
                      n={t.n}
                      onOpen={() => openList(dishFilters(meal, { family: t.family }, null), null)}
                    />
                  </li>
                ))}
                {tiles.other ? (
                  <li>
                    <Tile
                      opener="rt-other"
                      name={LIST_WORDS.other}
                      n={tiles.other.n}
                      onOpen={() => openList(dishFilters(meal, { families: tiles.other?.families ?? [] }, null), null)}
                    />
                  </li>
                ) : null}
              </ul>
            </section>
          ) : (
            <div className="callout rcstate">
              <p>{LIST_WORDS.none}</p>
            </div>
          )}
          {starts.length || cook ? (
            <section className="sgroup" aria-labelledby="rc-start">
              <h2 className="over" id="rc-start">
                {LIST_WORDS.startFrom}
              </h2>
              <div className="chips tap rcstarts">
                {starts.map((c) => (
                  <button
                    type="button"
                    key={c.key}
                    className="chip"
                    data-opener={`rs-${c.key}`}
                    onClick={() => openList(dishFilters(meal, {}, c.key), c.key)}
                  >
                    {c.text}
                  </button>
                ))}
                {cook ? (
                  <button
                    type="button"
                    className="chip"
                    data-opener="rs-cook"
                    aria-haspopup="dialog"
                    onClick={() => openSheet({ k: 'recipeCook', meal })}
                  >
                    {LIST_WORDS.cookStart}
                  </button>
                ) : null}
              </div>
            </section>
          ) : null}
          {recent.length ? (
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
        </>
      ) : l.res?.k === 'ok' && !l.current ? (
        <p className="muted rcstate">{LIST_WORDS.loading}</p>
      ) : (
        <ListState l={l} />
      )}
    </>
  );
}

/** A tile on the Recipes page: its words and how many recipes. */
function Tile({ opener, name, n, onOpen }: { opener: string; name: string; n: number; onOpen: () => void }) {
  return (
    <button type="button" className="rctile" data-opener={opener} onClick={onOpen}>
      <span className="what">{name}</span>
      <small>
        {n}
        <span className="sr"> {n === 1 ? 'recipe' : 'recipes'}</span>
      </small>
    </button>
  );
}

// --- the list -------------------------------------------------------------------------------------------------------

export function RecipeListPage(): ReactNode {
  // Reloaded, or opened from a link: the list its address names.
  restoreList(ui.recipeList);
  const f = listFilters(),
    body = searchBody(f, ''),
    meal = body.filters.meal,
    l = useList(JSON.stringify(body)),
    a = l.res?.k === 'ok' ? l.res.a : null,
    // With Cook with on and no other sort picked, the most of yours first.
    order = body.filters.cookWith && f.sort === 'fit' ? 'mine' : f.sort;
  return (
    <>
      <NavBar title={listTitle(f, listFrom())} />
      <FilterRow f={f} quick />
      <p className="sr" role="status">
        {statusOf(l, (x) => LIST_WORDS.bestFit(x.matched, meal, order))}
      </p>
      {l.res?.k === 'ok' && l.res.live && a ? (
        a.rows.length ? (
          <section className="sgroup" aria-labelledby="rc-h">
            <h2 className="over" id="rc-h">
              {LIST_WORDS.bestFit(a.matched, meal, order)}
            </h2>
            <Rows l={l} a={a} body={body} sw={f.sw} />
          </section>
        ) : (
          <div className="callout rcstate">
            <p>{LIST_WORDS.none}</p>
            {filterCount(f) > 0 ? (
              <button type="button" className="btn tonal sm self-start" onClick={() => setListFilters(clearedFor(f))}>
                {LIST_WORDS.clear}
              </button>
            ) : null}
          </div>
        )
      ) : (
        <ListState l={l} />
      )}
    </>
  );
}

// --- the search -----------------------------------------------------------------------------------------------------

/** How many of each other meal the search shows. */
const OTHER_ROWS = 5;

export function RecipeSearchPage(): ReactNode {
  const meal = pageMeal(),
    [text, setText] = useState(searchWords()),
    q = searchWords().trim(),
    // The filters on apply here too (Filters, 25 Dec), with no dish.
    pf = pageFilters(meal),
    body = searchBody(pf, q),
    l = useList(q ? JSON.stringify(body) : null),
    // Only the answer for the words in the box: old results never stand for new words.
    a = l.current && l.res?.k === 'ok' ? l.res.a : null,
    others = mealsNow().filter((m) => m !== meal),
    otherKey = q ? JSON.stringify([q, others.map((m) => searchBody(pageFilters(m), q))]) : '',
    // The other meals' rows, with the words they were found for.
    [other, setOther] = useState<{ key: string; rows: ListRow[] } | null>(() => {
      const k = keptOther(otherKey);
      return k ? { key: otherKey, rows: k } : null;
    }),
    otherRows = other && other.key === otherKey ? other.rows : null,
    box = useRef<HTMLInputElement>(null);
  // Opened from the magnifier: the box has the focus (ui.ts focusAfter leaves it there).
  useEffect(() => {
    if (box.current && !q) {
      box.current.focus();
      claimFocus(box.current);
    }
  }, [q]);
  // The other meals, a few each, a moment after typing stops. One that can't load is left out, and nothing is kept for
  // Back unless every meal answered, so they are asked again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked again only when the words or the meals change
  useEffect(() => {
    if (!otherKey) return undefined;
    const k = keptOther(otherKey);
    if (k) {
      setOther({ key: otherKey, rows: k });
      return undefined;
    }
    const stop = new AbortController();
    const t = setTimeout(async () => {
      const got = await Promise.all(
        others.map((m) => searchRecipes(searchBody(pageFilters(m), q), stop.signal, { offset: 0, limit: OTHER_ROWS })),
      );
      if (stop.signal.aborted) return;
      const rows = got.flatMap((r) => (r.k === 'ok' ? r.a.rows : []));
      keepOther(
        otherKey,
        rows,
        got.every((r) => r.k === 'ok'),
      );
      setOther({ key: otherKey, rows });
    }, 250);
    return () => {
      clearTimeout(t);
      stop.abort();
    };
  }, [otherKey]);
  const to = backTitle(),
    // Both answers in for these words, and neither found anything.
    none = !!a && !a.rows.length && otherRows !== null && !otherRows.length;
  return (
    <>
      <header className="navbar rcfindbar">
        <button
          type="button"
          className="iconbtn"
          aria-label={`Back to ${to}`}
          onClick={(e) => {
            if (e.detail < 2) back();
          }}
        >
          <ChevronLeft />
        </button>
        <h1 className="sr" tabIndex={-1}>
          {LIST_WORDS.search}
        </h1>
        <div className="frfind rcfind">
          <Search />
          <input
            ref={box}
            type="search"
            aria-label={LIST_WORDS.search}
            placeholder={LIST_WORDS.searchShort}
            autoComplete="off"
            enterKeyHint="search"
            maxLength={60}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setSearchWords(e.target.value);
            }}
          />
        </div>
      </header>
      <FilterRow f={pf} quick={false} />
      <p className="sr" role="status">
        {!q
          ? ''
          : none
            ? LIST_WORDS.none
            : a
              ? [
                  statusOf(l, (x) => LIST_WORDS.matchIn(meal, x.matched)),
                  ...(otherRows?.length ? [LIST_WORDS.inOther(otherRows.length)] : []),
                ].join(' · ')
              : l.busy
                ? LIST_WORDS.loading
                : ''}
      </p>
      {!q ? null : l.res?.k === 'ok' && l.res.live && a ? (
        <>
          {a.rows.length ? (
            <section className="sgroup" aria-labelledby="rc-h">
              <h2 className="over" id="rc-h">
                {LIST_WORDS.matchIn(meal, a.matched)}
              </h2>
              <Rows l={l} a={a} body={body} sw={pf.sw} />
            </section>
          ) : null}
          {otherRows?.length ? (
            <section className="sgroup" aria-labelledby="rc-other">
              <h2 className="over" id="rc-other">
                {LIST_WORDS.otherMeals}
              </h2>
              {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
              <ul className="rows group rcother" role="list">
                {otherRows.map((r) => (
                  <RecipeRow key={r.code} r={r} sw={pf.sw} prefix="ro" name={LIST_WORDS.inMeal(r.name, r.meal)} />
                ))}
              </ul>
            </section>
          ) : null}
          {none ? (
            <div className="callout rcstate">
              <p>{LIST_WORDS.none}</p>
            </div>
          ) : null}
        </>
      ) : l.res?.k === 'ok' && !l.current ? (
        <p className="muted rcstate">{LIST_WORDS.loading}</p>
      ) : (
        <ListState l={l} />
      )}
    </>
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
