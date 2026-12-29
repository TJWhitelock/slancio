// F7 (16 Dec): every word a notification can show, held to the owner's rules and the reminders research: no guilt or
// pressure, no "!", no scores, weights, calories or counts of days, nothing about anyone else. F6: Friends say only
// which kind. Made-up data only.
import { describe, expect, it } from 'vitest';
import { NOTES, PLAIN, workoutNote } from '../../src/shared/notes.ts';

const ALL = [...Object.values(NOTES), PLAIN, workoutNote('18:00'), workoutNote(undefined), workoutNote('99:99')];
const NEVER = [
  /missed/i,
  /don[’']?t forget/i,
  /you haven[’']?t/i,
  /last chance/i,
  /don[’']?t lose/i,
  /we miss you/i,
  /streak/i,
  /!/,
  /\bkg\b|\blb\b|\bst\b|kcal|calorie/i,
  /\bdays?\b.*\d|\d.*\bdays?\b/i,
  /score|points/i,
  /overdue|behind|forgot|remember|hurry|before it[’']?s too late/i,
];

describe('notification words', () => {
  it('never use the banned words or shapes', () => {
    for (const n of ALL) for (const re of NEVER) expect(`${n.title} ${n.body}`, `${n.title} / ${re}`).not.toMatch(re);
  });
  it('Friends ones name only the kind, with no teaser and no name (F6)', () => {
    for (const k of ['fr', 'fk', 'fc']) {
      expect(NOTES[k]?.body).toBe('');
      expect(NOTES[k]?.title).toMatch(/^New /);
    }
  });
  it('a workout one says the time only when it reads as one', () => {
    expect(workoutNote('18:00').title).toBe('Workout at 18:00');
    expect(workoutNote('<b>').title).toBe('Workout soon');
  });
});

describe('the service worker stays one file', () => {
  it('no app file imports the notification words (they would become a chunk the classic service worker can’t load)', async () => {
    const { readdirSync, readFileSync, statSync } = await import('node:fs');
    const { join } = await import('node:path');
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
    const offenders = walk('src/app').filter((f) => /shared\/notes(\.ts)?['"]/.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});

// Tom, 28 Dec: Notification settings shows under each row the words that arrive. The app keeps its own copy (it may
// not import these); here the two are held together.
describe('the words Notification settings shows are the words that arrive', () => {
  it('each kind, title and body, as the service worker shows it', async () => {
    const { ARRIVES } = await import('../../src/app/lib/notify.ts');
    const { studyNote } = await import('../../src/shared/notes.ts');
    for (const [k, n] of Object.entries(ARRIVES))
      expect(n, k).toEqual(k === 'w' ? workoutNote('18:00') : k === 'y' ? studyNote('19:00') : NOTES[k]);
    // Every kind a person can switch on is there.
    // (The test notification isn't a choice: "Send a test" is a button.)
    for (const k of Object.keys(NOTES).filter((x) => x !== 't')) expect(Object.keys(ARRIVES), k).toContain(k);
  });
});
