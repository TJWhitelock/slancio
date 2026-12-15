// Settings → Appearance → Colour (owner, 15 Dec): six presets, Festive once unlocked, and your own; stored so that an
// older app shows Berry, and carried over an older app's save. Made-up people only.
import { beforeEach, describe, expect, it } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { appearanceText, choiceNow, moreColours, pick } from '../../src/app/lib/appearance.ts';
import { carryForward, unknownTo } from '../../src/shared/model/carry.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

describe('choosing a colour', () => {
  beforeEach(() => useDocs());

  it('stores a preset as a tint over Berry, keeping the theme', () => {
    pick('auto', 'blue');
    expect([cfg().settings.look, cfg().settings.matchPhone, cfg().settings.tint]).toEqual(['berry', true, 'blue']);
    expect(choiceNow()).toBe('blue');
    expect(appearanceText()).toBe('Blue · Auto');
    pick('dark', 'blue');
    expect([cfg().settings.look, cfg().settings.tint]).toEqual(['night', 'blue']);
  });
  it('stores a more colour as its hue, named on the hub', () => {
    pick('light', 'h195');
    expect([cfg().settings.look, cfg().settings.matchPhone, cfg().settings.tint]).toEqual(['berry', false, 'h195']);
    expect(choiceNow()).toBe('h195');
    expect(appearanceText()).toBe('Teal · Light');
  });
  it('offers more colours with a name each, none repeating a preset', () => {
    const m = moreColours();
    expect(m.length).toBeGreaterThanOrEqual(12);
    expect(new Set(m.map((x) => x.l)).size).toBe(m.length);
    for (const x of m) expect(x.l).toMatch(/^[A-Z][a-z]+$/);
    expect(m.map((x) => x.v)).not.toContain('h240');
    expect(m.map((x) => x.v)).toContain('h285');
  });
  it('clears the tint for Berry and Sage', () => {
    pick('auto', 'rose');
    pick('auto', 'sage');
    expect([cfg().settings.look, cfg().settings.tint]).toEqual(['sage', undefined]);
    expect('tint' in cfg().settings).toBe(false);
    pick('auto', 'graphite');
    pick('dark', 'berry');
    expect([cfg().settings.look, cfg().settings.tint]).toEqual(['night', undefined]);
    expect(appearanceText()).toBe('Berry · Dark');
  });
  it('ignores a hue that is not on offer', () => {
    pick('auto', 'violet');
    pick('auto', 'h7' as never);
    expect(cfg().settings.tint).toBeUndefined();
    expect(cfg().settings.look).toBe('berry');
  });
});

describe('the stored tint', () => {
  it('survives cleaning, and junk is dropped', () => {
    useDocs({}, (c) => {
      c.settings.tint = 'h240';
    });
    expect(cleanCfg(cfg()).settings.tint).toBe('h240');
    const junk = cleanCfg({ ...cfg(), settings: { ...cfg().settings, tint: 'url(x)' as never } });
    expect('tint' in junk.settings).toBe(false);
  });
  it('is kept when an older app (format 10 or below) saves the plan without it', () => {
    useDocs({}, (c) => {
      c.settings.tint = 'violet';
    });
    const stored = cfg();
    const old = JSON.parse(JSON.stringify(stored)) as Cfg;
    delete old.settings.tint;
    for (const f of [0, 7, 10])
      expect(cleanCfg(carryForward('cfg', old, stored, unknownTo('cfg', f)) as Cfg).settings.tint, String(f)).toBe(
        'violet',
      );
    // A save at this format that has no tint means it was cleared.
    expect(cleanCfg(carryForward('cfg', old, stored, unknownTo('cfg', 11)) as Cfg).settings.tint).toBeUndefined();
  });
});
