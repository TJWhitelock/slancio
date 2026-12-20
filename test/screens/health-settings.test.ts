// Settings › Your data › Health answers (backlog C1–C4, owner, 20 Dec, Mockup 5): the row says only Given or Not given;
// the page asks the same questions, shows What changes with "Changes apply from today", and saves with Undo; Clear my
// answers makes them Not given, with Undo. Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import * as W from '../../src/app/lib/healthwords.ts';
import * as U from '../../src/app/lib/ui.ts';
import { setUi, ui } from '../../src/app/lib/ui.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import * as ex from '../../src/app/lib/changes/exercise.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import { MON, useDocs } from '../fixtures.ts';

const docs = useDocs;
const OFF = { kcal: false, weigh: false, body: false, goUp: false, loss: false };
const V: Record<string, FunctionComponent<Record<string, unknown>>> = {};
const text = (name: string): string =>
  renderToStaticMarkup(createElement(V[name] as FunctionComponent<Record<string, unknown>>, {}))
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, '’')
    .replace(/\s+/g, ' ');
beforeAll(async () => {
  for (const [file, name] of [
    ['views/settings/index.tsx', 'More'],
    ['views/settings/health.tsx', 'HealthAnswers'],
  ] as const) {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
    )) as Record<string, FunctionComponent<Record<string, unknown>>>;
    V[name] = m[name] as FunctionComponent<Record<string, unknown>>;
  }
});
const her = (h?: object): void =>
  docs({ [MON]: { t: {} } as never }, (c) => {
    Object.assign(c, { goals: defaultGoals() });
    c.settings.sex = 'female';
    c.settings.born = '1996-03';
    c.settings.track.food = 'mfp';
    c.settings.kcal = 2000;
    if (h) c.settings.health = h as never;
  });

describe('the row in Your data', () => {
  it('says only Given or Not given', () => {
    setUi({ settings: true, morePage: null, sheet: null });
    her();
    expect(text('More')).toContain(`Health answers ${W.NOT_GIVEN}`);
    her({ v: 1 });
    expect(text('More')).toContain(`Health answers ${W.NOT_GIVEN}`);
    her({ v: 1, baby: 'pregnant', eat: 'now' });
    const t = text('More');
    expect(t).toContain(`Health answers ${W.GIVEN}`);
    expect(t).not.toMatch(/pregnan|eating/i);
  });
});

describe('the page', () => {
  it('the same questions, with the answers given, What changes and "Changes apply from today"', () => {
    her({ v: 1, baby: 'pregnant', due: '2027-06', limit: false, eat: 'no' });
    setUi({ settings: true, morePage: 'health', sheet: null });
    const t = text('HealthAnswers');
    for (const q of [W.Q_CHEST, W.Q_BABY, W.Q_LIMIT, W.Q_EAT]) expect(t).toContain(q);
    expect(t).toContain('June 2027');
    expect(t).toContain(W.CHANGES);
    expect(t).toContain(W.noLoss(1400));
    expect(t).toContain(W.FROM_TODAY);
    expect(t).toContain(`${W.SAVE} ${W.CLEAR}`);
    expect(ui.morePage).toBe('health');
  });
  it('Save applies from today, with Undo', () => {
    her();
    expect(ex.saveCardio({ ...defaultCardio(MON), perWeek: 4 }, MON).ok).toBe(true);
    A.saveHealthAnswers({ v: 1, meds: true, baby: 'had', feed: true }, OFF);
    expect(cfg().settings.health).toMatchObject({ v: 1, meds: true, baby: 'had', feed: true, added: 330 });
    expect(cfg().settings.kcal).toBe(2330);
    expect(exerciseOf(cfg()).plan?.cardio?.easyOnly).toBe(true);
    expect(U.toastMsg).toBe(W.SAVED);
    expect(U.toastUndo?.()).toBeUndefined();
    expect(cfg().settings.health).toBeUndefined();
    expect(cfg().settings.kcal).toBe(2000);
    expect(exerciseOf(cfg()).plan?.cardio?.easyOnly).toBeUndefined();
  });
  it('Clear my answers: Not given, what they changed stops from today, with Undo', () => {
    her({ v: 1, baby: 'had', feed: true, added: 330 });
    cfg().settings.kcal = 2330;
    A.clearHealthAnswers();
    expect(Object.keys(cfg().settings.health ?? {}).sort()).toEqual(['at', 'v']);
    expect(cfg().settings.kcal).toBe(2000);
    expect(U.toastMsg).toBe(W.CLEARED);
    U.toastUndo?.();
    expect(cfg().settings.health).toMatchObject({ baby: 'had', feed: true });
  });
});
