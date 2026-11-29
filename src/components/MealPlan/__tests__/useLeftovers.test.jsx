// Putting a cooked meal's leftovers in the fridge: one inventory item, in the
// fridge, expiring on its eat-by day, marked as leftovers.

import { act, renderHook } from '@testing-library/react';

import { useLeftovers } from '../useLeftovers';
import * as fs from '../../../test-utils/mocks/firestore';
import { toDayKey } from '../../../hooks/useMealPlan';
import { addDays } from '../../../utils/leftovers';

const mockLocations = { locations: [] };

jest.mock('../../../hooks/useStorageLocations', () => ({
  __esModule: true,
  default: () => mockLocations,
}));
jest.mock('../../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { uid: 'u1' } }),
}));

const chili = { id: 'e1', recipeId: 'r1', recipeName: 'Beef Chili', servings: 6, status: 'cooked' };

beforeEach(() => {
  jest.clearAllMocks();
  mockLocations.locations = [
    { id: 'pantry', type: 'pantry', isDefault: true },
    { id: 'fridge-2', type: 'fridge', isDefault: false },
    { id: 'fridge', type: 'fridge', isDefault: true },
  ];
});

const save = async (entry, servings) => {
  const { result } = renderHook(() => useLeftovers());
  let outcome;
  await act(async () => {
    outcome = await result.current.saveLeftovers(entry, servings);
  });
  return outcome;
};

it('writes the leftovers to the main fridge, eat by four days after cooking', async () => {
  const today = toDayKey(new Date());
  const outcome = await save(chili, 3);

  expect(outcome.success).toBe(true);
  expect(fs.addDoc).toHaveBeenCalledTimes(1);
  const [ref, data] = fs.addDoc.mock.calls[0];
  expect(fs.pathOf(ref)).toBe('users/u1/inventory');
  expect(data).toMatchObject({
    name: 'Leftover Beef Chili',
    quantity: 3,
    unit: 'servings',
    locationId: 'fridge',
    locationType: 'fridge',
    shelfLifeDays: 4,
    totalTimesPurchased: 0,
    leftoverOf: { entryId: 'e1', recipeName: 'Beef Chili', cookedOn: today },
  });
  expect(toDayKey(data.expiresAt)).toBe(addDays(today, 4));
  expect(data.addedAt).toBeDefined();
  // The meal remembers, so the sheet does not offer them again once finished.
  expect(fs.updateDoc).toHaveBeenCalledTimes(1);
  const [entryRef, patch] = fs.updateDoc.mock.calls[0];
  expect(fs.pathOf(entryRef)).toBe('users/u1/mealPlanEntries/e1');
  expect(patch.leftoversSavedAt).toBeDefined();
});

it('counts from the day it was cooked, not the day it was saved', async () => {
  const today = toDayKey(new Date());
  const yesterday = addDays(today, -1);
  const [y, m, d] = yesterday.split('-').map(Number);
  await save({ ...chili, cookedAt: new Date(y, m - 1, d, 19) }, 2);
  const [, data] = fs.addDoc.mock.calls[0];
  expect(data.leftoverOf.cookedOn).toBe(yesterday);
  expect(data.shelfLifeDays).toBe(3);
});

it('asks for a fridge when the kitchen has none', async () => {
  mockLocations.locations = [{ id: 'pantry', type: 'pantry' }];
  const outcome = await save(chili, 2);
  expect(outcome).toEqual({
    success: false,
    error: 'Add a fridge under Storage locations first, so the leftovers have somewhere to go.',
  });
  expect(fs.addDoc).not.toHaveBeenCalled();
});

it('says so when the write fails', async () => {
  fs.addDoc.mockRejectedValueOnce(new Error('network down'));
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const outcome = await save(chili, 2);
  expect(outcome.success).toBe(false);
  expect(outcome.error).toMatch(/save the leftovers/);
  console.error.mockRestore();
});

it('takes finished leftovers out of the kitchen', async () => {
  const { result } = renderHook(() => useLeftovers());
  await act(async () => {
    await result.current.finishLeftovers('i1');
  });
  expect(fs.deleteDoc).toHaveBeenCalledTimes(1);
  expect(fs.pathOf(fs.deleteDoc.mock.calls[0][0])).toBe('users/u1/inventory/i1');
});
