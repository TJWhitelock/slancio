// Sheets for food on the day on screen: choosing a meal, something else eaten, extra food, MyFitnessPal totals.
import { useState, type ReactNode } from 'react';
import { fmtD, num } from '../../../shared/model/dates.ts';
import { SLOTN } from '../../../shared/model/defaults.ts';
import type { Slot } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { mealFor } from '../../lib/plan.ts';
import { go, openSheet, setUi, ui } from '../../lib/ui.ts';
import { Input } from '../ui.tsx';
import { Cancel, MacroFields, macroNums, macroText } from './parts.tsx';

export function MealSheet({ slot: sl }: { slot: Slot }): ReactNode {
  const cur = mealFor(ui.date, sl);
  return (
    <>
      <h2>{SLOTN[sl]}</h2>
      <button type="button" className="btn" onClick={() => openSheet({ k: 'ate', slot: sl })}>
        I had something else
      </button>
      <h3>Or change the suggestion</h3>
      {cfg().meals[sl].map((o) => (
        <button
          type="button"
          key={o.id}
          className={`opt${o.id === cur.id ? ' on' : ''}`}
          onClick={() => A.pickMeal(sl, o.id)}
        >
          <span className="lbl">
            <b>{o.n}</b>
            <small className="num">
              About {cfg().settings.track.kcal ? `${o.kcal} kcal · ` : ''}
              {o.p} g protein
            </small>
          </span>
        </button>
      ))}
      <button type="button" className={`opt${cur.out ? ' on' : ''}`} onClick={() => A.pickMeal(sl, 'out')}>
        <span className="lbl">
          <b>Eating out</b>
          <small>Protein-first dish, no skipped meals</small>
        </span>
      </button>
      <button
        type="button"
        className="btn ghost"
        onClick={() => {
          setUi({ editingSlot: sl, sheet: null });
          go('more', 'meals');
        }}
      >
        Edit these options
      </button>
      <Cancel l="Close" />
    </>
  );
}

export function MfpSheet(): ReactNode {
  const cur = readDay(ui.date).mfp;
  const [v, setV] = useState(macroText(cur ?? {}));
  return (
    <>
      <h2>MyFitnessPal totals</h2>
      <small>Copy the day's totals from MyFitnessPal. They replace the estimates for {fmtD(ui.date)}.</small>
      <MacroFields v={v} set={setV} />
      <button type="button" className="btn" onClick={() => A.saveMfp(macroNums(v))}>
        Save totals
      </button>
      {cur ? (
        <button type="button" className="btn danger ghost" onClick={A.clearMfp}>
          Clear totals
        </button>
      ) : null}
      <Cancel />
    </>
  );
}

export function AteSheet({ slot: sl }: { slot: Slot }): ReactNode {
  const cur = readDay(ui.date).meals?.[sl],
    m = cur?.done ? cur : undefined;
  const [n, setN] = useState(m?.n ?? ''),
    [v, setV] = useState(macroText(m && !m.nomac ? m : {})),
    [keep, setKeep] = useState(false);
  return (
    <>
      <h2>{SLOTN[sl]}: what did you have?</h2>
      <Input label="What you ate" value={n} onChange={setN} placeholder="e.g. Pesto pasta with halloumi" />
      <h3>Macros, if you want to add them</h3>
      <MacroFields v={v} set={setV} />
      <label className="cbx">
        <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Save this as one of my{' '}
        {(SLOTN[sl].split(' ')[0] ?? '').toLowerCase()} options
      </label>
      <button type="button" className="btn" onClick={() => A.saveAte(sl, { n, ...macroNums(v), keep })}>
        Save and tick
      </button>
      <Cancel />
    </>
  );
}

export function FoodSheet(): ReactNode {
  const [n, setN] = useState(''),
    [k, setK] = useState(''),
    [p, setP] = useState('');
  return (
    <>
      <h2>Add food</h2>
      <Input label="What was it" value={n} onChange={setN} placeholder="e.g. latte, restaurant meal" />
      <div className="grid2">
        {cfg().settings.track.kcal ? (
          <Input type="number" label="Calories" value={k} onChange={setK} mode="numeric" />
        ) : null}
        <Input type="number" label="Protein (g)" value={p} onChange={setP} mode="numeric" />
      </div>
      <button type="button" className="btn" onClick={() => A.addFood(n, num(k), num(p))}>
        Add it
      </button>
      <Cancel />
    </>
  );
}
