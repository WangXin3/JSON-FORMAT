export type WorkspaceTab = { id: number; title: string };
export type TabCloseScope = 'current' | 'left' | 'right' | 'others';
type TabsState = { tabs: WorkspaceTab[]; activeId: number; nextId: number };
type TabsAction = { type: 'add' } | { type: 'select'; id: number } | { type: 'close'; ids: readonly number[] };

const createTab = (id: number): WorkspaceTab => ({ id, title: `JSON ${id}` });

export const INITIAL_TABS: TabsState = { tabs: [createTab(1)], activeId: 1, nextId: 2 };

export function getTabsToClose(tabs: WorkspaceTab[], id: number, scope: TabCloseScope): WorkspaceTab[] {
  const index = tabs.findIndex((tab) => tab.id === id);
  if (index === -1) return [];

  switch (scope) {
    case 'current': return [tabs[index]];
    case 'left': return tabs.slice(0, index);
    case 'right': return tabs.slice(index + 1);
    case 'others': return tabs.filter((tab) => tab.id !== id);
  }
}

export function tabsReducer(state: TabsState, action: TabsAction): TabsState {
  if (action.type === 'add') {
    return { tabs: [...state.tabs, createTab(state.nextId)], activeId: state.nextId, nextId: state.nextId + 1 };
  }
  if (action.type === 'select') {
    return state.tabs.some((tab) => tab.id === action.id) ? { ...state, activeId: action.id } : state;
  }

  const closing = new Set(action.ids);
  const keep = (tab: WorkspaceTab) => !closing.has(tab.id);
  const tabs = state.tabs.filter(keep);
  if (tabs.length === state.tabs.length) return state;
  // A new ID prevents React from reusing a closed workspace's editor and undo state.
  if (!tabs.length) {
    return { tabs: [createTab(state.nextId)], activeId: state.nextId, nextId: state.nextId + 1 };
  }
  if (!closing.has(state.activeId)) return { ...state, tabs };

  const activeIndex = state.tabs.findIndex((tab) => tab.id === state.activeId);
  const previous = state.tabs.slice(0, activeIndex).reverse().find(keep);
  return { ...state, tabs, activeId: (previous ?? tabs[0]).id };
}
