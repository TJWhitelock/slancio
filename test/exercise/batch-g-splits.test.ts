// "Your workouts" (Tom's review, 28 Dec, item 4; batch G, the approved mockup's Recommended frame (a)): every split can
// be opened in place, not only the suggested one. Each other split is a row with its line (how often each muscle,
// about how long, for the length chosen), who it suits and "See the workouts"; opened, its real workouts and what
// skipping a day costs. Made-up answers only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SPLITS } from '../../src/shared/model/splits.ts';
import { type Answers, minsWords, recommend } from '../../src/shared/model/trainer.ts';
import { useDocs } from '../fixtures.ts';

const a: Answers = { days: 3, length: 75, level: 'some', aim: 'general', place: 'gym', avoid: [] };
type C = FunctionComponent<Record<string, unknown>>;
const mod = async (): Promise<Record<string, C>> =>
  (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/SplitPicker.tsx', import.meta.url))
  )) as Record<string, C>;
const page = async (p: Record<string, unknown>): Promise<string> => {
  useDocs();
  const m = await mod();
  return renderToStaticMarkup(
    createElement(m.SplitPage as C, { a, onPick: () => {}, onDone: () => {}, noOwn: true, ...p }),
  );
};
const text = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('“Your workouts”: the other splits', () => {
  it('each other split says how often, about how long for the length chosen, and who it suits', async () => {
    // A pick that isn't the suggestion opens Others with the page.
    const h = await page({ options: ['fb3', 'ulfb3', 'ppl3'], value: 'ulfb3', length: 75 }),
      cards = recommend(a, 30, 75).cards;
    for (const k of ['ulfb3', 'ppl3'] as const) {
      const c = cards.find((x) => x.id === k);
      if (!c) throw new Error(k);
      expect(text(h)).toContain(c.name);
      // The split's own honest line where it has one (Push, pull, legs at three days), as the suggested card does.
      expect(text(h)).toContain(c.honest ?? `Each muscle ${c.perMuscle.toLowerCase()} · ${minsWords(c.sessionRange)}`);
      expect(text(h)).toContain(`Suits: ${SPLITS[k].suits.charAt(0).toLowerCase()}${SPLITS[k].suits.slice(1)}`);
    }
  });
  it('each other split has its own “See the workouts”, closed until tapped, naming the split', async () => {
    const h = await page({ options: ['fb3', 'ulfb3', 'ppl3'], value: 'ulfb3', length: 75 });
    expect(h).toContain('aria-label="See the workouts: Upper, lower, full body"');
    expect(h).toContain('aria-label="See the workouts: Push, pull, legs, 3 days"');
    expect(h.match(/aria-expanded="false"/g)?.length).toBe(2);
    // Closed: no workouts listed for the others until opened.
    expect(h).not.toContain('class="spfacts short"');
  });
  it('the minutes follow the length chosen: a shorter length gives shorter workouts on the others too', async () => {
    const long = recommend(a, 30, 75).cards.find((x) => x.id === 'ppl3'),
      short = recommend(a, 30, 30).cards.find((x) => x.id === 'ppl3');
    expect(long?.sessionRange[0]).toBeGreaterThan(short?.sessionRange[0] ?? 0);
    const ul = (n: 30 | 75) => recommend(a, 30, n).cards.find((x) => x.id === 'ulfb3')?.sessionRange ?? [0, 0],
      h30 = await page({ options: ['fb3', 'ulfb3', 'ppl3'], value: 'ulfb3', length: 30 });
    expect(text(h30)).toContain(`Each muscle twice a week · ${minsWords(ul(30))}`);
    expect(minsWords(ul(30))).not.toBe(minsWords(ul(75)));
  });
  it('opened, a split shows its real workouts and what skipping a day costs (the short facts)', async () => {
    const m = await mod(),
      c = recommend(a, 30, 75).cards.find((x) => x.id === 'ulfb3');
    if (!c) throw new Error('ulfb3');
    const h = renderToStaticMarkup(createElement(m.SplitFacts as C, { c, short: true, id: 'f1' }));
    for (const w of c.workouts) expect(text(h)).toContain(`${w.name}:`);
    // The workouts as built, every exercise of each.
    expect(c.workouts.flatMap((w) => w.items).length).toBeGreaterThan(10);
    expect(text(h)).toContain('If you skip a day:');
    expect(h).toContain('id="f1"');
    // In a sentence each starts lower case, but a name keeps its capital ("Romanian deadlift").
    expect(text(h)).toContain('Romanian deadlift');
    expect(text(h)).not.toContain('romanian deadlift');
    expect(text(h)).toContain('back squat');
  });
  it('“I’ll build my own” stays a row only, starting from the suggested split', async () => {
    const h = await page({ options: ['fb3', 'ulfb3'], value: 'own', noOwn: false });
    expect(text(h)).toContain('I’ll build my own');
    expect(text(h)).toContain('Starts from Full body, 3 days');
    expect(h).not.toContain('aria-label="See the workouts: I’ll build my own"');
  });
});
