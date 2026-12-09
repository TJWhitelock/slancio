// Sheets for food on the day on screen: choosing a meal, something else eaten, extra food, MyFitnessPal totals.
import { useState, type ReactNode } from 'react';
import { fmtD, num } from '../../../shared/model/dates.ts';
import { SLOTN } from '../../../shared/model/defaults.ts';
import type { Slot } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { mealFor } from '../../lib/plan.ts';
import { go, openSheet, setUi, ui } from '../../lib/ui.ts';
import { ChoiceRows, Input, RowBtn } from '../ui.tsx';
import { SheetPage } from './frame.tsx';
import { MacroFields, macroNums, macroText } from './parts.tsx';

/**
 * A meal row's menu: what you actually had, or a different suggestion, for today only. The options themselves are
 * changed in Settings, a step further away, so nothing changes every day from here in one tap.
 */
export function MealSheet({ slot: sl }: { slot: Slot }): ReactNode {
  const cur = mealFor(ui.date, sl),
    noun = SLOTN[sl].toLowerCase();
  return (
    <SheetPage title={SLOTN[sl]} done size="full">
      <div className="list">
        <RowBtn title="I had something else" chevron onClick={() => openSheet({ k: 'ate', slot: sl })} />
      </div>
      <h3>Today</h3>
      <ChoiceRows label={`${SLOTN[sl]} today`}>
        {cfg().meals[sl].map((o) => (
          <RowBtn
            key={o.id}
            title={o.n}
            meta={`About ${cfg().settings.track.kcal ? `${o.kcal} kcal · ` : ''}${o.p} g protein`}
            checked={o.id === cur.id && !cur.out}
            onClick={() => A.pickMeal(sl, o.id)}
          />
        ))}
        <RowBtn
          title="Eating out"
          meta="Protein-first dish, no skipped meals"
          checked={!!cur.out}
          onClick={() => A.pickMeal(sl, 'out')}
        />
      </ChoiceRows>
      <div className="list">
        <RowBtn
          title={`Edit ${noun} options…`}
          chevron
          onClick={() => {
            setUi({ editingSlot: sl, sheet: null });
            go('more', 'meals');
          }}
        />
      </div>
    </SheetPage>
  );
}

export function MfpSheet(): ReactNode {
  const cur = readDay(ui.date).mfp;
  const [v, setV] = useState(macroText(cur ?? {}));
  return (
    <SheetPage title="MyFitnessPal totals" save={{ l: 'Save', on: () => A.saveMfp(macroNums(v)) }} size="full">
      <small>Copy the day's totals from MyFitnessPal. They replace the estimates for {fmtD(ui.date)}.</small>
      <MacroFields v={v} set={setV} />
      {cur ? (
        <button type="button" className="btn text bad" onClick={A.clearMfp}>
          Clear totals
        </button>
      ) : null}
    </SheetPage>
  );
}

export function AteSheet({ slot: sl }: { slot: Slot }): ReactNode {
  const cur = readDay(ui.date).meals?.[sl],
    m = cur?.done ? cur : undefined;
  const [n, setN] = useState(m?.n ?? ''),
    [v, setV] = useState(macroText(m && !m.nomac ? m : {})),
    [keep, setKeep] = useState(false);
  return (
    <SheetPage
      title="What you had"
      save={{ l: 'Save', on: () => A.saveAte(sl, { n, ...macroNums(v), keep }) }}
      size="full"
    >
      <p className="over">{SLOTN[sl]}</p>
      <Input label="What you ate" value={n} onChange={setN} placeholder="e.g. Pesto pasta with halloumi" />
      <h3>Macros</h3>
      <MacroFields v={v} set={setV} />
      <label className="row cbx">
        <span className="lbl">
          <span className="what">Save this as one of my {SLOTN[sl].toLowerCase()} options</span>
        </span>
        <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
      </label>
    </SheetPage>
  );
}

export function FoodSheet(): ReactNode {
  const [n, setN] = useState(''),
    [k, setK] = useState(''),
    [p, setP] = useState('');
  return (
    <SheetPage title="Add food" save={{ l: 'Add', on: () => A.addFood(n, num(k), num(p)) }}>
      <Input label="What was it" value={n} onChange={setN} placeholder="e.g. latte, restaurant meal" />
      <div className="grid2">
        {cfg().settings.track.kcal ? (
          <Input type="number" label="Calories" value={k} onChange={setK} mode="numeric" />
        ) : null}
        <Input type="number" label="Protein (g)" value={p} onChange={setP} mode="numeric" />
      </div>
    </SheetPage>
  );
}
