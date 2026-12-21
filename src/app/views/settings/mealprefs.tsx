// Settings → Meal preferences (Phase I, meals as ideas): what the ideas follow. The existing answers (what you eat,
// budget, time, foods to leave out, allergies) and the new ones: quick on weekdays, protein-focused, breakfast style,
// and pinned favourites (a meal on chosen weekdays, in place of the old meal for each day). Each change saves at once
// and the ideas from today follow it; nothing is ever logged from here.
import { type ReactNode, useEffect } from 'react';
import { EATING_TIMES, FOOD_SWITCHES } from '../../../shared/model/foodprefs.ts';
import { LIST_WORDS, SWITCH_WORDS } from '../../../shared/recipes/words.ts';
import { switchesNow, timesNow } from '../../lib/foodprefs.ts';
import { loadRecipeStatus, recipeStatus } from '../../lib/recipestatus.ts';
import { addD, dayName, today, wkStart } from '../../../shared/model/dates.ts';
import { SLOTN } from '../../../shared/model/defaults.ts';
import { ALLERGEN_NAME, ALLERGENS, type Allergen } from '../../../shared/model/prefs.ts';
import type { Budget, CookTime } from '../../../shared/model/rotations.ts';
import type { Pin } from '../../../shared/model/ideas.ts';
import * as A from '../../lib/actions.ts';
import { cfg } from '../../lib/docs.ts';
import { ideaFor, type IdeaPrefs, loadIdeaPrefs, type PinFlag, pinFlags } from '../../lib/mealweek.ts';
import { DIET_NAME, dietNow } from '../../lib/diet.ts';
import { openSheet } from '../../lib/ui.ts';
import { RadioGrid, RowBtn, SaveOnLeave } from '../../components/ui.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { Plus } from '../../components/icons.tsx';
import { Choices, Group, Switch } from './parts.tsx';
import { DietPicker } from './diet.tsx';

const BUDGETS: { v: Budget; l: string }[] = [
  { v: 'tight', l: 'Tight' },
  { v: 'normal', l: 'Normal' },
  { v: 'any', l: 'Any' },
];
const TIMES: { v: CookTime; l: string }[] = [
  { v: 'quick', l: '15 min or less' },
  { v: 'some', l: '30 min or less' },
  { v: 'any', l: 'Any' },
];
const BREAKFAST: { v: IdeaPrefs['breakfast']; l: string }[] = [
  { v: 'any', l: 'Either' },
  { v: 'sweet', l: 'Sweet' },
  { v: 'savoury', l: 'Savoury' },
];

/** "Mon, Tue and Fri". */
const daysText = (days: number[]): string => {
  const names = [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d)).map(dayName);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? '');
};
/** A pinned favourite as its meal shows it: its name, and a note when it has a food you leave out. Phase L6: a pin that
 *  no longer fits the diet, has an allergen you picked, or whose meal has gone is kept and flagged (the person
 *  decides): "Doesn't fit Vegetarian · Has fish". */
function pinShown(prefs: IdeaPrefs, p: Pin, flag: PinFlag | undefined): { name: string; note: string } {
  if (p.id === 'out') return { name: 'Eating out', note: '' };
  if (flag)
    return {
      name: flag.name || 'A meal',
      note:
        flag.kind === 'diet'
          ? `Doesn't fit ${DIET_NAME[dietNow(cfg())]} · ${flag.why}`
          : flag.kind === 'allergen'
            ? `Not shown · ${flag.why}`
            : flag.why,
    };
  const ws = wkStart(today()),
    d = addD(ws, (((p.days[0] ?? 1) + 6) % 7) as number),
    idea = ideaFor(cfg(), prefs, d, p.slot, 0),
    own = cfg().meals[p.slot].find((o) => o.id === p.id);
  return idea?.id === p.id ? { name: idea.n, note: idea.note ?? '' } : { name: own?.n ?? 'A meal', note: '' };
}

/** A pin's row key: the same when the pin's days change, so the focus comes back to its row after its sheet. */
const pinKey = (pins: readonly Pin[], i: number): string => {
  const p = pins[i];
  if (!p) return '';
  const n = pins.slice(0, i).filter((x) => x.slot === p.slot && x.id === p.id).length;
  return `${p.slot}-${p.id}-${n}`;
};
/** Where the focus goes once pin `i` is removed (L6ui r1): the next pin's row, else the one before, else "Pin a
 *  favourite"; and back on its own row after Undo. */
const pinFocus = (pins: readonly Pin[], i: number): { now: string; undo: string } => {
  const left = pins.filter((_, j) => j !== i),
    to = i < left.length ? i : i - 1;
  return {
    now: `[data-opener="pin${to >= 0 ? `-${pinKey(left, to)}` : ''}"]`,
    undo: `[data-opener="pin-${pinKey(pins, i)}"]`,
  };
};

export function MealPrefs(): ReactNode {
  useEffect(() => {
    void loadRecipeStatus();
  }, []);
  const sw = switchesNow();
  const { prefs, readOnly } = loadIdeaPrefs(cfg()),
    flags = pinFlags(cfg(), prefs),
    set = (x: Partial<IdeaPrefs>, msg?: string): void => A.saveIdeaPrefs({ ...prefs, ...x }, msg);
  if (readOnly)
    return (
      <>
        <NavBar title="Meal preferences" />
        <p className="callout" role="status">
          These were saved by a newer version of Slancio. Update the app on this phone to change them.
        </p>
      </>
    );
  const toggle = (a: Allergen): void =>
    set({ allergens: prefs.allergens.includes(a) ? prefs.allergens.filter((x) => x !== a) : [...prefs.allergens, a] });
  return (
    <>
      <NavBar title="Meal preferences" />
      <small>
        Meal ideas follow these, from today. An idea is only a suggestion: nothing is logged until you say so.
      </small>
      <Group id="mp-fav" title="Pinned favourites">
        {prefs.pins.map((p, i) => {
          const key = pinKey(prefs.pins, i);
          const flag = flags.find((f) => f.pin === p),
            shown = pinShown(prefs, p, flag),
            where = `${SLOTN[p.slot]}, ${daysText(p.days)}`,
            drop = (): void =>
              A.saveIdeaPrefs(
                { ...prefs, pins: prefs.pins.filter((x) => x !== p) },
                'Unpinned',
                pinFocus(prefs.pins, i),
              );
          return (
            <div className="row" key={key}>
              {/* Tapping a pin changes it (Phase L6): its meal, favourite or days. */}
              <button
                type="button"
                className="rowbtn"
                aria-haspopup="dialog"
                data-opener={`pin-${key}`}
                onClick={() => openSheet({ k: 'pin', i })}
              >
                <span className="lbl">
                  <span className="what">
                    <span className="sr">Change </span>
                    {shown.name}
                  </span>
                  <small>
                    {SLOTN[p.slot]} · {daysText(p.days)}
                    {shown.note ? ` · ${shown.note}` : ''}
                  </small>
                </span>
              </button>
              {flag ? (
                <button
                  type="button"
                  className="btn text sm"
                  aria-label={`Remove ${shown.name} (${where})`}
                  onClick={drop}
                >
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  className="iconbtn x"
                  aria-label={`Unpin ${shown.name} (${where})`}
                  onClick={drop}
                >
                  ×
                </button>
              )}
            </div>
          );
        })}
        <RowBtn title="Pin a favourite" lead={<Plus />} haspopup opener="pin" onClick={() => openSheet({ k: 'pin' })} />
      </Group>
      <Group id="mp-ideas" title="Ideas">
        <Switch
          id="mp-quick"
          title="Quick on weekdays"
          sub="15 minutes or less, Monday to Friday"
          on={prefs.quickWeekdays}
          flip={() => set({ quickWeekdays: !prefs.quickWeekdays })}
        />
        <Switch
          id="mp-protein"
          title="Protein-focused"
          sub="The higher-protein ideas first"
          on={prefs.protein}
          flip={() => set({ protein: !prefs.protein })}
        />
      </Group>
      {/* Recipes (21 Dec): how many times a day, and the three switches, once an import is live. No reason is asked. */}
      {recipeStatus() ? (
        <>
          <section className="card" aria-labelledby="mp-times-h">
            <h2 id="mp-times-h">{LIST_WORDS.times}</h2>
            <RadioGrid
              className="seg tap"
              label={LIST_WORDS.times}
              items={EATING_TIMES.map((t) => ({ v: t, l: `${t} times` }))}
              value={timesNow()}
              onPick={(t) => A.setEatingTimes(t)}
            />
            <small>{LIST_WORDS.timesNote}</small>
          </section>
          <Group id="mp-recipes" title={LIST_WORDS.title}>
            {FOOD_SWITCHES.map((k) => (
              <Switch
                key={k}
                id={`mp-${k}`}
                title={SWITCH_WORDS[k].label}
                sub={SWITCH_WORDS[k].detail}
                on={sw[k]}
                flip={() => A.setFoodSwitch(k, !sw[k])}
              />
            ))}
          </Group>
        </>
      ) : null}
      <section className="card">
        <h2>Breakfast</h2>
        <div className="segfit">
          <RadioGrid
            label="Breakfast"
            items={BREAKFAST}
            value={prefs.breakfast}
            onPick={(v) => set({ breakfast: v })}
          />
        </div>
      </section>
      <section className="card">
        <h2>What suits you</h2>
        <h3>Your diet</h3>
        <DietPicker />
        <h3>Budget</h3>
        <div className="segfit">
          <RadioGrid label="Budget" items={BUDGETS} value={prefs.budget} onPick={(v) => set({ budget: v })} />
        </div>
        <h3>Time to cook</h3>
        <Choices label="Time to cook" items={TIMES} value={prefs.time} onPick={(v) => set({ time: v })} />
        <SaveOnLeave
          label="Foods to leave out"
          value={prefs.avoid}
          onCommit={(v) => set({ avoid: v.slice(0, 200) })}
          placeholder="e.g. mushrooms, rice"
        />
        <small>Words like dairy, nuts or gluten leave out the whole group. For allergies, use the buttons below.</small>
      </section>
      <section className="card">
        <fieldset className="opts allergens">
          <legend>Allergies</legend>
          <div className="chips wrap">
            {ALLERGENS.map((a) => (
              <button
                key={a}
                type="button"
                className={`chip${prefs.allergens.includes(a) ? ' on' : ''}`}
                aria-pressed={prefs.allergens.includes(a)}
                onClick={() => toggle(a)}
              >
                {/* Picked is unmistakable (combined review, 14 Dec): a tick as well as the colour. */}
                {prefs.allergens.includes(a) ? <span aria-hidden="true">✓ </span> : null}
                {ALLERGEN_NAME[a]}
              </button>
            ))}
          </div>
        </fieldset>
        {prefs.allergens.length ? (
          <p className="m0 num">
            <b>Leaving out:</b>{' '}
            {ALLERGENS.filter((a) => prefs.allergens.includes(a))
              .map((a) => ALLERGEN_NAME[a])
              .join(', ')}
          </p>
        ) : null}
        <small>
          An idea with an allergen you pick is never shown, your own meals included. Ingredients differ between brands,
          so if you have an allergy, always check the label.
        </small>
      </section>
    </>
  );
}
