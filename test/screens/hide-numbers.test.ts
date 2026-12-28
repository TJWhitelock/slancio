// Ranked list 10 (17 Dec, the habits research): one "Hide numbers" switch for the weekly score and its label, wins
// with a number, habit counts and goals, and kg totals. Made-up data only.
import { describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { numbersHidden } from '../../src/app/lib/hidenumbers.ts';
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
});

describe('Hide numbers and habit names', () => {
  it('a habit’s name shows as written, numbers hidden or not (one Steps, 28 Dec: no target in a name)', () => {
    useDocs({}, (c) => {
      c.habits = [{ k: 'h1', label: '8,000 steps', sub: '' }];
    });
    A.setHideNumbers(true);
    expect(cfg().habits[0]?.label).toBe('8,000 steps');
    A.setHideNumbers(false);
  });
});
