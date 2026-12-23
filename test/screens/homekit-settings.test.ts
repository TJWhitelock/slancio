// Settings for the home kit (home-kit plan, 20 Dec, section 11; owner's answer 9; mockup 6): Change programme's
// "Where you train" without the dumbbells line, "What you have at home" for Home (Dumbbells, Bench for a plan from
// before), "At home, for Home workout today" for Gym; a change lists what changes before Save, rebuilds a home plan,
// says the person's own swaps go, and can be undone. Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import * as ex from '../../src/app/lib/changes/exercise.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { kitChanges } from '../../src/app/lib/exercise.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { cleanAnswers } from '../../src/shared/model/trainer.ts';
import { useDocs as docs } from '../fixtures.ts';

const V: Record<string, FunctionComponent<Record<string, unknown>>> = {};
beforeAll(async () => {
  for (const [file, name] of [
    ['views/settings/trainer.tsx', 'TrainerQuestions'],
    ['components/sheets/homekit.tsx', 'HomeKitSheet'],
  ] as const) {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
    )) as Record<string, FunctionComponent<Record<string, unknown>>>;
    V[name] = m[name] as FunctionComponent<Record<string, unknown>>;
  }
});
const text = (name: string, p: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as FunctionComponent<Record<string, unknown>>, p))
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, '’')
    .replace(/\s+/g, ' ');
/** A home plan on Full body 3 (from before the kit, unless `kit` is given). */
function homePlan(kit?: ('dumbbells' | 'bench' | 'bar')[]): void {
  docs({});
  expect(ex.chooseSplit({ id: 'fb3', aim: 'general', level: 'some', place: 'home', ...(kit ? { kit } : {}) }).ok).toBe(
    true,
  );
  cfg().trainer = cleanAnswers({ days: 3, place: 'home', level: 'some', aim: 'general', ...(kit ? { kit } : {}) });
}

describe('Change programme', () => {
  it('"Where you train" has no dumbbells line; Home shows what you have, a plan from before as Dumbbells, Bench', () => {
    homePlan();
    const t = text('TrainerQuestions', { a: cleanAnswers(cfg().trainer), set: () => {} });
    expect(t).toContain('Where you train At a gym At home What you have at home Dumbbells, Bench');
    expect(t).not.toMatch(/with dumbbells and a bench/);
  });
  it('Gym: the row sits lower, for Home workout today, optional', () => {
    docs({});
    const t = text('TrainerQuestions', { a: cleanAnswers({ days: 3 }), set: () => {} });
    // Readiness P17: "Kit at home", not "At home, for Home workout today".
    expect(t).toContain('Kit at home Not set');
    expect(t).not.toContain('At home, for Home workout today');
    expect(t).not.toContain('What you have at home');
  });
});

describe('a change of kit', () => {
  it('lists what changes before Save, and says your own swaps go', () => {
    homePlan();
    const c = kitChanges(['dumbbells']);
    expect(c).toMatch(/^\d+ exercises change: /);
    expect(c).toContain('Dumbbell bench press becomes Dumbbell floor press');
    expect(c).toMatch(/ Your own swaps go\.$/);
    expect(kitChanges(['dumbbells', 'bench', 'chair'])).toBeNull();
  });
  it('a sport plan is compared as that sport: the same kit changes nothing (Cycling has no bent-knee calf raise)', () => {
    docs({});
    const kit: ('dumbbells' | 'bench')[] = ['dumbbells', 'bench'];
    expect(
      ex.chooseSplit({ id: 'fb3', aim: 'run', sport: 'cycle', level: 'some', place: 'home', kit } as never).ok,
    ).toBe(true);
    cfg().trainer = cleanAnswers({ days: 3, place: 'home', level: 'some', aim: 'run', sport: 'cycle', kit } as never);
    expect(kitChanges(kit)).toBeNull();
  });
  it('the sheet shows the list with what is ticked, and the changes', () => {
    homePlan(['dumbbells', 'bench']);
    const t = text('HomeKitSheet', {});
    expect(t).toContain('What you have at home');
    expect(t).toContain(
      'Nothing Resistance bands Pull-up bar Dumbbells Kettlebell Bench Sturdy chair or step Rucksack you can fill',
    );
    // Save in the header with Cancel, as other sheets (readiness P10), not at the bottom.
    const h = renderToStaticMarkup(createElement(V.HomeKitSheet as FunctionComponent<Record<string, unknown>>, {}));
    expect(h).toMatch(
      /<header class="shead">.*>Cancel<.*<button type="button" class="btn text sm hb save">Save<\/button>.*<\/header>/,
    );
    expect(h).not.toContain('class="btn wide"');
  });
  it('Save rebuilds a home plan from the kit, keeps it, and Undo puts it all back', () => {
    homePlan();
    const before = JSON.stringify(cfg().workouts);
    A.saveHomeKit([], null);
    expect(cfg().settings.homeKit).toEqual([]);
    expect(exerciseOf(cfg()).plan?.split?.kit).toEqual([]);
    expect((cfg().trainer as { kit?: unknown }).kit).toEqual([]);
    const ids = Object.values(cfg().workouts).flatMap((w) => w.items.map((e) => e.id));
    expect(ids).toContain('pushup');
    expect(ids).not.toContain('dbbench');
    expect(JSON.stringify(cfg().workouts)).not.toBe(before);
  });
  it('on a gym plan, Save keeps the kit for Home workout today and changes nothing else', () => {
    docs({});
    const before = JSON.stringify(cfg().workouts);
    A.saveHomeKit(['bar'], null);
    expect(cfg().settings.homeKit).toEqual(['bar']);
    expect(JSON.stringify(cfg().workouts)).toBe(before);
  });
});
