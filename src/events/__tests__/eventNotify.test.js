import { menuChanges, menuMessage, queueMenuChange } from '../eventNotify';

const event = (...menu) => ({ days: [{ id: 'd1', menu }] });

describe('menu change pings', () => {
  it('sees what was added and removed on a day', () => {
    const before = event({ label: 'Rolls' }, { dishId: 'x', label: '' });
    const after = event({ label: 'Rolls' }, { label: 'Pie' });
    const { added, removed } = menuChanges(before, after);
    expect(added.map((l) => l.label)).toEqual(['Pie']);
    expect(removed.map((l) => l.dishId)).toEqual(['x']);
  });

  it('says it plainly', () => {
    expect(
      menuMessage('Jo', 'Christmas dinner', {
        added: [{ label: 'Pie' }],
        removed: [{ dishId: 'x', label: '' }],
      })
    ).toBe('Jo changed the menu for Christmas dinner: added Pie; removed 1 dish.');
  });

  it('gathers a burst into one ping and drops an add that was undone', () => {
    jest.useFakeTimers();
    const send = jest.fn().mockResolvedValue({});
    const q = (changes) =>
      queueMenuChange({ eventId: 'e1', eventName: 'Xmas', who: 'Jo', changes, send, wait: 1000 });
    q({ added: [{ label: 'Pie' }], removed: [] });
    q({ added: [{ label: 'Rolls' }], removed: [] });
    q({ added: [], removed: [{ label: 'Rolls' }] });
    expect(send).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1000);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].message).toBe('Jo changed the menu for Xmas: added Pie.');
    jest.useRealTimers();
  });
});
