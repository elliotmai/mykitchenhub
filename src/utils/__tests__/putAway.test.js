import {
  boughtAmount,
  defaultLocationFor,
  locationTypeFor,
  matchingStock,
  putAwayDefaults,
  restockTarget,
} from '../putAway';

const LOCATIONS = [
  { id: 'spice', type: 'pantry', label: 'Spice Cabinet', order: 8, isDefault: false },
  { id: 'freezer', type: 'freezer', label: 'Inside Freezer', order: 2, isDefault: true },
  { id: 'cabinets', type: 'pantry', label: 'Kitchen Cabinets', order: 3, isDefault: true },
  { id: 'fridge2', type: 'fridge', label: 'Silver Fridge', order: 6, isDefault: false },
  { id: 'fridge', type: 'fridge', label: 'Inside Fridge', order: 1, isDefault: true },
];

describe('locationTypeFor', () => {
  it.each([
    ['Milk', 'fridge'],
    ['Chicken breast', 'fridge'],
    ['Carrots', 'fridge'],
    ['Celery', 'fridge'],
    ['Russet potatoes', 'pantry'],
    ['Onions', 'pantry'],
    ['Frozen peas', 'freezer'],
    ['Ice cream', 'freezer'],
    ['Bow tie pasta', 'pantry'],
    ['Batteries', 'pantry'],
  ])('%s goes in the %s', (name, type) => {
    expect(locationTypeFor(name)).toBe(type);
  });
});

describe('defaultLocationFor', () => {
  it('picks the default location of that kind, else the first in order', () => {
    expect(defaultLocationFor(LOCATIONS, 'fridge').id).toBe('fridge');
    expect(defaultLocationFor(LOCATIONS, 'pantry').id).toBe('cabinets');
    expect(defaultLocationFor([LOCATIONS[3]], 'fridge').id).toBe('fridge2');
    expect(defaultLocationFor(LOCATIONS, 'garage')).toBeNull();
  });
});

describe('boughtAmount', () => {
  it('is what the list asked for, less what was already there', () => {
    expect(boughtAmount({ quantity: 3, onHand: 1 })).toBe(2);
    expect(boughtAmount({ quantity: 1.5, onHand: 0 })).toBe(1.5);
  });

  it('is one when the line had no number', () => {
    expect(boughtAmount({ quantity: null })).toBe(1);
    expect(boughtAmount({})).toBe(1);
  });
});

describe('putAwayDefaults', () => {
  it('sends a new thing to the default storage it keeps best in', () => {
    expect(
      putAwayDefaults({ name: 'Celery', quantity: 1, unit: 'cup' }, { locations: LOCATIONS })
    ).toEqual({
      name: 'Celery',
      quantity: 1,
      unit: 'cup',
      locationType: 'fridge',
      locationId: 'fridge',
      topUp: null,
    });
  });

  it('tops up what the kitchen already keeps, where it already lives', () => {
    const spinach = {
      id: 'sp',
      name: 'Baby Spinach',
      normalized: 'baby spinach',
      quantity: 0.25,
      unit: 'bags',
      locationType: 'fridge',
      locationId: 'fridge2',
    };
    const result = putAwayDefaults(
      { name: 'Baby spinach', normalized: 'baby spinach', quantity: 1, unit: 'bags' },
      { inventory: [spinach], locations: LOCATIONS }
    );
    expect(result).toMatchObject({
      locationId: 'fridge2',
      quantity: 1,
      unit: 'bags',
      topUp: spinach,
    });
  });

  it('converts the amount into the unit the kitchen counts it in', () => {
    const chicken = {
      id: 'ch',
      name: 'Chicken Breast',
      quantity: 5,
      unit: 'lbs',
      locationType: 'freezer',
      locationId: 'freezer',
    };
    const result = putAwayDefaults(
      { name: 'Chicken breast', quantity: 32, unit: 'oz' },
      { inventory: [chicken], locations: LOCATIONS }
    );
    expect(result).toMatchObject({
      quantity: 2,
      unit: 'lbs',
      locationId: 'freezer',
      topUp: chicken,
    });
  });

  it('never tops up a staple, and not across measures that do not convert', () => {
    const milk = { id: 'm', name: 'Milk', alwaysHave: true, quantity: 1, unit: '' };
    const flour = { id: 'f', name: 'Flour', quantity: 2, unit: 'lb' };
    expect(matchingStock({ name: 'Milk' }, [milk])).toBeNull();
    expect(matchingStock({ name: 'Flour', unit: 'cup' }, [flour])).toBeNull();
  });
});

describe('restockTarget', () => {
  const milk = { id: 'milk', name: 'Milk', unit: 'gal', locationId: 'fridge', quantity: 1 };
  const spinach = { id: 'sp', name: 'Spinach', unit: 'bags', locationId: 'fridge' };

  it('finds the same food kept in the same place', () => {
    expect(
      restockTarget([milk], { name: 'milk', unit: 'gal', locationId: 'fridge', quantity: 2 })
    ).toEqual({ item: milk, quantity: 2 });
  });

  it('converts a unit that measures the same way', () => {
    const target = restockTarget([milk], {
      name: 'Milk',
      unit: 'qt',
      locationId: 'fridge',
      quantity: 2,
    });
    expect(target.quantity).toBe(0.5);
  });

  it('keeps food in another place, or counted another way, separate', () => {
    expect(
      restockTarget([milk], { name: 'Milk', unit: 'gal', locationId: 'fridge2', quantity: 1 })
    ).toBeNull();
    expect(
      restockTarget([spinach], { name: 'Spinach', unit: 'lbs', locationId: 'fridge', quantity: 1 })
    ).toBeNull();
    expect(
      restockTarget([milk], { name: 'Oat milk', unit: 'gal', locationId: 'fridge', quantity: 1 })
    ).toBeNull();
  });
});
