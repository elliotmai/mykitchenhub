// src/food/foodKind.js
// What a food looks like and how it is handled: poured, scooped, counted out
// or cut off a block. Worked out from its name and unit, so nothing has to be
// picked when food is added, and an unknown food still gets a sensible look.
//
//   kind   how it is drawn and how it moves in the tub
//   color  its own color
//   full   how much a fresh one holds, in the item's unit
//   step   how much one press of "Use" takes
//   per    how many pieces are drawn for one unit

/** First match wins, so the particular comes before the general. */
const LOOKS = [
  [/burrito|wrap|egg roll|taquito|corn ?dog|enchilada|tamale/, 'roll', '#ecd0a4'],
  [/egg whites?|egg substitute/, 'liquid', '#f7efc9'],
  [/\beggs?\b(?! noodle)/, 'egg', '#e9c3a0'],
  [/eggplant/, 'ball', '#5b3a63'],
  [/peanut butter|almond butter|nut butter/, 'liquid', '#b9804a'],
  [/butter(?!milk|nut)|margarine/, 'block', '#fbe9a9'],
  [/cream cheese|mozzarella|feta|goat cheese|tofu/, 'block', '#fbf6ea'],
  [/cheese|cheddar|parmesan|gouda|swiss/, 'block', '#f0a33a'],
  [/chicken broth|chicken stock|vegetable broth/, 'liquid', '#e2b35a'],
  [
    /beef broth|beef stock|bone broth|\bcola\b|coffee|soy sauce|worcestershire/,
    'liquid',
    '#6b3f22',
  ],
  [/red wine|port\b|grape juice/, 'liquid', '#7a1430'],
  [/white wine|prosecco|champagne|cider|apple juice/, 'liquid', '#efe2a3'],
  [/milk|cream|yogurt|kefir|ranch|mayo|half and half|creamer/, 'liquid', '#fbf7ec'],
  [/tequila|vodka|gin\b|rum\b|water|vinegar|liqueur|schnapps/, 'liquid', '#e6eee6'],
  [/whiske?y|bourbon|brandy|maple|honey|molasses|syrup|agave/, 'liquid', '#d98f2b'],
  [/olive oil|\boil\b/, 'liquid', '#dcc95a'],
  [/orange juice|juice/, 'liquid', '#f3a32f'],
  [/ketchup|marinara|pasta sauce|salsa|hot sauce|sriracha/, 'liquid', '#cf3420'],
  [/mustard/, 'liquid', '#e2b92e'],
  [/sauce|dressing|marinade|jam|jelly|preserves|pesto/, 'liquid', '#9c5a35'],
  [/spaghetti|pasta|penne|macaroni|noodle|linguine|fettuccine|rigatoni|orzo/, 'box', '#2f5fa3'],
  [/cracker|cereal|granola bar|cake mix|brownie mix/, 'box', '#c4682d'],
  [/brown sugar/, 'grain', '#b98350'],
  [/cocoa|coffee grounds/, 'grain', '#5b3a29'],
  [/rice|flour|sugar|salt|corn ?starch|baking (soda|powder)|yeast/, 'grain', '#f6eddc'],
  [/oats?\b|oatmeal|quinoa|bread ?crumb|panko|corn ?meal|granola|couscous/, 'grain', '#e2c796'],
  [/lentil|dried|seeds?\b/, 'grain', '#a9794a'],
  [/tomato (paste|puree|sauce)|(diced|crushed|canned|stewed) tomato/, 'can', '#cf3420'],
  [/black beans?|kidney beans?|refried/, 'can', '#3b2a3a'],
  [/chickpea|garbanzo|white beans?|cannellini|pinto|canned|soup|tuna\b/, 'can', '#d9a441'],
  [/hot ?dog|sausage|brat/, 'roll', '#b4573f'],
  [/bacon|ham\b|prosciutto|salami|pepperoni/, 'pack', '#d9675c'],
  [/salmon|shrimp|crab|lobster/, 'pack', '#f0947c'],
  [/cod|tilapia|halibut|scallop|fish/, 'pack', '#ece2d2'],
  [/chicken|turkey|\bhens?\b|poultry/, 'pack', '#f2b9a8'],
  [/pork/, 'pack', '#e39a8e'],
  [/beef|steak|roast|brisket|lamb|meat|venison|burger/, 'pack', '#ac3836'],
  [/bell pepper|\bpeppers?\b(?!corn)|jalape|poblano|serrano/, 'pepper', '#d3301f'],
  [/lemon/, 'citrus', '#f2dc3e'],
  [/lime/, 'citrus', '#79b543'],
  [/orange|clementine|tangerine/, 'round', '#ef8a22'],
  [/apple|nectarine|peach|plum|pear/, 'round', '#c62f33'],
  [/tomato/, 'round', '#cf3420'],
  [/baby carrot|carrot|parsnip/, 'carrot', '#ec7a24'],
  [/scallion|green onion|chive/, 'leaf', '#66a746'],
  [
    /parsley|cilantro|basil|spinach|lettuce|kale|arugula|greens|cabbage|herb|mint|dill|thyme|rosemary|romaine|celery/,
    'leaf',
    '#3f8a3a',
  ],
  [/broccoli|asparagus|green beans?|zucchini|cucumber|snap pea/, 'ball', '#4d8b3f'],
  [/\bpeas?\b|edamame|avocado/, 'ball', '#69ab3f'],
  [/blueberr|blackberr/, 'ball', '#33406e'],
  [/strawberr|raspberr|cherr|cranberr|radish|beet/, 'ball', '#c22f46'],
  [/grape/, 'ball', '#7d9e4a'],
  [/mushroom/, 'ball', '#cdb7a4'],
  [/red onion/, 'ball', '#8c3a5c'],
  [/onion|shallot|garlic/, 'ball', '#e0c08a'],
  [/sweet potato|yam/, 'ball', '#c86a35'],
  [/potato|tater|fries/, 'ball', '#d3a86e'],
  [/corn/, 'ball', '#f1cf4b'],
  [/bread|bun|roll|bagel|tortilla|muffin|biscuit/, 'ball', '#d9a765'],
  [/chocolate/, 'block', '#5b3a29'],
];

/** Red unless its name says otherwise. */
const PEPPER = [
  [/green|jalape|poblano|serrano/, '#4d8b3f'],
  [/yellow/, '#efc52f'],
  [/orange/, '#ef8a22'],
];

const word = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase();

const singular = (unit) => unit.replace(/(ch|x|sh)es$/, '$1').replace(/([^s])s$/, '$1');

const lookOf = (name) => {
  const [, kind, color] = LOOKS.find(([match]) => match.test(name)) || [null, 'ball', '#c98a58'];
  if (kind === 'pepper') return { kind, color: PEPPER.find(([m]) => m.test(name))?.[1] ?? color };
  return { kind, color };
};

const round = (n) => Math.round(n * 100) / 100;

/** How much the last purchase was, in the unit the item is counted in. */
const lastBought = (item) => {
  const last = [...(item?.purchaseHistory || [])].reverse().find((p) => Number(p?.quantity) > 0);
  if (!last || (last.unit != null && word(last.unit) !== word(item.unit))) return 0;
  return Number(last.quantity);
};

/** One press of "Use": a quarter of a bag, one can, a pound of meat. */
const stepOf = (unit, full) => {
  if (!unit || /^(piece|slice|clove|count|serving|portion|stick|can|each)$/.test(unit)) return 1;
  if (unit === 'lb') return full > 4 ? 1 : 0.5;
  if (unit === 'oz') return full >= 16 ? 4 : full > 4 ? 2 : 1;
  if (unit === 'g' || unit === 'ml') return Math.max(1, Math.round(full / 4 / 25) * 25);
  if (/^(cup|quart|pint)$/.test(unit)) return full >= 4 ? 1 : full >= 2 ? 0.5 : 0.25;
  if (/^(tsp|tbsp|teaspoon|tablespoon|fl oz)$/.test(unit)) return 1;
  return full >= 3 ? 1 : full > 1 ? 0.5 : 0.25;
};

const perUnit = (kind, unit, full) => {
  if (kind === 'liquid') return 0;
  if (kind === 'grain') return Math.min(110, Math.max(60, full * 24)) / full;
  if (!unit || /^(can|piece|slice|stick|count|serving|portion)$/.test(unit)) {
    return full > 100 ? 100 / full : 1;
  }
  if (kind === 'can' || kind === 'box') return 1;
  if (kind === 'pack' || kind === 'block') return Math.max(3, Math.min(8, Math.ceil(full))) / full;
  return 14 / full;
};

/**
 * @param {object} item - an inventory item
 */
export const foodKind = (item) => {
  const name = word(item?.name);
  const quantity = Math.max(0, Number(item?.quantity) || 0);
  const unit = singular(word(item?.unit));
  let { kind, color } = lookOf(name);
  // The unit can say more than the name: a can of peas is a can.
  if (unit === 'can' && kind !== 'can') kind = 'can';
  if (/^(gallon|pint|quart|bottle|fl oz)$/.test(unit) && !/berr|tomato/.test(name)) kind = 'liquid';

  const bought = lastBought(item);
  const full = Math.max(bought, quantity, 1);
  const step = stepOf(unit, full);
  return { kind, color, full: round(full), step, per: perUnit(kind, unit, full), name };
};

export default foodKind;
