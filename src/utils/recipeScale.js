// src/utils/recipeScale.js
// Scaling a recipe up or down, the way a cook would rather than a calculator.
//
// A doubled recipe should taste like the original, and every amount on screen
// should be one a cook can measure. So, following the chef's guide
// (docs: "Scaling Recipes Up and Down"):
//
//  - Amounts are kept as teaspoons or grams inside and only turned into words
//    at the end, on the US volume ladder: "0.38 cup" is "6 tbsp", "4 tsp" is
//    "1 tbsp + 1 tsp", "⅓ cup × 2" is "⅔ cup", never "0.67 cup". Only the
//    fractions measuring spoons and cups come in are used.
//  - Salt, spices and heat do not scale in a straight line in a big pot: above
//    2× they are scaled back (salt to ~88%, spices ~80%, chilli ~75% of
//    linear) and the cook is told to taste at the end. Doughs and brines are
//    ratio-driven, so salt in baking stays linear.
//  - Count items round like a cook rounds them: onions to the half, garlic
//    cloves and chicken thighs up to whole, bay leaves barely move, eggs in a
//    cake become "2 eggs + 1 yolk" or "2 eggs + 1 tbsp beaten egg", never
//    "1.33 eggs". Egg wash and frying oil do not scale at all.
//  - Some recipes should not be scaled far: baking outside ½×–2×, custards and
//    candy, and jam (never). Those get a warning, and anything scaled a long
//    way gets a note about pan size and cooking time.
//
// Scaling is a view. Nothing here writes to a recipe: it takes the saved
// recipe and returns what to show.
//
// Pure, no React, so it can be tested on its own (__tests__/recipeScale.test.js).

import {
  canonicalUnit,
  displayUnit,
  formatAmount,
  measureKey,
  singularize,
} from './ingredientMeasure';

// ---------------------------------------------------------------------------
// Reading an amount
// ---------------------------------------------------------------------------

const UNICODE_FRACTIONS = {
  '¼': 1 / 4,
  '½': 1 / 2,
  '¾': 3 / 4,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '⅕': 1 / 5,
  '⅖': 2 / 5,
  '⅗': 3 / 5,
  '⅘': 4 / 5,
  '⅙': 1 / 6,
  '⅚': 5 / 6,
  '⅛': 1 / 8,
  '⅜': 3 / 8,
  '⅝': 5 / 8,
  '⅞': 7 / 8,
};
const FRACTION_CHARS = Object.keys(UNICODE_FRACTIONS).join('');

// One number: "2", "1.5", "½", "1½", "1 ½", "1 1/2", "3/4", "3⁄4".
const NUMBER = `(?:\\d+(?:\\.\\d+)?(?:\\s*[${FRACTION_CHARS}])?|[${FRACTION_CHARS}]|\\d+\\s*[⁄/]\\s*\\d+)(?:\\s+\\d+\\s*[⁄/]\\s*\\d+)?`;
const AMOUNT = new RegExp(`^(${NUMBER})(?:\\s*(?:-|–|—|to)\\s*(${NUMBER}))?(?=\\s|$|[a-zA-Z(])`);

/** "1 ½" → 1.5, "3/4" → 0.75, "1 1/2" → 1.5, or null. */
export const parseNumber = (raw) => {
  const text = String(raw ?? '')
    .replace(/⁄/g, '/')
    .replace(new RegExp(`(\\d)\\s*([${FRACTION_CHARS}])`, 'g'), '$1 $2')
    .trim();
  if (!text) return null;
  let total = 0;
  const parts = text.split(/\s+/);
  for (const part of parts) {
    const slash = /^(\d+)\/(\d+)$/.exec(part);
    if (slash) {
      if (Number(slash[2]) === 0) return null;
      total += Number(slash[1]) / Number(slash[2]);
    } else if (UNICODE_FRACTIONS[part] !== undefined) {
      total += UNICODE_FRACTIONS[part];
    } else if (/^\d+(?:\.\d+)?$/.test(part)) {
      total += Number(part);
    } else {
      return null;
    }
  }
  return total > 0 ? total : null;
};

/** Unit words a line can start with, after its number. Longest first. */
const UNIT_WORDS = [
  'fluid ounces',
  'fluid ounce',
  'fl. oz.',
  'fl. oz',
  'fl oz',
  'tablespoons',
  'tablespoon',
  'teaspoons',
  'teaspoon',
  'kilograms',
  'kilogram',
  'millilitres',
  'millilitre',
  'milliliters',
  'milliliter',
  'packages',
  'package',
  'bunches',
  'gallons',
  'pinches',
  'ounces',
  'pounds',
  'quarts',
  'litres',
  'liters',
  'cloves',
  'sticks',
  'slices',
  'sprigs',
  'dashes',
  'fillets',
  'pieces',
  'heads',
  'grams',
  'pints',
  'cups',
  'cans',
  'jars',
  'bags',
  'tbsp.',
  'tbsps',
  'tbsp',
  'tsp.',
  'tsps',
  'tbs',
  'tsp',
  'ounce',
  'pound',
  'quart',
  'litre',
  'liter',
  'clove',
  'stick',
  'slice',
  'sprig',
  'pinch',
  'dash',
  'fillet',
  'piece',
  'head',
  'gram',
  'pint',
  'cup',
  'can',
  'jar',
  'bag',
  'bunch',
  'lbs.',
  'lbs',
  'lb.',
  'lb',
  'oz.',
  'oz',
  'kg',
  'ml',
  'qt',
  'pt',
  'g',
  'l',
  'c',
];

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const UNIT_RE = new RegExp(`^(${UNIT_WORDS.map(escape).join('|')})(?=[\\s,)]|$)`, 'i');

/**
 * One ingredient, read into an amount that can be scaled.
 *
 * Imported recipes keep the line as written in `text` ("1 ½ cups flour"), and
 * store `quantity: 1` for lines with no amount ("Salt"), so `text` is read
 * first when there is one. Hand-entered ingredients have only the fields.
 *
 * @returns {{
 *   quantity: number|null, quantityMax: number|null, unit: string,
 *   name: string, size: string, rest: string, text: string, scalable: boolean
 * }}
 *   `unit` is canonical ("tbsp", "cup", "clove", ""). `size` is a package size
 *   written between the number and the unit ("(14.5 oz)"). `rest` is the line
 *   after the amount and unit, as written. `scalable` is false for a line with
 *   no amount at all.
 */
export const parseIngredient = (ingredient) => {
  if (ingredient == null) return null;
  const fromString = typeof ingredient === 'string';
  const text = String(fromString ? ingredient : (ingredient.text ?? '')).trim();
  const name = fromString
    ? ''
    : String(ingredient.name ?? ingredient.normalized ?? '').trim() || text;

  if (text) {
    const line = text.replace(/^\s*[*•-]\s+/, '');
    const amount = AMOUNT.exec(line);
    if (!amount) {
      return {
        quantity: null,
        quantityMax: null,
        unit: '',
        name: name || line,
        size: '',
        rest: line,
        text,
        scalable: false,
      };
    }
    const quantity = parseNumber(amount[1]);
    const quantityMax = amount[2] ? parseNumber(amount[2]) : null;
    let rest = line.slice(amount[0].length).trimStart();
    let size = '';
    // "1 (14.5 oz) can tomatoes": the size belongs to the can, not the count.
    const sized = /^(\([^)]*\))\s*/.exec(rest);
    if (sized && UNIT_RE.test(rest.slice(sized[0].length))) {
      size = sized[1];
      rest = rest.slice(sized[0].length);
    }
    let unit = '';
    const unitMatch = UNIT_RE.exec(rest);
    // A lone "c" or "l" is a unit only when something follows it ("2 c flour").
    if (unitMatch && !(unitMatch[1].length === 1 && !/^\S\s+\S/.test(rest))) {
      unit = canonicalUnit(unitMatch[1].replace(/\.$/, ''));
      rest = rest
        .slice(unitMatch[0].length)
        .replace(/^\.?\s*(?:of\s+)?/i, '')
        .trim();
    }
    return {
      quantity,
      quantityMax: quantityMax && quantityMax > quantity ? quantityMax : null,
      unit,
      name: name || rest,
      size,
      rest,
      text,
      scalable: quantity != null,
    };
  }

  const quantity = Number(ingredient.quantity);
  const has = Number.isFinite(quantity) && quantity > 0;
  return {
    quantity: has ? quantity : null,
    quantityMax: null,
    unit: canonicalUnit(ingredient.unit),
    name,
    size: '',
    rest: name,
    text: '',
    scalable: has,
  };
};

// ---------------------------------------------------------------------------
// What kind of ingredient, and what kind of recipe
// ---------------------------------------------------------------------------

const has = (re) => (s) => re.test(s);

const isEggWash = has(/\begg wash\b|\bfor (?:the )?(?:egg )?wash\b|\bfor brushing\b/);
const isEgg = has(/\beggs?\b(?! (?:noodles?|roll|plant|white|whites|yolk|yolks|wash|replacer))/);
const isPanFat = has(
  /\b(?:for (?:deep[- ]?)?frying|for (?:the )?(?:pan|skillet|griddle|greasing|grill)|to grease|for greasing|cooking spray|nonstick spray|frying oil|oil,? for)\b/
);
const isSalt = has(/\b(?:kosher |sea |table |fine |flaky |coarse )?salt\b(?!ed)/);
const isHeat = has(
  /\b(?:cayenne|chil(?:i|e|li) flakes|red pepper flakes|crushed red pepper|chipotle|jalape(?:ñ|n)os?|serranos?|habaneros?|thai chil(?:i|e|li)s?|bird'?s eye|hot sauce|sriracha|sambal|gochugaru|gochujang|harissa|scotch bonnet|fresh chil(?:i|e|li)s?|red chil(?:i|e|li)s?|green chil(?:i|e|li)s?)\b/
);
const isWholeSpice = has(
  /\b(?:bay lea(?:f|ves)|cinnamon sticks?|star anise|whole cloves|cardamom pods?|kaffir lime lea(?:f|ves)|lime lea(?:f|ves)|vanilla beans?|vanilla pods?)\b/
);
const isGarlic = has(/\bgarlic\b(?! powder| salt)/);
const isSpice = has(
  /\b(?:cumin|coriander seeds?|ground coriander|paprika|turmeric|cinnamon|nutmeg|allspice|ground cloves|ground ginger|garam masala|curry powder|chil(?:i|e) powder|five[- ]spice|fennel seeds?|mustard seeds?|caraway|cardamom|sumac|za'?atar|italian seasoning|herbes de provence|seasoning|spices?|black pepper|white pepper|peppercorns?|garlic powder|onion powder|mustard powder|dry mustard)\b/
);
/** Herbs count as a spice when dried, or measured by the spoonful. */
const isHerb = has(/\b(?:oregano|thyme|rosemary|sage|basil|marjoram|tarragon|dill|mint|parsley)\b/);
const isEggPart = has(/\begg (?:yolks?|whites?)\b/);
const isLeavening = has(/\b(?:baking powder|baking soda|bicarbonate|yeast|cream of tartar)\b/);
const isCan = (unit) => unit === 'can' || unit === 'jar' || unit === 'tin';
const isMeatPiece = has(
  /\b(?:chicken (?:thighs?|breasts?|legs?|drumsticks?|wings?|tenders?|cutlets?)|thighs?|drumsticks?|breasts?|(?:pork |lamb |veal )?chops?|cutlets?|fillets?|filets?|steaks?|sausages?|bratwursts?|links?|shanks?|short ribs?|meatballs?|burgers?|patties)\b/
);
const isPacket = has(
  /\b(?:tortillas?|sheets?|lasagna noodles?|wrappers?|pita|buns?|rolls?|slices? of bread|bread slices?|puff pastry|phyllo|pie crusts?|crusts?|shells?|packets?|envelopes?)\b/
);
/** Units counted in whole pieces: never a fraction of a clove or a slice. */
const isWholeOnly = (unit) =>
  ['clove', 'slice', 'sprig', 'piece', 'head', 'bunch', 'package', 'bag', 'fillet'].includes(unit);

/**
 * What kind of line this is, for how it scales and how it rounds.
 *
 * @returns {'eggWash'|'panFat'|'egg'|'salt'|'heat'|'wholeSpice'|'garlic'|'spice'|
 *           'leavening'|'can'|'meatPiece'|'packet'|'count'|'measure'}
 */
export const ingredientKind = (parsed) => {
  const name = String(parsed?.name || parsed?.rest || '').toLowerCase();
  const all = `${name} ${String(parsed?.rest || '').toLowerCase()} ${String(parsed?.text || '').toLowerCase()}`;
  const unit = parsed?.unit || '';
  const countLike = measureKey(unit) !== 'volume' && measureKey(unit) !== 'weight';
  if (isEggWash(all)) return 'eggWash';
  if (isPanFat(all)) return 'panFat';
  if (countLike && isEgg(name) && !unit) return 'egg';
  if (isSalt(name) && !/\b(?:salted|unsalted)\b/.test(name)) return 'salt';
  if (isHeat(name)) return 'heat';
  if (isWholeSpice(name) && countLike) return 'wholeSpice';
  if (isGarlic(name)) return 'garlic';
  if (isLeavening(name)) return 'leavening';
  const spoonful = unit === 'tsp' || unit === 'pinch' || unit === 'dash';
  if (isSpice(name) && (!countLike || spoonful)) return 'spice';
  if (isHerb(name) && (/\bdried\b/.test(name) || spoonful)) return 'spice';
  if (countLike && isEggPart(name)) return 'eggPart';
  if (countLike && isCan(unit)) return 'can';
  if (countLike && isMeatPiece(name)) return 'meatPiece';
  if (countLike && isPacket(name)) return 'packet';
  return countLike ? 'count' : 'measure';
};

const BAKED =
  /\b(?:cakes?|cupcakes?|bread|loaf|loaves|muffins?|cookies?|biscuits?|brownies?|blondies?|scones?|pies?|tarts?|galettes?|pastry|pastries|croissants?|dinner rolls|buns?|bagels?|pizza dough|dough|focaccia|brioche|cornbread|shortbread|crumble|cobbler|baked goods|baking)\b/;
/** Baked, but savory and forgiving: the pan note fits, the chemistry warning does not. */
const SAVORY_BAKE =
  /\b(?:shepherd'?s pie|cottage pie|pot pie|meat ?loaf|crab cakes?|fish cakes?|potato cakes?|rice cakes?|bread crumbs|breadcrumbs|garlic bread|bread salad|stuffing|dressing)\b/;
const CUSTARD =
  /\b(?:custards?|pots? de cr[eè]me|cr[eè]me br[uû]l[eé]e|panna cotta|flan|souffl[eé]s?|caramel|candy|candies|fudge|toffee|brittle|meringues?|marshmallows?|cheesecake|curd)\b/;
const PRESERVE =
  /\b(?:jams?|jelly|jellies|preserves|marmalade|chutney|canning|canned at home|pickles|pickled|relish|fruit butter)\b/;
const COOKIE = /\b(?:cookies?|biscotti|shortbread)\b/;

/**
 * What kind of recipe this is, which decides how far it can be scaled.
 *
 * @returns {{ baking: boolean, yeast: boolean, cookies: boolean,
 *            custard: boolean, preserve: boolean }}
 */
export const recipeKind = (recipe) => {
  const tags = (Array.isArray(recipe?.tags) ? recipe.tags : []).join(' ');
  const title = `${recipe?.name ?? ''} ${tags} ${recipe?.category ?? ''}`.toLowerCase();
  const names = (Array.isArray(recipe?.ingredients) ? recipe.ingredients : [])
    .map((i) => String(typeof i === 'string' ? i : i?.name || i?.normalized || i?.text || ''))
    .join(' | ')
    .toLowerCase();
  const hasFlour = /\bflour\b/.test(names);
  const leavened = /\b(?:baking powder|baking soda|bicarbonate)\b/.test(names);
  const yeast = /\byeast\b/.test(names) && hasFlour;
  const preserve = PRESERVE.test(title) && !/\bpickled (?:onions?|red onions?)\b/.test(title);
  const custard = CUSTARD.test(title);
  const baking =
    !preserve && !SAVORY_BAKE.test(title) && (BAKED.test(title) || yeast || (hasFlour && leavened));
  return { baking, yeast, cookies: COOKIE.test(title), custard, preserve };
};

// ---------------------------------------------------------------------------
// How far each kind moves
// ---------------------------------------------------------------------------

/**
 * Of a linear factor, how much a seasoning actually moves. Full strength up to
 * 2×, easing to `share` of linear by 3× and staying there beyond.
 */
const eased = (factor, share, from = 2) =>
  factor <= from ? factor : factor * (1 - (1 - share) * Math.min(1, factor - from));

/** Share of linear each kind keeps when scaled up a long way. */
export const SUBLINEAR = { salt: 0.88, spice: 0.8, heat: 0.75, garlic: 0.88 };

/**
 * The factor one ingredient is actually scaled by.
 *
 * @param {string}  kind    - from ingredientKind
 * @param {number}  factor  - the recipe's factor
 * @param {object}  context - from recipeKind
 */
export const effectiveFactor = (kind, factor, context = {}) => {
  if (kind === 'eggWash' || kind === 'panFat') return 1;
  if (factor <= 1) return factor; // scaling down: linear, then taste
  if (kind === 'salt') return context.baking ? factor : eased(factor, SUBLINEAR.salt);
  if (kind === 'spice') return context.baking ? factor : eased(factor, SUBLINEAR.spice);
  if (kind === 'heat') return eased(factor, SUBLINEAR.heat);
  if (kind === 'garlic') return eased(factor, SUBLINEAR.garlic, 3);
  return factor;
};

// ---------------------------------------------------------------------------
// Showing an amount
// ---------------------------------------------------------------------------

const GLYPH = [
  [1 / 8, '⅛'],
  [1 / 4, '¼'],
  [1 / 3, '⅓'],
  [1 / 2, '½'],
  [2 / 3, '⅔'],
  [3 / 4, '¾'],
];

/** 1.5 → "1½", 0.25 → "¼", 3 → "3". Only for values already on a measure. */
export const glyphs = (value) => {
  const whole = Math.floor(value + 1e-9);
  const rest = value - whole;
  if (rest < 1e-6) return String(whole);
  const [, glyph] = GLYPH.find(([f]) => Math.abs(f - rest) < 0.01) ?? [null, null];
  if (glyph) return whole ? `${whole}${glyph}` : glyph;
  return String(Math.round(value * 100) / 100);
};

const TSP_STEPS = [1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 1.25, 1.5, 2, 2.5];
const CUP_FRACTIONS = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4];

/** Every value a measure can show from `min` to `max`, for one unit. */
const ladder = (unit, max) => {
  if (unit === 'tsp') return TSP_STEPS;
  if (unit === 'tbsp') {
    const out = [];
    for (let v = 0.5; v <= Math.max(16, max); v += 0.5) out.push(v);
    return out;
  }
  if (unit === 'quart') {
    const out = [];
    for (let v = 1; v <= Math.max(2, max + 1); v += 0.5) out.push(v);
    return out;
  }
  const out = [];
  for (let whole = 0; whole <= Math.ceil(max) + 1; whole += 1) {
    CUP_FRACTIONS.forEach((f) => {
      if (whole + f > 0) out.push(whole + f);
    });
  }
  return out;
};

const PER_TSP = { tsp: 1, tbsp: 3, cup: 48, quart: 192 };
/** The smallest amount each unit is used for, in teaspoons. */
const MIN_TSP = { tsp: 1 / 8, tbsp: 3, cup: 12, quart: 192 };

const nearest = (value, steps) =>
  steps.reduce((best, step) => (Math.abs(step - value) < Math.abs(best - value) ? step : best));

const unitText = (unit, value) =>
  unit === 'cup' || unit === 'quart' ? displayUnit(unit, value) : unit;

/**
 * A volume in teaspoons, as measuring spoons and cups say it.
 *
 * The largest unit that lands within tolerance wins (5% for baking, 10%
 * otherwise). When none does, two measures are added: "¼ cup + 2 tbsp",
 * "1 tbsp + 1 tsp", "¼ tsp + ⅛ tsp".
 *
 * @param {number}  tsp
 * @param {object}  [options]
 * @param {boolean} [options.baking]  - tighter tolerance
 * @param {boolean} [options.liquid]  - quarts are allowed from 4 cups
 * @returns {{ text: string, error: number }}
 */
export const formatVolume = (tsp, { baking = false, liquid = false } = {}) => {
  if (!(tsp > 0)) return { text: '', error: 0 };
  if (tsp < 3 / 32) return { text: 'pinch', error: 0 };
  const tolerance = baking ? 0.05 : 0.1;
  // Cups up to 8, then quarts, and only for liquids.
  const units = liquid && tsp > 8 * 48 ? ['quart', 'cup', 'tbsp', 'tsp'] : ['cup', 'tbsp', 'tsp'];

  let closest = null;
  for (const unit of units) {
    if (tsp < MIN_TSP[unit] * (1 - tolerance)) continue;
    // Past half a cup, "½ cup + 1½ tbsp" reads better than "9½ tbsp".
    if (unit === 'tbsp' && tsp > 24 * 1.05) continue;
    if (unit === 'tsp' && tsp >= 3 * (1 - tolerance)) continue; // a tablespoon or more
    const value = tsp / PER_TSP[unit];
    const shown = nearest(value, ladder(unit, value));
    const error = Math.abs(shown - value) / value;
    const text = `${glyphs(shown)} ${unitText(unit, shown)}`;
    if (error <= tolerance) return { text, error };
    if (!closest || error < closest.error) closest = { text, error };
  }

  // Two measures.
  // ¼ cup and up: cups and spoons; a tablespoon and up: spoons; else teaspoons.
  const pairs = tsp >= 12 ? [['cup', 'tbsp']] : tsp >= 3 ? [['tbsp', 'tsp']] : [['tsp', 'tsp']];
  let best = null;
  pairs.forEach(([big, small]) => {
    if (tsp < MIN_TSP[big]) return;
    ladder(big, tsp / PER_TSP[big])
      .filter((v) => v * PER_TSP[big] < tsp && (big !== 'tbsp' || v >= 1))
      .forEach((v) => {
        const left = tsp - v * PER_TSP[big];
        const steps = small === 'tsp' ? TSP_STEPS : ladder(small, left / PER_TSP[small]);
        const w = nearest(left / PER_TSP[small], steps);
        // "1 tbsp + 3 tsp" is "2 tbsp", and "½ tsp + ½ tsp" is "1 tsp".
        if (small === 'tsp' && big === 'tbsp' && w >= 3) return;
        if (big === small && (w >= v || w > 0.5)) return;
        // The spoons add to the cup, they do not make up most of it.
        if (big === 'cup' && w >= 4) return;
        const total = v * PER_TSP[big] + w * PER_TSP[small];
        // "¾ tsp + ¼ tsp" is just "1 tsp", which the single measures tried.
        if (big === 'tsp' && TSP_STEPS.some((step) => Math.abs(step - total) < 1e-9)) return;
        const error = Math.abs(total - tsp) / tsp;
        // Closest wins. On a tie, a whole tablespoon ("1 tbsp + 2 tsp", not
        // "1½ tbsp + ½ tsp"), else the bigger first measure ("½ cup + 1½ tbsp").
        const whole = big === 'tbsp' && Number.isInteger(v);
        const tie = best && Math.abs(error - best.error) <= 1e-9;
        const better =
          !best ||
          error < best.error - 1e-9 ||
          (tie && whole && !best.whole) ||
          (tie && whole === best.whole && v > best.v);
        if (better) {
          best = {
            text: `${glyphs(v)} ${unitText(big, v)} + ${glyphs(w)} ${unitText(small, w)}`,
            error,
            v,
            whole,
          };
        }
      });
  });
  // Below a teaspoon the spoons run out of steps: take whichever is closest.
  const options = [best, closest].filter(Boolean).sort((x, y) => x.error - y.error);
  if (options.length) return { text: options[0].text, error: options[0].error };
  const step = nearest(tsp, TSP_STEPS);
  return { text: `${glyphs(step)} tsp`, error: Math.abs(step - tsp) / tsp };
};

/**
 * A weight in grams, rounded the way a kitchen scale reads.
 *
 * Metric stays metric and imperial stays imperial: the guide's rounding is
 * 0.5 g under 10 g, 1 g (baking) or 5 g (cooking) to 100 g, 5 g beyond, 25 g
 * past a kilo; ¼ oz under 4 oz, ½ oz under a pound, then pounds and ounces.
 */
export const formatWeight = (grams, { imperial = false, baking = false } = {}) => {
  if (!(grams > 0)) return '';
  if (imperial) {
    const oz = grams / 28.349523125;
    if (oz < 4) return `${glyphs(Math.max(0.25, Math.round(oz * 4) / 4))} oz`;
    if (oz < 16) {
      const half = Math.round(oz * 2) / 2;
      return half >= 16 ? '1 lb' : `${glyphs(half)} oz`;
    }
    const pounds = oz / 16;
    const quarter = Math.round(pounds * 4) / 4;
    if (Math.abs(quarter - pounds) * 16 <= 0.5) return `${glyphs(quarter)} lb`;
    const whole = Math.floor(pounds);
    const rest = Math.round((oz - whole * 16) * 2) / 2;
    return rest >= 16 ? `${whole + 1} lb` : `${whole} lb ${glyphs(rest)} oz`;
  }
  let shown;
  if (grams < 10) shown = Math.max(0.5, Math.round(grams * 2) / 2);
  else if (grams < 100) shown = baking ? Math.round(grams) : Math.round(grams / 5) * 5;
  else if (grams < 1000) shown = Math.round(grams / 5) * 5;
  else if (grams < 2000) shown = Math.round(grams / 25) * 25;
  else return `${Math.round(grams / 50) / 20} kg`;
  return `${shown} g`;
};

/** Grams in one cup, for showing baking staples by weight. */
const GRAMS_PER_CUP = [
  [/\bbread flour\b/, 130],
  [/\bwhole wheat flour\b/, 125],
  [/\bcake flour\b/, 115],
  [/\bflour\b/, 125],
  [/\bpowdered sugar\b|\bconfectioners'? sugar\b|\bicing sugar\b/, 120],
  [/\bbrown sugar\b/, 215],
  [/\bsugar\b/, 200],
  [/\bbutter\b/, 227],
  [/\bcocoa\b/, 90],
  [/\brolled oats\b|\boats\b/, 90],
];

/** Grams for a volume of a baking staple, or null when it is not one. */
export const gramsFor = (name, tsp) => {
  const n = String(name ?? '').toLowerCase();
  const found = GRAMS_PER_CUP.find(([re]) => re.test(n));
  return found ? (tsp / 48) * found[1] : null;
};

/** A factor a cook can multiply in their head: ½, 1, 2, 3. */
const isSimpleFactor = (factor) => [0.5, 1, 2, 3].some((f) => Math.abs(f - factor) < 1e-6);

const LARGE_EGG_TBSP = 3.25;
const LARGE_EGG_GRAMS = 50;

/**
 * Eggs, never "1.33 eggs". In a cake or custard a fraction becomes an extra
 * yolk or a measured spoon of beaten egg; anywhere else (meatballs, fried rice)
 * it rounds to the nearest egg.
 */
export const formatEggs = (count, { baking = false } = {}) => {
  const egg = (n) => `${n} egg${n === 1 ? '' : 's'}`;
  if (!baking) return { amount: egg(Math.max(1, Math.round(count))), exact: false };
  const whole = Math.floor(count + 1e-9);
  const frac = count - whole;
  if (frac < 0.2) return { amount: egg(Math.max(1, whole)), exact: frac < 1e-6 };
  if (frac > 0.8) return { amount: egg(whole + 1), exact: false };
  if (frac >= 0.4 && frac <= 0.6 && whole >= 1) {
    return { amount: `${egg(whole)} + 1 yolk`, exact: false };
  }
  const tbsp = Math.round(frac * LARGE_EGG_TBSP * 2) / 2;
  const grams = Math.round(count * LARGE_EGG_GRAMS);
  if (whole === 0) {
    return { amount: `${glyphs(tbsp)} tbsp beaten egg`, note: `about ${grams} g`, exact: false };
  }
  return {
    amount: `${egg(whole)} + ${glyphs(tbsp)} tbsp beaten egg`,
    note: `${grams} g in all`,
    exact: false,
  };
};

/** A count rounded the way a cook counts it. */
export const roundCount = (kind, value, base) => {
  switch (kind) {
    case 'garlic':
    case 'meatPiece':
    case 'packet':
      return Math.max(1, Math.ceil(value - 0.05));
    case 'wholeSpice': {
      // 1 bay leaf stays 1 at 1.5×, becomes 2 at 2–3×; scaling down keeps one.
      const grown = value >= base ? base + (value - base) * 0.5 : value;
      return Math.max(1, Math.round(grown));
    }
    case 'can': {
      const whole = Math.floor(value + 1e-9);
      const frac = value - whole;
      const shown = whole + (frac >= 0.75 ? 1 : frac >= 0.25 ? 0.5 : 0);
      return shown > 0 ? shown : 0.5;
    }
    case 'eggPart':
    case 'spice':
    case 'salt':
    case 'heat':
      return Math.max(1, Math.round(value));
    default: {
      const half = Math.round(value * 2) / 2;
      if (half > 0) return half;
      return Math.max(0.25, Math.round(value * 4) / 4);
    }
  }
};

const WEIGHT_GRAMS = { g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 };
const VOLUME_TSP = {
  tsp: 1,
  tbsp: 3,
  'fl oz': 6,
  cup: 48,
  pint: 96,
  quart: 192,
  gallon: 768,
  ml: 0.2028841362,
  l: 202.8841362,
};
const LIQUID =
  /\b(?:water|stock|broth|milk|cream|juice|wine|beer|vinegar|oil|buttermilk|sauce|coconut milk|cider)\b/;

/**
 * One amount, as it should read after scaling.
 *
 * @param {object} parsed   - from parseIngredient
 * @param {number} factor   - this ingredient's own factor (effectiveFactor)
 * @param {string} kind     - from ingredientKind
 * @param {object} context  - from recipeKind, plus `recipeFactor` (the recipe's factor)
 * @returns {{ amount: string, grams?: string, note?: string }}
 */
export const formatScaledAmount = (parsed, factor, kind, context = {}) => {
  const { quantity, quantityMax, unit, name } = parsed;
  const lower = String(name || '').toLowerCase();
  const measure = measureKey(unit);
  const baking = Boolean(context.baking);

  const one = (q) => {
    if (measure === 'volume') {
      let tsp = q * VOLUME_TSP[unit];
      // Seasoning already scaled back rounds down to a measure a cook keeps,
      // never below the original: "1 tbsp + 2 tsp", not "1½ tbsp + ¾ tsp".
      if (SUBLINEAR[kind] && factor > 1 && tsp >= 1) {
        const step = tsp < 3 ? 0.25 : tsp < 12 ? 0.5 : 1.5;
        tsp = Math.max(quantity * VOLUME_TSP[unit], Math.floor(tsp / step + 1e-9) * step);
      }
      const metric = unit === 'ml' || unit === 'l';
      if (metric) {
        const ml = q * (unit === 'l' ? 1000 : 1);
        if (ml >= 1000) return `${(Math.round(ml / 50) * 50) / 1000} l`;
        return `${ml < 20 ? Math.max(1, Math.round(ml)) : Math.round(ml / 5) * 5} ml`;
      }
      const liquid = LIQUID.test(lower) || unit === 'quart' || unit === 'gallon' || unit === 'pint';
      return formatVolume(tsp, { baking, liquid }).text;
    }
    if (measure === 'weight') {
      return formatWeight(q * WEIGHT_GRAMS[unit], {
        imperial: unit === 'oz' || unit === 'lb',
        baking,
      });
    }
    const counted = roundCount(
      kind === 'count' && isWholeOnly(unit) ? 'packet' : kind,
      q,
      quantity
    );
    const label = unit ? displayUnit(unit, counted) : '';
    return label ? `${glyphs(counted)} ${label}` : glyphs(counted);
  };

  if (kind === 'egg') {
    const eggs = formatEggs(quantity * factor, { baking });
    return { amount: eggs.amount, ...(eggs.note ? { note: eggs.note } : {}), eggs: true };
  }

  let amount = one(quantity * factor);
  if (quantityMax) {
    const top = one(quantityMax * factor);
    if (top !== amount) {
      // "2–3 cloves": the unit once, at the end, when both ends share it.
      const [a, ...au] = amount.split(' ');
      const [b, ...bu] = top.split(' ');
      amount =
        au.join(' ') === bu.join(' ') || au.join(' ') === bu.join(' ').replace(/s$/, '')
          ? `${a}–${b}${bu.length ? ` ${bu.join(' ')}` : ''}`
          : `${amount} to ${top}`;
    }
  }

  const out = { amount };
  if (measure === 'volume' && baking && !isSimpleFactor(context.recipeFactor ?? factor)) {
    const grams = gramsFor(lower, quantity * factor * VOLUME_TSP[unit]);
    if (grams) out.grams = formatWeight(grams, { baking: true });
  }
  return out;
};

// ---------------------------------------------------------------------------
// A whole recipe
// ---------------------------------------------------------------------------

/** The servings a recipe says it is written for, from its number or its words, or null. */
export const knownServings = (recipe) => {
  const n = Number(recipe?.servings);
  if (Number.isFinite(n) && n > 0) return n;
  const m = /(\d+(?:\.\d+)?)/.exec(String(recipe?.servingsText ?? ''));
  return m && Number(m[1]) > 0 ? Number(m[1]) : null;
};

/**
 * The servings a recipe is written for, for the servings control: 1 when it
 * does not say, so the stepper has somewhere to start.
 */
export const baseServings = (recipe) => knownServings(recipe) ?? 1;

/**
 * How many times the recipe a meal for `servings` is. 1 when the recipe does
 * not say what it serves: a recipe of unknown size is cooked as written, not
 * multiplied by the head count (the fallback planner's rule too).
 */
export const servingsFactor = (recipe, servings) => {
  const base = knownServings(recipe);
  const n = Number(servings);
  return base && n > 0 ? n / base : 1;
};

/** The quick multipliers beside the servings control. */
export const QUICK_FACTORS = [
  { factor: 0.5, label: '½×' },
  { factor: 1, label: '1×' },
  { factor: 2, label: '2×' },
  { factor: 3, label: '3×' },
];

const sameFactor = (a, b) => Math.abs(a - b) < 1e-6;

/** The number an amount starts with: "1½" → 1.5, "2–3" → 2. */
const leadingNumber = (amount) => parseNumber(String(amount).split(/[–\s]/)[0]) ?? 0;

/**
 * "1 bay leaf" doubled is "2 bay leaves", and "2 onions" halved is "1 onion":
 * the noun before any comma or bracket follows the count.
 */
const agreeNoun = (rest, before, amount) => {
  const after = leadingNumber(amount);
  const wasMany = before > 1;
  const isMany = after > 1;
  if (wasMany === isMany) return rest;
  const match = /^([^,(]*?)([a-z]+)(?=$|[\s,(])/i.exec(rest);
  if (!match || match[1].includes(' and ') || match[1].includes(' or ')) return rest;
  const word = match[2];
  if (!/^[a-z]+$/.test(word)) return rest;
  // Only the last word of the noun phrase, before prep notes: "medium onion, diced".
  const head = /^([^,(]*?)\s*(?=,|\(|$)/.exec(rest)?.[1] ?? '';
  const last = /([a-z]+)$/i.exec(head);
  if (!last || !/^[a-z]+$/.test(last[1])) return rest;
  const noun = last[1];
  const changed = isMany ? displayUnit(noun, 2) : singularize(noun);
  if (!changed || changed === noun) return rest;
  return `${head.slice(0, -noun.length)}${changed}${rest.slice(head.length)}`;
};

/**
 * One ingredient line, scaled.
 *
 * @returns {{ amount: string, name: string, line: string, scaled: boolean,
 *            adjusted: boolean, fixed: boolean, kind: string, grams?: string, note?: string }}
 *   `amount` and `name` are the line split for display ("6 tbsp", "butter,
 *   softened"); `line` is the two together. `adjusted` means it was scaled by
 *   less than the recipe (salt, spice, heat, garlic, bay leaves). `fixed` means
 *   it was deliberately not scaled (egg wash, frying oil).
 */
export const scaleIngredient = (ingredient, factor, context = {}) => {
  const parsed = parseIngredient(ingredient);
  if (!parsed) return null;
  const kind = ingredientKind(parsed);
  const restText = parsed.text ? parsed.rest : parsed.name;
  const base = { scaled: false, adjusted: false, fixed: false, kind };

  // No amount to scale ("Salt to taste"), or nothing to change: as written.
  if (!parsed.scalable || sameFactor(factor, 1)) {
    if (parsed.text) {
      const amount = parsed.scalable
        ? parsed.text
            .replace(/^\s*[*•-]\s+/, '')
            .slice(0, -parsed.rest.length || undefined)
            .trim()
        : '';
      return { ...base, amount, name: restText, line: parsed.text };
    }
    const amount = parsed.scalable ? formatAmount(parsed.quantity, parsed.unit) : '';
    return { ...base, amount, name: restText, line: [amount, restText].filter(Boolean).join(' ') };
  }

  const own = effectiveFactor(kind, factor, context);
  const shown = formatScaledAmount(parsed, own, kind, { ...context, recipeFactor: factor });
  let amount = shown.amount;
  let rest = restText;
  if (parsed.size && amount) {
    // "2 (14.5 oz) cans tomatoes": the size goes between the count and the unit.
    const [count, ...unitWords] = amount.split(' ');
    amount = count;
    rest = `${parsed.size} ${unitWords.join(' ')} ${restText}`.replace(/\s+/g, ' ').trim();
  }
  if (shown.eggs) {
    // "3 large eggs, beaten" at 1.5× → "4 large eggs + 1 yolk", "beaten".
    const size = /^(large|medium|small|extra[- ]large|jumbo)\s+/i.exec(restText);
    rest = restText
      .replace(/^(?:large|medium|small|extra[- ]large|jumbo)\s+/i, '')
      .replace(/^eggs?\b[,\s]*/i, '')
      .trim();
    if (size) amount = amount.replace(/\beggs?\b/, (word) => `${size[1].toLowerCase()} ${word}`);
  }
  if (!parsed.unit && !shown.eggs && !parsed.size) rest = agreeNoun(rest, parsed.quantity, amount);
  const adjusted =
    (!sameFactor(own, factor) && !(kind === 'eggWash' || kind === 'panFat')) ||
    (kind === 'wholeSpice' && factor >= 1.5);
  return {
    amount,
    name: rest,
    line: [amount, rest].filter(Boolean).join(' '),
    scaled: true,
    adjusted,
    fixed: kind === 'eggWash' || kind === 'panFat',
    kind,
    ...(shown.grams ? { grams: shown.grams } : {}),
    ...(shown.note ? { note: shown.note } : {}),
  };
};

/**
 * What a cook should know before cooking at this size.
 *
 * @returns {Array<{ level: 'info'|'warn'|'stop', text: string }>}
 */
export const scalingNotes = (recipe, factor, lines = []) => {
  if (sameFactor(factor, 1)) return [];
  const kind = recipeKind(recipe);
  const notes = [];
  const up = factor > 1;

  if (kind.preserve) {
    notes.push({
      level: 'stop',
      text: 'Jams, pickles and preserves are tested at the size they are written. Make separate batches instead: a doubled jam often will not set.',
    });
  } else if (kind.custard) {
    notes.push({
      level: factor > 2 || factor < 0.5 ? 'stop' : 'warn',
      text: 'Custards, candy and caramel cook differently in a bigger or smaller batch. Go by temperature and how it looks, not the clock, or make separate batches.',
    });
  } else if (kind.baking) {
    if (kind.yeast) {
      if (factor > 3 || factor < 0.5) {
        notes.push({
          level: 'warn',
          text: 'Bread scales well only from ½× to 3×. Beyond that, make separate batches. Most stand mixers handle about 1 kg of flour at once.',
        });
      }
    } else if (kind.cookies) {
      if (factor > 3 || factor < 0.5) {
        notes.push({
          level: 'warn',
          text: 'Cookie dough scales from ½× to 3×. Beyond that, mix it in separate batches so the mixer can cope.',
        });
      }
    } else if (factor > 2 || factor < 0.5) {
      notes.push({
        level: factor > 3 || factor < 0.5 ? 'stop' : 'warn',
        text: 'Baking is chemistry, and cakes and quick breads often fail outside ½× to 2×. Make separate batches instead of one big one.',
      });
    }
    notes.push({
      level: 'info',
      text: up
        ? 'Use more pans, not a deeper one, so the batter stays the same depth: two 9-inch rounds hold about what one 9×13 does. In a deeper pan, lower the oven 25°F, bake longer and test with a toothpick.'
        : 'Use a smaller pan so the batter stays the same depth: one 8×8 is about half a 9×13. Start checking 5–10 minutes early.',
    });
  } else {
    if (factor > 8) {
      notes.push({
        level: 'stop',
        text: 'This is a lot more than the recipe was written for. Cook it in several batches, or find a recipe written for a crowd.',
      });
    } else if (factor > 4) {
      notes.push({
        level: 'warn',
        text: 'At more than 4× most home pots and burners struggle. Split it across two pots.',
      });
    }
    if (factor >= 2) {
      notes.push({
        level: 'info',
        text: 'Use a wider pan or cook in batches rather than crowding one. Pieces like chicken breasts take the same time each, but a bigger roast or a deeper pot takes longer, so go by a thermometer. In the same pot, liquid reduces less: use a little less and simmer longer.',
      });
    } else if (factor <= 0.5) {
      notes.push({
        level: 'info',
        text: 'Use a smaller pan, or liquids boil off too fast and can scorch. Start checking for doneness early.',
      });
    }
  }

  if (lines.some((line) => line?.adjusted)) {
    notes.push({
      level: 'info',
      text: 'Salt, spices and heat are scaled back a little at this size, because they build up in a big pot. Taste near the end and add more if it needs it.',
    });
  } else if (!up && lines.some((line) => ['salt', 'spice', 'heat'].includes(line?.kind))) {
    notes.push({ level: 'info', text: 'Season to taste: small batches can need a touch more.' });
  }
  if (lines.some((line) => line?.fixed)) {
    notes.push({
      level: 'info',
      text: 'Frying oil, greasing and egg wash stay as written: they depend on the pan, not the amount of food.',
    });
  }
  return notes;
};

/**
 * A recipe at a different size.
 *
 * @param {object} recipe
 * @param {object} [options]
 * @param {number} [options.servings] - the servings wanted
 * @param {number} [options.factor]   - or a multiplier (½×, 2×), which wins
 * @returns {{ factor: number, servings: number, baseServings: number,
 *            lines: Array, notes: Array, kind: object }}
 */
export const scaleRecipe = (recipe, { servings, factor } = {}) => {
  const base = baseServings(recipe);
  const f =
    Number(factor) > 0 ? Number(factor) : Number(servings) > 0 ? Number(servings) / base : 1;
  const kind = recipeKind(recipe);
  const lines = (Array.isArray(recipe?.ingredients) ? recipe.ingredients : []).map((ingredient) =>
    scaleIngredient(ingredient, f, kind)
  );
  return {
    factor: f,
    servings: Math.round(base * f * 100) / 100,
    baseServings: base,
    lines,
    notes: scalingNotes(recipe, f, lines),
    kind,
  };
};

/** "2×", "½×", "1.5×" for a factor. */
export const factorLabel = (factor) => `${glyphs(Math.round(factor * 100) / 100)}×`;

/**
 * A meal plan entry's ingredients for buying, at a factor.
 *
 * Shopping is linear: the cook seasons to taste at the stove, but needs to
 * have bought enough. Quantities stay plain numbers (rounded to three places)
 * so the shopping list can add them up before it rounds anything.
 */
export const scaleForShopping = (ingredients = [], factor = 1) =>
  (Array.isArray(ingredients) ? ingredients : []).map((ingredient) => {
    const quantity = Number(ingredient?.quantity) || 0;
    if (!quantity || sameFactor(factor, 1)) return { ...ingredient };
    return { ...ingredient, quantity: Math.round(quantity * factor * 1000) / 1000 };
  });
