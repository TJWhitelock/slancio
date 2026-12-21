// Race plans 6a, chunk A: a coach's card with a link (Card.link) shows its choices equal, in order, with no "Not now":
// the plan-finished card's middle choice opens Train for something. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Card } from '../../src/shared/model/coach.ts';
import { useDocs as setDocs } from '../fixtures.ts';

const card = (link: Card['link']): Card => ({
  id: 'cardio:goal:done',
  kind: 'cardio',
  title: 'Plan finished. What next?',
  body: 'b',
  sig: 's',
  label: 'Keep these runs as my week',
  accept: () => ({ ok: false, reason: 'changed', problem: '' }),
  alt: { label: 'Stop the running plan', accept: () => ({ ok: false, reason: 'changed', problem: '' }) },
  ...(link ? { link } : {}),
});
let CoachCard: FunctionComponent<{ c: Card; act: (f: () => boolean) => () => void }>;
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/Coach.tsx', import.meta.url))
  )) as { CoachCard: typeof CoachCard };
  CoachCard = m.CoachCard;
});
const buttons = (c: Card): string[] =>
  [
    ...renderToStaticMarkup(createElement(CoachCard, { c, act: (f: () => boolean) => () => void f() })).matchAll(
      /<button[^>]*class="([^"]*)"[^>]*>([^<]*)<\/button>/g,
    ),
  ].map((m) => `${m[2]}|${m[1]}`);

describe('a card with a link', () => {
  it('three equal choices, the link second when `mid`, and no Not now', () => {
    setDocs();
    expect(buttons(card({ label: 'Train for something else', open: 'goal', mid: true }))).toEqual([
      'Keep these runs as my week|btn tonal sm',
      'Train for something else|btn tonal sm',
      'Stop the running plan|btn tonal sm',
    ]);
  });
  it('last without `mid`', () => {
    setDocs();
    expect(buttons(card({ label: 'Train for something', open: 'goal' })).map((b) => b.split('|')[0])).toEqual([
      'Keep these runs as my week',
      'Stop the running plan',
      'Train for something',
    ]);
  });
  it('without a link the card keeps Not now', () => {
    setDocs();
    expect(buttons(card(undefined)).map((b) => b.split('|')[0])).toContain('Not now');
  });
});
