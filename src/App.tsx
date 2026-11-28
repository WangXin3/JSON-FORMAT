import { useState, useRef, useEffect, useCallback, useReducer } from 'react';
import {
  Braces, History, Settings2, ArrowUpRight, Check, CheckCircle2, CircleAlert,
  Search, Trash2, X, ShieldCheck, FileJson2, LoaderCircle, Plus, Sun, Moon,
} from 'lucide-react';
import { version as appVersion } from '../package.json';
import { Dialog } from './components/Dialog';
import { TabContextMenu } from './components/TabContextMenu';
import { Workspace, formatBytes, type WorkspaceHandle } from './components/Workspace';
import { getTabsToClose, INITIAL_TABS, tabsReducer, type TabCloseScope, type WorkspaceTab } from './core/tabs';
import {
  clearHistory, DEFAULT_SETTINGS, deleteHistory, getHistory,
  listHistory, loadSettings, saveSettings, type HistoryItem, type Settings,
} from './core/storage';

type Toast = { text: string; error: boolean; serial: number };
type TabMenu = { tab: WorkspaceTab; x: number; y: number };
type CloseRequest = { targets: WorkspaceTab[]; withContent: number };

const tabCloseOptions: { scope: TabCloseScope; label: string }[] = [
  { scope: 'current', label: '关闭当前页签' },
  { scope: 'left', label: '关闭左侧页签' },
  { scope: 'right', label: '关闭右侧页签' },
  { scope: 'others', label: '关闭其他页签' },
];

export default function App() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [previewFullscreen, setPreviewFullscreen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [panel, setPanel] = useState<'history' | 'settings' | null>(null);
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [search, setSearch] = useState('');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [tabs, dispatch] = useReducer(tabsReducer, INITIAL_TABS);
  const [tabMenu, setTabMenu] = useState<TabMenu | null>(null);
  const [closeRequest, setCloseRequest] = useState<CloseRequest | null>(null);
  const focusAfterClose = useRef(false);
  const workspaces = useRef(new Map<number, WorkspaceHandle>());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const notify = useCallback((message: string, error = false) => setToast({ text: message, error, serial: Date.now() }), []);

  useEffect(() => {
    let active = true;
    loadSettings().then((value) => { if (active) setSettings(value); }).catch(() => {
      if (active) notify('本地设置读取失败，暂时使用默认设置', true);
    }).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [notify]);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  useEffect(() => {
    if (!ready) return;
    // Keep the HTML loading screen until settings and the first editor layout are painted.
    const frame = requestAnimationFrame(() => document.getElementById('startup-loading')?.remove());
    return () => cancelAnimationFrame(frame);
  }, [ready]);

  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timeout);
  }, [toast]);

  const refreshHistory = useCallback(async () => {
    setHistoryLoading(true);
    try { setItems(await listHistory()); }
    catch { notify('历史记录读取失败，请检查本地存储是否可用', true); }
    finally { setHistoryLoading(false); }
  }, [notify]);

  const closeTabs = useCallback((targets: WorkspaceTab[]) => {
    focusAfterClose.current = true;
    dispatch({ type: 'close', ids: targets.map((tab) => tab.id) });
    setCloseRequest(null);
  }, []);

  const requestClose = useCallback((targets: WorkspaceTab[]) => {
    if (!targets.length) return;
    const withContent = targets.filter((tab) => workspaces.current.get(tab.id)?.hasContent()).length;
    if (withContent) setCloseRequest({ targets, withContent });
    else closeTabs(targets);
  }, [closeTabs]);

  const dismissTabMenu = useCallback((restoreFocus = false) => {
    if (!tabMenu) return;
    if (restoreFocus) document.getElementById('workspace-tab-' + tabMenu.tab.id)?.focus({ preventScroll: true });
    setTabMenu(null);
  }, [tabMenu]);

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || panel || tabMenu || closeRequest || previewFullscreen) return;
      if (event.key.toLowerCase() === 't') {
        event.preventDefault(); dispatch({ type: 'add' });
      } else if (event.key === 'Tab') {
        event.preventDefault();
        const index = tabs.tabs.findIndex((tab) => tab.id === tabs.activeId);
        const next = (index + (event.shiftKey ? -1 : 1) + tabs.tabs.length) % tabs.tabs.length;
        dispatch({ type: 'select', id: tabs.tabs[next].id });
      } else if (event.key.toLowerCase() === 'w') {
        event.preventDefault(); requestClose(getTabsToClose(tabs.tabs, tabs.activeId, 'current'));
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [tabs, panel, tabMenu, closeRequest, previewFullscreen, requestClose]);

  useEffect(() => {
    document.getElementById('workspace-tab-' + tabs.activeId)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [tabs.activeId]);

  useEffect(() => {
    if (!focusAfterClose.current) return;
    focusAfterClose.current = false;
    document.getElementById('workspace-tab-' + tabs.activeId)?.focus();
  }, [tabs]);

  function updateSettings(patch: Partial<Settings>) {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    setSettings(next);
    void saveSettings(next).catch(() => notify('设置保存失败，重启后可能恢复默认值', true));
  }

  function openHistory() {
    setPanel('history'); setSearch(''); setConfirmClear(false);
    void refreshHistory();
  }

  async function restore(item: HistoryItem) {
    try {
      const target = workspaces.current.get(tabs.activeId);
      const record = await getHistory(item.id);
      if (!record) { notify('这条历史记录已被删除', true); return; }
      setPanel(null);
      target?.restore(record.source);
      notify('已恢复历史记录');
    } catch { notify('历史记录恢复失败', true); }
  }

  const filteredItems = items.filter((item) => item.preview.toLowerCase().includes(search.toLowerCase()));

  return <div className="app-shell">
    <header className="app-header" inert={previewFullscreen}>
      <button className="brand-mark" title="JSON FORMAT" aria-label="聚焦当前编辑器"
        onClick={() => { setPanel(null); workspaces.current.get(tabs.activeId)?.focus(); }}>
        <Braces size={15} strokeWidth={2.2} />
      </button>

      <div className="workspace-tabs-bar">
        <div className="workspace-tabs" role="tablist" aria-label="JSON 页签" onScroll={() => dismissTabMenu()}>
          {tabs.tabs.map((tab) => <div className={'workspace-tab ' + (tab.id === tabs.activeId ? 'is-active' : '')} key={tab.id}
            onContextMenu={(event) => {
              event.preventDefault();
              const { bottom } = event.currentTarget.getBoundingClientRect();
              setTabMenu({ tab, x: event.clientX, y: Math.max(event.clientY, bottom) });
            }}>
            <button role="tab" id={'workspace-tab-' + tab.id} aria-selected={tab.id === tabs.activeId} aria-controls={'workspace-panel-' + tab.id}
              aria-haspopup="menu" tabIndex={tab.id === tabs.activeId ? 0 : -1} onClick={() => dispatch({ type: 'select', id: tab.id })}
              onKeyDown={(event) => {
                if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                  event.preventDefault();
                  const { left, bottom } = event.currentTarget.getBoundingClientRect();
                  setTabMenu({ tab, x: left, y: bottom });
                  return;
                }
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const index = tabs.tabs.findIndex((item) => item.id === tab.id);
                const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.tabs.length - 1 : (index + (event.key === 'ArrowLeft' ? -1 : 1) + tabs.tabs.length) % tabs.tabs.length;
                dispatch({ type: 'select', id: tabs.tabs[next].id });
                document.getElementById('workspace-tab-' + tabs.tabs[next].id)?.focus();
              }}><FileJson2 size={14} /><span>{tab.title}</span></button>
            <button className="tab-close" aria-label={'关闭 ' + tab.title} title={'关闭 ' + tab.title} onClick={() => requestClose([tab])}><X size={12} /></button>
          </div>)}
        </div>
        <button className="new-tab-button" aria-label="新建页签" title="新建页签 (Ctrl+T)" onClick={() => dispatch({ type: 'add' })}><Plus size={15} /></button>
      </div>

      <div className="header-actions">
        <span className="local-badge" title="所有 JSON 处理与历史存储均在本机完成"><span />纯本地</span>
        <button className="header-button icon-only" aria-label={settings.theme === 'dark' ? '切换浅色主题' : '切换深色主题'}
          title={settings.theme === 'dark' ? '切换浅色主题' : '切换深色主题'}
          disabled={!ready}
          onClick={() => updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}>
          {settings.theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        <button className={`header-button ${panel === 'history' ? 'is-active' : ''}`} aria-label="历史记录" title="历史记录"
          aria-pressed={panel === 'history'} onClick={openHistory}>
          <History size={15} /><span>历史</span>
        </button>
        <button className={`header-button icon-only ${panel === 'settings' ? 'is-active' : ''}`} aria-label="偏好设置" title="偏好设置"
          aria-pressed={panel === 'settings'} onClick={() => setPanel('settings')}>
          <Settings2 size={15} />
        </button>
      </div>

      {tabMenu && <TabContextMenu x={tabMenu.x} y={tabMenu.y} label={`${tabMenu.tab.title} 页签菜单`} onDismiss={dismissTabMenu}
        options={tabCloseOptions.map(({ scope, label }) => {
          const targets = getTabsToClose(tabs.tabs, tabMenu.tab.id, scope);
          return { label, disabled: !targets.length, onSelect: () => { dismissTabMenu(true); requestClose(targets); } };
        })} />}
    </header>

    <main className="main-content">
      {tabs.tabs.map((tab) => <div className="workspace-page" key={tab.id} id={'workspace-panel-' + tab.id} role="tabpanel" aria-labelledby={'workspace-tab-' + tab.id} hidden={tab.id !== tabs.activeId}>
        <Workspace ref={(handle) => { if (handle) workspaces.current.set(tab.id, handle); else workspaces.current.delete(tab.id); }}
          settings={settings} ready={ready} active={tab.id === tabs.activeId} blocked={Boolean(panel || tabMenu || closeRequest || previewFullscreen)}
          updateSettings={updateSettings} notify={notify} onPreviewFullscreenChange={setPreviewFullscreen} />
      </div>)}
    </main>

    {toast && <div role="status" className={`toast ${toast.error ? 'toast-error' : ''}`}>{toast.error ? <CircleAlert size={16} /> : <CheckCircle2 size={16} />}<span>{toast.text}</span><button onClick={() => setToast(null)} aria-label="关闭提示"><X size={14} /></button></div>}

    {closeRequest && <Dialog title="关闭页签" onClose={() => setCloseRequest(null)}>
      <p className="dialog-description">{closeRequest.targets.length === 1
        ? `确定关闭「${closeRequest.targets[0].title}」？`
        : `确定关闭 ${closeRequest.targets.length} 个页签？其中 ${closeRequest.withContent} 个页签有编辑内容。`
      }关闭后，编辑内容将被移除。需要保留时，可先格式化保存到历史记录。</p>
      <div className="dialog-actions tab-close-actions"><button className="button secondary" onClick={() => setCloseRequest(null)}>取消</button><button className="button danger-button" onClick={() => closeTabs(closeRequest.targets)}>关闭页签</button></div>
    </Dialog>}

    {panel === 'history' && <Dialog title="历史记录" onClose={() => setPanel(null)} drawer>
      <p className="dialog-description">找回每一次整理过的数据。</p>
      <div className="history-search"><Search size={16} /><input autoFocus aria-label="搜索历史记录" placeholder="搜索内容摘要…" value={search} onChange={(event) => setSearch(event.target.value)} />{search && <button className="icon-button" aria-label="清空搜索" onClick={() => setSearch('')}><X size={14} /></button>}</div>
      <div className="history-meta"><span>{items.length} / 100 条记录<span className="footer-separator">·</span>{formatBytes(items.reduce((sum, item) => sum + item.bytes, 0))} / 50 MB</span><button className="text-button danger" disabled={!items.length} onClick={() => setConfirmClear(true)}><Trash2 size={13} />清空历史</button></div>
      {confirmClear && <div className="clear-confirm"><span>确定清空全部历史记录？</span><div><button className="button secondary" onClick={() => setConfirmClear(false)}>取消</button><button className="button danger-button" onClick={async () => { try { await clearHistory(); setConfirmClear(false); await refreshHistory(); notify('历史记录已清空'); } catch { notify('清空历史记录失败', true); } }}>确定清空</button></div></div>}
      <div className="history-list">{historyLoading ? <div className="history-empty"><LoaderCircle className="spin" size={24} /><p>正在读取历史记录…</p></div> : filteredItems.length ? filteredItems.map((item) => <article className="history-item" key={item.id}>
        <button className="history-restore" title="恢复此记录" onClick={() => void restore(item)}><div className="history-item-top"><FileJson2 size={16} /><span>{new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(item.createdAt)}</span><span className="history-action">{item.action === 'unescape' ? '去除转义' : '格式化'}</span></div><p>{item.preview}</p><div className="history-item-bottom"><span>{formatBytes(item.bytes)}</span><span>恢复到编辑器<ArrowUpRight size={12} /></span></div></button>
        <button className="history-delete icon-button" title="删除此记录" aria-label={`删除 ${item.preview.slice(0, 20)}`} onClick={async () => { try { await deleteHistory(item.id); await refreshHistory(); } catch { notify('删除历史记录失败', true); } }}><Trash2 size={14} /></button>
      </article>) : <div className="history-empty"><History size={28} /><h3>{search ? '没有匹配的记录' : '还没有历史记录'}</h3><p>{search ? '试试其他关键词' : '点击「格式化」或「去除转义」后，成功处理的内容会保存在这里。'}</p></div>}</div>
      <div className="history-footnote"><ShieldCheck size={14} />仅保存在本机，达到上限后自动清理最早记录 · v{appVersion}</div>
    </Dialog>}

    {panel === 'settings' && <Dialog title="偏好设置" onClose={() => setPanel(null)}>
      <p className="dialog-description">让工作区更符合你的习惯。</p>
      <div className="setting-row"><div><h3>外观主题</h3><p>切换浅色或深色界面配色</p></div>
        <div className="segmented-control" role="group" aria-label="外观主题">
          <button type="button" className={settings.theme === 'light' ? 'is-active' : ''} aria-pressed={settings.theme === 'light'} disabled={!ready} onClick={() => updateSettings({ theme: 'light' })}>浅色</button>
          <button type="button" className={settings.theme === 'dark' ? 'is-active' : ''} aria-pressed={settings.theme === 'dark'} disabled={!ready} onClick={() => updateSettings({ theme: 'dark' })}>深色</button>
        </div>
      </div>
      <div className="setting-row"><div><h3>显示行号</h3><p>同时控制原始内容与格式化结果</p></div><button className={`toggle standalone ${settings.lineNumbers ? 'on' : ''}`} role="switch" aria-checked={settings.lineNumbers} aria-label="设置显示行号" disabled={!ready} onClick={() => updateSettings({ lineNumbers: !settings.lineNumbers })}><span /></button></div>
      <div className="setting-row"><div><h3>默认缩进</h3><p>格式化与复制结果时使用的空格数</p></div>
        <div className="segmented-control" role="group" aria-label="设置缩进">
          <button type="button" className={settings.indent === 2 ? 'is-active' : ''} aria-pressed={settings.indent === 2} disabled={!ready} onClick={() => updateSettings({ indent: 2 })}>2 空格</button>
          <button type="button" className={settings.indent === 4 ? 'is-active' : ''} aria-pressed={settings.indent === 4} disabled={!ready} onClick={() => updateSettings({ indent: 4 })}>4 空格</button>
        </div>
      </div>
      <div className="setting-row"><div><h3>记录历史</h3><p>保存成功处理的内容，最多 100 条 / 50 MB</p></div><button className={`toggle standalone ${settings.historyEnabled ? 'on' : ''}`} role="switch" aria-checked={settings.historyEnabled} aria-label="记录历史" disabled={!ready} onClick={() => updateSettings({ historyEnabled: !settings.historyEnabled })}><span /></button></div>
      <div className="settings-note"><ShieldCheck size={18} /><div><strong>你的数据，留在本地。</strong><p>JSON 的处理和历史存储均在本机完成。关闭记录历史后，已有记录仍可查看和删除。</p></div></div>
      <div className="dialog-actions"><button className="button primary" onClick={() => setPanel(null)}>完成<Check size={15} /></button></div>
    </Dialog>}
  </div>;
}
