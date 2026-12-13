// Stage 4 in the app: the bell's words, how long ago, its button, and the Friends switches as sent. Made-up people.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { friendsOf } from '../../src/app/lib/notify.ts';
import { _setSocialForTest, type BellItem, type SocialState } from '../../src/app/lib/social.ts';

let Bell: FunctionComponent;
let ago: (at: number, now?: number) => string;
let bellWords: (x: BellItem) => { what: string; sub: string };
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/Bell.tsx', import.meta.url))
  )) as { Bell: FunctionComponent; ago: typeof ago; bellWords: typeof bellWords };
  ({ Bell, ago, bellWords } = m);
});
const ME: SocialState = {
  loaded: true,
  me: { handle: 'alex_k', name: 'Alex' },
  requests: [],
  following: [],
  followers: [],
  blocked: [],
  counts: { requests: 0, following: 0, followers: 0 },
};

describe('the bell', () => {
  it('says what each is, in the app’s words', () => {
    const post = { kind: 'w' as const, d: '2026-12-14', data: { name: 'Lower A', mins: 52 } };
    expect(bellWords({ kind: 'r', handle: 'jo_b', name: 'Jo', at: 0 })).toEqual({
      what: 'Jo wants to follow you',
      sub: '',
    });
    expect(bellWords({ kind: 'k', handle: 'sam_p', name: 'Sam', pid: 'a'.repeat(16), post, at: 0 })).toEqual({
      what: 'Sam gave kudos',
      sub: 'Finished Lower A',
    });
    expect(
      bellWords({ kind: 'c', handle: 'kim_r', name: 'Kim', pid: 'a'.repeat(16), post, text: 'Strong session!', at: 0 }),
    ).toEqual({ what: 'Kim commented', sub: '“Strong session!”' });
  });
  it('says how long ago', () => {
    const now = Date.parse('2026-12-14T12:00:00Z');
    expect(ago(now - 20_000, now)).toBe('now');
    expect(ago(now - 5 * 60_000, now)).toBe('5 min');
    expect(ago(now - 2 * 3_600_000, now)).toBe('2 h');
    expect(ago(now - 3 * 86_400_000, now)).toBe('3 d');
  });
  it('is a button that opens a dialog, with the dot and its words only when something is new', () => {
    _setSocialForTest({ ...ME, unseen: 0 });
    let h = renderToStaticMarkup(createElement(Bell));
    expect(h).toContain('aria-label="Notifications"');
    expect(h).toContain('aria-haspopup="dialog"');
    expect(h).toContain('aria-expanded="false"');
    expect(h).not.toContain('tbdot');
    _setSocialForTest({ ...ME, unseen: 2 });
    h = renderToStaticMarkup(createElement(Bell));
    expect(h).toContain('aria-label="Notifications, 2 new notifications"');
    expect(h).toContain('class="tbdot"');
  });
});

describe('the Friends switches as sent', () => {
  it('keep only r, k and c, once each, in that order', () => {
    expect(friendsOf('ckr')).toBe('rkc');
    expect(friendsOf('kxk')).toBe('k');
    expect(friendsOf('')).toBe('');
    expect(friendsOf(5)).toBe('');
  });
});
