// src/utils/ingredientOntology.js
// What can stand in for what, the way a cook decides it.
//
// Two relations, kept apart on purpose:
//
//   is_a        a specific thing meets a general ask. Heavy cream is cream, a
//               red onion is an onion, kosher salt is salt. One way only: a
//               recipe that wants heavy cream is not met by "cream", and
//               buttermilk is never "milk" (it is listed as its own thing).
//               ingredientCore already folds the easy kinds (whole milk,
//               shredded cheddar); this covers the ones it cannot, where the
//               kind word changes meaning elsewhere ("red" pepper, "sweet"
//               potato).
//
//   stand-ins   something else that does the job, with a ratio, a confidence
//               (A works as well, B a good swap, C changes the dish, D do not)
//               and what to watch for. From the substitution tables a working
//               chef uses: half-and-half for heavy cream in a sauce, lime for
//               lemon, chicken thighs for breast. Directional, too: Greek yogurt
//               for sour cream does not make every sour cream a yogurt.
//
// How strict a swap may be depends on the ingredient's role in the recipe.
// Flour, eggs, leavening, butter and sugar hold a cake up, so a stand-in for
// one of them in baking is "Not recommended" whatever the table says; the
// dish named after an ingredient (basil in a basil pesto) can swap it, but
// that changes the dish.
//
// Pure, with a CommonJS twin in functions/src/board/ingredientOntology.js for
// the board API. src/hooks/__tests__/shoppingList.contract.test.js checks the
// two tables match: a change here belongs there too, in the same commit.

import { ingredientCore, ingredientKey } from './ingredientMeasure';

/** Other names for the same thing, regional and otherwise: key → canonical key. */
export const SYNONYMS = {
  'coriander leaf': 'cilantro',
  'fresh coriander': 'cilantro',
  scallion: 'green onion',
  'spring onion': 'green onion',
  courgette: 'zucchini',
  aubergine: 'eggplant',
  rocket: 'arugula',
  'double cream': 'heavy cream',
  'heavy whipping cream': 'heavy cream',
  'icing sugar': 'powdered sugar',
  "confectioners' sugar": 'powdered sugar',
  'confectioners sugar': 'powdered sugar',
  'plain flour': 'all-purpose flour',
  'all purpose flour': 'all-purpose flour',
  'self-raising flour': 'self-rising flour',
  capsicum: 'bell pepper',
  prawn: 'shrimp',
  'half & half': 'half-and-half',
  'half and half': 'half-and-half',
  'parmigiano reggiano': 'parmesan',
  'parmigiano-reggiano': 'parmesan',
  'boneless skinless chicken breast': 'chicken breast',
  'boneless skinless chicken thigh': 'chicken thigh',
};

/** is_a: the more specific key → the general one it satisfies. */
export const IS_A = {
  'heavy cream': 'cream',
  'whipping cream': 'cream',
  'light cream': 'cream',
  'half-and-half': 'cream',
  '1% milk': 'milk',
  'nonfat milk': 'milk',
  'red onion': 'onion',
  'sweet onion': 'onion',
  'vidalia onion': 'sweet onion',
  'walla walla onion': 'sweet onion',
  'greek yogurt': 'yogurt',
  'red potato': 'potato',
  'fingerling potato': 'potato',
  'new potato': 'potato',
  'baby potato': 'potato',
  'kosher salt': 'salt',
  'sea salt': 'salt',
  'fine sea salt': 'sea salt',
  'table salt': 'salt',
  'olive oil': 'oil',
  'vegetable oil': 'oil',
  'canola oil': 'oil',
  'light brown sugar': 'brown sugar',
  'dark brown sugar': 'brown sugar',
  'granulated sugar': 'sugar',
  'cane sugar': 'sugar',
  'all-purpose flour': 'flour',
  'cherry tomato': 'tomato',
  'grape tomato': 'tomato',
  'roma tomato': 'tomato',
  'plum tomato': 'tomato',
  'baby spinach': 'spinach',
  'chicken breast': 'chicken',
  'chicken thigh': 'chicken',
  'jasmine rice': 'rice',
  'basmati rice': 'rice',
  'long-grain rice': 'rice',
  'fresh mozzarella': 'mozzarella',
  'low-moisture mozzarella': 'mozzarella',
  'baby carrot': 'carrot',
  // A recipe's "vegetables" (diced carrots, corn, peas) is met by any of them.
  carrot: 'vegetable',
  corn: 'vegetable',
  pea: 'vegetable',
  'green bean': 'vegetable',
  broccoli: 'vegetable',
  cauliflower: 'vegetable',
  'lacinato kale': 'kale',
  'curly kale': 'kale',
};

/**
 * Stand-ins, by the key a recipe asks for. `use` lists every part needed
 * (milk and butter together make a heavy cream for sauces). `baking` is the
 * confidence when the recipe bakes, where it differs.
 */
export const STAND_INS = {
  buttermilk: [
    { use: ['kefir'], ratio: '1:1', confidence: 'A', note: 'Closest flavor.' },
    {
      use: ['plain yogurt'],
      ratio: '3 parts yogurt to 1 part milk',
      confidence: 'A',
      note: 'Thin it with milk.',
    },
  ],
  'sour cream': [
    {
      use: ['greek yogurt'],
      ratio: '1:1',
      confidence: 'A',
      baking: 'B',
      note: 'Stir in off the heat; it curdles if boiled.',
    },
  ],
  'greek yogurt': [
    { use: ['sour cream'], ratio: '1:1', confidence: 'A', note: 'Richer and less tangy.' },
  ],
  'creme fraiche': [
    { use: ['sour cream'], ratio: '1:1', confidence: 'B', note: 'Do not boil it.' },
  ],
  'heavy cream': [
    {
      use: ['half-and-half'],
      ratio: '1:1',
      confidence: 'B',
      note: 'For sauces. It will not whip or reduce as thick.',
    },
    {
      use: ['milk', 'butter'],
      ratio: '¾ cup milk + ¼ cup melted butter per cup',
      confidence: 'B',
      note: 'For sauces and baking. It will not whip.',
    },
  ],
  milk: [
    {
      use: ['evaporated milk'],
      ratio: 'half evaporated milk, half water',
      confidence: 'A',
      note: '',
    },
    {
      use: ['half-and-half'],
      ratio: 'half half-and-half, half water',
      confidence: 'A',
      note: '',
    },
    {
      use: ['soy milk'],
      ratio: '1:1',
      confidence: 'A',
      baking: 'B',
      note: 'Unsweetened only.',
    },
    {
      use: ['oat milk'],
      ratio: '1:1',
      confidence: 'B',
      note: 'Unsweetened only.',
    },
  ],
  butter: [
    {
      use: ['olive oil'],
      ratio: '1:1, or a little less',
      confidence: 'A',
      baking: 'D',
      note: 'For cooking, not pastry. Finish with a knob of butter if you have one.',
    },
  ],
  ricotta: [
    {
      use: ['cottage cheese'],
      ratio: '1:1',
      confidence: 'B',
      note: 'Drain it and blend smooth.',
    },
  ],
  mascarpone: [
    {
      use: ['cream cheese', 'heavy cream'],
      ratio: '8 oz cream cheese + 2 tbsp cream',
      confidence: 'B',
      note: 'Tangier.',
    },
  ],
  parmesan: [
    { use: ['grana padano'], ratio: '1:1', confidence: 'A', note: '' },
    {
      use: ['pecorino romano'],
      ratio: '¾ the amount',
      confidence: 'B',
      note: 'Saltier and sharper: go easy on salt.',
    },
  ],
  gruyere: [
    { use: ['comte'], ratio: '1:1', confidence: 'A', note: 'Near identical.' },
    { use: ['emmental'], ratio: '1:1', confidence: 'B', note: '' },
    { use: ['swiss'], ratio: '1:1', confidence: 'B', note: '' },
  ],
  cheddar: [
    { use: ['monterey jack'], ratio: '1:1', confidence: 'B', note: 'Melts the same, milder.' },
    { use: ['colby'], ratio: '1:1', confidence: 'B', note: 'Melts the same, milder.' },
  ],
  feta: [
    { use: ['cotija'], ratio: '1:1', confidence: 'B', note: '' },
    { use: ['goat cheese'], ratio: '1:1', confidence: 'B', note: '' },
  ],
  'baking powder': [
    {
      use: ['baking soda', 'cream of tartar'],
      ratio: '¼ tsp soda + ½ tsp cream of tartar per tsp',
      confidence: 'A',
      note: 'Bake straight away.',
    },
  ],
  'active dry yeast': [
    {
      use: ['instant yeast'],
      ratio: '¾ the amount',
      confidence: 'A',
      note: 'Mix it straight into the flour.',
    },
  ],
  'instant yeast': [
    {
      use: ['active dry yeast'],
      ratio: '1¼ times the amount',
      confidence: 'A',
      note: 'Proof it in warm liquid first.',
    },
  ],
  'bread flour': [
    {
      use: ['all-purpose flour'],
      ratio: '1:1',
      confidence: 'B',
      note: 'Less chew; use about 1 tbsp less water per cup.',
    },
  ],
  cornstarch: [
    { use: ['arrowroot'], ratio: '1:1', confidence: 'A', note: 'Not with dairy.' },
    { use: ['potato starch'], ratio: '1:1', confidence: 'A', note: '' },
    {
      use: ['all-purpose flour'],
      ratio: '2 tbsp per tbsp',
      confidence: 'B',
      note: 'Cook it 2 minutes more.',
    },
  ],
  'bread crumb': [
    { use: ['panko'], ratio: '1:1', confidence: 'A', note: 'Crisper.' },
    { use: ['cracker'], ratio: '1:1, crushed', confidence: 'B', note: '' },
  ],
  panko: [{ use: ['bread crumb'], ratio: '1:1', confidence: 'A', note: 'Less crisp.' }],
  'brown sugar': [
    {
      use: ['sugar', 'molasses'],
      ratio: '1 cup sugar + 1 tbsp molasses',
      confidence: 'A',
      note: '',
    },
    {
      use: ['sugar'],
      ratio: '1:1',
      confidence: 'B',
      note: 'Crisper cookies, less caramel.',
    },
  ],
  'light brown sugar': [
    { use: ['dark brown sugar'], ratio: '1:1', confidence: 'A', note: 'More molasses.' },
  ],
  'dark brown sugar': [{ use: ['light brown sugar'], ratio: '1:1', confidence: 'A', note: '' }],
  'vegetable oil': [
    { use: ['canola oil'], ratio: '1:1', confidence: 'A', note: '' },
    { use: ['sunflower oil'], ratio: '1:1', confidence: 'A', note: '' },
    { use: ['grapeseed oil'], ratio: '1:1', confidence: 'A', note: '' },
  ],
  'canola oil': [{ use: ['vegetable oil'], ratio: '1:1', confidence: 'A', note: '' }],
  'lemon juice': [{ use: ['lime'], ratio: '1:1', confidence: 'A', note: '' }],
  lemon: [{ use: ['lime'], ratio: '1:1', confidence: 'A', note: '' }],
  'lime juice': [{ use: ['lemon'], ratio: '1:1', confidence: 'A', note: '' }],
  lime: [{ use: ['lemon'], ratio: '1:1', confidence: 'A', note: '' }],
  'red wine vinegar': [
    { use: ['sherry vinegar'], ratio: '1:1', confidence: 'A', note: '' },
    { use: ['white wine vinegar'], ratio: '1:1', confidence: 'B', note: '' },
  ],
  'rice vinegar': [
    {
      use: ['apple cider vinegar'],
      ratio: '1:1, with a pinch of sugar',
      confidence: 'B',
      note: 'Sharper.',
    },
  ],
  'white wine': [
    { use: ['dry vermouth'], ratio: '1:1', confidence: 'A', note: '' },
    {
      use: ['chicken broth'],
      ratio: '1:1, with 1–2 tsp vinegar per cup',
      confidence: 'B',
      note: '',
    },
  ],
  'red wine': [
    {
      use: ['beef broth'],
      ratio: '1:1, with 1 tbsp red wine vinegar per cup',
      confidence: 'B',
      note: 'For a braise.',
    },
  ],
  shallot: [
    {
      use: ['onion'],
      ratio: '¼ small onion per shallot',
      confidence: 'B',
      note: 'Cooked dishes. Add a pinch of garlic.',
    },
  ],
  leek: [{ use: ['onion'], ratio: '1:1', confidence: 'B', note: '' }],
  'green onion': [{ use: ['chive'], ratio: '1:1', confidence: 'B', note: 'Raw uses.' }],
  'smoked paprika': [
    {
      use: ['paprika'],
      ratio: '1:1, with a pinch of chipotle',
      confidence: 'B',
      note: 'Less smoky.',
    },
  ],
  'chicken broth': [
    {
      use: ['vegetable broth'],
      ratio: '1:1',
      confidence: 'B',
      note: 'Less body: add a splash of soy sauce.',
    },
  ],
  'beef broth': [
    {
      use: ['chicken broth'],
      ratio: '1:1, with 1 tsp soy sauce per quart',
      confidence: 'B',
      note: '',
    },
  ],
  'soy sauce': [
    { use: ['tamari'], ratio: '1:1', confidence: 'A', note: 'Gluten-free.' },
    { use: ['coconut aminos'], ratio: '1:1', confidence: 'B', note: 'Sweeter, less salty.' },
  ],
  'chicken breast': [
    {
      use: ['chicken thigh'],
      ratio: '1:1',
      confidence: 'A',
      note: 'Cook to 175°F; a few minutes longer.',
    },
  ],
  'chicken thigh': [
    {
      use: ['chicken breast'],
      ratio: '1:1',
      confidence: 'B',
      note: 'Pull at 160°F and rest; it dries out sooner.',
    },
  ],
  'ground beef': [
    { use: ['ground pork'], ratio: '1:1', confidence: 'A', note: '' },
    {
      use: ['ground turkey'],
      ratio: '1:1, plus 1 tbsp oil per lb',
      confidence: 'B',
      note: 'Cook to 165°F.',
    },
  ],
  salmon: [
    { use: ['arctic char'], ratio: '1:1', confidence: 'A', note: '' },
    { use: ['steelhead trout'], ratio: '1:1', confidence: 'A', note: '' },
  ],
  cod: [
    { use: ['haddock'], ratio: '1:1', confidence: 'A', note: 'Match the thickness.' },
    { use: ['pollock'], ratio: '1:1', confidence: 'A', note: 'Match the thickness.' },
    { use: ['halibut'], ratio: '1:1', confidence: 'B', note: 'Match the thickness.' },
  ],
  pancetta: [{ use: ['bacon'], ratio: '1:1', confidence: 'A', note: 'Smokier.' }],
  'italian seasoning': [
    {
      use: ['dried oregano', 'dried basil', 'dried thyme'],
      ratio: 'equal parts',
      confidence: 'A',
      note: '',
    },
  ],
};

/**
 * What holds a bake up. In baking these are structural: no stand-in is
 * offered, whatever the table says.
 */
const STRUCTURAL_IN_BAKING = new Set([
  'flour',
  'all-purpose flour',
  'bread flour',
  'cake flour',
  'self-rising flour',
  'egg',
  'baking powder',
  'baking soda',
  'yeast',
  'active dry yeast',
  'instant yeast',
  'butter',
  'shortening',
  'sugar',
  'brown sugar',
  'light brown sugar',
  'dark brown sugar',
  'powdered sugar',
  'gelatin',
]);

/** A key in its canonical spelling: "Scallions" → "green onion". */
export const canonicalKey = (name) => {
  const key = ingredientKey(name);
  return SYNONYMS[key] || key;
};

/**
 * Everything `name` counts as, most specific first, itself excluded:
 * "vidalia onion" → ["sweet onion", "onion"]; "whole milk" → ["milk"].
 */
export const ancestorsOf = (name) => {
  const out = [];
  let key = canonicalKey(name);
  for (let guard = 0; key && guard < 6; guard += 1) {
    const core = ingredientCore(key);
    const next = IS_A[key] || IS_A[core] || (core !== key ? core : null);
    if (!next || next === key || out.includes(next)) break;
    out.push(next);
    key = next;
  }
  return out;
};

/**
 * Whether `have` meets a recipe's ask for `want` without a swap: the same
 * thing, or a more specific kind of it. Never the other way round.
 */
export const satisfies = (have, want) => {
  const h = canonicalKey(have);
  const w = canonicalKey(want);
  if (!h || !w) return false;
  if (h === w || ingredientCore(h) === ingredientCore(w)) return true;
  const wanted = new Set([w, ingredientCore(w)]);
  return ancestorsOf(h).some((key) => wanted.has(key));
};

const RANK = { A: 0, B: 1, C: 2, D: 3 };

/**
 * The one badge a cook sees for a swap (the chef's guide, 3.4).
 *
 * @param {'A'|'B'|'C'|'D'} confidence
 * @param {string} [role] - structural, primary, or anything else
 */
export const swapBadge = (confidence, role = '') => {
  if (confidence === 'D' || role === 'structural') return 'Not recommended';
  if (confidence === 'C' || role === 'primary') return 'Changes the dish';
  if (confidence === 'A' && (role === 'bulk' || role === 'garnish' || role === 'supporting')) {
    return 'Swap freely';
  }
  return 'Good swap';
};

/**
 * The role an ingredient plays in a recipe, from what kind of recipe it is:
 * structural in a bake, the primary flavor when the dish is named after it,
 * supporting otherwise.
 *
 * @param {string} name   - the ingredient
 * @param {object} [context] - { baking, dishName }
 */
export const ingredientRole = (name, { baking = false, dishName = '' } = {}) => {
  const key = canonicalKey(name);
  if (baking && (STRUCTURAL_IN_BAKING.has(key) || STRUCTURAL_IN_BAKING.has(ingredientCore(key)))) {
    return 'structural';
  }
  const dish = ` ${String(dishName).toLowerCase()} `;
  const core = ingredientCore(key);
  if (core && dish.includes(` ${core} `)) return 'primary';
  return 'supporting';
};

/**
 * The best stand-in the kitchen has for `want`, or null.
 *
 * @param {string}   want - what the recipe asks for
 * @param {function} has  - (key) => boolean, as for makeFrom
 * @param {object}   [options]
 * @param {boolean}  [options.baking]   - the recipe bakes
 * @param {boolean}  [options.strict]   - the recipe is unknown: judge as if it bakes,
 *                                        so nothing structural in a bake is swapped
 * @param {string}   [options.role]     - from ingredientRole
 * @param {string}   [options.minimum]  - the weakest confidence to offer ('B')
 * @returns {{ uses: string[], ratio: string, confidence: string, badge: string, note: string } | null}
 */
export const standInFor = (
  want,
  has,
  { baking = false, strict = false, role = '', minimum = 'C' } = {}
) => {
  if (typeof has !== 'function' || role === 'structural') return null;
  const key = canonicalKey(want);
  // Judged as a bake, what holds one up has no stand-in, as on the recipe page.
  if (strict && (STRUCTURAL_IN_BAKING.has(key) || STRUCTURAL_IN_BAKING.has(ingredientCore(key)))) {
    return null;
  }
  const options = STAND_INS[key] || STAND_INS[ingredientCore(key)] || [];
  const found = options
    .map((option) => {
      const bake = option.baking || option.confidence;
      const worse = RANK[bake] > RANK[option.confidence] ? bake : option.confidence;
      const confidence = strict ? worse : baking ? bake : option.confidence;
      return { ...option, confidence };
    })
    .filter((option) => RANK[option.confidence] <= RANK[minimum])
    .find((option) => option.use.every((part) => has(canonicalKey(part))));
  if (!found) return null;
  const badge = swapBadge(found.confidence, role);
  if (badge === 'Not recommended') return null;
  return {
    uses: found.use.map(canonicalKey),
    ratio: found.ratio,
    confidence: found.confidence,
    badge,
    note: found.note,
  };
};

/** "half-and-half, 1:1", for a hint next to an ingredient. */
export const describeStandIn = (standIn) =>
  standIn?.uses?.length
    ? `${standIn.uses.join(' + ')}${standIn.ratio && standIn.ratio !== '1:1' ? ` (${standIn.ratio})` : ''}`
    : '';
