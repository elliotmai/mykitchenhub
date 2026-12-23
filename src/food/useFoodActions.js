// src/food/useFoodActions.js
// What can be done with a food at home: use some, refill it, replace it, toss
// it, freeze it, move it, run out of it. Each one says what it did and can be
// taken back.

import { useCallback, useMemo } from 'react';

import { useToast } from '../components/Common';
import useShoppingList from '../hooks/useShoppingList';
import { amountLeft, amountText } from '../utils/amounts';
import { locationName } from '../utils/putAway';
import { foodKind } from './foodKind';
import { inSentence, isAre } from './foodWords';

const round = (n) => Math.round(n * 100) / 100;
const UNDO_MS = 7000;

/** How much is there after one press of "Use". */
export const afterUse = (item) => {
  const quantity = Number(item.quantity) || 0;
  const next = round(quantity - Math.min(foodKind(item).step, quantity));
  // A last smear (0.02 of a tub) is not worth keeping on the list.
  return next < 0.05 ? 0 : next;
};

/** Topped up to a full one; a full one gets another beside it. */
export const afterRefill = (item) => {
  const quantity = Number(item.quantity) || 0;
  const { full } = foodKind(item);
  return round(quantity < full - 0.01 ? full : quantity + full);
};

const useFoodActions = ({ inventory, freezeAll, freezeHalf }) => {
  const { updateItem, restockItem, confirmAmount, replaceItem, restoreItem, deleteItem } =
    inventory;
  const { addItem: addToList, removeItem: removeFromList } = useShoppingList();
  const { addToast, showError } = useToast();

  /** Runs a write, says what happened, and offers it back. */
  const run = useCallback(
    async (write, message, undo) => {
      const result = await write();
      if (result?.success === false) {
        showError(result.error || 'Could not save that.');
        return result;
      }
      addToast({
        variant: 'success',
        message: typeof message === 'function' ? message(result) : message,
        duration: UNDO_MS,
        topic: 'food',
        action: undo
          ? {
              label: 'Undo',
              onClick: async () => {
                const back = await undo(result);
                if (back?.success === false) showError(back.error || 'Could not undo that.');
              },
            }
          : undefined,
      });
      return result;
    },
    [addToast, showError]
  );

  return useMemo(() => {
    const putBack = (item) => () => restoreItem(item);
    const name = (item) => inSentence(item.name);

    return {
      use: (item) => {
        const next = afterUse(item);
        const used = amountText(Number(item.quantity) - next, item.unit) || 'some';
        return run(
          () => confirmAmount(item.id, next),
          next > 0
            ? `Used ${used}. ${amountText(next, item.unit)} of the ${name(item)} left.`
            : `That was the last of the ${name(item)}.`,
          putBack(item)
        );
      },

      setAmount: (item, quantity) =>
        run(
          () => confirmAmount(item.id, quantity),
          `${item.name}: ${amountLeft(quantity, item.unit).toLowerCase()}.`,
          putBack(item)
        ),

      refill: (item) => {
        const next = afterRefill(item);
        return run(
          () => restockItem(item.id, { quantity: round(next - Number(item.quantity || 0)) }),
          `${item.name} ${isAre(item.name)} topped up to ${amountText(next, item.unit)}.`,
          putBack(item)
        );
      },

      replace: (item) => {
        const { full } = foodKind(item);
        return run(
          () => replaceItem(item.id, full),
          `New ${name(item)}, ${amountText(full, item.unit)}. The old one is gone.`,
          putBack(item)
        );
      },

      toss: (item) =>
        run(
          () => deleteItem(item.id),
          `Tossed the ${name(item)}${
            Number(item.quantity) > 0 ? `, ${amountText(item.quantity, item.unit)}` : ''
          }.`,
          putBack(item)
        ),

      runOut: (item) =>
        run(
          () => deleteItem(item.id),
          `${item.name} ${isAre(item.name)} off the list of food at home.`,
          putBack(item)
        ),

      /** Ran out: onto the shopping list, off the shelf. */
      buyAgain: (item) =>
        run(
          async () => {
            const listed = await addToList({ name: item.name });
            if (!listed?.success) return listed;
            const gone = await deleteItem(item.id);
            return gone?.success === false ? gone : listed;
          },
          `${item.name} ${isAre(item.name)} on the shopping list.`,
          async (result) => {
            if (result?.id) await removeFromList(result.id);
            return restoreItem(item);
          }
        ),

      freeze: (item, freezer, half) =>
        run(
          () => (half ? freezeHalf(item, freezer) : freezeAll(item, freezer)),
          `${half ? 'Half' : 'All'} of the ${name(item)} is in the ${locationName(freezer)}.`,
          async (result) => {
            if (result?.frozenId) await deleteItem(result.frozenId);
            return restoreItem(item);
          }
        ),

      move: (item, location) =>
        run(
          () => updateItem(item.id, { locationId: location.id, locationType: location.type }),
          `${item.name} ${isAre(item.name)} in the ${locationName(location)} now.`,
          putBack(item)
        ),
    };
  }, [
    run,
    updateItem,
    restockItem,
    confirmAmount,
    replaceItem,
    restoreItem,
    deleteItem,
    addToList,
    removeFromList,
    freezeAll,
    freezeHalf,
  ]);
};

export default useFoodActions;
