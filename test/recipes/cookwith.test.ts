// Cook with's shared rules (src/shared/recipes/cookwith.ts): a recipe's shop names as the import writes them, how a
// recipe stands against what you have, and what is typed in the box against the kitchen's names: accents folded,
// other spellings as the kitchen's, and the basics it names. Product names here are plain grocery words or made up.
import { describe, expect, it } from 'vitest';
import {
  BASICS,
  basicsTyped,
  cookCount,
  foldName,
  OTHER_SPELLINGS,
  shopsOf,
  typedName,
} from '../../src/shared/recipes/cookwith.ts';
import { FILTER_WORDS } from '../../src/shared/recipes/words.ts';

describe('a recipe’s shop names', () => {
  it('each once (the first aisle it has), in the order its ingredients list them', () => {
    expect(
      shopsOf({
        ingredients: [
          { shop: 'food A', aisle: 'veg' },
          { shop: 'food B', aisle: 'cupboard' },
          { shop: 'food A', aisle: 'chilled' },
          { shop: 3, aisle: 'veg' },
          { aisle: 'veg' },
        ],
      }),
    ).toEqual([
      ['food A', 'veg'],
      ['food B', 'cupboard'],
    ]);
    expect(shopsOf({})).toEqual([]);
  });
  it('against what you have: how many of yours, how many more to get, the basics never counted', () => {
    const shops: [string, string][] = [
      ['food A', 'veg'],
      ['Food B', 'cupboard'],
      ['salt', 'cupboard'],
      ['food C', 'veg'],
    ];
    expect(cookCount({ shops }, new Set(['food a', 'food b']))).toEqual({ uses: 2, more: 1 });
    expect(cookCount({}, new Set(['food a']))).toEqual({ uses: 0, more: 0 });
  });
});

describe('what is typed, as the kitchen writes it', () => {
  it('accents off, lower case, single spaces', () => {
    expect(foldName('  Half-fat  Crème Fraîche ')).toBe('half-fat creme fraiche');
    expect(foldName('Purée')).toBe('puree');
  });
  it.each([
    ['yoghurt', 'yogurt'],
    ['Greek yoghurt', 'greek yogurt'],
    ['yoghourt', 'yogurt'],
    ['hummus', 'houmous'],
    ['humous', 'houmous'],
    ['chick peas', 'chickpeas'],
    ['tinned chick peas', 'tinned chickpeas'],
    ['chick pea', 'chickpea'],
    ['garbanzo beans', 'chickpeas'],
    ['garbanzos', 'chickpeas'],
    ['garbanzo', 'chickpea'],
    ['tinned garbanzo', 'tinned chickpea'],
    ['capsicum', 'pepper'],
    ['red capsicums', 'red peppers'],
    ['bell pepper', 'pepper'],
    ['green bell peppers', 'green peppers'],
    ['creme fraiche', 'creme fraiche'],
    ['crème fraîche', 'creme fraiche'],
    ['chili', 'chilli'],
    ['red chilies', 'red chillies'],
    ['chilli', 'chilli'],
    ['pita', 'pitta'],
    ['chapatti flour', 'chapati flour'],
    ['minced beef', 'beef mince'],
    ['ground beef', 'beef mince'],
    ['minced lamb', 'lamb mince'],
    ['minced pork', 'pork mince'],
    ['minced turkey', 'turkey breast mince'],
    ['turkey mince', 'turkey breast mince'],
    ['eggplants', 'aubergines'],
    ['zucchini', 'courgette'],
    ['cilantro', 'coriander'],
    ['arugula', 'rocket'],
    ['scallions', 'spring onions'],
    ['shrimp', 'prawn'],
    ['cornstarch', 'cornflour'],
    ['tomato paste', 'tomato puree'],
    // Only from the start of a word: a word with the letters inside it stays.
    ['pitas', 'pittas'],
    ['spitalfields', 'spitalfields'],
  ])('%s is looked for as %s', (typed, as) => {
    expect(typedName(typed)).toBe(as);
  });
  it('every other spelling is one the tests read', () => {
    for (const [from] of OTHER_SPELLINGS) expect(typedName(from)).not.toBe(foldName(from));
  });
  it('the basics it names: one of them, or its last words; never a word that only starts one', () => {
    expect(basicsTyped('Olive  OIL')).toEqual(['olive oil']);
    expect(basicsTyped('oil')).toEqual(['rapeseed oil', 'olive oil']);
    expect(basicsTyped('pepper')).toEqual(['ground black pepper']);
    expect(basicsTyped('black pepper')).toEqual(['ground black pepper']);
    expect(basicsTyped('salt')).toEqual(['salt']);
    expect(basicsTyped('water')).toEqual(['water']);
    for (const t of ['ground', 'olive', 'sal', 'watercress', 'peppers', 'sesame oil', ''])
      expect(basicsTyped(t)).toEqual([]);
    for (const b of BASICS) expect(basicsTyped(b)).toEqual([b]);
  });
  it('says the basics are counted as in, one or more', () => {
    expect(FILTER_WORDS.basic('olive oil')).toBe('Olive oil is always counted as in.');
    expect(FILTER_WORDS.basic('rapeseed oil', 'olive oil')).toBe(
      'Rapeseed oil and olive oil are always counted as in.',
    );
    expect(FILTER_WORDS.moreMatches(4)).toBe('4 more: keep typing');
    expect(FILTER_WORDS.suggestions(1)).toBe('1 suggestion');
    expect(FILTER_WORDS.suggestions(8)).toBe('8 suggestions');
  });
});
