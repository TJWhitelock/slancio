// Older apps and the home kit (21 Dec): format 24 ships the home kit with "Help with a sport", so a save from format 23
// (an app before the kit) drops what it doesn't know: what there is at home and the heaviest dumbbell, the kit in the
// trainer's answers and in a home plan built from it, and on a day done at home the kit and what it was picked for,
// and a swap to an exercise from the kit. Each is carried the way the sport is (carry.ts), and only where that app
// can't have changed it. Made-up data only.
import { describe, expect, it } from 'vitest';
import {
  carryForward,
  FMT,
  needsStored,
  unknownTo,
  FMT_WORKOUT,
  FMT_STUDY2,
  FMT_PLANBY,
} from '../../src/shared/model/carry.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { chooseSplit } from '../../src/shared/model/exerciseplan.ts';
import { EXERCISES } from '../../src/shared/model/library.ts';
import { cleanAnswers } from '../../src/shared/model/trainer.ts';
import { cleanCfg, cleanDay } from '../../src/shared/model/validate.ts';
import { MON } from '../fixtures.ts';

// biome-ignore lint/suspicious/noExplicitAny: a saved plan's JSON, read loosely
type Loose = Record<string, any>;
const KIT = ['dumbbells', 'chair'];
const OLD = unknownTo('cfg', 23);

/** The account's plan: a home plan built from the kit, with the kit, the heaviest dumbbell and the answers. */
const stored = (): Loose => {
  const c = defaultCfg();
  c.settings.start = MON;
  const r = chooseSplit(
    c,
    { id: 'fb3', aim: 'general', level: 'some', place: 'home', kit: ['dumbbells', 'chair'] },
    MON,
  );
  if (!r.ok) throw new Error(r.problem);
  const out = JSON.parse(
    JSON.stringify({ ...r.cfg, trainer: cleanAnswers({ aim: 'general', place: 'home', kit: KIT }) }),
  ) as Loose;
  out.settings.homeKit = [...KIT];
  out.settings.homeDbMax = 12.5;
  return cleanCfg(out) as unknown as Loose;
};
/** The same plan as a format 23 app saves it: everything it doesn't know gone. */
const older = (s: Loose, edit: (x: Loose) => void = () => {}): Loose => {
  const x = JSON.parse(JSON.stringify(s)) as Loose;
  delete x.settings.homeKit;
  delete x.settings.homeDbMax;
  delete x.trainer.kit;
  delete x.exercise.split.kit;
  edit(x);
  return x;
};
const carried = (s: Loose, o: Loose, keys: readonly string[] = OLD): Loose =>
  cleanCfg(carryForward('cfg', o, s, keys)) as unknown as Loose;

describe('the format: the home kit is format 24, with the sport', () => {
  it('what a format 23 save can\u2019t know, and nothing for format 24', () => {
    // 25 is the physio list's, 26 Meal preferences for recipes', 27 the stretch step's and 28 race plans 6a's (21 Dec).
    expect(FMT).toBe(FMT_PLANBY);
    expect(OLD).toEqual([
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', 24)).toEqual([
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('m-2026-12', 23)).toEqual([
      'gym.homeKit',
      'gym.swap',
      'px',
      'gym.swap.sport',
      'meals.more',
      'cardio.work',
      'gym.lite',
      'gym.eff',
      'study.more',
    ]);
    expect(unknownTo('m-2026-12', 24)).toEqual([
      'px',
      'gym.swap.sport',
      'meals.more',
      'cardio.work',
      'gym.lite',
      'gym.eff',
      'study.more',
    ]);
    expect(needsStored('m-2026-12', 23)).toBe(true);
    expect(needsStored('m-2026-12', 24)).toBe(true);
    expect(needsStored('m-2026-12', 25)).toBe(true);
    expect(needsStored('m-2026-12', 30)).toBe(true);
    expect(needsStored('m-2026-12', 31)).toBe(true);
    expect(needsStored('m-2026-12', FMT_WORKOUT)).toBe(true);
    expect(needsStored('m-2026-12', FMT_STUDY2)).toBe(false);
  });
  it('the fixture: a home plan from the kit, everything stored', () => {
    const s = stored();
    expect(s.exercise.split).toMatchObject({ place: 'home', kit: KIT });
    expect(s.trainer.kit).toEqual(KIT);
    expect(s.settings).toMatchObject({ homeKit: KIT, homeDbMax: 12.5 });
    // Without carrying, a format 23 save loses all of it.
    const lost = cleanCfg(older(s)) as unknown as Loose;
    expect(lost.settings).not.toHaveProperty('homeKit');
    expect(lost.exercise.split).not.toHaveProperty('kit');
  });
});

describe('settings: what there is at home, and the heaviest dumbbell', () => {
  it('a format 23 save gets the stored ones back', () => {
    const s = stored(),
      out = carried(s, older(s));
    expect(out.settings.homeKit).toEqual(KIT);
    expect(out.settings.homeDbMax).toBe(12.5);
  });
  it('none stored: none added', () => {
    const s = stored();
    delete s.settings.homeKit;
    delete s.settings.homeDbMax;
    const out = carried(s, older(s));
    expect(out.settings).not.toHaveProperty('homeKit');
    expect(out.settings).not.toHaveProperty('homeDbMax');
  });
  it('Nothing at home ([]) is kept as Nothing', () => {
    const s = stored();
    s.settings.homeKit = [];
    expect(carried(s, older(s)).settings.homeKit).toEqual([]);
  });
  it('a format 24 save is taken as it is (a kit taken off stays off)', () => {
    const s = stored(),
      out = carried(s, older(s), unknownTo('cfg', FMT));
    expect(out.settings).not.toHaveProperty('homeKit');
    expect(out.settings).not.toHaveProperty('homeDbMax');
  });
});

describe('the trainer\u2019s answers: the kit', () => {
  it('answers saved without it keep the stored kit (that app can\u2019t change it), whatever else it changed', () => {
    const s = stored(),
      out = carried(
        s,
        older(s, (x) => {
          x.trainer.place = 'gym';
          x.trainer.days = 4;
        }),
      );
    expect(out.trainer).toMatchObject({ place: 'gym', days: 4, kit: KIT });
  });
  it('none stored, or a format 24 save: nothing added', () => {
    const s = stored();
    delete s.trainer.kit;
    expect(carried(s, older(s)).trainer).not.toHaveProperty('kit');
    const t = stored();
    expect(carried(t, older(t), unknownTo('cfg', FMT)).trainer).not.toHaveProperty('kit');
  });
});

describe('a home plan built from the kit: the kit it was built from', () => {
  it('the same split, still at home, with the same exercises, keeps it', () => {
    const s = stored();
    expect(carried(s, older(s)).exercise.split.kit).toEqual(KIT);
  });
  it('a change to its details only (the weekdays) keeps it too', () => {
    const s = stored(),
      out = carried(
        s,
        older(s, (x) => {
          x.exercise.split.weekdays = [2, 4, 6];
        }),
      );
    expect(out.exercise.split.kit).toEqual(KIT);
  });
  it('not when that app built another split, moved it to the gym, or changed its exercises', () => {
    const s = stored();
    const other = carried(
      s,
      older(s, (x) => {
        x.exercise.split.id = 'fb2';
      }),
    );
    expect(other.exercise.split).not.toHaveProperty('kit');
    const again = carried(
      s,
      older(s, (x) => {
        x.exercise.split.from = '2026-12-14';
      }),
    );
    expect(again.exercise.split).not.toHaveProperty('kit');
    const gym = carried(
      s,
      older(s, (x) => {
        x.exercise.split.place = 'gym';
      }),
    );
    expect(gym.exercise.split).not.toHaveProperty('kit');
    // Built again by that app (its own home plan, dumbbells and a bench): reads as a home plan from before the kit.
    const rebuilt = carried(
      s,
      older(s, (x) => {
        const k = Object.keys(x.workouts)[0] as string;
        x.workouts[k].items[0] = { ...x.workouts[k].items[0], id: 'dbbench', n: 'Dumbbell bench press' };
      }),
    );
    expect(rebuilt.exercise.split).not.toHaveProperty('kit');
  });
  it('a format 24 save is taken as it is', () => {
    const s = stored();
    expect(carried(s, older(s), unknownTo('cfg', FMT)).exercise.split).not.toHaveProperty('kit');
  });
});

/* ---------- a day done at home ---------- */
const D = '2026-12-15';
const monthStored = (gym: Loose): Loose => ({ [D]: cleanDay({ gym }) });
const HOME_DAY = {
  choice: 'A',
  home: true,
  homeKit: ['chair'],
  homeAs: { level: 'some', aim: 'general' },
  sets: { sitstand: [{ r: 12 }] },
};
const monthCarried = (stored: Loose, save: Loose, fmt = 23): Loose =>
  carryForward('m-2026-12', save, stored, unknownTo('m-2026-12', fmt)) as Loose;
const olderDay = (gym: Loose, edit: (g: Loose) => void = () => {}): Loose => {
  const g = JSON.parse(JSON.stringify(gym)) as Loose;
  delete g.homeKit;
  delete g.homeAs;
  if (g.swap) {
    for (const [k, to] of Object.entries(g.swap)) if (EXERCISES[to as string]?.hk) delete g.swap[k];
    if (!Object.keys(g.swap).length) delete g.swap;
  }
  edit(g);
  return { [D]: { gym: g } };
};

describe('a day done at home: the kit it was done with, and what it was picked for', () => {
  it('the same workout, still at home, saved without them, keeps them', () => {
    const s = monthStored(HOME_DAY),
      out = monthCarried(
        s,
        olderDay(HOME_DAY, (g) => (g.feel = 'hard')),
      );
    expect(cleanDay(out[D]).gym).toMatchObject({ feel: 'hard', homeKit: ['chair'], homeAs: { level: 'some' } });
  });
  it('an empty homeAs (picked before any answers) is kept as it is', () => {
    const day = { ...HOME_DAY, homeAs: {} },
      out = monthCarried(monthStored(day), olderDay(day));
    expect(out[D].gym.homeAs).toEqual({});
  });
  it('more sets on an exercise already logged keep them', () => {
    const out = monthCarried(
      monthStored(HOME_DAY),
      olderDay(HOME_DAY, (g) => g.sets.sitstand.push({ r: 10 })),
    );
    expect(out[D].gym.homeKit).toEqual(['chair']);
  });
  it('not when that app changed the workout, took it off home, or logged an exercise the day hadn\u2019t', () => {
    const s = monthStored(HOME_DAY);
    expect(
      monthCarried(
        s,
        olderDay(HOME_DAY, (g) => (g.choice = 'B')),
      )[D].gym,
    ).not.toHaveProperty('homeKit');
    expect(
      monthCarried(
        s,
        olderDay(HOME_DAY, (g) => delete g.home),
      )[D].gym,
    ).not.toHaveProperty('homeKit');
    // That app shows the dumbbell versions: sets logged on one read as a day from before the kit.
    const logged = monthCarried(
      s,
      olderDay(HOME_DAY, (g) => (g.sets.dbbench = [{ w: 10, r: 8 }])),
    );
    expect(logged[D].gym).not.toHaveProperty('homeKit');
    expect(logged[D].gym).not.toHaveProperty('homeAs');
  });
  it('a format 24 save is taken as it is', () => {
    expect(monthCarried(monthStored(HOME_DAY), olderDay(HOME_DAY), 24)[D].gym).not.toHaveProperty('homeKit');
  });
});

describe('a day\u2019s swap to an exercise from the home kit', () => {
  const GYM = { choice: 'A', swap: { squat: 'bwsquat', bench: 'dbbench' }, sets: { bwsquat: [{ r: 15 }] } };
  it('the fixture: bwsquat is from the kit (an older app\u2019s cleaning drops it), dbbench is not', () => {
    expect(EXERCISES.bwsquat?.hk).toBe(true);
    expect(EXERCISES.dbbench?.hk).toBeUndefined();
  });
  it('saved without it, the same workout keeps it; the save\u2019s own swaps stay as they are', () => {
    const out = monthCarried(monthStored(GYM), olderDay(GYM));
    expect(out[D].gym.swap).toEqual({ squat: 'bwsquat', bench: 'dbbench' });
    const own = monthCarried(
      monthStored(GYM),
      olderDay(GYM, (g) => {
        g.swap.bench = 'chestpress';
        g.swap.row = 'csrow';
      }),
    );
    expect(own[D].gym.swap).toEqual({ squat: 'bwsquat', bench: 'chestpress', row: 'csrow' });
    // All swaps gone in the save (only kit ones there): back as they were.
    const only = { choice: 'A', swap: { squat: 'bwsquat' } },
      back = monthCarried(monthStored(only), olderDay(only));
    expect(back[D].gym.swap).toEqual({ squat: 'bwsquat' });
  });
  it('not over a swap that app made for the same exercise, nor a swap that isn\u2019t from the kit', () => {
    const mine = monthCarried(
      monthStored(GYM),
      olderDay(GYM, (g) => (g.swap.squat = 'legpress')),
    );
    expect(mine[D].gym.swap.squat).toBe('legpress');
    const gone = monthCarried(
      monthStored(GYM),
      olderDay(GYM, (g) => delete g.swap.bench),
    );
    expect(gone[D].gym.swap).toEqual({ squat: 'bwsquat' });
  });
  it('not when the workout changed, it went home, or that app logged the planned exercise', () => {
    const s = monthStored(GYM);
    expect(
      monthCarried(
        s,
        olderDay(GYM, (g) => (g.choice = 'B')),
      )[D].gym.swap,
    ).toEqual({ bench: 'dbbench' });
    expect(
      monthCarried(
        s,
        olderDay(GYM, (g) => (g.home = true)),
      )[D].gym.swap,
    ).toEqual({ bench: 'dbbench' });
    const logged = monthCarried(
      s,
      olderDay(GYM, (g) => (g.sets.squat = [{ w: 60, r: 5 }])),
    );
    expect(logged[D].gym.swap).toEqual({ bench: 'dbbench' });
  });
  it('a format 24 save is taken as it is', () => {
    expect(monthCarried(monthStored(GYM), olderDay(GYM), 24)[D].gym.swap).toEqual({ bench: 'dbbench' });
  });
});
