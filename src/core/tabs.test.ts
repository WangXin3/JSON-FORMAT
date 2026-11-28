import { describe, expect, it } from 'vitest';
import { getTabsToClose, INITIAL_TABS, tabsReducer } from './tabs';

describe('workspace tab lifecycle', () => {
  it('adds and selects tabs without replacing existing workspace identities', () => {
    const added = tabsReducer(INITIAL_TABS, { type: 'add' });
    const selected = tabsReducer(added, { type: 'select', id: 1 });
    expect(added.activeId).toBe(2);
    expect(selected.activeId).toBe(1);
    expect(selected.tabs).toBe(added.tabs);
    expect(selected.tabs[0]).toBe(INITIAL_TABS.tabs[0]);
    expect(selected.tabs.map((tab) => tab.title)).toEqual(['JSON 1', 'JSON 2']);
  });

  it('closing a background tab preserves the current workspace', () => {
    const added = tabsReducer(INITIAL_TABS, { type: 'add' });
    const closed = tabsReducer(added, { type: 'close', ids: [1] });
    expect(closed.activeId).toBe(2);
    expect(closed.tabs).toEqual([added.tabs[1]]);
  });

  it('selects the previous neighbor when the current tab closes, or the next for the first tab', () => {
    const two = tabsReducer(INITIAL_TABS, { type: 'add' });
    const three = tabsReducer(two, { type: 'add' });
    expect(tabsReducer(three, { type: 'close', ids: [3] }).activeId).toBe(2);
    const firstSelected = tabsReducer(three, { type: 'select', id: 1 });
    expect(tabsReducer(firstSelected, { type: 'close', ids: [1] }).activeId).toBe(2);
  });

  it('keeps a fresh blank workspace when the last tab closes and never reuses IDs', () => {
    const closed = tabsReducer(INITIAL_TABS, { type: 'close', ids: [1] });
    expect(closed.tabs).toEqual([{ id: 2, title: 'JSON 2' }]);
    expect(closed.activeId).toBe(2);
    const added = tabsReducer(closed, { type: 'add' });
    expect(added.tabs.map((tab) => tab.id)).toEqual([2, 3]);
  });

  it('ignores stale selection and close actions', () => {
    expect(tabsReducer(INITIAL_TABS, { type: 'select', id: 100 })).toBe(INITIAL_TABS);
    expect(tabsReducer(INITIAL_TABS, { type: 'close', ids: [100] })).toBe(INITIAL_TABS);
  });
});

describe('workspace tab context menu', () => {
  const two = tabsReducer(INITIAL_TABS, { type: 'add' });
  const three = tabsReducer(two, { type: 'add' });
  const four = tabsReducer(three, { type: 'add' });

  it.each([
    ['current', [2]], ['left', [1]], ['right', [3, 4]], ['others', [1, 3, 4]],
  ] as const)('finds %s targets relative to the clicked tab', (scope, targets) => {
    expect(getTabsToClose(four.tabs, 2, scope).map((tab) => tab.id)).toEqual(targets);
  });

  it('returns no targets at the ends, for a lone tab, or for a stale target', () => {
    expect(getTabsToClose(four.tabs, 1, 'left')).toEqual([]);
    expect(getTabsToClose(four.tabs, 4, 'right')).toEqual([]);
    expect(getTabsToClose(INITIAL_TABS.tabs, 1, 'others')).toEqual([]);
    expect(getTabsToClose(four.tabs, 100, 'others')).toEqual([]);
    expect(tabsReducer(four, { type: 'close', ids: [] })).toBe(four);
  });

  it('keeps the active workspace when a batch only closes background tabs', () => {
    const result = tabsReducer(four, { type: 'close', ids: [1, 2] });
    expect(result.activeId).toBe(4);
    expect(result.tabs[0]).toBe(four.tabs[2]);
    expect(result.tabs[1]).toBe(four.tabs[3]);
  });

  it('selects the closest surviving tab when the batch includes the active workspace', () => {
    const left = tabsReducer(four, { type: 'select', id: 2 });
    expect(tabsReducer(left, { type: 'close', ids: [1, 2] }).activeId).toBe(3);
    expect(tabsReducer(four, { type: 'close', ids: [3, 4] }).activeId).toBe(2);
  });
});
