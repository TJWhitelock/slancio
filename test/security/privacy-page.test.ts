// Security D-02: the privacy page says what the code keeps, shows and erases now. The Friends name is the plan's name,
// set once with sex and birth month; habits, food choices, work and sleep times and study plans are kept; reminders keep
// each habit's time and the habits on each day's list (ticked or not, Tom, 28 Dec); the phone's copy stays while it holds unsaved changes; the server's
// log lines and the "Watch a video" links are named. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { useDocs } from '../fixtures.ts';

let Privacy: FunctionComponent;
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/privacy.tsx', import.meta.url))
  )) as Record<string, FunctionComponent>;
  Privacy = m.Privacy as FunctionComponent;
  useDocs({});
});
const words = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ');
function page(): string {
  return words(renderToStaticMarkup(createElement(Privacy)));
}
const part = (t: string, from: string, to: string): string => t.slice(t.indexOf(from), t.indexOf(to, t.indexOf(from)));

describe('the privacy page matches the code (security D-02)', () => {
  it('What is kept: set-once name, sex and birth month; habits, work and sleep times, study plans, food choices', () => {
    const kept = part(page(), 'What is kept Your email', 'My physio');
    for (const bit of [
      'set once, so they can’t be changed',
      'habits',
      'work hours',
      'wake and bed times',
      'study plans with exam names and dates',
      'allergies and foods to leave out',
      'yoga positions to leave out',
      // Review: what can reveal health or circumstances.
      'days off and why (such as a sick day)',
      'hours needed and any extra time',
      'your diet type',
      'the Lower saturated fat, Less salt and Moderate protein switches',
      'exercises you said to avoid',
      'the names of saved cardio routes',
      // Final review S10: saved recipes and Logged before.
      'the recipes you save or log',
    ])
      expect(kept, bit).toContain(bit);
  });
  it('Friends: the name is the plan’s, not one chosen there', () => {
    const t = page();
    expect(t).not.toContain('display name you choose');
    expect(part(t, 'Friends, if you use it', 'The people you approve')).toContain(
      'Your first and last name from your plan, the username you choose',
    );
  });
  it('Notifications: each habit’s time, the habits on each day’s list, and the Friends switches', () => {
    const n = part(page(), 'Notifications, if you switch them on', 'Friends, if you use it');
    for (const bit of [
      'each habit’s reminder time',
      'which Friends notifications are on',
      'which habits are on each day’s list (by a code, never their names)',
    ])
      expect(n, bit).toContain(bit);
    // Sent ticked or not (Tom, 28 Dec), so the page no longer says "unticked".
    expect(n).not.toContain('unticked');
  });
  it('Where: the phone’s copy stays while it holds changes not yet saved', () => {
    expect(part(page(), 'Where In a database', 'Who can see it You. Other')).toContain(
      'when the app is next opened after 14 days without a connection, unless it holds changes not yet saved',
    );
  });
  it('Who can see it: the server’s log lines and the YouTube links', () => {
    const who = part(page(), 'Who can see it You. Other', 'How long');
    expect(who).toContain('a short code worked out from your email, never the email itself');
    expect(who).toContain('Watch a video opens a YouTube search with the exercise’s name, including names you type');
  });
  it('no longer mentions health answers', () => {
    expect(page()).not.toMatch(/health/i);
  });
});
