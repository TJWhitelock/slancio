// L6-logic review round 2 (notes/reviews/L6-logic-r2.md): a change made offline after the update is never carried
// over, a substitute word counts only right before a food word, more compounds and UK dishes, and the Worker parses a
// stored month only when it may need to. Made-up plans and days only; test addresses at example.com.
import { describe, expect, it } from 'vitest';
import { type FoodTag, fitsDiet, nameTags } from '../../src/shared/model/diet.ts';

describe('#2 a substitute word counts only right before the food word', () => {
  const reviewer = [
    'Vegan mayo chicken sandwich',
    'Vegan mayo tuna sandwich',
    'Vegan pesto chicken pasta',
    'Veggie-packed chicken stir fry',
    'Tofu stuffed chicken',
    'Meat-free Monday chicken',
    'Not vegan: beef stew',
    'Vegan. Beef stew',
    'Vegan! Chicken wrap',
    'Vegan? Chicken wrap',
    'Vegan | chicken wrap',
  ];
  it.each(reviewer)('%s is not vegetarian', (n) => {
    expect(fitsDiet('vegetarian', nameTags(n))).toBe(false);
  });
  it('"Vegan mayo egg sandwich" has egg; one cooking word between still counts ("jackfruit pulled pork")', () => {
    expect(nameTags('Vegan mayo egg sandwich')).toEqual(['egg']);
    for (const n of [
      'Jackfruit pulled pork',
      'Seitan smoked ham',
      'Tofu crispy duck',
      'Vegan battered fish',
      'Veggie style bacon',
    ])
      expect(nameTags(n), n).toEqual([]);
    // Two words between is too far.
    expect(nameTags('Jackfruit and pulled pork')).toEqual(['meat']);
    expect(nameTags('Tofu with smoked ham')).toEqual(['meat']);
  });
});

describe('nit 4: compounds and UK dishes', () => {
  const table: [string, FoodTag[]][] = [
    ['Hamburger', ['meat']],
    ['Cheeseburger', ['meat', 'dairy']],
    ['Beefburger and chips', ['meat']],
    ['Philly cheesesteak', ['meat', 'dairy']],
    ['Meatloaf', ['meat']],
    ['Bangers and mash', ['meat']],
    ['Full English', ['meat', 'egg']],
    ['Chicken wings', ['poultry']],
    ['Wings and dips', ['poultry']],
    ['Nuggets and chips', ['poultry']],
    ['Cornish pasty', ['meat']],
    ['Cheese and onion pasty', ['dairy']],
    ['Goat curry', ['meat']],
    ['Goats cheese salad', ['dairy']],
    ["Goat's cheese tart", ['dairy']],
    ['Roast potatoes and gravy', ['meat']],
    ['Onion gravy', []],
    ['Sausages and onion gravy', ['meat']],
    ['Vegetable gravy', []],
    ['Onion burger', ['meat']],
    ['Onion sausage roll', ['meat']],
    ['Veggie pasty', []],
    ['Toad in the hole', ['meat', 'egg']],
    ['Lardons salad', ['meat']],
    ['Escargots', ['shellfish']],
    ['Taramasalata', ['fish']],
    ['Miso soup with dashi', ['fish']],
    ['Bone broth', ['meat']],
    ['Scotch egg', ['meat', 'egg']],
    ['Cauliflower wings', []],
    ['Vegan nuggets', []],
    ['Veggie burger', []],
    ['Cauliflower steak', []],
    ['Latte', ['dairy']],
    ['Oat latte', []],
    ['Flat white', ['dairy']],
    ['Soya flat white', []],
    ['Cappuccino', ['dairy']],
    ['Tiramisu', ['egg', 'dairy']],
    ['Fudge', ['dairy']],
    ['Toffee apple', ['dairy']],
    ['Shortbread', ['dairy']],
    ['Victoria sponge', ['egg', 'dairy']],
    ['Yorkshire pudding', ['egg', 'dairy']],
    ['Nutella on toast', ['dairy']],
    ['Gelato', ['dairy']],
    ['Salted caramel', ['dairy']],
    ['Mango lassi', ['dairy']],
  ];
  it.each(table)('%s', (n, tags) => {
    expect(nameTags(n)).toEqual(tags);
  });
});

/* ----- #1: a change made after the update, before the account's copy was seen, is never carried over ----- */

/* ----- #1 across a restart: the record of what was filled in is kept until the account's copy is seen ----- */
