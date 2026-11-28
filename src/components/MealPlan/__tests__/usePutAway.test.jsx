// Putting the cart away: what is written to the inventory, and what leaves
// the list.

import { act, renderHook } from '@testing-library/react';

import { usePutAway } from '../usePutAway';

const mockInventory = { items: [], addItem: jest.fn(), restockItem: jest.fn() };
const mockShopping = { removeItem: jest.fn() };
const mockLocations = {
  locations: [
    { id: 'fridge', type: 'fridge', label: 'Inside Fridge', isDefault: true },
    { id: 'cabinets', type: 'pantry', label: 'Kitchen Cabinets', isDefault: true },
    { id: 'freezer', type: 'freezer', label: 'Inside Freezer', isDefault: true },
  ],
};
const mockShowError = jest.fn();
const mockShowSuccess = jest.fn();

jest.mock('../../../hooks/useInventory', () => ({
  __esModule: true,
  default: () => mockInventory,
}));
jest.mock('../../../hooks/useShoppingList', () => ({
  __esModule: true,
  default: () => mockShopping,
}));
jest.mock('../../../hooks/useStorageLocations', () => ({
  __esModule: true,
  default: () => mockLocations,
}));
jest.mock('../../Common', () => ({
  __esModule: true,
  useToast: () => ({ showError: mockShowError, showSuccess: mockShowSuccess, showInfo: jest.fn() }),
}));

const OK = { success: true };

beforeEach(() => {
  jest.clearAllMocks();
  mockInventory.items = [];
  mockInventory.addItem.mockResolvedValue(OK);
  mockInventory.restockItem.mockResolvedValue(OK);
  mockShopping.removeItem.mockResolvedValue(OK);
});

const run = async (lines) => {
  const { result } = renderHook(() => usePutAway());
  let outcome;
  await act(async () => {
    outcome = await result.current.putAway(lines);
  });
  return outcome;
};

it('adds a new thing where it keeps best, and says where', async () => {
  await run([
    { row: { key: 'celery|volume', name: 'celery', quantity: 1, unit: 'cup' }, manual: false },
  ]);
  expect(mockInventory.addItem).toHaveBeenCalledWith({
    name: 'Celery',
    quantity: 1,
    unit: 'cup',
    locationId: 'fridge',
    locationType: 'fridge',
  });
  expect(mockShopping.removeItem).not.toHaveBeenCalled();
  expect(mockShowSuccess).toHaveBeenCalledWith('Celery added to your kitchen, in Inside Fridge.');
});

it('takes a typed item off the list once it is in the kitchen', async () => {
  await run([{ row: { id: 'shop-1', name: 'Batteries', quantity: null, unit: '' }, manual: true }]);
  expect(mockInventory.addItem).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'Batteries', quantity: 1, locationId: 'cabinets' })
  );
  expect(mockShopping.removeItem).toHaveBeenCalledWith('shop-1');
});

it('tops up what the kitchen already keeps instead of adding a second one', async () => {
  mockInventory.items = [
    {
      id: 'sp',
      name: 'Baby Spinach',
      quantity: 0.25,
      unit: 'bags',
      locationType: 'fridge',
      locationId: 'fridge',
    },
  ];
  await run([{ row: { name: 'Baby spinach', quantity: 1, unit: 'bags' }, manual: false }]);
  // As its own purchase, so the spinach already there keeps its earlier date.
  expect(mockInventory.restockItem).toHaveBeenCalledWith('sp', { quantity: 1, unit: 'bags' });
  expect(mockInventory.addItem).not.toHaveBeenCalled();
});

it('uses what the cook changed in the cart', async () => {
  await run([
    {
      row: { name: 'Celery', quantity: 1, unit: 'cup' },
      manual: false,
      draft: { quantity: '2', unit: 'bunch', locationId: 'freezer' },
    },
  ]);
  expect(mockInventory.addItem).toHaveBeenCalledWith(
    expect.objectContaining({
      quantity: 2,
      unit: 'bunch',
      locationId: 'freezer',
      locationType: 'freezer',
    })
  );
});

it('adds them all and counts them', async () => {
  const outcome = await run([
    { row: { name: 'Celery', quantity: 1, unit: 'cup' }, manual: false },
    { row: { id: 's', name: 'Batteries' }, manual: true },
  ]);
  expect(outcome).toEqual({ success: true, added: 2 });
  expect(mockShowSuccess).toHaveBeenCalledWith('Added 2 items to your kitchen.');
});

it('leaves a typed item on the list when the kitchen write fails, and says why', async () => {
  mockInventory.addItem.mockResolvedValue({ success: false, error: 'Firestore said no' });
  const outcome = await run([{ row: { id: 's', name: 'Batteries' }, manual: true }]);
  expect(outcome.success).toBe(false);
  expect(mockShopping.removeItem).not.toHaveBeenCalled();
  expect(mockShowError).toHaveBeenCalledWith('Firestore said no');
});
