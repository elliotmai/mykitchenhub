// src/utils/homemade.js
// Ingredients a cook can make from other ingredients.
//
// A recipe asks for buttermilk; the fridge has milk and there is a lemon in
// the fruit bowl. That recipe is cookable tonight, and nothing needs buying —
// so recipe matching, the meal planner and the shopping list should all say
// so, and say how ("milk + lemon juice").
//
// Each rule names what it makes and the parts it is made from. A part is a
// list of interchangeable options ("lemon juice", "white vinegar"…); every
// part needs one option in stock. Names are compared as `ingredientKey`s, the
// same identity the shopping list uses, and only exactly: "milk" is listed
// with its kinds ("whole milk", "2% milk") rather than matched by containment,
// which would let "coconut milk" or "chocolate milk" stand in.
//
// Pure, with a CommonJS twin in functions/src/board/homemade.js for the board
// API and the meal planner. src/hooks/__tests__/shoppingList.contract.test.js
// checks the two tables match: a change here belongs there too, in the same
// commit.

import { ingredientKey } from './ingredientMeasure';

const MILK = [
  'milk',
  'whole milk',
  '2% milk',
  '1% milk',
  'reduced fat milk',
  'low fat milk',
  'lowfat milk',
  'skim milk',
  'nonfat milk',
];
const SUGAR = ['sugar', 'granulated sugar', 'white sugar', 'cane sugar'];
const FLOUR = ['all-purpose flour', 'all purpose flour', 'flour', 'plain flour', 'white flour'];
const CORNSTARCH = ['cornstarch', 'corn starch', 'cornflour'];
const LEMON = ['lemon juice', 'lemon', 'lemons'];
const VINEGAR = ['white vinegar', 'distilled white vinegar', 'vinegar', 'apple cider vinegar'];
const CREAM = ['heavy cream', 'heavy whipping cream', 'whipping cream', 'double cream'];
const BUTTER = ['butter', 'unsalted butter', 'salted butter'];
const CINNAMON = ['ground cinnamon', 'cinnamon'];
const GINGER = ['ground ginger', 'ginger'];
const NUTMEG = ['ground nutmeg', 'nutmeg'];
const GARLIC_POWDER = ['garlic powder', 'granulated garlic'];
const ONION_POWDER = ['onion powder', 'granulated onion'];
const SALT = ['salt', 'kosher salt', 'table salt', 'sea salt', 'fine sea salt'];
const CUMIN = ['ground cumin', 'cumin'];
const OREGANO = ['dried oregano', 'oregano'];
const BASIL = ['dried basil', 'basil'];
const THYME = ['dried thyme', 'thyme'];

/**
 * `makes` is the name shown to the cook; `names` are other ways a recipe
 * writes it. `how` is one line a cook can follow.
 */
export const HOMEMADE = [
  {
    makes: 'buttermilk',
    names: ['buttermilk', 'cultured buttermilk'],
    from: [MILK, [...LEMON, ...VINEGAR]],
    how: 'Stir 1 tbsp lemon juice or vinegar into 1 cup milk and let it stand 5 minutes.',
  },
  {
    makes: 'brown sugar',
    names: ['brown sugar', 'light brown sugar', 'dark brown sugar', 'golden brown sugar'],
    from: [SUGAR, ['molasses', 'blackstrap molasses']],
    how: 'Mix 1 tbsp molasses into 1 cup sugar (2 tbsp for dark brown).',
  },
  {
    makes: 'self-rising flour',
    names: ['self-rising flour', 'self rising flour', 'self-raising flour', 'self raising flour'],
    from: [FLOUR, ['baking powder'], SALT],
    how: 'Whisk 1½ tsp baking powder and ¼ tsp salt into 1 cup flour.',
  },
  {
    makes: 'cake flour',
    names: ['cake flour'],
    from: [FLOUR, CORNSTARCH],
    how: 'Take 2 tbsp out of 1 cup flour, add 2 tbsp cornstarch, and sift.',
  },
  {
    makes: 'powdered sugar',
    names: [
      'powdered sugar',
      'confectioners sugar',
      "confectioners' sugar",
      'icing sugar',
      '10x sugar',
    ],
    from: [SUGAR, CORNSTARCH],
    how: 'Blend 1 cup sugar with 1 tbsp cornstarch until fine.',
  },
  {
    makes: 'baking powder',
    names: ['baking powder'],
    from: [['baking soda'], ['cream of tartar']],
    how: 'Mix 2 parts cream of tartar with 1 part baking soda.',
  },
  {
    makes: 'half and half',
    names: ['half and half', 'half-and-half'],
    from: [MILK, CREAM],
    how: 'Mix equal parts milk and heavy cream.',
  },
  {
    makes: 'heavy cream',
    names: ['heavy cream', 'heavy whipping cream', 'whipping cream'],
    from: [MILK, BUTTER],
    how: 'Melt ¼ cup butter into ¾ cup milk. Fine for cooking and baking, but it will not whip.',
  },
  {
    makes: 'whipped cream',
    names: ['whipped cream'],
    from: [CREAM],
    how: 'Whip cold heavy cream with a little sugar to soft peaks.',
  },
  {
    makes: 'sweetened condensed milk',
    names: ['sweetened condensed milk', 'condensed milk'],
    from: [MILK, SUGAR],
    how: 'Simmer 2 cups milk with ⅔ cup sugar, stirring, until reduced to about 1 cup.',
  },
  {
    makes: 'evaporated milk',
    names: ['evaporated milk'],
    from: [MILK],
    how: 'Simmer 2¼ cups milk until reduced to 1 cup.',
  },
  {
    makes: 'pumpkin pie spice',
    names: ['pumpkin pie spice', 'pumpkin spice'],
    from: [CINNAMON, GINGER, NUTMEG],
    how: 'Mix 4 parts cinnamon, 2 parts ginger and 1 part nutmeg.',
  },
  {
    makes: 'italian seasoning',
    names: ['italian seasoning', 'italian herbs', 'dried italian herbs'],
    from: [OREGANO, BASIL, THYME],
    how: 'Mix equal parts dried oregano, basil and thyme.',
  },
  {
    makes: 'taco seasoning',
    names: ['taco seasoning', 'taco seasoning mix'],
    from: [['chili powder'], CUMIN, GARLIC_POWDER, SALT],
    how: 'Mix 1 tbsp chili powder, 1 tsp cumin, ½ tsp garlic powder and ½ tsp salt.',
  },
  {
    makes: 'garlic salt',
    names: ['garlic salt'],
    from: [GARLIC_POWDER, SALT],
    how: 'Mix 1 part garlic powder with 3 parts salt.',
  },
  {
    makes: 'onion salt',
    names: ['onion salt'],
    from: [ONION_POWDER, SALT],
    how: 'Mix 1 part onion powder with 3 parts salt.',
  },
  {
    makes: 'cinnamon sugar',
    names: ['cinnamon sugar'],
    from: [SUGAR, CINNAMON],
    how: 'Mix ¼ cup sugar with 1 tbsp cinnamon.',
  },
  {
    makes: 'tomato sauce',
    names: ['tomato sauce'],
    from: [['tomato paste']],
    how: 'Whisk 1 part tomato paste with 1 part water and season.',
  },
  {
    makes: 'bread crumbs',
    names: ['bread crumbs', 'breadcrumbs', 'dry bread crumbs', 'plain bread crumbs'],
    from: [['bread', 'white bread', 'sandwich bread', 'stale bread']],
    how: 'Toast bread until dry, then blitz or grate it into crumbs.',
  },
  {
    makes: 'oat flour',
    names: ['oat flour'],
    from: [['rolled oats', 'old-fashioned oats', 'oats', 'quick oats']],
    how: 'Blend oats until powdery.',
  },
  {
    makes: 'lemon juice',
    names: ['lemon juice'],
    from: [['lemon', 'lemons']],
    how: 'Squeeze a lemon: one gives about 3 tbsp.',
  },
  {
    makes: 'lime juice',
    names: ['lime juice'],
    from: [['lime', 'limes']],
    how: 'Squeeze a lime: one gives about 2 tbsp.',
  },
  {
    makes: 'lemon zest',
    names: ['lemon zest', 'lemon peel'],
    from: [['lemon', 'lemons']],
    how: 'Grate the yellow peel of a lemon.',
  },
  {
    makes: 'orange juice',
    names: ['orange juice'],
    from: [['orange', 'oranges']],
    how: 'Squeeze an orange: one gives about ⅓ cup.',
  },
  {
    makes: 'ghee',
    names: ['ghee', 'clarified butter'],
    from: [BUTTER],
    how: 'Melt butter slowly and pour the clear fat off the milky solids.',
  },
  {
    makes: 'egg wash',
    names: ['egg wash'],
    from: [['egg', 'eggs', 'large eggs']],
    how: 'Beat an egg with a splash of water or milk.',
  },
];

/** ingredientKey → rule, built once. */
const BY_NAME = new Map();
HOMEMADE.forEach((rule) => {
  [rule.makes, ...rule.names].forEach((name) => {
    const key = ingredientKey(name);
    if (key && !BY_NAME.has(key)) BY_NAME.set(key, rule);
  });
});

/** The rule for an ingredient (any spelling), or null. */
export const homemadeRuleFor = (name) => BY_NAME.get(ingredientKey(name)) ?? null;

/**
 * Can this ingredient be made from what is in stock, and from what?
 *
 * @param {string}   name    - the ingredient as a recipe or list names it
 * @param {function} has     - (ingredientKey) => boolean, "is this in stock?"
 * @param {function} [prefer] - (ingredientKey) => boolean: among the options in
 *                             stock for a part, take one this likes first (the
 *                             waste page prefers whatever is about to expire)
 * @returns {{ makes: string, uses: string[], how: string }|null} `uses` holds
 *          one ingredient key per part, in the rule's order
 */
export const makeFrom = (name, has, prefer) => {
  const rule = homemadeRuleFor(name);
  if (!rule || typeof has !== 'function') return null;

  const uses = [];
  for (const options of rule.from) {
    const inStock = options.map(ingredientKey).filter((key) => key && has(key));
    if (!inStock.length) return null;
    const preferred = typeof prefer === 'function' ? inStock.find((key) => prefer(key)) : null;
    uses.push(preferred ?? inStock[0]);
  }
  return { makes: rule.makes, uses, how: rule.how };
};

/** "milk + lemon juice", for a hint next to an ingredient. */
export const describeMakeFrom = (made) => (made?.uses?.length ? made.uses.join(' + ') : '');

/**
 * The ingredient keys a kitchen has, for `makeFrom`'s `has`: every item with
 * some left, every staple whatever its count, and the names staples also
 * cover (bouillon covering broth).
 */
export const stockKeys = (items = []) => {
  const keys = new Set();
  (Array.isArray(items) ? items : []).forEach((item) => {
    const key = ingredientKey(item?.normalized || item?.name);
    if (!key) return;
    const staple = item.alwaysHave === true;
    if (!staple && !(Number(item.quantity) > 0)) return;
    keys.add(key);
    if (staple && Array.isArray(item.alsoCovers)) {
      item.alsoCovers.forEach((alias) => {
        const aliasKey = ingredientKey(alias);
        if (aliasKey) keys.add(aliasKey);
      });
    }
  });
  return keys;
};
