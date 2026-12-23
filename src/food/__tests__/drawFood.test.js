import { drawPiece, foodPicture, shade } from '../drawFood';
import { foodKind } from '../foodKind';
import { fakeCanvas, fakeContext } from '../../test-utils/motionStage';

const FOODS = [
  ['Eggs', ''],
  ['Butter', 'lb'],
  ['Cheddar', 'block'],
  ['Black beans', 'can'],
  ['Spaghetti', 'box'],
  ['Rice', 'bag'],
  ['Chicken thighs', 'lb'],
  ['Breakfast burritos', ''],
  ['Bell pepper', ''],
  ['Limes', ''],
  ['Apples', ''],
  ['Carrots', 'bag'],
  ['Spinach', 'bag'],
  ['Onions', ''],
  ['Milk', 'gallon'],
  ['Something new', ''],
];

describe('drawing food', () => {
  it.each(FOODS.filter(([name]) => name !== 'Milk'))('draws a piece of %s', (name, unit) => {
    const { context, calls } = fakeContext();
    const food = foodKind({ name, unit, quantity: 2 });
    [0.1, 0.5, 0.9].forEach((s) => drawPiece(context, { x: 20, y: 20, r: 9, g: 1, s }, food));
    expect(calls.length).toBeGreaterThan(3);
  });

  it('makes a color lighter or darker and stays a color', () => {
    expect(shade('#808080', 0.2)).not.toBe(shade('#808080', -0.2));
    expect(shade('#ffffff', 0.5)).toMatch(/255/);
  });
});

describe('the small picture beside a name', () => {
  it('is drawn once for each look and level', () => {
    const paper = fakeCanvas();
    FOODS.forEach(([name, unit]) => {
      expect(foodPicture(foodKind({ name, unit, quantity: 2 }), 1)).toMatch(/^data:image/);
    });
    const drawn = paper.calls.length;
    foodPicture(foodKind({ name: 'Milk', unit: 'gallon', quantity: 2 }), 1);
    expect(paper.calls).toHaveLength(drawn);
    foodPicture(foodKind({ name: 'Milk', unit: 'gallon', quantity: 2 }), 0.2);
    expect(paper.calls.length).toBeGreaterThan(drawn);
    paper.restore();
  });

  it('is nothing where there is no canvas', () => {
    expect(foodPicture(foodKind({ name: 'Radish', quantity: 1 }), 0.31)).toBeNull();
  });
});
