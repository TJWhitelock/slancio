// The Recipes Filters sheet (P4, 21 Dec 2026; the cookbook pass, 23 Dec; the owner's Filters mockup, 25 Dec: removable
// chips over the list, one sheet to add them, a live count). Its groups, each with its own Clear: Cuisine (pick any, the
// big four first, More… past 8), Ready in (one), Main protein (pick any; once the live import's rows carry one), Good
// for (Freezes, Packed lunch, Before training once the live recipes have one, Microwave only or No-cook), Diet (only
// what narrows the diet in Settings), the nutrients for your portion, Ingredients (Cook with: things you have now,
// picked from the kitchen's shop names; Leave out: words; a step each) and Sort (Best fit reads "Most of yours first"
// while Cook with is on); then the three switches for this list only (they start from Settings › Nutrition and never change it), and
// diet and allergies, always on. Each option says how many recipes it would give with everything else on; one with
// none is dimmed and can't be picked unless it is on. Nothing applies until "Show N dinners", which counts as you pick;
// Cancel leaves everything as it was; Clear all takes off every filter added on the list and puts the three switches
// back as Settings › Nutrition has them (never all off; the list's dish stays).
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DIET_NAME } from '../../../shared/model/diet.ts';
import { FOOD_SWITCHES } from '../../../shared/model/foodprefs.ts';
import { CUISINES, type Cuisine, PROTEIN_KEYS, PROTEINS, type Protein } from '../../../shared/recipes/browse.ts';
import { mealsOffered, type NutrientFilter, WORDS_MAX } from '../../../shared/recipes/rules.ts';
import { FILTER_WORDS, LIST_WORDS, MEAL_WORDS, NUTRIENT_WORDS, SWITCH_WORDS } from '../../../shared/recipes/words.ts';
import { timesNow } from '../../lib/foodprefs.ts';
import {
  addWord,
  aimNow,
  clearedFor,
  cuisineOrder,
  dietChoices,
  FILTER_NUTRIENTS,
  type Facets,
  type FilterNutrient,
  type GoodFor,
  keptList,
  type ListFilters,
  listFilters,
  listSwitches,
  nutrientText,
  READY_CHOICES,
  type ReadyIn,
  searchBody,
  searchRecipes,
  searchWords,
  setListFilters,
} from '../../lib/recipes.ts';
import { fuelLive } from '../../lib/recipestatus.ts';
import { closeSheet, ui } from '../../lib/ui.ts';
import { dietAlways } from '../../views/Recipes.tsx';
import { Switch } from '../../views/settings/parts.tsx';
import { RadioGrid, RowBtn } from '../ui.tsx';
import { CookWithPicker, useIngredients } from './cookwith.tsx';
import { SheetPage, Step } from './frame.tsx';

type Mode = 'any' | 'least' | 'most';
/** How many cuisines show before More…. */
const CUISINES_SHOWN = 8;

/** One nutrient's step: Any, At least or At most, and the figure. */
function NutrientStep(p: {
  k: FilterNutrient;
  f: NutrientFilter | undefined;
  set: (f: NutrientFilter | null) => void;
}) {
  const [mode, setMode] = useState<Mode>(p.f ? (p.f.atLeast !== undefined ? 'least' : 'most') : 'any'),
    [text, setText] = useState(p.f ? String(p.f.atLeast ?? p.f.atMost ?? '') : ''),
    unit = p.k === 'kcal' ? 'kcal' : 'g',
    places = p.k === 'kcal' ? 0 : p.k === 'salt' ? 2 : 1;
  const apply = (m: Mode, t: string): void => {
    const v = Number(t.replace(',', '.'));
    if (m === 'any') p.set(null);
    else if (t.trim() && Number.isFinite(v) && v >= 0 && v <= (p.k === 'kcal' ? 5000 : 500)) {
      const r = Math.round(v * 10 ** places) / 10 ** places;
      p.set(m === 'least' ? { key: p.k, atLeast: r } : { key: p.k, atMost: r });
    }
  };
  return (
    <>
      <RadioGrid
        className="seg tap"
        label={NUTRIENT_WORDS[p.k]}
        items={[
          { v: 'any', l: LIST_WORDS.any },
          { v: 'least', l: FILTER_WORDS.atLeast },
          { v: 'most', l: FILTER_WORDS.atMost },
        ]}
        value={mode}
        onPick={(m) => {
          setMode(m);
          apply(m, text);
        }}
      />
      {mode === 'any' ? null : (
        <label className="f">
          <span>
            {mode === 'least' ? FILTER_WORDS.atLeast : FILTER_WORDS.atMost} ({unit})
          </span>
          <input
            type="text"
            inputMode={places ? 'decimal' : 'numeric'}
            autoComplete="off"
            maxLength={7}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              apply(mode, e.target.value);
            }}
          />
        </label>
      )}
    </>
  );
}

/** The ingredients the Leave out step offers with a tap (owner's mockup, 25 Dec): the ones people often leave out. */
const OFTEN_LEFT_OUT = ['mushroom', 'onion', 'coriander', 'chilli', 'olives', 'aubergine'];
const cap = (t: string): string => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;

/** A group's heading, with its own Clear while something in it is on. */
function GroupHead(p: { id: string; title: string; any?: boolean; on: boolean; clear: () => void }): ReactNode {
  return (
    <div className="rfhead">
      <h3 id={p.id}>
        {p.title}
        {p.any ? <span className="rfany"> · {FILTER_WORDS.pickAny}</span> : null}
      </h3>
      {p.on ? (
        <button
          type="button"
          className="textbtn rfclear"
          aria-label={`${FILTER_WORDS.clear} ${p.title}`}
          onClick={() => {
            p.clear();
            // The Clear goes with what it cleared: on to the group's first option.
            requestAnimationFrame(() =>
              document.querySelector<HTMLElement>(`#sheet section[aria-labelledby="${p.id}"] button`)?.focus(),
            );
          }}
        >
          {FILTER_WORDS.clear}
        </button>
      ) : null}
    </div>
  );
}
/** A chip that turns an option on and off, with how many it would give; dimmed and inert at none unless it is on. */
function Pick(p: { on: boolean; text: string; n: number | undefined; flip: () => void; data?: string }): ReactNode {
  const off = p.n === 0 && !p.on;
  return (
    <button
      type="button"
      data-pick={p.data}
      className={`chip${p.on ? ' on' : ''}${off ? ' rfnone' : ''}`}
      aria-pressed={p.on}
      aria-disabled={off ? true : undefined}
      onClick={() => {
        if (!off) p.flip();
      }}
    >
      {p.text}
      {p.n !== undefined ? (
        <>
          {' '}
          <small>{p.n}</small>
        </>
      ) : null}
    </button>
  );
}
const toggle = <T,>(list: readonly T[], x: T): T[] => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

/** Leave out: a word typed, or one of the often left out, each a chip that takes it off. */
function WordsStep(p: {
  words: string[];
  set: (w: string[]) => void;
  text: string;
  setText: (t: string) => void;
}): ReactNode {
  const { text, setText } = p,
    full = p.words.length >= WORDS_MAX,
    box = useRef<HTMLInputElement>(null),
    // Where the focus goes once drawn: the box after a word typed and added; otherwise never the box (on a phone that
    // brings the keyboard up over the suggestions and Show) but the next suggestion or word, else Done.
    refocus = useRef<{ to: 'box' } | { to: 'sugg' | 'word'; i: number } | null>(null),
    add = (w: string, typedIn: boolean, i = 0): void => {
      p.set(addWord(p.words, w));
      if (typedIn) setText('');
      refocus.current = typedIn ? { to: 'box' } : { to: 'sugg', i };
    };
  useLayoutEffect(() => {
    const r = refocus.current;
    if (!r) return;
    refocus.current = null;
    const body = box.current?.closest('.sbody'),
      done = document.querySelector<HTMLElement>('#sheet .steptrail button');
    if (r.to === 'box' && box.current && !box.current.disabled) {
      box.current.focus();
      return;
    }
    const list = [
        ...(body?.querySelectorAll<HTMLElement>(r.to === 'word' ? '.rfwords button' : '.rfoften button') ?? []),
      ],
      at = r.to === 'box' ? 0 : r.i;
    (list[at] ?? list[at - 1] ?? done)?.focus();
  });
  return (
    <>
      <form
        className="rfword"
        onSubmit={(e) => {
          e.preventDefault();
          add(text, true);
        }}
      >
        <input
          ref={box}
          type="text"
          aria-label={FILTER_WORDS.leaveOut}
          placeholder={FILTER_WORDS.typeIngredient}
          autoComplete="off"
          enterKeyHint="done"
          maxLength={30}
          disabled={full}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="btn tonal sm" disabled={full || !text.trim()}>
          {FILTER_WORDS.add}
        </button>
      </form>
      {full ? <small>{FILTER_WORDS.upTo(WORDS_MAX)}</small> : null}
      {p.words.length ? (
        <div className="chips tap rfwords">
          {p.words.map((w, i) => (
            <button
              type="button"
              key={w}
              className="chip on rfavoid"
              aria-label={`Remove ${cap(w)}`}
              onClick={() => {
                p.set(p.words.filter((x) => x !== w));
                refocus.current = { to: 'word', i };
              }}
            >
              {cap(w)} <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      ) : null}
      {!full && OFTEN_LEFT_OUT.some((w) => !p.words.includes(w)) ? (
        <>
          <h3 id="rf-often">{FILTER_WORDS.oftenLeftOut}</h3>
          <div className="chips tap rfoften" role="group" aria-labelledby="rf-often">
            {OFTEN_LEFT_OUT.filter((w) => !p.words.includes(w)).map((w, i) => (
              <button type="button" key={w} className="chip" onClick={() => add(w, false, i)}>
                {cap(w)}
              </button>
            ))}
          </div>
        </>
      ) : null}
      <small>{FILTER_WORDS.wordsFoot}</small>
    </>
  );
}

/** Where the sheet was opened: a list counts within its dish; the Recipes page and the search, the meal (the search
 *  with its words). */
const withContext = (d: ListFilters): ListFilters =>
  ui.morePage === 'recipelist' ? d : { ...d, family: null, families: [] };
const wordsNow = (): string => (ui.morePage === 'recipesearch' ? searchWords().trim() : '');

export function RecipeFiltersSheet(): ReactNode {
  const [d, setD] = useState<ListFilters>(() => listFilters()),
    [step, setStep] = useState<FilterNutrient | 'cook' | 'avoid' | null>(null),
    [n, setN] = useState<number | null>(null),
    // The last count couldn't be had (offline, or refused): "Show dinners", and no counts on the options.
    [failed, setFailed] = useState(false),
    // A word typed in the Ingredients step and not yet added: added on Done, Back or Show, never lost.
    [typed, setTyped] = useState(''),
    // How many each option gives: what the screen under the sheet was answered with, then the sheet's own answers.
    [facets, setFacets] = useState<Facets | null>(() => {
      const k = keptList(JSON.stringify(searchBody(withContext(listFilters()), wordsNow())));
      return k?.k === 'ok' ? k.a.facets : null;
    }),
    // Picked when the sheet opened, or tapped since: they stay until it closes, so a chip never goes from under the
    // finger or the keyboard focus.
    [touched, setTouched] = useState<Cuisine[]>(() => listFilters().cuisines),
    [allCuisines, setAllCuisines] = useState(false),
    // Cook with's shop names (asked once a visit): none, and it isn't offered.
    ingredients = useIngredients(),
    focusCuisine = useRef<Cuisine | null>(null),
    cuisineGroup = useRef<HTMLDivElement>(null);
  const offered = mealsOffered(timesNow()),
    meal = offered.includes(d.meal) ? d.meal : (offered[0] ?? 'dinner'),
    // With the word typed in an open Leave out step.
    withTyped = (x: ListFilters): ListFilters =>
      step === 'avoid' && typed.trim() ? { ...x, avoid: addWord(x.avoid, typed) } : x,
    draft = withTyped({ ...d, meal }),
    sw = listSwitches(d),
    always = dietAlways(),
    diets = dietChoices(),
    key = JSON.stringify(searchBody(withContext(draft), wordsNow()));
  // How many it will show, and each option's count, asked again a moment after each change.
  // The last count stays on the button meanwhile.
  useEffect(() => {
    const stop = new AbortController();
    const t = setTimeout(async () => {
      const r = await searchRecipes(JSON.parse(key), stop.signal, { offset: 0, limit: 1 });
      if (stop.signal.aborted) return;
      if (r.k === 'ok') {
        setN(r.a.matched);
        setFacets(r.a.facets);
        setFailed(false);
      } else setFailed(true);
    }, 200);
    return () => {
      clearTimeout(t);
      stop.abort();
    };
  }, [key]);
  const nf = (k: FilterNutrient): NutrientFilter | undefined => d.nutrients.find((x) => x.key === k);
  const setNutrient = (k: FilterNutrient, f: NutrientFilter | null): void =>
    setD((x) => ({ ...x, nutrients: [...x.nutrients.filter((y) => y.key !== k), ...(f ? [f] : [])] }));
  const show = (): void => {
    setListFilters(draft);
    closeSheet();
  };
  const asWritten = aimNow(meal).by === 'none';
  // Cuisine (owner, 23 Dec): the meal's, the big four first, then the rest by name; past 8, More… shows the rest. One
  // picked that the meal no longer has stays, so it can be taken off.
  const cuisines = cuisineOrder([
      ...new Set([...(Object.keys(facets?.cuisines ?? {}) as Cuisine[]), ...touched, ...d.cuisines]),
    ]),
    shownCuisines =
      allCuisines || cuisines.length <= CUISINES_SHOWN
        ? cuisines
        : cuisines.filter((c, i) => i < CUISINES_SHOWN || touched.includes(c) || d.cuisines.includes(c));
  // More…: the keyboard and screen reader go on to the first cuisine it showed.
  useEffect(() => {
    const c = focusCuisine.current;
    if (!c || !allCuisines) return;
    focusCuisine.current = null;
    cuisineGroup.current?.querySelector<HTMLButtonElement>(`[data-pick="${c}"]`)?.focus();
  }, [allCuisines]);
  const proteins = facets?.proteins
      ? PROTEIN_KEYS.filter((k) => facets.proteins?.[k] !== undefined || d.proteins.includes(k))
      : d.proteins,
    goodOn = (g: GoodFor): boolean =>
      g === 'fuel' ? d.fuel : g === 'microwave-only' || g === 'no-cook' ? d.equipment === g : d.keeps.includes(g),
    flipGood = (g: GoodFor): void =>
      setD((x) =>
        g === 'fuel'
          ? { ...x, fuel: !x.fuel }
          : g === 'microwave-only' || g === 'no-cook'
            ? // One of the two (No-cook allows a blender, Microwave only a microwave).
              { ...x, equipment: x.equipment === g ? null : g }
            : { ...x, keeps: toggle(x.keeps, g) },
      ),
    good: GoodFor[] = [
      'freezes',
      'packed-lunch',
      ...(fuelLive() ? (['fuel'] as const) : []),
      'microwave-only',
      'no-cook',
    ],
    goodWords: Record<GoodFor, string> = {
      freezes: FILTER_WORDS.freezes,
      'packed-lunch': FILTER_WORDS.packedLunch,
      fuel: FILTER_WORDS.beforeTraining,
      'microwave-only': FILTER_WORDS.microwaveOnly,
      'no-cook': FILTER_WORDS.noCook,
    },
    showLine = n === null || failed ? LIST_WORDS.showAll(meal) : LIST_WORDS.showN(n, meal);
  // The numbers (and the dimming) only from an answer for what is picked now: the options stay when one can't come.
  const counts = failed ? null : facets;
  // The Ingredients step closing (Done, Back): the word typed goes in.
  const leaveStep = (): void => {
    setD((x) => withTyped(x));
    setTyped('');
    setStep(null);
  };
  // The button, and (where it is on screen) the count read out as it changes.
  const showButton = (said: boolean): ReactNode => (
    <div className="rcshow">
      {said ? (
        <p className="sr" role="status" aria-live="polite">
          {showLine}
        </p>
      ) : null}
      <button type="button" className="btn" onClick={show}>
        {showLine}
      </button>
    </div>
  );
  return (
    <SheetPage
      title={FILTER_WORDS.title}
      size="full"
      save={{ l: FILTER_WORDS.clearAll, on: () => setD(clearedFor({ ...d, meal })) }}
    >
      {cuisines.length ? (
        <section className="rfsec" aria-labelledby="rf-cuisine">
          <GroupHead
            id="rf-cuisine"
            title={FILTER_WORDS.cuisine}
            any
            on={d.cuisines.length > 0}
            clear={() => setD((x) => ({ ...x, cuisines: [] }))}
          />
          <div className="chips tap" role="group" aria-labelledby="rf-cuisine" ref={cuisineGroup}>
            {shownCuisines.map((c) => (
              <Pick
                key={c}
                data={c}
                on={d.cuisines.includes(c)}
                text={CUISINES[c]}
                n={counts ? (counts.cuisines[c] ?? 0) : undefined}
                flip={() => {
                  setTouched((t) => (t.includes(c) ? t : [...t, c]));
                  setD((x) => ({ ...x, cuisines: toggle(x.cuisines, c) }));
                }}
              />
            ))}
            {shownCuisines.length < cuisines.length ? (
              <button
                type="button"
                className="chip"
                onClick={() => {
                  focusCuisine.current = cuisines.find((c) => !shownCuisines.includes(c)) ?? null;
                  setAllCuisines(true);
                }}
              >
                {FILTER_WORDS.more}
              </button>
            ) : null}
          </div>
        </section>
      ) : null}
      <section className="rfsec" aria-labelledby="rf-ready">
        <GroupHead
          id="rf-ready"
          title={FILTER_WORDS.readyIn}
          on={d.readyIn !== null}
          clear={() => setD((x) => ({ ...x, readyIn: null }))}
        />
        <RadioGrid
          wrap
          className="chips tap"
          label={FILTER_WORDS.readyIn}
          items={[
            ...READY_CHOICES.map((m) => ({
              v: m as number,
              l: `${m} min`,
              ...(counts
                ? { sub: String(counts.readyIn[String(m)] ?? 0), off: (counts.readyIn[String(m)] ?? 0) === 0 }
                : {}),
            })),
            { v: 0, l: LIST_WORDS.any, ...(counts ? { sub: String(counts.readyIn.any ?? 0) } : {}) },
          ]}
          value={d.readyIn ?? 0}
          onPick={(v) => setD((x) => ({ ...x, readyIn: v ? (v as ReadyIn) : null }))}
        />
      </section>
      {facets?.proteins || d.proteins.length ? (
        <section className="rfsec" aria-labelledby="rf-protein">
          <GroupHead
            id="rf-protein"
            title={FILTER_WORDS.mainProtein}
            any
            on={d.proteins.length > 0}
            clear={() => setD((x) => ({ ...x, proteins: [] }))}
          />
          <div className="chips tap" role="group" aria-labelledby="rf-protein">
            {proteins.map((k: Protein) => (
              <Pick
                key={k}
                data={k}
                on={d.proteins.includes(k)}
                text={PROTEINS[k]}
                n={counts?.proteins ? (counts.proteins[k] ?? 0) : undefined}
                flip={() => setD((x) => ({ ...x, proteins: toggle(x.proteins, k) }))}
              />
            ))}
          </div>
        </section>
      ) : null}
      <section className="rfsec" aria-labelledby="rf-good">
        <GroupHead
          id="rf-good"
          title={FILTER_WORDS.goodFor}
          on={good.some(goodOn)}
          clear={() => setD((x) => ({ ...x, keeps: [], fuel: false, equipment: null }))}
        />
        <div className="chips tap" role="group" aria-labelledby="rf-good">
          {good.map((g) => (
            <Pick
              key={g}
              data={g}
              on={goodOn(g)}
              text={goodWords[g]}
              n={counts ? (counts.good[g] ?? 0) : undefined}
              flip={() => flipGood(g)}
            />
          ))}
        </div>
        <small>{FILTER_WORDS.kettleNote}</small>
        {fuelLive() ? <small>{FILTER_WORDS.beforeTrainingLine}</small> : null}
      </section>
      {diets.length ? (
        <section className="rfsec" aria-labelledby="rf-diet">
          <GroupHead
            id="rf-diet"
            title={FILTER_WORDS.diet}
            on={d.diet !== null}
            clear={() => setD((x) => ({ ...x, diet: null }))}
          />
          <div className="chips tap" role="group" aria-labelledby="rf-diet">
            {diets.map((x) => (
              <button
                type="button"
                key={x}
                className={`chip${d.diet === x ? ' on' : ''}`}
                aria-pressed={d.diet === x}
                onClick={() => setD((y) => ({ ...y, diet: y.diet === x ? null : x }))}
              >
                {DIET_NAME[x]}
              </button>
            ))}
          </div>
        </section>
      ) : null}
      <section className="rfsec" aria-labelledby="rf-nut">
        <GroupHead
          id="rf-nut"
          title={asWritten ? LIST_WORDS.forAsWritten : LIST_WORDS.forPortion(MEAL_WORDS[meal])}
          on={d.nutrients.length > 0}
          clear={() => setD((x) => ({ ...x, nutrients: [] }))}
        />
        <div className="list">
          {FILTER_NUTRIENTS.map((k) => {
            const f = nf(k);
            return (
              <RowBtn
                key={k}
                title={NUTRIENT_WORDS[k]}
                value={f ? nutrientText(f, false).slice(NUTRIENT_WORDS[k].length + 1) : LIST_WORDS.any}
                className={f ? 'rcon' : undefined}
                chevron
                opener={`rf-${k}`}
                onClick={() => setStep(k)}
              />
            );
          })}
        </div>
      </section>
      {FILTER_NUTRIENTS.map((k) => (
        <Step key={k} open={step === k} title={NUTRIENT_WORDS[k]} onBack={() => setStep(null)}>
          <NutrientStep k={k} f={nf(k)} set={(f) => setNutrient(k, f)} />
        </Step>
      ))}
      <section className="rfsec" aria-labelledby="rf-ing">
        <GroupHead
          id="rf-ing"
          title={FILTER_WORDS.ingredients}
          on={d.cookWith.length + d.avoid.length > 0}
          clear={() => setD((x) => ({ ...x, cookWith: [], avoid: [] }))}
        />
        <div className="chips tap">
          {/* Gone once the shop names are known to hold none this person can have (an import from before them has none). */}
          {ingredients === null || ingredients.some((x) => !x.out) ? (
            <button
              type="button"
              // While the shop names load, its room is kept (visibility: hidden, so out of reach and unread), so Leave out
              // never moves.
              className={`chip${ingredients === null ? ' rfwait' : ''}`}
              data-opener="rf-cook"
              aria-label={`${FILTER_WORDS.cookWith}${d.cookWith.length ? ` ${d.cookWith.length}` : ''}`}
              onClick={() => setStep('cook')}
            >
              <span aria-hidden="true">+ </span>
              {FILTER_WORDS.cookWith}
              {d.cookWith.length ? <small> {d.cookWith.length}</small> : null}
            </button>
          ) : null}
          <button
            type="button"
            className="chip"
            data-opener="rf-avoid"
            aria-label={`${FILTER_WORDS.leaveOut}${d.avoid.length ? ` ${d.avoid.length}` : ''}`}
            onClick={() => setStep('avoid')}
          >
            <span aria-hidden="true">− </span>
            {FILTER_WORDS.leaveOut}
            {d.avoid.length ? <small> {d.avoid.length}</small> : null}
          </button>
        </div>
        {d.cookWith.length + d.avoid.length ? (
          <div className="chips tap">
            {d.cookWith.map((w) => (
              <button
                type="button"
                key={`c-${w}`}
                className="chip on"
                aria-label={`Remove ${cap(w)}`}
                onClick={() => setD((x) => ({ ...x, cookWith: x.cookWith.filter((y) => y !== w) }))}
              >
                {cap(w)} <span aria-hidden="true">×</span>
              </button>
            ))}
            {d.avoid.map((w) => (
              <button
                type="button"
                key={`a-${w}`}
                className="chip on rfavoid"
                aria-label={`Remove ${LIST_WORDS.leaveOutChip(w)}`}
                onClick={() => setD((x) => ({ ...x, avoid: x.avoid.filter((y) => y !== w) }))}
              >
                {LIST_WORDS.leaveOutChip(w)} <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
        ) : null}
      </section>
      <Step
        open={step === 'cook'}
        title={FILTER_WORDS.cookWith}
        onBack={leaveStep}
        trail={
          <button type="button" className="btn text sm hb save" onClick={leaveStep}>
            {FILTER_WORDS.done}
          </button>
        }
      >
        <CookWithPicker
          list={ingredients ?? []}
          picked={d.cookWith}
          set={(l) => setD((x) => ({ ...x, cookWith: l }))}
          done={() => document.querySelector<HTMLElement>('#sheet .steptrail button')}
        />
        {showButton(true)}
      </Step>
      <Step
        open={step === 'avoid'}
        title={FILTER_WORDS.leaveOut}
        onBack={leaveStep}
        trail={
          <button type="button" className="btn text sm hb save" onClick={leaveStep}>
            {FILTER_WORDS.done}
          </button>
        }
      >
        <WordsStep words={d.avoid} set={(w) => setD((x) => ({ ...x, avoid: w }))} text={typed} setText={setTyped} />
        {showButton(true)}
      </Step>
      <section className="rfsec" aria-labelledby="rf-sort">
        <h3 id="rf-sort">{FILTER_WORDS.sort}</h3>
        <RadioGrid
          wrap
          className="chips tap"
          label={FILTER_WORDS.sort}
          items={[
            // While Cook with is on, the list's own order is the most of yours first.
            { v: 'fit' as const, l: d.cookWith.length ? FILTER_WORDS.mostOfYours : FILTER_WORDS.bestFit },
            { v: 'quick' as const, l: FILTER_WORDS.quickest },
            { v: 'protein' as const, l: FILTER_WORDS.mostProtein },
          ]}
          value={d.sort}
          onPick={(v) => setD((x) => ({ ...x, sort: v }))}
        />
      </section>
      <div className="list">
        {FOOD_SWITCHES.map((k) => (
          <Switch
            key={k}
            id={`rf-${k}`}
            title={SWITCH_WORDS[k].label}
            sub={SWITCH_WORDS[k].detail}
            on={sw[k]}
            flip={() => setD((x) => ({ ...x, sw: { ...x.sw, [k]: !listSwitches(x)[k] } }))}
          />
        ))}
      </div>
      {always ? (
        <div className="callout">
          <p>
            <b>{LIST_WORDS.always}</b>
          </p>
          <p>{always}</p>
        </div>
      ) : null}
      {showButton(step === null)}
    </SheetPage>
  );
}
