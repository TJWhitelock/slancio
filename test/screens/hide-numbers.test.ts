// Ranked list 10 (17 Dec, the habits research): one "Hide numbers" switch for the weekly score and its label, the
// good weeks' total, wins and milestones with a number, habit counts and goals, and kg totals. Made-up data only.
import { describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { shownHabit } from '../../src/app/lib/dated.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { hasNumber, numbersHidden } from '../../src/app/lib/hidenumbers.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { MON, useDocs } from '../fixtures.ts';

describe('Hide numbers', () => {
  it('is off unless switched on, and stores only on', () => {
    useDocs();
    expect(numbersHidden()).toBe(false);
    const c = defaultCfg();
    (c.settings as unknown as Record<string, unknown>).hideNumbers = 'yes';
    expect(cleanCfg(c).settings.hideNumbers).toBeUndefined();
    c.settings.hideNumbers = true;
    expect(cleanCfg(c).settings.hideNumbers).toBe(true);
    c.settings.hideNumbers = false;
    expect('hideNumbers' in cleanCfg(c).settings).toBe(false);
  });
  it('switches on and off from Settings', () => {
    useDocs();
    A.setHideNumbers(true);
    expect(cfg().settings.hideNumbers).toBe(true);
    expect(numbersHidden()).toBe(true);
    A.setHideNumbers(false);
    expect('hideNumbers' in cfg().settings).toBe(false);
  });
  it('knows a line with a number from one without', () => {
    expect(hasNumber('First 10,000 kg week')).toBe(true);
    expect(hasNumber('Every planned workout done')).toBe(false);
  });
});

describe('Hide numbers is display only (review)', () => {
  it('keeps the steps habit named for its target in what is stored, and only shows it without', async () => {
    useDocs({}, (c) => {
      c.settings.steps = 8000;
      c.habits = [{ k: 'steps', label: 'Daily steps', sub: '' }];
    });
    A.setHideNumbers(true);
    const h = cfg().habits[0];
    if (!h) throw new Error('no habit');
    // The ledger's name source is unchanged by the switch.
    expect(shownHabit(MON, h).label).toBe('8,000 steps');
    const { shownLabel } = await import('../../src/app/lib/hidenumbers.ts');
    expect(shownLabel(shownHabit(MON, h).label)).toBe('Daily steps');
    expect(shownLabel('Read')).toBe('Read');
    A.setHideNumbers(false);
    expect(shownLabel('8,000 steps')).toBe('8,000 steps');
  });
  it('is left out of a plan file made for someone else', async () => {
    useDocs({}, (c) => {
      c.settings.hideNumbers = true;
    });
    const { profileText } = await import('../../src/app/lib/changes/files.ts');
    expect(profileText(MON)).not.toContain('hideNumbers');
  });
});
