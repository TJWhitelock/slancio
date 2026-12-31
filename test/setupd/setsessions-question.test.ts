// Fine comb 31 Dec, L3: the "Set sessions" page showed only its heading and "No" / "Yes, add them"; its question was a
// screen-reader label alone. It is on screen now, as the other set-up questions are, and still names the choice for a
// screen reader. Its words say what a set session is (Tom, 01:46): something already done on a fixed day, which the
// plan works round, not the plan's own long session. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { both, firstRun, freshEach } from './helpers.ts';

freshEach();

const Q = 'Anything you already do on a fixed day?',
  LINE = 'Matches, club runs or classes. Your plan works round them.';
/** The Set sessions page as drawn for these answers. */
async function html(d: F.ExDraft): Promise<string> {
  F.keepDraft('exercise', d);
  F.goPage('exercise', 'ex-sets');
  const { SetupFlow } = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
  )) as { SetupFlow: FunctionComponent<{ view: string }> };
  return renderToStaticMarkup(createElement(SetupFlow, { view: 'exercise' }));
}

describe('L3: Set sessions asks its question in words on screen', () => {
  it('the question is text on the page, above No and Yes, and still names the choice', async () => {
    firstRun();
    const h = await html(
        both({ cardio: 'no', cardioActs: [], liftAvail: [1, 3, 5], cardioAvail: [1, 3, 5], lifts: 3, cardioSet: null }),
      ),
      // The page's words, without its markup (an aria-label is not on screen).
      text = h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).toContain(`${Q} ${LINE} No Yes, add them`);
    expect(h).toMatch(new RegExp(`role="radiogroup" aria-label="${Q.replace('?', '\\?')}" aria-describedby="[^"]+"`));
  });
});
