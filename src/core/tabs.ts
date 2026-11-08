export type WorkspaceTab = { id: number; title: string };
type TabsState = { tabs: WorkspaceTab[]; activeId: number; nextId: number };
type TabsAction = { type: 'add' } | { type: 'select' | 'close'; id: number };

const createTab = (id: number): WorkspaceTab => ({ id, title: `JSON ${id}` });

export const INITIAL_TABS: TabsState = { tabs: [createTab(1)], activeId: 1, nextId: 2 };

export function tabsReducer(state: TabsState, action: TabsAction): TabsState {
  if (action.type === 'add') {
    return { tabs: [...state.tabs, createTab(state.nextId)], activeId: state.nextId, nextId: state.nextId + 1 };
  }
  const index = state.tabs.findIndex((tab) => tab.id === action.id);
  if (index === -1) return state;
  if (action.type === 'select') return { ...state, activeId: action.id };

  const tabs = state.tabs.filter((tab) => tab.id !== action.id);
  // A new ID prevents React from reusing a closed workspace's editor and undo state.
  if (!tabs.length) {
    return { tabs: [createTab(state.nextId)], activeId: state.nextId, nextId: state.nextId + 1 };
  }
  return { ...state, tabs, activeId: state.activeId === action.id ? tabs[Math.max(0, index - 1)].id : state.activeId };
}
