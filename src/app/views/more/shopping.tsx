// More → Meals → Shopping list: what this week's planned meals need, grouped by aisle, to tick off while shopping.
import { type ReactNode, useState } from 'react';
import { fmtD, today } from '../../../shared/model/dates.ts';
import { AISLE_NAME } from '../../../shared/model/meals.ts';
import { TickRow } from '../../components/ui.tsx';
import { amountText, listText, shoppingList } from '../../lib/shopping.ts';
import { readJson, lsPut, SHOP } from '../../lib/storage.ts';
import { toast } from '../../lib/ui.ts';

import { Back } from './parts.tsx';

/** What has been ticked off, kept on this phone for the week the list is for. */
function ticked(from: string): Set<string> {
  const v = readJson(SHOP);
  return new Set(v.from === from && Array.isArray(v.keys) ? v.keys.filter((k) => typeof k === 'string') : []);
}

export function Shopping(): ReactNode {
  const l = shoppingList(today()),
    [got, setGot] = useState(() => ticked(l.from));
  const flip = (k: string) => {
    const n = new Set(got);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    setGot(n);
    lsPut(SHOP, JSON.stringify({ from: l.from, keys: [...n] }));
  };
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
      <Back to="meals" label="Meals" />
      <h1>Shopping list</h1>
      <small>
        For {fmtD(l.from)} to {fmtD(l.to)}: the {l.meals} meal{l.meals === 1 ? '' : 's'} planned this week, leaving out
        days off and meals out. Amounts are for one person and approximate. If you have an allergy, check the label of
        everything you buy.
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
              <small>These aren't from the meal ideas, so their ingredients aren't known. Add what they need.</small>
              <ul className="rows">
                {l.own.map((x) => (
                  <li className="row" key={x.name}>
                    <span className="lbl">
                      <span className="what">{x.name}</span>
                      <small>{x.times === 1 ? 'Once this week' : `${x.times} times this week`}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <button type="button" className="btn ghost" onClick={() => void copy()}>
            Copy or share the list
          </button>
          <details className="card">
            <summary>Show the list as text</summary>
            <textarea className="input" readOnly rows={12} value={text} aria-label="Shopping list as text" />
          </details>
        </>
      ) : (
        <section className="card">
          <p className="m0">No meals are planned this week, so there's nothing to buy yet.</p>
        </section>
      )}
    </>
  );
}
