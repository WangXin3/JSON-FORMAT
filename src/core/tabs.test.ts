import { describe, expect, it } from 'vitest';
import { INITIAL_TABS, tabsReducer } from './tabs';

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
    const closed = tabsReducer(added, { type: 'close', id: 1 });
    expect(closed.activeId).toBe(2);
    expect(closed.tabs).toEqual([added.tabs[1]]);
  });

  it('selects the previous neighbor when the current tab closes, or the next for the first tab', () => {
    const two = tabsReducer(INITIAL_TABS, { type: 'add' });
    const three = tabsReducer(two, { type: 'add' });
    expect(tabsReducer(three, { type: 'close', id: 3 }).activeId).toBe(2);
    const firstSelected = tabsReducer(three, { type: 'select', id: 1 });
    expect(tabsReducer(firstSelected, { type: 'close', id: 1 }).activeId).toBe(2);
  });

  it('keeps a fresh blank workspace when the last tab closes and never reuses IDs', () => {
    const closed = tabsReducer(INITIAL_TABS, { type: 'close', id: 1 });
    expect(closed.tabs).toEqual([{ id: 2, title: 'JSON 2' }]);
    expect(closed.activeId).toBe(2);
    const added = tabsReducer(closed, { type: 'add' });
    expect(added.tabs.map((tab) => tab.id)).toEqual([2, 3]);
  });

  it('ignores stale selection and close actions', () => {
    expect(tabsReducer(INITIAL_TABS, { type: 'select', id: 100 })).toBe(INITIAL_TABS);
    expect(tabsReducer(INITIAL_TABS, { type: 'close', id: 100 })).toBe(INITIAL_TABS);
  });
});
