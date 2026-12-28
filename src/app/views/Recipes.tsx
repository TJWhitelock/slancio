// Nutrition → Recipes (P4, 21 Dec 2026; the cookbook pass, UX review 23 Dec; the owner's mockup, 25 Dec; batch H, 28 Dec:
// list first). Three screens, each an entry of its own so Back walks them:
//  * the Recipes page is the list: a search box ("Name or ingredient", which opens the search), the meal, one row of
//    chips that wraps (Filters, Saved, 30 min or less, Freezes, Before training, Kind, then each filter on with ×),
//    the line of what applies from Settings only when it says more than the sizing (with Nutrition settings), the
//    heading ("59 breakfasts · sized for yours"), short Logged before and Recent rows while nothing narrows the list
//    (each only when it has something), then the recipes, 20 at a time with Show 20 more. Each row: its name; time ·
//    kcal · protein for your portion (calories off: no kcal); a muted line for its kind;
//  * Logged before and Recent: the meal's recipes logged with Log it (each with the day last logged) or opened lately
//    (up to 10), the latest first, each sized for your portion;
//  * the search: names and ingredients, the meal on the Recipes page first, then the other meals.
// Their states: loading, offline (with Try again), nothing matches, diet and allergies leaving out most, and a figure
// not known. Opened from the Nutrition tab's book icon (food rework PR 3), which shows only once an import is live. A
// row opens the recipe's page (P5) at the size the list picked. An old list's address (a dish, Something different,
// a start chip: 25 Dec) opens the Recipes page with the same filters.
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fmtD } from '../../shared/model/dates.ts';
import { FAMILIES, FUEL } from '../../shared/recipes/browse.ts';
import type { Meal } from '../../shared/recipes/types.ts';
import { FILTER_WORDS, LINE_MODERATE, LIST_WORDS, MEAL_WORDS } from '../../shared/recipes/words.ts';
import { NavBar } from '../components/NavBar.tsx';
import { ChevronDown, ChevronLeft, ChevronRight, Search, Sliders } from '../components/icons.tsx';
import { RadioGrid } from '../components/ui.tsx';
import { answersNow, dietNow } from '../lib/diet.ts';
import { leaveOutNow } from '../lib/foodprefs.ts';
import { cfg } from '../lib/docs.ts';
import {
  appliedChips,
  caloriesOn,
  clearedFor,
  dietLine,
  dietMost,
  filterCount,
  footLine,
  inOrder,
  keepList,
  keepOther,
  keptList,
  keptOther,
  type ListFilters,
  type ListRow,
  listFilters,
  listHeading,
  listSwitches,
  loggedFor,
  mealsNow,
  nextPage,
  noFilters,
  PAGE,
  pageLine,
  recentFor,
  rowParts,
  type SearchBody,
  type SearchOk,
  type SearchResult,
  searchBody,
  searchRecipes,
  searchWords,
  setListFilters,
  setPageMeal,
  setSearchWords,
  takeLink,
} from '../lib/recipes.ts';
import { LARGEST_ROWS, largestBy, largestNeedsMore, noteLargest } from '../lib/largest.ts';
import { fuelLive } from '../lib/recipestatus.ts';
import {
  back,
  backTitle,
  claimFocus,
  go,
  openRecipe,
  openRecipeList,
  openSheet,
  type RecipeListView,
  ui,
} from '../lib/ui.ts';

const cap = (t: string): string => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;
/** The row last opened and where it was on screen, for Back to a kept list (see useList). */
let opened: { key: string; top: number } | null = null;
const noteOpened = (el: Element): void => {
  opened = { key: el.getAttribute('data-opener') ?? '', top: el.getBoundingClientRect().top };
};
// --- the chips: Filters, the quick chips, Kind, the filters on with ×, and Clear all (Filters, 25 Dec; 28 Dec) -------

/** The quick chips (UX review, 23 Dec; Saved, 28 Dec): each on and off in one tap, in step with the Filters sheet. */
interface Quick {
  key: string;
  text: string;
  on: boolean;
  flip: () => ListFilters;
}
const QUICK_READY = 30;
function quickOf(f: ListFilters, fuel = fuelLive()): Quick[] {
  return [
    { key: 'q-saved', text: LIST_WORDS.saved, on: f.saved, flip: () => ({ ...f, saved: !f.saved }) },
    {
      key: 'q-30',
      text: LIST_WORDS.ready30,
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
 *  one, or the one before when it was the last), or Filters after Clear all. Never nothing. */
let rowFocus: number | 'filters' | null = null;
function takeRowFocus(): void {
  const at = rowFocus;
  if (at === null) return;
  rowFocus = null;
  const all = [...document.querySelectorAll<HTMLButtonElement>('#app .rcchips button')],
    filters = document.querySelector<HTMLButtonElement>('#app .rcchips .rfadd');
  (at === 'filters' ? filters : (all[Math.min(at, all.length - 1)] ?? filters))?.focus();
}
/** The row of chips, which wraps (never scrolls sideways): Filters (the sheet), on the Recipes page the quick chips and
 *  Kind (its sheet), then each filter on as a chip with × that takes it off (a leave-out word as "No mushroom"); Clear
 *  all while anything was added. */
function FilterRow({ f, page }: { f: ListFilters; page: boolean }): ReactNode {
  const chips = appliedChips(f, page),
    on = chips.length > 0 || filterCount(f) > 0;
  useLayoutEffect(takeRowFocus);
  return (
    <div className="rcfilters">
      <div className="chips tap rcchips">
        <button
          type="button"
          className="chip rfadd"
          aria-haspopup="dialog"
          data-opener="rfilters"
          onClick={() => openSheet({ k: 'recipeFilters' })}
        >
          <Sliders />
          {FILTER_WORDS.title}
        </button>
        {page
          ? quickOf(f).map((c) => (
              <button
                type="button"
                key={c.key}
                className={`chip${c.on ? ' on' : ''}`}
                aria-pressed={c.on}
                onClick={() => setListFilters(c.flip())}
              >
                {c.text}
                {c.on ? <span aria-hidden="true">{'\u00a0'}×</span> : null}
              </button>
            ))
          : null}
        {page ? (
          <button
            type="button"
            className={`chip rfkind${f.families.length ? ' on' : ''}`}
            aria-haspopup="dialog"
            data-opener="rkind"
            onClick={() => openSheet({ k: 'recipeKind' })}
          >
            {LIST_WORDS.kind}
            <ChevronDown />
          </button>
        ) : null}
        {chips.map((c) => (
          <button
            type="button"
            key={c.key}
            className={`chip on${c.avoid ? ' rfavoid' : ''}`}
            aria-label={`Remove ${c.text}`}
            onClick={(e) => {
              rowFocus = [...document.querySelectorAll('#app .rcchips button')].indexOf(e.currentTarget);
              setListFilters(c.off);
            }}
          >
            {/* The × never on a line of its own (a long chip wraps). */}
            {c.text}
            {'\u00a0'}
            <span aria-hidden="true">×</span>
          </button>
        ))}
      </div>
      {on ? (
        <button
          type="button"
          className="textbtn rcclearall"
          onClick={() => {
            rowFocus = 'filters';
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
  /** The key of the answer on screen (what it was asked with), '' for none. */
  shown: string;
}
/** The search for `key` (a search body as JSON; null asks nothing). Back from a recipe: the list as it was, drawn at
 *  once (so it comes back where it was scrolled to), not asked again. Each change asks again (words after a short
 *  pause); what was found stays on screen until the answer comes. */
/** `limit`: the whole list in one answer (Logged before and Recent, at most 50), not a page of 20. */
function useList(key: string | null, pin = false, limit?: number): Listed {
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
        const r = await searchRecipes(asked, stop.signal, { offset: 0, ...(limit ? { limit } : {}) });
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
  }, [key, tries, pin, limit]);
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
  return {
    res,
    busy,
    current: !!key && shownFor.current === key,
    more,
    moreLine,
    showMore,
    again,
    shown: shownFor.current ?? '',
  };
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

/** One recipe's row: its name, its figures for your portion and its kind; opens its page at the size the list
 *  picked. `extra`: a line of its own (Logged before's day). */
function RecipeRow(p: { r: ListRow; sw: ListFilters['sw']; prefix: string; name?: string; extra?: string }) {
  const { r } = p,
    kcalOn = caloriesOn(),
    // The kind line (28 Dec): its kind, Freezes, and a pre-training recipe's band.
    kind = [
      r.family ? FAMILIES[r.family].name : null,
      r.freezes ? FILTER_WORDS.freezes : null,
      r.fuel ? FUEL[r.fuel].name : null,
    ]
      .filter(Boolean)
      .join(' · ');
  return (
    <li className="row">
      <button
        type="button"
        className="rowbtn"
        data-opener={`${p.prefix}-${r.code}`}
        onClick={(e) => {
          noteOpened(e.currentTarget);
          openRecipe({
            code: r.code,
            meal: r.meal,
            sw: listSwitches(noFilters(r.meal, p.sw)),
            ...(r.pct !== null ? { pct: r.pct } : {}),
          });
        }}
      >
        <span className="lbl">
          <span className="what">{p.name ?? r.name}</span>
          <small className="num">
            {rowParts(r, kcalOn).map((x, i) => (
              <span key={x.t} className={x.unknown ? 'rcunk' : undefined}>
                {i ? ' · ' : ''}
                {x.t}
              </span>
            ))}
          </small>
          {kind ? <small className="rckind">{kind}</small> : null}
          {r.over_moderate ? <small>{LINE_MODERATE}</small> : null}
          {p.extra ? <small className="rckind">{p.extra}</small> : null}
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

/** The meal the Recipes page is on (picked by the time of day the first time), among the meals offered. */
const pageMeal = (): Meal => searchBody(listFilters(), '').filters.meal;
/** The meal an answer on screen was asked for, from its key (a search body as JSON). */
const shownMeal = (key: string): Meal | null => (key ? (JSON.parse(key) as SearchBody).filters.meal : null);
/** Logged before's and Recent's codes for a meal, the latest first. */
const listCodes = (of: RecipeListView['of'], meal: Meal): string[] =>
  of === 'logged' ? loggedFor(meal).map((x) => x.c) : recentFor(meal);
/** The list as it was when opened: a recipe opened from it (first in Recent now) never reorders it under Back. A
 *  reload or a link starts from the codes as they are. */
let listShown: (RecipeListView & { codes: string[] }) | null = null;
const shownCodes = (v: RecipeListView): string[] =>
  listShown && listShown.meal === v.meal && listShown.of === v.of ? listShown.codes : listCodes(v.of, v.meal);

// --- the Recipes page: the list (28 Dec) -----------------------------------------------------------------------------

export function RecipesPage(): ReactNode {
  // Opened from an old list's address: its filters, once, before anything is drawn.
  if (ui.recipeLink) {
    takeLink(ui.recipeLink);
    ui.recipeLink = null;
  }
  const meal = pageMeal(),
    f = { ...listFilters(), meal },
    body = searchBody(f, ''),
    key = JSON.stringify(body),
    l = useList(key, true),
    // The last meal's rows go as soon as another is picked, so none is tapped by mistake while its own answer is on
    // its way; a filter changed keeps the meal's rows on screen meanwhile (Show 20 more waits for the new list).
    a = l.res?.k === 'ok' && (l.current || shownMeal(l.shown) === meal) ? l.res.a : null,
    asWritten = body.aim.by === 'none',
    applied = pageLine(f),
    most = dietMost(a),
    prefs = answersNow(cfg()),
    // Logged before and Recent: only while nothing narrows the list, each only when it has something.
    plain = filterCount(f) === 0,
    marks = plain
      ? (['logged', 'recent'] as const).filter((of) => listCodes(of, meal).length > 0)
      : ([] as RecipeListView['of'][]),
    heading = (x: SearchOk['a']): string => listHeading(x.matched, meal, asWritten, f.sort);
  return (
    <>
      <NavBar title={LIST_WORDS.title} />
      <button
        type="button"
        className="rcfindbtn"
        aria-label={LIST_WORDS.findLabel}
        data-opener="rsearch"
        onClick={() => {
          setSearchWords('');
          go('more', 'recipesearch');
        }}
      >
        <Search />
        <span>{LIST_WORDS.findBox}</span>
      </button>
      <div className="rcsegbox rcmeal">
        <RadioGrid
          className="seg tap"
          label={FILTER_WORDS.meal}
          items={mealsNow().map((m) => ({ v: m, l: cap(MEAL_WORDS[m]) }))}
          value={meal}
          onPick={(m) => setPageMeal(m)}
        />
      </div>
      <FilterRow f={f} page />
      {applied ? (
        <p className="rcapplied">
          <span>{applied}</span>
          <button
            type="button"
            className="textbtn"
            data-opener="page-nutrition"
            onClick={() => go('more', 'nutrition')}
          >
            {LIST_WORDS.nutritionSettings}
          </button>
        </p>
      ) : null}
      <p className="sr" role="status">
        {a && l.current ? statusOf(l, heading) : l.busy ? LIST_WORDS.loading : ''}
      </p>
      {marks.length ? (
        // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
        <ul className="rows group rcmarks" role="list">
          {marks.map((of) => (
            <li className="row" key={of}>
              <button
                type="button"
                className="rowbtn"
                data-opener={`rm-${of}`}
                onClick={() => {
                  opened = null;
                  listShown = { meal, of, codes: listCodes(of, meal) };
                  openRecipeList({ meal, of });
                }}
              >
                <span className="lbl">
                  <span className="what">{of === 'logged' ? LIST_WORDS.loggedBefore : LIST_WORDS.recent}</span>
                </span>
                <ChevronRight />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {l.res?.k === 'ok' && l.res.live && a ? (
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
          {a.rows.length ? (
            <section className="sgroup" aria-labelledby="rc-h">
              <h2 className="over" id="rc-h">
                {heading(a)}
              </h2>
              <Rows l={l} a={a} body={body} sw={f.sw} />
            </section>
          ) : (
            <div className="callout rcstate">
              <p>{LIST_WORDS.none}</p>
              {filterCount(f) > 0 ? (
                <button
                  type="button"
                  className="btn tonal sm self-start"
                  onClick={() => {
                    rowFocus = 'filters';
                    setListFilters(clearedFor(f));
                  }}
                >
                  {LIST_WORDS.clear}
                </button>
              ) : null}
            </div>
          )}
        </>
      ) : l.res?.k === 'ok' && !l.current ? (
        <p className="muted rcstate">{LIST_WORDS.loading}</p>
      ) : (
        <ListState l={l} />
      )}
    </>
  );
}

// --- Logged before and Recent (28 Dec) ---------------------------------------------------------------------------------

/** The most a list of its own asks for in one answer (Logged before's LOGGED_LIST_MAX, Recent's 10). */
const MARK_ROWS = 50;

export function RecipeListPage(): ReactNode {
  const v = ui.recipeList ?? { meal: pageMeal(), of: 'recent' as const },
    meal = mealsNow().includes(v.meal) ? v.meal : pageMeal(),
    codes = shownCodes({ meal, of: v.of }),
    // The Recipes page's switches (its Filters), no other filter: each recipe sized for your portion.
    f = { ...noFilters(meal), sw: listFilters().sw },
    body = searchBody(f, '', undefined, codes),
    // Kept for Back like any list (a recipe opened from here comes back to its row, where it was), in one answer.
    l = useList(JSON.stringify(body), false, MARK_ROWS),
    r = l.current ? l.res : null,
    rows = r?.k === 'ok' ? inOrder(r.a.rows, codes) : [],
    days = new Map(loggedFor(meal).map((x) => [x.c, x.d])),
    title = v.of === 'logged' ? LIST_WORDS.loggedBefore : LIST_WORDS.recent;
  return (
    <>
      <NavBar title={title} />
      <p className="sr" role="status">
        {r === null ? LIST_WORDS.loading : r.k === 'ok' ? LIST_WORDS.countOf(rows.length, meal) : ''}
      </p>
      {r?.k === 'ok' && r.live ? (
        rows.length ? (
          <section className="sgroup" aria-labelledby="rc-h">
            <h2 className="over" id="rc-h">
              {LIST_WORDS.countOf(rows.length, meal)}
            </h2>
            {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
            <ul className="rows group rclist" role="list">
              {rows.map((x) => {
                const d = v.of === 'logged' ? days.get(x.code) : undefined;
                return (
                  <RecipeRow
                    key={x.code}
                    r={x}
                    sw={f.sw}
                    // Its own prefix: the Recipes page never takes one of these rows for its own (Back to it).
                    prefix="rl"
                    {...(d ? { extra: LIST_WORDS.lastLogged(fmtD(d)) } : {})}
                  />
                );
              })}
            </ul>
            <small className="foot">
              {body.aim.by === 'none' ? LIST_WORDS.footerAsWritten : LIST_WORDS.footer(MEAL_WORDS[meal])}
            </small>
          </section>
        ) : (
          <div className="callout rcstate">
            <p>{LIST_WORDS.none}</p>
          </div>
        )
      ) : (
        <ListState l={{ ...l, res: r }} />
      )}
    </>
  );
}

// --- the search -----------------------------------------------------------------------------------------------------

/** How many of each other meal the search shows. */
const OTHER_ROWS = 5;
/** Another meal's filters for the search: the page's, without Kind (each meal has its own kinds). */
const otherMeal = (m: Meal): ListFilters => ({ ...listFilters(), meal: m, families: [] });

export function RecipeSearchPage(): ReactNode {
  const meal = pageMeal(),
    [text, setText] = useState(searchWords()),
    q = searchWords().trim(),
    // The filters on apply here too (Filters, 25 Dec); Kind only to the page's own meal.
    pf = { ...listFilters(), meal },
    body = searchBody(pf, q),
    l = useList(q ? JSON.stringify(body) : null),
    // Only the answer for the words in the box: old results never stand for new words.
    a = l.current && l.res?.k === 'ok' ? l.res.a : null,
    others = mealsNow().filter((m) => m !== meal),
    otherKey = q ? JSON.stringify([q, others.map((m) => searchBody(otherMeal(m), q))]) : '',
    // The other meals' rows, with the words they were found for.
    [other, setOther] = useState<{ key: string; rows: ListRow[] } | null>(() => {
      const k = keptOther(otherKey);
      return k ? { key: otherKey, rows: k } : null;
    }),
    otherRows = other && other.key === otherKey ? other.rows : null,
    box = useRef<HTMLInputElement>(null);
  // Opened from the Recipes page's search box: this box has the focus (ui.ts focusAfter leaves it there).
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
        others.map((m) => searchRecipes(searchBody(otherMeal(m), q), stop.signal, { offset: 0, limit: OTHER_ROWS })),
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
      <FilterRow f={pf} page={false} />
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
  // Nothing to say with diet No limits and no allergies (UX review, 23 Dec).
  return line ? `${line} ${LIST_WORDS.changeThem}` : null;
}
