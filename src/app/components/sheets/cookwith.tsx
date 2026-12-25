// Cook with (owner's Counter mockup, 25 Dec 2026): a few things you have now, picked by typing from the kitchen's own
// shop names (POST /api/recipes/ingredients with the diet, allergies and ticks, asked once a visit; what they leave out
// is never offered). Typing offers the names with the words in them, each a row; one picked becomes a chip with × (up to 10); words that are no shop name add nothing and say so. Nothing is
// saved. Two ways in: the Recipes page's "Cook with what I have" (its own sheet, for that meal, opening the list) and
// the Filters sheet's Ingredients (a step).
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { COOK_WITH_MAX } from '../../../shared/recipes/cookwith.ts';
import type { Meal } from '../../../shared/recipes/types.ts';
import { FILTER_WORDS, LIST_WORDS } from '../../../shared/recipes/words.ts';
import {
  addCook,
  cookTyped,
  dishFilters,
  type Ingredient,
  keptIngredients,
  loadIngredients,
  searchBody,
  searchRecipes,
} from '../../lib/recipes.ts';
import { closeSheet } from '../../lib/ui.ts';
import { openCookList } from '../../views/Recipes.tsx';
import { SheetPage } from './frame.tsx';

const cap = (t: string): string => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;

/** The shop names Cook with offers, once asked this visit (loadIngredients): null until they come, and empty when the
 *  live import has none or they couldn't come, so neither way in is offered. Those the person's diet, allergies or
 *  ticks leave out are in it, marked (never offered: cookTyped). */
export function useIngredients(): Ingredient[] | null {
  const [list, setList] = useState<Ingredient[] | null>(() => keptIngredients());
  useEffect(() => {
    if (list) return undefined;
    let live = true;
    void loadIngredients().then((l) => {
      if (live) setList(l ?? []);
    });
    return () => {
      live = false;
    };
  }, [list]);
  return list;
}

/** The box, what typing offers (and how many more), and the things picked as chips. `done` is where the focus goes
 *  when the last chip is taken off (never the box: on a phone that brings the keyboard up). */
export function CookWithPicker(p: {
  list: readonly Ingredient[];
  picked: string[];
  set: (l: string[]) => void;
  done: () => HTMLElement | null;
}) {
  const [text, setText] = useState(''),
    box = useRef<HTMLInputElement>(null),
    chips = useRef<HTMLDivElement>(null),
    refocus = useRef<{ to: 'box' } | { to: 'chip'; i: number } | null>(null),
    full = p.picked.length >= COOK_WITH_MAX,
    t = cookTyped(p.list, text, p.picked);
  const pick = (shop: string): void => {
    p.set(addCook(p.picked, shop));
    setText('');
    refocus.current = { to: 'box' };
  };
  useLayoutEffect(() => {
    const r = refocus.current;
    if (!r) return;
    refocus.current = null;
    if (r.to === 'box' && box.current && !box.current.disabled) {
      box.current.focus();
      return;
    }
    const all = [...(chips.current?.querySelectorAll<HTMLElement>('button') ?? [])],
      at = r.to === 'chip' ? r.i : 0;
    (all[at] ?? all[at - 1] ?? p.done())?.focus();
  });
  // What is said under the box: a basic typed, or why nothing is offered.
  const line = full
    ? null
    : t.basics.length
      ? FILTER_WORDS.basic(...t.basics)
      : t.nothing === null
        ? null
        : {
            picked: FILTER_WORDS.alreadyPicked,
            none: FILTER_WORDS.noSuch,
            diet: FILTER_WORDS.notInDiet,
            allergies: FILTER_WORDS.forAllergies,
            leaveOut: FILTER_WORDS.forLeaveOut,
          }[t.nothing];
  // Read out politely: how many are offered, and the line.
  const said = [
    ...(t.shown.length ? [FILTER_WORDS.suggestions(t.shown.length + t.more)] : []),
    ...(line ? [line] : []),
  ];
  return (
    <div className="rfcook">
      <form
        className="rfword"
        onSubmit={(e) => {
          e.preventDefault();
          // Enter takes the first name offered only when it starts with what is typed (never for a basic).
          if (t.enter) pick(t.enter);
        }}
      >
        <input
          ref={box}
          type="text"
          aria-label={FILTER_WORDS.cookWith}
          placeholder={FILTER_WORDS.typeHave}
          autoComplete="off"
          autoCapitalize="none"
          enterKeyHint="done"
          maxLength={60}
          disabled={full}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </form>
      <p className="sr" role="status" aria-live="polite">
        {text.trim() ? said.join('. ') : ''}
      </p>
      {line ? (
        <small className="rfnosuch" aria-hidden="true">
          {line}
        </small>
      ) : null}
      {t.shown.length ? (
        // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
        <ul className="rows group rfoffer" role="list" aria-label={FILTER_WORDS.cookWith}>
          {t.shown.map((x) => (
            <li className="row" key={x.shop}>
              <button type="button" className="rowbtn" onClick={() => pick(x.shop)}>
                <span className="lbl">
                  <span className="what">{cap(x.shop)}</span>
                </span>
                {x.aisle ? <small className="rfaisle">{cap(x.aisle)}</small> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {t.more ? <small className="rfmore">{FILTER_WORDS.moreMatches(t.more)}</small> : null}
      {full ? <small>{FILTER_WORDS.cookUpTo(COOK_WITH_MAX)}</small> : null}
      {p.picked.length ? (
        <div className="chips tap rfwords" ref={chips}>
          {p.picked.map((w, i) => (
            <button
              type="button"
              key={w}
              className="chip on"
              aria-label={`Remove ${cap(w)}`}
              onClick={() => {
                p.set(p.picked.filter((x) => x !== w));
                refocus.current = { to: 'chip', i };
              }}
            >
              {cap(w)} <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      ) : null}
      <small>{FILTER_WORDS.cookFoot}</small>
    </div>
  );
}

/** The Recipes page's "Cook with what I have": its own sheet for the meal on the page, with a live "Show N dinners"
 *  that opens the meal's list with them (the other filters on still apply). Cancel changes nothing. */
export function RecipeCookSheet({ meal }: { meal: Meal }): ReactNode {
  const list = useIngredients(),
    // What was on when the sheet opened: with some, taking every one off and Show clears Cook with.
    [was] = useState<string[]>(() => dishFilters(meal, {}, null).cookWith),
    [picked, setPicked] = useState<string[]>(was),
    [n, setN] = useState<number | null>(null),
    [failed, setFailed] = useState(false),
    can = picked.length > 0 || was.length > 0,
    key = can ? JSON.stringify(searchBody({ ...dishFilters(meal, {}, null), cookWith: picked }, '')) : '';
  useEffect(() => {
    if (!key) return undefined;
    const stop = new AbortController();
    const t = setTimeout(async () => {
      const r = await searchRecipes(JSON.parse(key), stop.signal, { offset: 0, limit: 1 });
      if (stop.signal.aborted) return;
      if (r.k === 'ok') {
        setN(r.a.matched);
        setFailed(false);
      } else setFailed(true);
    }, 200);
    return () => {
      clearTimeout(t);
      stop.abort();
    };
  }, [key]);
  const line = !can || n === null || failed ? LIST_WORDS.showAll(meal) : LIST_WORDS.showN(n, meal);
  return (
    <SheetPage title={FILTER_WORDS.cookWith} size="full">
      <CookWithPicker
        list={list ?? []}
        picked={picked}
        set={setPicked}
        done={() => document.querySelector<HTMLElement>('#sheet .rcshow .btn')}
      />
      <div className="rcshow">
        <p className="sr" role="status" aria-live="polite">
          {can ? line : ''}
        </p>
        <button
          type="button"
          className="btn"
          aria-disabled={can ? undefined : true}
          onClick={() => {
            if (!can) return;
            closeSheet();
            openCookList(meal, picked);
          }}
        >
          {line}
        </button>
      </div>
    </SheetPage>
  );
}
