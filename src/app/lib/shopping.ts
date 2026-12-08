// The shopping list for a week: what the planned meals need, summed and grouped by supermarket aisle. Pure reads.
import { addD, dow, wkStart } from '../../shared/model/dates.ts';
import { SLOTS } from '../../shared/model/defaults.ts';
import { AISLES, type Aisle, libMeal } from '../../shared/model/meals.ts';
import { cfg, readDay } from './docs.ts';
import type { MealOpt, Slot } from '../../shared/model/types.ts';

export interface ShopItem {
  /** Stable across renders and reloads, for the tick-off state. */
  key: string;
  name: string;
  amount: number;
  unit: 'g' | 'ml' | '';
}
export interface ShopList {
  /** Monday of the week. */
  from: string;
  to: string;
  aisles: { aisle: Aisle; items: ShopItem[] }[];
  /** Meals of the person's own (not from the ideas), with how many times they're planned. */
  own: { name: string; times: number }[];
  /** How many meals the list covers. */
  meals: number;
}

/** The meal planned for a day and meal of the day, worked out as Eat does: the day's own choice, else the weekday's,
 *  and the first option if that one is no longer in the plan. 'out' for eating out; undefined with no options. */
function planned(d: string, s: Slot): MealOpt | 'out' | undefined {
  const pick = readDay(d).pick?.[s] ?? cfg().picks[dow(d)]?.[s];
  if (pick === 'out') return 'out';
  const opts = cfg().meals[s] ?? [];
  return opts.find((x) => x.id === pick) ?? opts[0];
}

/** The list for the week (Monday to Sunday) that holds `d`. Days off and meals eaten out are left out. */
export function shoppingList(d: string): ShopList {
  const from = wkStart(d);
  const sums = new Map<string, ShopItem & { aisle: Aisle }>(),
    own = new Map<string, number>();
  let meals = 0;
  for (let i = 0; i < 7; i++) {
    const day = addD(from, i);
    if (readDay(day).off) continue;
    for (const s of SLOTS) {
      const opt = planned(day, s);
      if (!opt || opt === 'out') continue;
      const lib = libMeal(opt.id);
      if (!lib) {
        own.set(opt.n, (own.get(opt.n) ?? 0) + 1);
        meals++;
        continue;
      }
      meals++;
      for (const [name, amount, unit, aisle] of lib.ing) {
        const key = `${aisle}:${name}:${unit}`;
        const had = sums.get(key);
        if (had) had.amount += amount;
        else sums.set(key, { key, name, amount, unit, aisle });
      }
    }
  }
  const aisles = AISLES.map((aisle) => ({
    aisle,
    items: [...sums.values()]
      .filter((x) => x.aisle === aisle)
      .map(({ aisle: _a, ...x }) => x)
      .sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((x) => x.items.length);
  return {
    from,
    to: addD(from, 6),
    aisles,
    own: [...own].map(([name, times]) => ({ name, times })).sort((a, b) => a.name.localeCompare(b.name)),
    meals,
  };
}

/** "420 g", "750 ml", "7", or "1½" (tins and the like come in halves). Grams over 1,000 read as kilograms. */
export function amountText(x: Pick<ShopItem, 'amount' | 'unit'>): string {
  if (x.unit === 'g' && x.amount >= 1000) return `${Math.round(x.amount / 100) / 10} kg`;
  if (x.unit === 'ml' && x.amount >= 1000) {
    const l = Math.round(x.amount / 100) / 10;
    return `${l} ${l === 1 ? 'litre' : 'litres'}`;
  }
  if (x.unit) return `${Math.round(x.amount)} ${x.unit}`;
  const whole = Math.floor(x.amount),
    half = x.amount - whole >= 0.25 && x.amount - whole < 0.75;
  const n = x.amount - whole >= 0.75 ? whole + 1 : whole;
  return half ? `${whole || ''}½` : String(n);
}

/** The list as plain text, for copying into notes or a message. */
export function listText(l: ShopList, name: (a: Aisle) => string): string {
  const out: string[] = [];
  for (const a of l.aisles) {
    out.push(name(a.aisle));
    for (const x of a.items) out.push(`- ${x.name}: ${amountText(x)}`);
    out.push('');
  }
  if (l.own.length) {
    out.push('Your own meals');
    for (const x of l.own) out.push(`- ${x.name}${x.times > 1 ? ` (×${x.times})` : ''}`);
  }
  return out.join('\n').trim();
}
