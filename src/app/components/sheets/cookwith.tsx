// Cook with (owner's Counter mockup, 25 Dec 2026): a few things you have now, picked by typing from the kitchen's own
// shop names (GET /api/recipes/ingredients, asked once a visit). Typing offers the names with the words in them, each
// a row; one picked becomes a chip with × (up to 10); words that are no shop name add nothing and say so. Nothing is
// saved. Two ways in: the Recipes page's "Cook with what I have" (its own sheet, for that meal, opening the list) and
// the Filters sheet's Ingredients (a step).
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { COOK_WITH_MAX, isBasic } from '../../../shared/recipes/cookwith.ts';
import type { Meal } from '../../../shared/recipes/types.ts';
import { FILTER_WORDS, LIST_WORDS } from '../../../shared/recipes/words.ts';
import {
  addCook,
  dishFilters,
  type Ingredient,
  keptIngredients,
  loadIngredients,
  searchBody,
  searchRecipes,
  suggestIngredients,
} from '../../lib/recipes.ts';
import { closeSheet } from '../../lib/ui.ts';
import { openCookList } from '../../views/Recipes.tsx';
import { SheetPage } from './frame.tsx';

const cap = (t: string): string => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;

/** The shop names, asked once this visit: null while asking, 'failed' when they couldn't come. */
function useIngredients(): { list: Ingredient[] | null | 'failed'; again: () => void } {
  const [list, setList] = useState<Ingredient[] | null | 'failed'>(() => keptIngredients()),
    [tries, setTries] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked again only on Try again
  useEffect(() => {
    if (Array.isArray(list)) return undefined;
    let live = true;
    setList(null);
    void loadIngredients().then((l) => {
      if (live) setList(l ?? 'failed');
    });
    return () => {
      live = false;
    };
  }, [tries]);
  return { list, again: () => setTries((n) => n + 1) };
}

/** The box, what typing offers, and the things picked as chips. `done` is where the focus goes when the last chip is
 *  taken off (never the box: on a phone that brings the keyboard up). */
export function CookWithPicker(p: { picked: string[]; set: (l: string[]) => void; done: () => HTMLElement | null }) {
  const { list, again } = useIngredients(),
    [text, setText] = useState(''),
    box = useRef<HTMLInputElement>(null),
    chips = useRef<HTMLDivElement>(null),
    refocus = useRef<{ to: 'box' } | { to: 'chip'; i: number } | null>(null),
    full = p.picked.length >= COOK_WITH_MAX,
    typed = text.trim().replace(/\s+/g, ' '),
    offered = Array.isArray(list) ? suggestIngredients(list, typed, p.picked) : [];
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
  // What the words typed are when nothing is offered: a basic (always counted as in), or no shop name at all.
  const nothing =
    typed && Array.isArray(list) && !offered.length && !full
      ? isBasic(typed)
        ? FILTER_WORDS.basic(cap(typed.toLowerCase()))
        : list.some((x) => x.shop.toLowerCase() === typed.toLowerCase())
          ? null
          : FILTER_WORDS.noSuch
      : null;
  return (
    <div className="rfcook">
      <form
        className="rfword"
        onSubmit={(e) => {
          e.preventDefault();
          // Enter takes the first name offered; words that are no shop name add nothing.
          if (offered[0]) pick(offered[0].shop);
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
      {list === null ? <small className="muted">{FILTER_WORDS.ingredientsLoading}</small> : null}
      {list === 'failed' ? (
        <div className="callout">
          <p>{FILTER_WORDS.ingredientsFailed}</p>
          <button type="button" className="btn tonal sm self-start" onClick={again}>
            {LIST_WORDS.tryAgain}
          </button>
        </div>
      ) : null}
      {offered.length ? (
        // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
        <ul className="rows group rfoffer" role="list" aria-label={FILTER_WORDS.cookWith}>
          {offered.map((x) => (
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
      <p className="sr" role="status">
        {nothing ?? ''}
      </p>
      {nothing ? (
        <small className="rfnosuch" aria-hidden="true">
          {nothing}
        </small>
      ) : null}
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
  const [picked, setPicked] = useState<string[]>(() => dishFilters(meal, {}, null).cookWith),
    [n, setN] = useState<number | null>(null),
    [failed, setFailed] = useState(false),
    key = picked.length ? JSON.stringify(searchBody({ ...dishFilters(meal, {}, null), cookWith: picked }, '')) : '';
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
  const line = !picked.length || n === null || failed ? LIST_WORDS.showAll(meal) : LIST_WORDS.showN(n, meal);
  return (
    <SheetPage title={FILTER_WORDS.cookWith} size="full">
      <CookWithPicker
        picked={picked}
        set={setPicked}
        done={() => document.querySelector<HTMLElement>('#sheet .rcshow .btn')}
      />
      <div className="rcshow">
        <p className="sr" role="status" aria-live="polite">
          {picked.length ? line : ''}
        </p>
        <button
          type="button"
          className="btn"
          aria-disabled={picked.length ? undefined : true}
          onClick={() => {
            if (!picked.length) return;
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
