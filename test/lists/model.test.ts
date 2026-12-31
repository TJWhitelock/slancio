// Shopping lists (31 Dec): the shared rules for what a change may be, and how changes merge. Made-up items only.
import { describe, expect, it } from 'vitest';
import { AISLES } from '../../src/shared/recipes/exportcheck.ts';
import {
  type Aisle,
  AISLE_ORDER,
  afterAck,
  applyOps,
  cleanText,
  groupItems,
  type Items,
  isItemId,
  listName,
  MAX_ITEMS,
  newId,
  type Op,
  OPS_MAX,
  parseOp,
  parseOps,
  TEXT_MAX,
} from '../../src/shared/lists.ts';

const id = (n: number): string => `item${String(n).padStart(12, '0')}`;
const add = (n: number, text = `Thing ${n}`, aisle: Aisle = 'other'): Op => ({
  k: 'add',
  id: id(n),
  text,
  note: '',
  aisle,
});
const live = (s: Items) => Object.values(s).filter((i) => !i.deleted);

describe('what a change may be', () => {
  it('cleans text: NFC, no control characters, spaces folded; too long or empty is refused', () => {
    expect(cleanText('  Oat\u0000 milk\n ')).toBe('Oat milk');
    expect(cleanText('Cafe\u0301')).toBe('Café');
    expect(cleanText('x'.repeat(TEXT_MAX))).toHaveLength(TEXT_MAX);
    expect(cleanText('x'.repeat(TEXT_MAX + 1))).toBeNull();
    // Counted in characters, not code units: 120 emoji are fine.
    expect(cleanText('🥕'.repeat(TEXT_MAX))).not.toBeNull();
    expect(cleanText(5)).toBeNull();
    expect(parseOp({ k: 'add', id: id(1), text: '   ' })).toBeNull();
    expect(listName('')).toBeNull();
    expect(listName('x'.repeat(41))).toBeNull();
    expect(listName(' Weekly  shop ')).toBe('Weekly shop');
  });
  it('takes only the fields each change has, with valid ids and aisles', () => {
    expect(parseOp({ k: 'add', id: id(1), text: 'Eggs' })).toEqual({
      k: 'add',
      id: id(1),
      text: 'Eggs',
      note: '',
      aisle: 'other',
    });
    expect(parseOp({ k: 'add', id: id(1), text: 'Eggs', extra: 1 })).toBeNull();
    expect(parseOp({ k: 'add', id: 'short', text: 'Eggs' })).toBeNull();
    expect(parseOp({ k: 'add', id: id(1), text: 'Eggs', aisle: 'garden' })).toBeNull();
    expect(parseOp({ k: 'add', id: id(1), text: 'Eggs', note: 'n'.repeat(TEXT_MAX + 1) })).toBeNull();
    expect(parseOp({ k: 'edit', id: id(1) })).toBeNull();
    expect(parseOp({ k: 'edit', id: id(1), note: '' })).toEqual({ k: 'edit', id: id(1), note: '' });
    expect(parseOp({ k: 'delete', id: id(1) })).toBeNull();
    expect(parseOp({ k: 'delete', id: id(1), seen: -2 })).toBeNull();
    expect(parseOp({ k: 'clear', seen: 3 })).toEqual({ k: 'clear', seen: 3 });
    expect(parseOp({ k: 'rename', id: id(1) })).toBeNull();
    expect(parseOp(null)).toBeNull();
  });
  it('a batch is 1 to 25 valid changes with an id', () => {
    const ops = Array.from({ length: OPS_MAX }, (_, i) => add(i));
    expect(parseOps({ batch: id(99), ops })?.ops).toHaveLength(OPS_MAX);
    expect(parseOps({ batch: id(99), ops: [...ops, add(30)] })).toBeNull();
    expect(parseOps({ batch: id(99), ops: [] })).toBeNull();
    expect(parseOps({ batch: id(99), ops: [add(1), { k: 'nope' }] })).toBeNull();
    expect(parseOps({ ops: [add(1)] })).toBeNull();
  });
  it('makes ids the server takes', () => {
    for (let i = 0; i < 50; i++) expect(isItemId(newId())).toBe(true);
  });
  it('has the recipe kitchen’s seven aisles, and Other', () => {
    expect([...AISLE_ORDER].sort()).toEqual([...AISLES, 'other'].sort());
  });
});

describe('merging', () => {
  it('an add sent twice makes one item', () => {
    const a = applyOps({}, [add(1)], 1, 'tom');
    expect(applyOps(a, [add(1, 'Something else')], 2, 'meha')).toEqual(a);
  });
  it('edits to different fields both keep; the later edit of a field wins', () => {
    let s = applyOps({}, [add(1, 'Yoghurt')], 1, 'tom');
    s = applyOps(s, [{ k: 'edit', id: id(1), text: 'Greek yoghurt' }], 2, 'tom');
    s = applyOps(s, [{ k: 'edit', id: id(1), note: '2 × 500 g' }], 3, 'meha');
    expect(s[id(1)]).toMatchObject({ text: 'Greek yoghurt', note: '2 × 500 g', ver: 3 });
    s = applyOps(s, [{ k: 'edit', id: id(1), text: 'Skyr' }], 4, 'meha');
    expect(s[id(1)]?.text).toBe('Skyr');
  });
  it('an edit beats a delete, whichever comes first', () => {
    const base = applyOps({}, [add(1)], 1, 'tom');
    // Deleted, then edited: back.
    const a = applyOps(
      applyOps(base, [{ k: 'delete', id: id(1), seen: 1 }], 2, 'tom'),
      [{ k: 'edit', id: id(1), note: 'big' }],
      3,
      'meha',
    );
    expect(a[id(1)]).toMatchObject({ deleted: false, note: 'big' });
    // Edited after the deleter last saw it, the delete arriving later: kept.
    const b = applyOps(
      applyOps(base, [{ k: 'edit', id: id(1), note: 'big' }], 2, 'meha'),
      [{ k: 'delete', id: id(1), seen: 1 }],
      3,
      'tom',
    );
    expect(b[id(1)]?.deleted).toBe(false);
    // A tick meanwhile keeps it too.
    const c = applyOps(
      applyOps(base, [{ k: 'tick', id: id(1) }], 2, 'meha'),
      [{ k: 'delete', id: id(1), seen: 1 }],
      3,
      'tom',
    );
    expect(c[id(1)]).toMatchObject({ deleted: false, ticked: true });
  });
  it('a delete after my own change in the same batch (seen -1) goes', () => {
    const s = applyOps({}, [add(1), { k: 'delete', id: id(1), seen: -1 }], 1, 'tom');
    expect(s[id(1)]?.deleted).toBe(true);
  });
  it('clear removes only ticked items seen', () => {
    let s = applyOps({}, [add(1), add(2), add(3)], 1, 'tom');
    s = applyOps(
      s,
      [
        { k: 'tick', id: id(1) },
        { k: 'tick', id: id(2) },
      ],
      2,
      'tom',
    );
    s = applyOps(s, [{ k: 'tick', id: id(3) }], 3, 'meha');
    s = applyOps(s, [{ k: 'clear', seen: 2 }], 4, 'tom');
    expect(live(s).map((i) => i.id)).toEqual([id(3)]);
  });
  it('tick on a deleted item does nothing; untick unticks', () => {
    let s = applyOps({}, [add(1), add(2)], 1, 'tom');
    s = applyOps(
      s,
      [
        { k: 'delete', id: id(1), seen: 1 },
        { k: 'tick', id: id(1) },
        { k: 'tick', id: id(2) },
      ],
      2,
      'tom',
    );
    expect(s[id(1)]?.ticked).toBe(false);
    s = applyOps(s, [{ k: 'untick', id: id(2) }], 3, 'tom');
    expect(s[id(2)]?.ticked).toBe(false);
  });
  it('stops at 300 items; a deleted one leaves room', () => {
    let s: Items = {};
    for (let b = 0; b < MAX_ITEMS / 25 + 1; b++)
      s = applyOps(
        s,
        Array.from({ length: 25 }, (_, i) => add(b * 25 + i)),
        b + 1,
        'tom',
      );
    expect(live(s)).toHaveLength(MAX_ITEMS);
    s = applyOps(s, [{ k: 'delete', id: id(0), seen: 1 }, add(999)], 50, 'tom');
    expect(live(s)).toHaveLength(MAX_ITEMS);
    expect(s[id(999)]).toBeDefined();
    // Bringing a deleted one back is refused while full.
    s = applyOps(s, [{ k: 'edit', id: id(0), note: 'x' }], 51, 'tom');
    expect(s[id(0)]?.deleted).toBe(true);
  });
  it('groups by aisle in the shop’s order, each in the order added; ticked items last', () => {
    let s = applyOps(
      {},
      [add(1, 'Bin bags'), add(2, 'Spinach', 'veg'), add(3, 'Eggs', 'dairy'), add(4, 'Bananas', 'veg')],
      1,
      't',
    );
    s = applyOps(
      s,
      [
        { k: 'tick', id: id(3) },
        { k: 'edit', id: id(2), note: 'bag' },
      ],
      2,
      't',
    );
    const g = groupItems(s);
    expect(g.aisles.map((a) => [a.aisle, a.items.map((i) => i.text)])).toEqual([
      ['veg', ['Spinach', 'Bananas']],
      ['other', ['Bin bags']],
    ]);
    expect(g.trolley.map((i) => i.text)).toEqual(['Eggs']);
  });
  it('after a batch is taken, a waiting "after my change" delete learns its ver', () => {
    const q: Op[] = [
      { k: 'delete', id: id(1), seen: -1 },
      { k: 'edit', id: id(2), note: 'x' },
      { k: 'delete', id: id(2), seen: -1 },
      { k: 'clear', seen: -1 },
    ];
    expect(afterAck(q, 7)).toEqual([
      { k: 'delete', id: id(1), seen: 7 },
      { k: 'edit', id: id(2), note: 'x' },
      { k: 'delete', id: id(2), seen: -1 },
      { k: 'clear', seen: -1 },
    ]);
    expect(afterAck([{ k: 'clear', seen: -1 }], 3)).toEqual([{ k: 'clear', seen: 3 }]);
  });
});
