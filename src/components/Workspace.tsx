import { useState, useRef, useEffect, useCallback, useId, useImperativeHandle, forwardRef, type CSSProperties } from 'react';
import {
  Braces, ArrowUpRight, ArrowRight, WandSparkles, Eraser, Undo2, Copy,
  ChevronsDownUp, ChevronsUpDown, Check, CheckCircle2, CircleAlert,
  LoaderCircle, Hash, AlignLeft, Code2, Maximize2, Minimize2,
} from 'lucide-react';
import { JsonEditor, type EditorHandle } from './JsonEditor';
import { AUTO_PREVIEW_LIMIT, byteSize, MAX_INPUT_BYTES, type JsonProblem, type JsonResult } from '../core/json';
import { JsonProcessor } from '../core/processor';
import { addHistory, copyText, type Settings } from '../core/storage';

const SAMPLE = `{"project": "JSON FORMAT", "version": "1.0.0",
"description": "让 JSON 清晰有序",
"features": ["格式化", "去除转义", "历史记录"],
"settings": {"indent": 2, "lineNumbers": true},
"user": {"name": "张三", "roles": ["developer", "admin"]},
"ready": true, "message": "Hello, JSON!"}`;
type Analysis = { source: string; indent: number; result: JsonResult };

export function formatBytes(bytes: number) {
  return bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export type WorkspaceHandle = {
  focus: () => void;
  hasContent: () => boolean;
  restore: (source: string) => void;
};
type Props = {
  settings: Settings;
  ready: boolean;
  active: boolean;
  blocked: boolean;
  updateSettings: (patch: Partial<Settings>) => void;
  notify: (message: string, error?: boolean) => void;
  onPreviewFullscreenChange: (fullscreen: boolean) => void;
};

// Keep each workspace mounted: CodeMirror retains its document, undo, selection and folds.
export const Workspace = forwardRef<WorkspaceHandle, Props>(function Workspace({ settings, ready, active, blocked, updateSettings, notify, onPreviewFullscreenChange }, ref) {
  const indentId = useId();
  const [text, setText] = useState('');
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [problem, setProblem] = useState<JsonProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false);
  const [split, setSplit] = useState(50);
  const [copied, setCopied] = useState<'formatted' | 'compressed' | null>(null);
  const inputRef = useRef<EditorHandle>(null);
  const outputRef = useRef<EditorHandle>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const outputPanelRef = useRef<HTMLElement>(null);
  const fullscreenButtonRef = useRef<HTMLButtonElement>(null);
  const processor = useRef<JsonProcessor | null>(null);
  const revision = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const current = useRef({ text, settings, ready });
  current.current = { text, settings, ready };
  const latestAnalysis = useRef(analysis);
  latestAnalysis.current = analysis;

  useEffect(() => {
    if (!fullscreen) return;
    onPreviewFullscreenChange(true);
    fullscreenButtonRef.current?.focus();
    outputRef.current?.refresh();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation(); setFullscreen(false);
      } else if (event.key === 'Tab') {
        const controls = Array.from(outputPanelRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled), input:not(:disabled), [tabindex="0"]') ?? [])
          .filter((element) => element.getClientRects().length > 0);
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    window.addEventListener('keydown', keydown, true);
    return () => {
      window.removeEventListener('keydown', keydown, true);
      onPreviewFullscreenChange(false);
      fullscreenButtonRef.current?.focus();
      outputRef.current?.refresh();
    };
  }, [fullscreen, onPreviewFullscreenChange]);

  useEffect(() => {
    processor.current = new JsonProcessor();
    return () => { revision.current++; clearTimeout(timer.current); processor.current?.destroy(); processor.current = null; };
  }, []);

  useEffect(() => {
    revision.current++;
    setProblem(null);
  }, [settings.indent]);

  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(null), 1800);
    return () => clearTimeout(timeout);
  }, [copied]);

  const changeInput = useCallback((value: string) => {
    if (value === current.current.text) return;
    revision.current++;
    current.current.text = value;
    setText(value);
    setProblem(null);
    setCopied(null);
  }, []);

  const analyze = useCallback(async (source: string, save = false, unescape = false) => {
    clearTimeout(timer.current);
    if (!processor.current) return;
    const request = ++revision.current;
    const options = { ...current.current.settings };
    setBusy(true);
    setManual(false);
    setProblem(null);
    try {
      const response = await processor.current.run(source, options.indent, unescape);
      if (request !== revision.current) return;
      if (response.problem) {
        setProblem(response.problem);
        if (unescape) notify(response.problem.message, true);
        return;
      }
      if (!response.result || response.source === undefined) return;
      const processed: Analysis = { source: response.source, indent: options.indent, result: response.result };
      latestAnalysis.current = processed;
      setAnalysis(processed);
      if (unescape) {
        current.current.text = response.source;
        setText(response.source);
        notify('已去除一层转义，可撤销恢复原始内容');
      }
      if (save && options.historyEnabled) {
        try {
          await addHistory(response.source, unescape ? 'unescape' : 'format');
          if (request === revision.current && !unescape) notify('格式化完成，已保存到历史记录');
        } catch { notify('格式化成功，但历史记录保存失败', true); }
      } else if (save && !unescape) notify('格式化完成');
    } catch (error) {
      if (request === revision.current) notify(error instanceof Error ? error.message : '处理失败，请重试', true);
    } finally { if (request === revision.current) setBusy(false); }
  }, [notify]);

  useEffect(() => {
    if (!ready) return;
    if (!text.trim()) {
      setAnalysis(null); setProblem(null); setBusy(false); setManual(false);
      return;
    }
    if (latestAnalysis.current?.source === text && latestAnalysis.current.indent === settings.indent) {
      setBusy(false); setManual(false);
      return;
    }
    if (byteSize(text) > MAX_INPUT_BYTES) {
      setBusy(false); setManual(false);
      setProblem({ message: '内容超过 10 MB，请缩小后再处理', line: 1, column: 1, offset: 0 });
      return;
    }
    if (byteSize(text) > AUTO_PREVIEW_LIMIT) {
      setBusy(false); setManual(true); setProblem(null);
      return;
    }
    setBusy(true);
    timer.current = setTimeout(() => { void analyze(text); }, 300);
    return () => { clearTimeout(timer.current); };
  }, [text, settings.indent, ready, analyze]);

  const valid = analysis?.source === text && analysis.indent === settings.indent && !problem && !busy;
  const result = valid ? analysis.result : null;
  const inputBytes = byteSize(text);

  const copy = useCallback(async (mode: 'formatted' | 'compressed') => {
    const latest = latestAnalysis.current;
    if (!latest || latest.source !== current.current.text || latest.indent !== current.current.settings.indent) return;
    try {
      await copyText(latest.result[mode]);
      setCopied(mode);
      notify(mode === 'formatted' ? '已复制完整的格式化 JSON' : '已复制压缩 JSON');
    } catch { notify('复制失败，请检查剪贴板权限后重试', true); }
  }, [notify]);

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && active && !blocked) {
        event.preventDefault();
        if (current.current.ready && current.current.text.trim()) void analyze(current.current.text, true);
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [analyze, active, blocked]);

  useImperativeHandle(ref, () => ({
    focus() { inputRef.current?.focus(); },
    hasContent() { return Boolean(current.current.text.length); },
    restore(source: string) { changeInput(source); void analyze(source); },
  }), [changeInput, analyze]);

  useEffect(() => {
    if (active) {
      inputRef.current?.refresh();
      outputRef.current?.refresh();
    }
  }, [active]);

  return <>
        <div className="workspace" ref={workspaceRef} style={{ '--split': `${split}%` } as CSSProperties}>
          <section className="editor-panel input-panel" aria-label="原始 JSON 面板" inert={fullscreen}>
            <div className="panel-heading"><div className="panel-title"><div className="panel-icon"><AlignLeft size={17} /></div><h2>原始 JSON</h2><span className="panel-tag">INPUT</span></div>
              <button className="text-button sample-button" onClick={() => { changeInput(SAMPLE); void analyze(SAMPLE); }} title="用示例替换当前输入">载入示例<ArrowUpRight size={13} /></button>
            </div>
            <div className="panel-toolbar">
              <button className="button primary" disabled={!ready || busy || !text.trim() || inputBytes > MAX_INPUT_BYTES} onClick={() => void analyze(text, true)}>
                {busy ? <LoaderCircle size={15} className="spin" /> : <WandSparkles size={15} />}格式化<span className="shortcut">Ctrl ↵</span>
              </button>
              <button className="button secondary" disabled={!ready || busy || !text.trim() || inputBytes > MAX_INPUT_BYTES} onClick={() => void analyze(text, true, true)}><Braces size={14} />去除转义</button>
              <div className="toolbar-spacer" />
              <button className="icon-button line-number-button" title="显示行号" aria-label="显示行号" aria-pressed={settings.lineNumbers} disabled={!ready} onClick={() => updateSettings({ lineNumbers: !settings.lineNumbers })}><Hash size={15} /></button>
              <button className="icon-button" title="撤销输入修改 (Ctrl+Z)" aria-label="撤销输入修改" onClick={() => { inputRef.current?.undo(); inputRef.current?.focus(); }}><Undo2 size={15} /></button>
              <button className="icon-button" disabled={!text} title="清空输入" aria-label="清空输入" onClick={() => { changeInput(''); inputRef.current?.focus(); }}><Eraser size={16} /></button>
            </div>
            <div className="editor-body"><JsonEditor ref={inputRef} value={text} onChange={changeInput} showLineNumbers={settings.lineNumbers} label="原始 JSON 编辑器" /></div>
            <div className="panel-footer"><span><span className="footer-dot" />可编辑</span><span>{text.length.toLocaleString()} 字符<span className="footer-separator">·</span>{formatBytes(inputBytes)}</span></div>
          </section>

          <div className="splitter" inert={fullscreen} role="separator" aria-label="调整左右面板宽度" aria-orientation="vertical" aria-valuemin={30} aria-valuemax={70} aria-valuenow={Math.round(split)} tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); setSplit((v) => Math.min(70, Math.max(30, v + (event.key === 'ArrowLeft' ? -2 : 2)))); }
              if (event.key === 'Home') setSplit(50);
            }}
            onDoubleClick={() => setSplit(50)}
            onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); }}
            onPointerMove={(event) => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId) || !workspaceRef.current) return;
              const bounds = workspaceRef.current.getBoundingClientRect();
              setSplit(Math.max(30, Math.min(70, (event.clientX - bounds.left) / bounds.width * 100)));
            }}
            onPointerUp={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}><span /></div>

          <section ref={outputPanelRef} className={`editor-panel output-panel${fullscreen ? ' is-fullscreen' : ''}`} role={fullscreen ? 'dialog' : undefined} aria-modal={fullscreen || undefined} aria-label={fullscreen ? '全屏 JSON 预览' : '格式化结果面板'}>
            <div className="panel-heading"><div className="panel-title"><div className="panel-icon output"><Braces size={17} /></div><h2>格式化结果</h2><span className="panel-tag">OUTPUT</span></div>
              <div className="panel-actions"><div className="indent-control"><label htmlFor={indentId}>缩进</label><select id={indentId} aria-label="缩进空格数" value={settings.indent} disabled={!ready} onChange={(event) => updateSettings({ indent: Number(event.target.value) as 2 | 4 })}><option value={2}>2 空格</option><option value={4}>4 空格</option></select></div>
                <button ref={fullscreenButtonRef} className="button secondary fullscreen-button" aria-label={fullscreen ? '退出全屏' : '全屏预览'} aria-pressed={fullscreen} title={fullscreen ? '退出全屏 (Esc)' : '全屏预览'} onClick={() => setFullscreen((value) => !value)}>{fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}<span>{fullscreen ? '退出全屏' : '全屏预览'}</span>{fullscreen && <kbd>Esc</kbd>}</button>
              </div>
            </div>
            <div className="panel-toolbar output-toolbar">
              <button className="fold-button" disabled={!result} title="展开所有对象与数组" onClick={() => outputRef.current?.expand()}><ChevronsUpDown size={15} /><span>全部展开</span></button>
              <button className="fold-button" disabled={!result} title="收起所有对象与数组" onClick={() => outputRef.current?.collapse()}><ChevronsDownUp size={15} /><span>全部收起</span></button>
              <div className="toolbar-spacer" />
              <button className="button secondary copy-button" disabled={!result} onClick={() => void copy('formatted')}>{copied === 'formatted' ? <Check size={14} /> : <Copy size={14} />}<span>复制格式化</span></button>
              <button className="button secondary copy-button" disabled={!result} onClick={() => void copy('compressed')}>{copied === 'compressed' ? <Check size={14} /> : <Code2 size={14} />}<span>复制压缩</span></button>
            </div>
            <div className="editor-body output-body">
              <JsonEditor ref={outputRef} value={result?.formatted ?? ''} folds={result?.folds} readOnly showLineNumbers={settings.lineNumbers} label="格式化 JSON 结果" />
              {!result && <div className={`editor-empty ${problem ? 'has-error' : ''}`}>
                <div className="empty-symbol">{problem ? <CircleAlert size={28} /> : busy ? <LoaderCircle size={28} className="spin" /> : <Braces size={30} />}</div>
                <h3>{problem ? 'JSON 需要一点调整' : busy ? '正在整理 JSON…' : manual ? '大文本已就绪' : '从一段 JSON 开始'}</h3>
                <p>{problem ? problem.message : manual ? '超过 512 KB 的内容请点击「格式化」处理' : busy ? '处理完成后，结果将在这里显示' : '在左侧输入内容，格式化结果会自动出现在这里'}</p>
                {problem && <button className="error-location" onClick={() => { setFullscreen(false); requestAnimationFrame(() => inputRef.current?.goTo(problem.offset)); }}>第 {problem.line} 行，第 {problem.column} 列<ArrowRight size={14} /></button>}
                {manual && <button className="button primary" disabled={inputBytes > MAX_INPUT_BYTES} onClick={() => void analyze(text, true)}>格式化 JSON<ArrowRight size={14} /></button>}
              </div>}
            </div>
            <div className="panel-footer"><span className={result ? 'success-text' : problem ? 'error-text' : ''}>{result ? <><CheckCircle2 size={13} />有效 JSON</> : problem ? <><CircleAlert size={13} />校验失败</> : busy ? '正在处理' : '等待格式化'}</span><span>{result ? <>{result.kind}<span className="footer-separator">·</span>{result.lines.toLocaleString()} 行</> : '只读预览'}</span></div>
          </section>
        </div>

  </>;
});
