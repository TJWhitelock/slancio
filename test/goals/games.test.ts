// The three seasonal games: seeded, framework-free state machines with no way to fail, playable by keyboard alone and
// in a reduced-motion mode.
import { describe, expect, it } from 'vitest';
import * as catchGame from '../../src/app/lib/games/catch.ts';
import * as hunt from '../../src/app/lib/games/hunt.ts';
import * as pairs from '../../src/app/lib/games/pairs.ts';
import {
  type GameKey,
  type Input,
  type Skin,
  count,
  gameKey,
  plural,
  rand,
  shuffle,
} from '../../src/app/lib/games/types.ts';
import { SEASONS } from '../../src/app/lib/seasons.ts';

const SKIN: Skin = SEASONS.advent.skin;
const key = (k: GameKey): Input => ({ k: 'key', key: k });
const ENTER = key('enter');

/** Freeze a state all the way down, so a step that changed it in place would throw. */
function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    for (const v of Object.values(o)) deepFreeze(v);
    Object.freeze(o);
  }
  return o;
}

describe('shared parts', () => {
  it('the random numbers are the same for the same seed, and between 0 and 1', () => {
    expect(rand(42)).toEqual(rand(42));
    let s = 7;
    for (let i = 0; i < 1000; i++) {
      const [v, n] = rand(s);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      s = n;
    }
    const [a] = shuffle(1, [1, 2, 3, 4, 5, 6]);
    expect([...a].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it('maps keyboard keys to game keys', () => {
    expect(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' ', 'a'].map(gameKey)).toEqual([
      'left',
      'right',
      'up',
      'down',
      'enter',
      'enter',
      null,
    ]);
  });
  it('makes plain plurals of item labels', () => {
    expect(plural('present')).toBe('presents');
    expect(plural('snowman')).toBe('snowmen');
    expect(plural('strawberry')).toBe('strawberries');
    expect(plural('glass')).toBe('glasses');
    expect(count(1, 'star')).toBe('1 star');
  });
});

describe('Catch', () => {
  it('deals the same round for the same seed, and a different one for another', () => {
    const play = (seed: number) => {
      let s = catchGame.init(seed, SKIN);
      for (let i = 0; i < 20; i++) s = catchGame.step(s, i % 3 ? null : key('left'), 250);
      return catchGame.view(s);
    };
    expect(play(5)).toEqual(play(5));
    expect(play(5)).not.toEqual(play(6));
  });
  it('moves the basket with the arrow keys and a pointer, within the lanes', () => {
    let s = catchGame.init(1, SKIN);
    expect(catchGame.view(s).basket).toBe(2);
    for (let i = 0; i < 5; i++) s = catchGame.step(s, key('left'), 0);
    expect(catchGame.view(s).basket).toBe(0);
    for (let i = 0; i < 9; i++) s = catchGame.step(s, key('right'), 0);
    expect(catchGame.view(s).basket).toBe(4);
    s = catchGame.step(s, { k: 'point', x: 0.25, y: 0.9 }, 0);
    expect(catchGame.view(s).basket).toBe(1);
    s = catchGame.step(s, { k: 'point', x: 1.4, y: 0.9 }, 0);
    expect(catchGame.view(s).basket).toBe(4);
  });
  it('catches what falls into the basket and says so', () => {
    let s = catchGame.step(catchGame.init(3, SKIN), null, 10);
    const first = catchGame.view(s).items[0];
    expect(first).toBeDefined();
    s = catchGame.step(s, { k: 'point', x: ((first?.lane ?? 0) + 0.5) / catchGame.LANES, y: 0.9 }, 0);
    let said = '';
    for (let t = 0; t < catchGame.FALL_MS; t += 100) {
      s = catchGame.step(s, null, 100);
      if (s.say.startsWith('Caught')) said = s.say;
      if (s.caught) break;
    }
    expect(s.caught).toBe(1);
    expect(said).toMatch(new RegExp(`^Caught an? ${first?.label}!$`));
  });
  it('costs nothing to miss: no lives, no fail, and the round goes on', () => {
    let s = catchGame.init(3, SKIN);
    for (let t = 0; t < 20_000; t += 500) s = catchGame.step(s, null, 500);
    const v = catchGame.view(s);
    expect(v.phase).toBe('play');
    expect(Object.keys(v).join(' ')).not.toMatch(/live|fail|lost|miss/i);
  });
  it('ends after 45 seconds with a friendly result, then ignores play until Replay', () => {
    let s = catchGame.init(9, SKIN);
    for (let t = 0; t < catchGame.ROUND_MS; t += 1000) s = catchGame.step(s, null, 1000);
    const v = catchGame.view(s);
    expect(v.phase).toBe('done');
    expect(v.result?.title).toBeTruthy();
    expect(v.items).toEqual([]);
    expect(catchGame.step(s, key('left'), 1000)).toBe(s);
    const again = catchGame.step(s, { k: 'replay' }, 0);
    expect(catchGame.view(again)).toMatchObject({ phase: 'play', secondsLeft: 45, caught: 0 });
    expect(again.seed).not.toBe(s.seed);
  });
  it('copes with one huge step', () => {
    const s = catchGame.step(catchGame.init(1, SKIN), null, 10 * 60_000);
    expect(catchGame.view(s).phase).toBe('done');
  });
  it('never changes the state it is given', () => {
    let s = catchGame.init(2, SKIN);
    for (let i = 0; i < 30; i++) s = catchGame.step(deepFreeze(s), i % 2 ? key('right') : key('left'), 300);
    expect(s.phase).toBe('play');
  });
  describe('reduced motion', () => {
    it('moves nothing by itself: no clock, and time alone changes nothing', () => {
      const s = catchGame.init(4, SKIN, { reduced: true });
      const v = catchGame.view(s);
      expect(v).toMatchObject({ secondsLeft: null, animate: false, itemsLeft: catchGame.TURN_ITEMS });
      expect(v.items).toHaveLength(1);
      expect(catchGame.view(catchGame.step(s, null, 60_000))).toEqual(v);
    });
    it('is turn-based: each key drops the thing one row, and says where it is', () => {
      let s = catchGame.init(4, SKIN, { reduced: true });
      const y0 = catchGame.view(s).items[0]?.y ?? -1;
      s = catchGame.step(s, ENTER, 0);
      expect(catchGame.view(s).items[0]?.y).toBeGreaterThan(y0);
      expect(s.say).toMatch(/in lane \d, \d rows? up\. Basket in lane \d\./);
    });
    it('catches every one by following the lane, by keyboard alone, and ends after 10', () => {
      let s = catchGame.init(4, SKIN, { reduced: true });
      for (let i = 0; i < 200 && s.phase === 'play'; i++) {
        const v = catchGame.view(s),
          lane = v.items[0]?.lane ?? v.basket;
        s = catchGame.step(s, lane < v.basket ? key('left') : lane > v.basket ? key('right') : ENTER, 0);
      }
      expect(catchGame.view(s)).toMatchObject({ phase: 'done', caught: catchGame.TURN_ITEMS });
      expect(catchGame.view(s).result?.line).toBe(`You caught ${catchGame.TURN_ITEMS}.`);
    });
  });
});

describe('Pairs', () => {
  it('deals six items, each twice, the same for the same seed', () => {
    const s = pairs.init(11, SKIN);
    expect(s.cards).toHaveLength(12);
    const counts = new Map<number, number>();
    for (const c of s.cards) counts.set(c.item, (counts.get(c.item) ?? 0) + 1);
    expect([...counts.values()]).toEqual([2, 2, 2, 2, 2, 2]);
    expect(pairs.init(11, SKIN)).toEqual(s);
    expect(pairs.init(12, SKIN).cards).not.toEqual(s.cards);
  });
  it('never shows what a face-down card is', () => {
    const v = pairs.view(pairs.init(11, SKIN));
    for (const c of v.cards) expect(c).toMatchObject({ label: null, emoji: null, name: `Card ${c.i + 1}, face down` });
  });
  it('turns a card under a tap, and keeps a pair face up', () => {
    let s = pairs.init(11, SKIN);
    const a = s.cards.findIndex((c) => c.item === s.cards[0]?.item && true),
      b = s.cards.findIndex((c, i) => i !== a && c.item === s.cards[a]?.item);
    const at = (i: number): Input => ({ k: 'point', x: ((i % 4) + 0.5) / 4, y: (Math.floor(i / 4) + 0.5) / 3 });
    s = pairs.step(s, at(a), 0);
    s = pairs.step(s, at(b), 0);
    expect(pairs.view(s).found).toBe(1);
    expect(s.say).toMatch(/^A pair of .+!$/);
    s = pairs.step(s, at(a), 5000);
    expect(s.say).toBe('Already matched.');
  });
  it('turns two that differ back after a moment, or at once when the next card is turned', () => {
    let s = pairs.init(11, SKIN);
    const a = 0,
      b = s.cards.findIndex((c) => c.item !== s.cards[0]?.item),
      c = s.cards.findIndex((_, i) => i !== a && i !== b);
    s = pairs.step(
      pairs.step(s, { k: 'point', x: 0.1, y: 0.1 }, 0),
      { k: 'point', x: ((b % 4) + 0.5) / 4, y: (Math.floor(b / 4) + 0.5) / 3 },
      0,
    );
    expect(s.cards[a]?.up && s.cards[b]?.up).toBe(true);
    const later = pairs.step(s, null, pairs.SHOW_MS);
    expect(later.cards[a]?.up || later.cards[b]?.up).toBe(false);
    const next = pairs.step(s, { k: 'point', x: ((c % 4) + 0.5) / 4, y: (Math.floor(c / 4) + 0.5) / 3 }, 0);
    expect(next.cards[a]?.up || next.cards[b]?.up).toBe(false);
    expect(next.cards[c]?.up).toBe(true);
  });
  it('can be finished by keyboard alone without knowing the cards', () => {
    const s = solvePairsBlind(pairs.init(21, SKIN));
    expect(pairs.view(s)).toMatchObject({ phase: 'done', found: 6, result: { title: 'All pairs found!' } });
  });
  it('ends after 60 seconds with how many were found, never a fail', () => {
    let s = pairs.init(11, SKIN);
    s = pairs.step(s, null, pairs.ROUND_MS);
    expect(pairs.view(s).result).toEqual({ title: 'Round over', line: 'Time for another go?' });
    expect(pairs.view(pairs.step(s, { k: 'replay' }, 0))).toMatchObject({ phase: 'play', secondsLeft: 60, found: 0 });
  });
  it('never changes the state it is given', () => {
    let s = pairs.init(2, SKIN);
    for (const k of ['enter', 'right', 'enter', 'down', 'enter', 'left', 'enter'] as GameKey[])
      s = pairs.step(deepFreeze(s), key(k), 400);
    expect(s.phase).toBe('play');
  });
  it('in reduced motion has no clock, and two that differ wait for the next card', () => {
    let s = pairs.init(11, SKIN, { reduced: true });
    expect(pairs.view(s)).toMatchObject({ secondsLeft: null, animate: false });
    const b = s.cards.findIndex((c) => c.item !== s.cards[0]?.item);
    s = pairs.step(s, ENTER, 0);
    s = pairs.step(s, { k: 'point', x: ((b % 4) + 0.5) / 4, y: (Math.floor(b / 4) + 0.5) / 3 }, 0);
    s = pairs.step(s, null, 60_000);
    expect(s.cards[0]?.up && s.cards[b]?.up).toBe(true);
    expect(pairs.view(s).phase).toBe('play');
  });
  it('needs a skin with six items', () => {
    expect(() => pairs.init(1, { ...SKIN, items: SKIN.items.slice(0, 5) })).toThrow();
  });
});

/** Turn every pair of cards in turn, by keys only, reading nothing but the screen-reader view. */
function solvePairsBlind(start: pairs.PairsState): pairs.PairsState {
  let s = start;
  const goTo = (i: number): void => {
    while (s.cursor !== i) {
      const r = Math.floor(s.cursor / 4),
        c = s.cursor % 4,
        tr = Math.floor(i / 4),
        tc = i % 4;
      s = pairs.step(s, key(tr < r ? 'up' : tr > r ? 'down' : tc < c ? 'left' : 'right'), 0);
    }
  };
  for (let i = 0; i < 12 && s.phase === 'play'; i++)
    for (let j = i + 1; j < 12 && s.phase === 'play'; j++) {
      const v = pairs.view(s);
      if (v.cards[i]?.matched) break;
      if (v.cards[j]?.matched) continue;
      goTo(i);
      s = pairs.step(s, ENTER, 0);
      goTo(j);
      s = pairs.step(s, ENTER, 0);
    }
  return s;
}

describe('Hunt', () => {
  it('hides five of the skin’s first item, the same for the same seed', () => {
    const s = hunt.init(8, SKIN);
    expect(s.spots).toHaveLength(20);
    expect(s.spots.filter((x) => x.item === 0)).toHaveLength(5);
    expect(s.spots.filter((x) => x.item > 0)).toHaveLength(5);
    expect(hunt.init(8, SKIN)).toEqual(s);
    expect(hunt.view(s).target).toEqual({ label: 'present', emoji: '🎁' });
  });
  it('never shows what is under a spot before it is looked at', () => {
    for (const x of hunt.view(hunt.init(8, SKIN)).spots)
      expect(x).toMatchObject({ label: null, emoji: null, target: false });
  });
  it('looks under the spot tapped and says what was there', () => {
    let s = hunt.init(8, SKIN);
    const i = s.spots.findIndex((x) => x.item === 0);
    s = hunt.step(s, { k: 'point', x: ((i % 5) + 0.5) / 5, y: (Math.floor(i / 5) + 0.5) / 4 }, 0);
    expect(s.say).toBe('Found a present! 4 to go.');
    const e = s.spots.findIndex((x) => x.item === -1);
    s = hunt.step(s, { k: 'point', x: ((e % 5) + 0.5) / 5, y: (Math.floor(e / 5) + 0.5) / 4 }, 0);
    expect(s.say).toBe('Nothing here.');
    expect(hunt.progressText(hunt.view(s))).toBe('1 of 5 presents found');
  });
  it('can be finished by keyboard alone, looking everywhere in turn', () => {
    let s = hunt.init(8, SKIN);
    const path: GameKey[] = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 5; c++) path.push('enter', r % 2 ? 'left' : 'right');
      path.push('down');
    }
    for (const k of path) if (s.phase === 'play') s = hunt.step(s, key(k), 200);
    expect(hunt.view(s)).toMatchObject({
      phase: 'done',
      found: 5,
      result: { title: 'All found!', line: 'You found all 5 presents.' },
    });
  });
  it('gives a hint to the right row after a while without a find', () => {
    let s = hunt.init(8, SKIN);
    expect(hunt.view(s).hint).toBeNull();
    s = hunt.step(s, null, hunt.HINT_MS);
    const v = hunt.view(s),
      rows = s.spots.flatMap((x, i) => (x.item === 0 ? [Math.floor(i / 5)] : []));
    expect(rows).toContain(v.hint);
    expect(v.say).toMatch(/^Hint: try row \d\.$/);
  });
  it('ends after 60 seconds with how many were found', () => {
    const s = hunt.step(hunt.init(8, SKIN), null, hunt.ROUND_MS);
    expect(hunt.view(s).result).toEqual({ title: 'Round over', line: 'Have another go whenever you like.' });
  });
  it('in reduced motion has no clock and a still hint', () => {
    let s = hunt.init(8, SKIN, { reduced: true });
    s = hunt.step(s, null, 10 * 60_000);
    expect(hunt.view(s)).toMatchObject({ phase: 'play', secondsLeft: null, animate: false, hint: null });
    // Calm by default, so the hint comes after looks without a find, and is a still outline.
    const empty = s.spots.flatMap((x, i) => (x.item !== 0 ? [i] : [])).slice(0, hunt.HINT_LOOKS);
    for (const i of empty)
      s = hunt.step(s, { k: 'point', x: ((i % 5) + 0.5) / 5, y: (Math.floor(i / 5) + 0.5) / 4 }, 0);
    expect(hunt.view(s)).toMatchObject({ animate: false });
    expect(hunt.view(s).hint).not.toBeNull();
  });
  it('never changes the state it is given', () => {
    let s = hunt.init(2, SKIN);
    for (const k of ['enter', 'right', 'enter', 'down', 'enter'] as GameKey[])
      s = hunt.step(deepFreeze(s), key(k), 400);
    expect(s.phase).toBe('play');
  });
});

describe('every game, every season', () => {
  const skins = Object.values(SEASONS).map((s) => s.skin);
  it.each(skins.map((s) => [s.id, s] as const))(
    '%s: each game can be finished by keyboard alone, either motion mode',
    (_, skin) => {
      for (const reduced of [false, true]) {
        // Catch: the round always ends (after its time, or its 10 turns), whatever is pressed.
        let c = catchGame.init(1, skin, { reduced });
        for (let i = 0; i < 400 && c.phase === 'play'; i++) c = catchGame.step(c, i % 2 ? ENTER : key('left'), 250);
        expect(catchGame.view(c).phase).toBe('done');
        expect(solvePairsBlind(pairs.init(1, skin, { reduced })).phase).toBe('done');
        let h = hunt.init(1, skin, { reduced });
        for (let r = 0; r < 4; r++) {
          for (let k = 0; k < 5; k++) {
            h = hunt.step(h, ENTER, 0);
            h = hunt.step(h, key(r % 2 ? 'left' : 'right'), 0);
          }
          h = hunt.step(h, key('down'), 0);
        }
        expect(hunt.view(h)).toMatchObject({ phase: 'done', found: 5 });
      }
    },
  );
  it('no view offers currency, lives or anything to buy', () => {
    const views = [
      catchGame.view(catchGame.init(1, SKIN)),
      pairs.view(pairs.init(1, SKIN)),
      hunt.view(hunt.init(1, SKIN)),
    ];
    for (const v of views)
      expect(Object.keys(v).join(' ')).not.toMatch(/coin|gem|lives|life|score|buy|shop|loot|prize|fail/i);
  });
});

/** The cell centre of card or spot i, as a pointer input. */
const at = (i: number, cols: number, rows: number): Input => ({
  k: 'point',
  x: ((i % cols) + 0.5) / cols,
  y: (Math.floor(i / cols) + 0.5) / rows,
});

describe('round 1 review fixes', () => {
  it('a frame tick never wipes what was said; a new announcement gets a new id (r1a 1)', () => {
    // Catch: the catch is still said on the frames after it.
    let c = catchGame.step(catchGame.init(3, SKIN), null, 10);
    const lane = catchGame.view(c).items[0]?.lane ?? 0;
    c = catchGame.step(c, { k: 'point', x: (lane + 0.5) / catchGame.LANES, y: 0.9 }, 0);
    for (let t = 0; t < catchGame.FALL_MS && !c.caught; t += 100) c = catchGame.step(c, null, 100);
    const said = catchGame.view(c);
    expect(said.say).toMatch(/^Caught/);
    c = catchGame.step(c, null, 16);
    expect(catchGame.view(c)).toMatchObject({ say: said.say, sayId: said.sayId });
    // Pairs: the same words twice are two announcements.
    let p = pairs.step(pairs.init(11, SKIN), ENTER, 0);
    p = pairs.step(p, ENTER, 0);
    const first = pairs.view(p);
    expect(first.say).toBe('Already turned.');
    p = pairs.step(p, null, 16);
    expect(pairs.view(p).say).toBe('Already turned.');
    p = pairs.step(p, ENTER, 0);
    expect(pairs.view(p)).toMatchObject({ say: 'Already turned.', sayId: first.sayId + 1 });
  });
  it('says the Hunt hint once, and again only after the next find (r1a 1)', () => {
    let h = hunt.step(hunt.init(8, SKIN), null, hunt.HINT_MS);
    const v = hunt.view(h);
    expect(v.say).toMatch(/^Hint: try row \d\.$/);
    for (let i = 0; i < 20; i++) h = hunt.step(h, null, 500);
    expect(hunt.view(h)).toMatchObject({ say: v.say, sayId: v.sayId });
    expect(hunt.view(h).hint).not.toBeNull();
    const i = h.spots.findIndex((x) => x.item === 0);
    h = hunt.step(h, at(i, 5, 4), 0);
    expect(hunt.view(h).hint).toBeNull();
    h = hunt.step(h, null, hunt.HINT_MS);
    expect(hunt.view(h).say).toMatch(/^Hint/);
    expect(hunt.view(h).sayId).toBeGreaterThan(v.sayId);
  });
  it('calm mode is its own switch: turn-based with no clock, and on by default with reduced motion (r1a 2)', () => {
    for (const g of [catchGame, pairs, hunt] as const) {
      const calm = g.view(g.init(1, SKIN, { calm: true }) as never);
      expect(calm).toMatchObject({ calm: true, secondsLeft: null, animate: true });
      const still = g.view(g.init(1, SKIN, { reduced: true, calm: false }) as never);
      expect(still).toMatchObject({ calm: false, animate: false });
      expect(still.secondsLeft).toBeGreaterThan(0);
      expect(g.view(g.init(1, SKIN, { reduced: true }) as never)).toMatchObject({ calm: true, secondsLeft: null });
      expect(g.view(g.init(1, SKIN) as never)).toMatchObject({ calm: false, animate: true });
    }
    // Replay keeps the player's choice.
    const again = catchGame.step(catchGame.init(1, SKIN, { calm: true }), { k: 'replay' }, 0);
    expect(catchGame.view(again).calm).toBe(true);
    // Calm Pairs: two that differ wait for the next card, however long.
    let p = pairs.init(11, SKIN, { calm: true });
    const b = p.cards.findIndex((c) => c.item !== p.cards[0]?.item);
    p = pairs.step(pairs.step(p, ENTER, 0), at(b, 4, 3), 0);
    p = pairs.step(p, null, 60_000);
    expect(p.cards[0]?.up && p.cards[b]?.up).toBe(true);
  });
  it('calm Catch says every falling thing and its lane, so it can be played by ear (r1a 2)', () => {
    let s = catchGame.init(6, SKIN, { calm: true });
    let seen = 0;
    for (let i = 0; i < 200 && s.phase === 'play'; i++) {
      const v = catchGame.view(s),
        f = v.items[0];
      expect(f).toBeDefined();
      // Every announcement names the thing falling and its lane.
      expect(v.say).toContain(`in lane ${(f?.lane ?? 0) + 1}`);
      expect(v.say.toLowerCase()).toContain(f?.label.toLowerCase() ?? '?');
      if (f?.y === 0) seen++;
      // Play by ear: follow the lane that was said.
      const lane = Number(/in lane (\d)/.exec(v.say.split('. ').slice(-2).join('. '))?.[1] ?? 0) - 1;
      s = catchGame.step(s, lane < v.basket ? key('left') : lane > v.basket ? key('right') : ENTER, 0);
    }
    expect(seen).toBe(catchGame.TURN_ITEMS);
    expect(catchGame.view(s).caught).toBe(catchGame.TURN_ITEMS);
  });
  it('keeps the last catch when calm Catch ends (r1a 10)', () => {
    let s = catchGame.init(4, SKIN, { calm: true });
    for (let i = 0; i < 200 && s.phase === 'play'; i++) {
      const v = catchGame.view(s),
        lane = v.items[0]?.lane ?? v.basket;
      s = catchGame.step(s, lane < v.basket ? key('left') : lane > v.basket ? key('right') : ENTER, 0);
    }
    expect(s.say).toMatch(/^Caught an? [a-zA-Z ]+! You caught 10\.$/);
  });
  it('ignores NaN time and pointer positions (r1b 5)', () => {
    const nan = { k: 'point', x: Number.NaN, y: Number.NaN } as const;
    const c = catchGame.step(catchGame.init(1, SKIN), nan, Number.NaN);
    expect(c.basket).toBe(0);
    expect(c.leftMs).toBe(catchGame.ROUND_MS);
    expect(Number.isFinite(c.spawnIn)).toBe(true);
    for (const f of c.falling) expect(Number.isFinite(f.y)).toBe(true);
    const p = pairs.step(pairs.init(1, SKIN), nan, Number.NaN);
    expect(p.cursor).toBe(0);
    expect(p.leftMs).toBe(pairs.ROUND_MS);
    const h = hunt.step(hunt.init(1, SKIN), nan, Number.POSITIVE_INFINITY);
    expect(h.cursor).toBe(0);
    expect(h.leftMs).toBe(hunt.ROUND_MS);
    expect(h.sinceFind).toBe(0);
    expect(catchGame.step(catchGame.init(1, SKIN), null, -500).leftMs).toBe(catchGame.ROUND_MS);
  });
  it('gives kind results: none, some, all (r1a 7)', () => {
    // Pairs: one pair, then time.
    let p = pairs.init(11, SKIN);
    const a = 0,
      b = p.cards.findIndex((c, i) => i > 0 && c.item === p.cards[0]?.item);
    p = pairs.step(pairs.step(p, at(a, 4, 3), 0), at(b, 4, 3), 0);
    expect(pairs.view(pairs.step(p, null, pairs.ROUND_MS)).result).toEqual({
      title: 'Nice matching',
      line: 'You found 1 pair.',
    });
    expect(pairs.view(solvePairsBlind(pairs.init(11, SKIN))).result?.line).toBe('You found all 6 pairs.');
    // Hunt: two found, then time.
    let h = hunt.init(8, SKIN);
    const spots = h.spots.flatMap((x, i) => (x.item === 0 ? [i] : [])).slice(0, 2);
    for (const i of spots) h = hunt.step(h, at(i, 5, 4), 0);
    expect(hunt.view(hunt.step(h, null, hunt.ROUND_MS)).result).toEqual({
      title: 'Good hunting',
      line: 'You found 2 presents.',
    });
  });
});

describe('round 2 review fixes', () => {
  it('calm Hunt gives no hint on time alone, only after looks without a find (r2a 1)', () => {
    let h = hunt.init(8, SKIN, { calm: true });
    for (let i = 0; i < 22; i++) h = hunt.step(h, null, 500);
    expect(hunt.view(h)).toMatchObject({ say: '', hint: null });
    const empty = h.spots.flatMap((x, i) => (x.item !== 0 ? [i] : [])).slice(0, hunt.HINT_LOOKS);
    for (const i of empty) h = hunt.step(h, at(i, 5, 4), 0);
    expect(hunt.view(h).hint).not.toBeNull();
    expect(hunt.view(h).say).toMatch(/Hint: try row \d\.$/);
  });
  it('names the hinted row in each of its spots, so the hint can be found again (r2a 3)', () => {
    const h = hunt.step(hunt.init(8, SKIN), null, hunt.HINT_MS),
      v = hunt.view(h);
    expect(v.hint).not.toBeNull();
    for (const x of v.spots) {
      const inRow = Math.floor(x.i / 5) === v.hint;
      expect(x.name.endsWith(', hint row')).toBe(inRow);
    }
    expect(hunt.view(hunt.init(8, SKIN)).spots.some((x) => x.name.includes('hint'))).toBe(false);
  });
});
