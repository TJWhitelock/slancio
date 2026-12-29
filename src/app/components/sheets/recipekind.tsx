// The Recipes page's Kind (batch H, 28 Dec 2026; the approved mockup, direction A): the meal's dish families, each
// with how many recipes it would give with everything else on, biggest first, pick any; nothing picked to start with
// (that is every kind). "Show N breakfasts" counts what will show; it and Close both keep the picks (the mockup's
// caption); Clear empties them; Escape or a swipe down leaves the list as it was. With no counts and no connection, the
// usual offline line with Try again. The same choice is the first group of the Filters sheet.
import { type ReactNode, useEffect, useState } from 'react';
import { FAMILIES, type Family } from '../../../shared/recipes/browse.ts';
import { FILTER_WORDS, LIST_WORDS } from '../../../shared/recipes/words.ts';
import {
  type Facets,
  keptList,
  kindCount,
  kindOrder,
  listFilters,
  searchBody,
  searchRecipes,
  setListFilters,
} from '../../lib/recipes.ts';
import { closeSheet } from '../../lib/ui.ts';
import { Tick } from '../icons.tsx';
import { SheetPage } from './frame.tsx';

export function RecipeKindSheet(): ReactNode {
  const f = listFilters(),
    meal = searchBody(f, '').filters.meal,
    // The kinds' counts don't change with the kinds picked (each is counted with every other filter on), so the
    // page's own answer has them; asked for only when the page has none yet.
    key = JSON.stringify(searchBody({ ...f, meal }, '')),
    [facets, setFacets] = useState<Pick<Facets, 'families'> | null>(() => {
      const k = keptList(key);
      return k?.k === 'ok' ? k.a.facets : null;
    }),
    [picked, setPicked] = useState<Family[]>(() => [...f.families]),
    // The counts couldn't load (offline, or refused); `tries` asks again (Try again).
    [failed, setFailed] = useState<'offline' | 'error' | null>(null),
    [tries, setTries] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `tries` asks again (Try again)
  useEffect(() => {
    if (facets) return undefined;
    const stop = new AbortController();
    void searchRecipes(JSON.parse(key), stop.signal, { offset: 0, limit: 1 }).then((r) => {
      if (stop.signal.aborted) return;
      if (r.k === 'ok') {
        setFacets(r.a.facets);
        setFailed(null);
      } else setFailed(r.k);
    });
    return () => stop.abort();
  }, [facets, key, tries]);
  const keep = (): void => {
    setListFilters({ ...listFilters(), families: picked });
    closeSheet();
  };
  const kinds = kindOrder(facets, picked),
    n = facets ? kindCount(facets, picked) : null,
    show = n === null ? LIST_WORDS.showAll(meal) : LIST_WORDS.showN(n, meal);
  return (
    <SheetPage
      title={LIST_WORDS.kind}
      lead={
        <button type="button" className="btn text sm hb" disabled={!picked.length} onClick={() => setPicked([])}>
          {FILTER_WORDS.clear}
        </button>
      }
      save={{ l: LIST_WORDS.close, on: keep }}
    >
      <p className="m0 muted">{LIST_WORDS.kindPick(meal)}</p>
      {failed && !facets ? (
        <div className="callout rcstate">
          <p>{failed === 'offline' ? LIST_WORDS.offline : LIST_WORDS.error}</p>
          <button
            type="button"
            className="btn tonal sm self-start"
            onClick={() => {
              setFailed(null);
              setTries((n) => n + 1);
            }}
          >
            {LIST_WORDS.tryAgain}
          </button>
        </div>
      ) : null}
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group rkkinds" role="list">
        {kinds.map((k) => {
          const on = picked.includes(k),
            c = facets?.families[k] ?? 0;
          return (
            <li className="row" key={k}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                className="rowbtn rkpick"
                data-pick={k}
                onClick={() => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]))}
              >
                <span className="lbl">
                  <span className="what">{FAMILIES[k].name}</span>
                </span>
                {facets ? (
                  <small className="num">
                    {c}
                    <span className="sr"> {c === 1 ? 'recipe' : 'recipes'}</span>
                  </small>
                ) : null}
                <span className="rkbox" aria-hidden="true">
                  {on ? <Tick /> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="rcshow">
        <p className="sr" role="status" aria-live="polite">
          {show}
        </p>
        <button type="button" className="btn" onClick={keep}>
          {show}
        </button>
      </div>
    </SheetPage>
  );
}
