// Settings → Meal preferences (Phase I, meals as ideas): what the ideas follow. The existing answers (what you eat,
// budget, time, foods to leave out, allergies) and the new ones: quick on weekdays, protein-focused, breakfast style,
// and pinned favourites (a meal on chosen weekdays, in place of the old meal for each day). Each change saves at once
// and the ideas from today follow it; nothing is ever logged from here.
import type { ReactNode } from 'react';
import { addD, dayName, today, wkStart } from '../../../shared/model/dates.ts';
import { SLOTN } from '../../../shared/model/defaults.ts';
import { ALLERGEN_NAME, ALLERGENS, type Allergen } from '../../../shared/model/prefs.ts';
import type { Budget, CookTime, Diet } from '../../../shared/model/rotations.ts';
import type { Pin } from '../../../shared/model/ideas.ts';
import * as A from '../../lib/actions.ts';
import { cfg } from '../../lib/docs.ts';
import { ideaFor, type IdeaPrefs, loadIdeaPrefs } from '../../lib/mealweek.ts';
import { openSheet } from '../../lib/ui.ts';
import { RadioGrid, RowBtn, SaveOnLeave } from '../../components/ui.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { Plus } from '../../components/icons.tsx';
import { Choices, Group } from './parts.tsx';

const DIETS: { v: Diet; l: string }[] = [
  { v: 'any', l: 'Anything' },
  { v: 'pescatarian', l: 'Pescatarian' },
  { v: 'vegetarian', l: 'Vegetarian' },
  { v: 'vegan', l: 'Vegan' },
];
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

/** A switch row that saves when flipped. */
function Switch(p: { id: string; title: string; sub: string; on: boolean; flip: () => void }): ReactNode {
  return (
    <button
      type="button"
      className="row rowb"
      role="switch"
      aria-checked={p.on}
      aria-labelledby={`${p.id}-t`}
      aria-describedby={`${p.id}-d`}
      onClick={p.flip}
    >
      <span className="lbl">
        <span className="what" id={`${p.id}-t`}>
          {p.title}
        </span>
        <small id={`${p.id}-d`}>{p.sub}</small>
      </span>
      <span className={`switch${p.on ? ' on' : ''}`} aria-hidden="true" />
    </button>
  );
}

/** "Mon, Tue and Fri". */
const daysText = (days: number[]): string => {
  const names = [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d)).map(dayName);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? '');
};
/** A pinned favourite as its meal shows it: its name, and a note when it has a food you leave out. */
function pinShown(prefs: IdeaPrefs, p: Pin): { name: string; note: string } {
  if (p.id === 'out') return { name: 'Eating out', note: '' };
  const ws = wkStart(today()),
    d = addD(ws, (((p.days[0] ?? 1) + 6) % 7) as number),
    idea = ideaFor(cfg(), prefs, d, p.slot, 0);
  const own = cfg().meals[p.slot].find((o) => o.id === p.id);
  // A pin whose meal has an allergen you have isn't shown as the idea: say so.
  if (!idea || idea.id !== p.id) return { name: own?.n ?? 'A meal', note: 'Not shown: it has an allergen you picked' };
  return { name: idea.n, note: idea.note ?? '' };
}

export function MealPrefs(): ReactNode {
  const { prefs, readOnly } = loadIdeaPrefs(cfg()),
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
        {prefs.pins.map((p) => {
          const shown = pinShown(prefs, p);
          return (
            <div className="row" key={`${p.slot}-${p.id}-${p.days.join('')}`}>
              <span className="lbl">
                <span className="what">{shown.name}</span>
                <small>
                  {SLOTN[p.slot]} · {daysText(p.days)}
                  {shown.note ? ` · ${shown.note}` : ''}
                </small>
              </span>
              <button
                type="button"
                className="iconbtn x"
                aria-label={`Unpin ${shown.name} (${SLOTN[p.slot]}, ${daysText(p.days)})`}
                onClick={() => set({ pins: prefs.pins.filter((x) => x !== p) }, 'Unpinned')}
              >
                ×
              </button>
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
      <section className="card">
        <h2>Breakfast</h2>
        <RadioGrid label="Breakfast" items={BREAKFAST} value={prefs.breakfast} onPick={(v) => set({ breakfast: v })} />
      </section>
      <section className="card">
        <h2>What suits you</h2>
        <h3>What you eat</h3>
        <Choices label="What you eat" items={DIETS} value={prefs.diet} onPick={(v) => set({ diet: v })} />
        <small>Built-in ideas are all vegetarian.</small>
        <h3>Budget</h3>
        <RadioGrid label="Budget" items={BUDGETS} value={prefs.budget} onPick={(v) => set({ budget: v })} />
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
                {ALLERGEN_NAME[a]}
              </button>
            ))}
          </div>
        </fieldset>
        <small>
          An idea with an allergen you pick is never shown, your own meals included. Ingredients differ between brands,
          so if you have an allergy, always check the label.
        </small>
      </section>
    </>
  );
}
