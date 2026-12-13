// Eat → Shopping list: what the next seven days' meal ideas need, grouped by aisle, to tick off while shopping.
import { type ReactNode, useState } from 'react';
import { fmtD, today } from '../../../shared/model/dates.ts';
import { AISLE_NAME } from '../../../shared/model/meals.ts';
import { TickRow } from '../../components/ui.tsx';
import { amountText, flipShopTick, listText, shopTicks, shoppingList } from '../../lib/shopping.ts';
import { toast } from '../../lib/ui.ts';
import { cfg } from '../../lib/docs.ts';
import { suggestionsOn } from '../../lib/diet.ts';
import { SUGGESTIONS_OFF } from './mealplan.tsx';

import { NavBar } from '../../components/NavBar.tsx';

export function Shopping(): ReactNode {
  const l = shoppingList(today()),
    [got, setGot] = useState(() => shopTicks(today()));
  // From the ticks kept now, so a screen left open past midnight never saves ticks that have run out (I-int r4 #5).
  const flip = (k: string) => setGot(flipShopTick(today(), k));
  const text = listText(l, (a) => AISLE_NAME[a]);
  // Share where the phone can; otherwise copy; and if neither works, the text is below to select by hand.
  const copy = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Shopping list', text });
        return;
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast('Shopping list copied');
    } catch {
      toast('Couldn’t copy on this phone. The list is below as text to select.');
    }
  };
  return (
    <>
      <NavBar title="Shopping list" />
      <small>
        For {fmtD(l.from)} to {fmtD(l.to)}: the {l.meals} meal {l.meals === 1 ? 'idea' : 'ideas'} in the next seven
        days, leaving out days off, meals already logged and eating out. Amounts are for one person and approximate. If
        you have an allergy, check the label of everything you buy.
      </small>
      {l.aisles.length || l.own.length ? (
        <>
          {l.aisles.map((a) => (
            <section className="card" key={a.aisle} aria-labelledby={`aisle-${a.aisle}`}>
              <h2 id={`aisle-${a.aisle}`}>{AISLE_NAME[a.aisle]}</h2>
              <ul className="rows">
                {a.items.map((x) => (
                  <TickRow
                    key={x.key}
                    on={got.has(x.key)}
                    onTap={() => flip(x.key)}
                    label={x.name}
                    sub={amountText(x)}
                  />
                ))}
              </ul>
            </section>
          ))}
          {l.own.length ? (
            <section className="card" aria-labelledby="aisle-own">
              <h2 id="aisle-own">Your own meals</h2>
              <small>Your own meals' ingredients aren't known. Add what they need.</small>
              <ul className="rows">
                {l.own.map((x) => (
                  <li className="row" key={x.name}>
                    <span className="lbl">
                      <span className="what">{x.name}</span>
                      <small>{x.times === 1 ? 'Once' : `${x.times} times`}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <button type="button" className="btn tonal" onClick={() => void copy()}>
            Copy or share the list
          </button>
          <details className="card">
            <summary>Show the list as text</summary>
            <textarea className="input" readOnly rows={12} value={text} aria-label="Shopping list as text" />
          </details>
        </>
      ) : !suggestionsOn(cfg(), today()) ? (
        // Phase L6: the list is made from the ideas, and there are none while suggestions are off.
        <section className="card">
          <p className="m0">{SUGGESTIONS_OFF}</p>
        </section>
      ) : (
        <section className="card">
          <p className="m0">No meal ideas are planned for the next seven days, so there's nothing to buy yet.</p>
        </section>
      )}
    </>
  );
}
