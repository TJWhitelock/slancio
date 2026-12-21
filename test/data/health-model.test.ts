// "Your health" answers (backlog C1–C4, owner, 20 Dec): the data, its cleaning and where it may go. Not dated (no
// history of answers); private (stripped from a profile file, never in a share card, CSV, calendar or reminder
// schedule); carried for older apps; merged so a phone that never had answers takes the other device's.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { profileText, restoreFrom } from '../../src/app/lib/changes/files.ts';
import { dated } from '../../src/app/lib/changes/dated.ts';
import { cfg, _setDocsForTest, allDocs } from '../../src/app/lib/docs.ts';
import { buildIcs } from '../../src/app/lib/ics.ts';
import { foodCsv, liftsCsv, studyCsv, weighCsv } from '../../src/app/lib/csv.ts';
import { buildCard } from '../../src/app/lib/sharecard.ts';
import { planSchedule } from '../../src/app/lib/remind.ts';
import { carrySave, FMT, unknownTo } from '../../src/shared/model/carry.ts';
import { cleanHealth, healthGiven, type Health } from '../../src/shared/model/healthanswers.ts';
import { DATED_SETTINGS, historyOf } from '../../src/shared/model/history.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const FULL: Health = {
  v: 1,
  chest: false,
  told: false,
  cond: true,
  meds: false,
  hyper: true,
  baby: 'had',
  ago: 'w6',
  agoOn: '2026-12-20',
  feed: true,
  eat: 'past',
  goUp: true,
};

describe('the answers and their cleaning', () => {
  it('keeps each answer to a known value', () => {
    expect(cleanHealth(FULL)).toEqual(FULL);
    expect(cleanHealth({ v: 1, baby: 'pregnant', limit: true, due: '2027-06' })).toEqual({
      v: 1,
      baby: 'pregnant',
      limit: true,
      due: '2027-06',
    });
  });
  it('blank is not said: junk is dropped, never clamped, and a follow-up goes without its answer', () => {
    expect(cleanHealth({ v: 1, chest: 'yes', cond: 1, baby: 'maybe', eat: 'often', hyper: 'true' })).toEqual({ v: 1 });
    // Follow-ups only with what they follow.
    expect(
      cleanHealth({ v: 1, baby: 'no', limit: true, due: '2027-06', ago: 'u6', agoOn: '2026-12-20', feed: true }),
    ).toEqual({ v: 1, baby: 'no' });
    expect(cleanHealth({ v: 1, baby: 'had', ago: 'u6' })).toEqual({ v: 1, baby: 'had' });
    expect(cleanHealth({ v: 1, baby: 'had', feed: false, lossOk: true })).toEqual({ v: 1, baby: 'had', feed: false });
    expect(cleanHealth({ v: 1, eat: 'now', goUp: true })).toEqual({ v: 1, eat: 'now' });
    expect(cleanHealth({ v: 1, baby: 'pregnant', due: '2027-13' })).toEqual({ v: 1, baby: 'pregnant' });
    for (const bad of [null, undefined, 'x', 3, []]) expect(cleanHealth(bad)).toBeNull();
  });
  it('a skipped or cleared screen is stored as { v: 1 }: "Not given"', () => {
    expect(cleanHealth({ v: 1 })).toEqual({ v: 1 });
    expect(healthGiven({ v: 1 })).toBe(false);
    expect(healthGiven({ v: 1, added: 330 })).toBe(false);
    expect(healthGiven({ v: 1, eat: 'no' })).toBe(true);
    expect(healthGiven(null)).toBe(false);
  });
  it('rides in the plan: cleaned with it, and left out when junk', () => {
    useDocs({}, (c) => {
      c.settings.health = FULL;
    });
    expect(cleanCfg(cfg()).settings.health).toEqual(FULL);
    const junk = cleanCfg({ ...cfg(), settings: { ...cfg().settings, health: 'yes' } } as unknown);
    expect(junk.settings.health).toBeUndefined();
  });
});

describe('not dated: no history of answers', () => {
  it('is not one of the dated settings, so a change records nothing about it', () => {
    expect((DATED_SETTINGS as readonly string[]).includes('health')).toBe(false);
    useDocs({ [MON]: { t: {} } as never });
    dated(() => {
      cfg().settings.health = FULL;
    });
    expect(JSON.stringify(historyOf(cfg()) ?? {})).not.toContain('health');
  });
});

describe('older apps and two phones', () => {
  it('has its own format, and an older save keeps the stored answers', () => {
    expect(FMT).toBe(25);
    expect(unknownTo('cfg', 22)).toContain('health');
    expect(unknownTo('cfg', 23)).not.toContain('health');
    useDocs();
    const stored = { ...cfg(), settings: { ...cfg().settings, health: FULL } };
    const older = JSON.parse(JSON.stringify(cfg())) as Cfg;
    delete older.settings.health;
    const out = carrySave('cfg', older, stored, 22, '2026-12-20') as Cfg;
    expect(out.settings.health).toEqual(FULL);
    // A save from this version that cleared them keeps them cleared.
    const cleared = { ...older, settings: { ...older.settings, health: { v: 1 } } };
    expect((carrySave('cfg', cleared, stored, 23, '2026-12-20') as Cfg).settings.health).toEqual({ v: 1 });
  });
  it('a phone that never had answers takes the other device’s; real answers beat a skipped screen', () => {
    useDocs();
    const theirs = { ...cfg(), settings: { ...cfg().settings, health: FULL } },
      none = JSON.parse(JSON.stringify(cfg())) as Cfg;
    delete none.settings.health;
    expect(mergePlan(none, theirs, '2026-12-20').settings.health).toEqual(FULL);
    const cleared = { ...none, settings: { ...none.settings, health: { v: 1 as const } } };
    expect(mergePlan(cleared, theirs, '2026-12-20').settings.health).toEqual(FULL);
    expect(mergePlan(theirs, cleared, '2026-12-20').settings.health).toEqual(FULL);
  });
});

describe('private', () => {
  it('is stripped from Export my profile', () => {
    useDocs({}, (c) => {
      c.settings.health = FULL;
    });
    const txt = profileText('2026-12-20');
    expect(txt).not.toContain('health');
    expect(txt).not.toContain('"eat"');
    // The plan in use keeps them.
    expect(cfg().settings.health).toEqual(FULL);
  });
  it('a profile file never replaces the answers: the account’s stay, or none', () => {
    useDocs({}, (c) => {
      c.settings.health = FULL;
    });
    const file = JSON.parse(profileText('2026-12-20')) as { docs: { cfg: { data: Cfg } } };
    file.docs.cfg.data.settings.health = { v: 1, eat: 'now' };
    expect(restoreFrom(JSON.stringify(file), '2026-12-20').ok).toBe(true);
    expect(cfg().settings.health).toEqual(FULL);
    useDocs();
    expect(restoreFrom(JSON.stringify(file), '2026-12-20').ok).toBe(true);
    expect(cfg().settings.health).toBeUndefined();
  });
  it('changes nothing in the share card, the CSVs, the calendar file or the reminder schedule', () => {
    const outputs = (): string => {
      const now = new Date('2026-12-20T09:00:00Z');
      return JSON.stringify([
        buildCard({ workouts: true, tops: true, target: true, names: true, protein: true }, '2026-12-20'),
        liftsCsv(),
        weighCsv(),
        studyCsv(),
        foodCsv(),
        buildIcs(cfg(), '2026-12-20', '2027-01-20', now),
        planSchedule('2026-12-20'),
      ]);
    };
    useDocs();
    const without = outputs();
    useDocs({}, (c) => {
      c.settings.health = { ...FULL, eat: 'now', baby: 'pregnant', due: '2027-03' } as Health;
    });
    expect(outputs()).toBe(without);
    expect(outputs()).not.toMatch(/health|pregnan|eat"/i);
  });
  it('the Privacy page lists it', () => {
    const src = readFileSync(new URL('../../src/app/views/settings/privacy.tsx', import.meta.url), 'utf8');
    expect(src).toMatch(/health answers/i);
  });
  it('a full backup keeps them (it is everything, for the person)', () => {
    useDocs({}, (c) => {
      c.settings.health = FULL;
    });
    expect(JSON.stringify(allDocs().cfg)).toContain(JSON.stringify(FULL));
    _setDocsForTest({});
  });
});
