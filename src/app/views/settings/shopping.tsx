// Eat → Shopping list: what the next seven days' meal ideas need, grouped by aisle, to tick off while shopping.
import { type ReactNode, useState } from 'react';
import { fmtD, today } from '../../../shared/model/dates.ts';
import { AISLE_NAME } from '../../../shared/model/meals.ts';
import { TickRow } from '../../components/ui.tsx';
import { buyText, flipShopTick, isStaple, listText, shopTicks, shoppingList } from '../../lib/shopping.ts';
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
  const text = listText(l, (a) => AISLE_NAME[a]),
    staples = l.aisles.flatMap((a) => a.items.filter((x) => isStaple(x.name)));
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
      {/* Share is the page's one action, in its bar (combined review, 14 Dec). */}
      <NavBar
        title="Shopping list"
        trailing={
          l.aisles.length || l.own.length ? (
            <button type="button" className="textbtn" onClick={() => void copy()}>
              Share
            </button>
          ) : null
        }
      />
      <small>
        {fmtD(l.from)} to {fmtD(l.to)}, for one person: amounts rounded up to what is sold. If you have an allergy,
        check the label of everything you buy.
      </small>
      {l.aisles.length || l.own.length ? (
        <>
          {l.aisles
            .filter((a) => a.items.some((x) => !isStaple(x.name)))
            .map((a) => (
              <section className="card" key={a.aisle} aria-labelledby={`aisle-${a.aisle}`}>
                <h2 id={`aisle-${a.aisle}`}>{AISLE_NAME[a.aisle]}</h2>
                <ul className="rows">
                  {a.items
                    .filter((x) => !isStaple(x.name))
                    .map((x) => (
                      <TickRow
                        key={x.key}
                        on={got.has(x.key)}
                        onTap={() => flip(x.key)}
                        label={x.name}
                        sub={x.rest ? `${buyText(x)}. ${x.rest}` : buyText(x)}
                      />
                    ))}
                </ul>
              </section>
            ))}
          {staples.length ? (
            <section className="card" aria-labelledby="aisle-have">
              <h2 id="aisle-have">You probably have</h2>
              <ul className="rows">
                {staples.map((x) => (
                  <TickRow key={x.key} on={got.has(x.key)} onTap={() => flip(x.key)} label={x.name} />
                ))}
              </ul>
            </section>
          ) : null}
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
          <details className="card">
            <summary>Show the list as text</summary>
            <textarea className="input" readOnly rows={12} value={text} aria-label="Shopping list as text" />
          </details>
        </>
      ) : !suggestionsOn(cfg(), today()) ? (
        // Phase L6: the list is made from the ideas, and there are none while suggestions are off.
        <section className="card">
          <p className="m0">{SUGGESTIONS_OFF} Switch them on in Meal ideas.</p>
        </section>
      ) : (
        <section className="card">
          <p className="m0">No meal ideas are planned for the next seven days, so there's nothing to buy yet.</p>
        </section>
      )}
    </>
  );
}
