import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import {
  AlertTriangle, ChevronDown, ChevronRight, Clock, Code2, FilePlus, FolderPlus, Play,
  RefreshCw, Save, Square, Terminal, Trash2, X, PanelRightClose, PanelRightOpen, Eraser,
} from 'lucide-react';
import { featureDeploymentApi } from '../services/featureDeployment';
import { apiBaseURL } from '../../../services/http';
import { buildFileTree, formatClock, formatCommandOutput, languageFor } from '../utils';
import type { FdAttempt, FdPreviewStart } from '../types';

interface OpenFile {
  path: string;
  content: string;
  savedContent: string;
}

type PanelTab = 'terminal' | 'build' | 'test' | 'logs' | 'errors' | 'history';

function FileTreeNode({ tree }: { tree: Record<string, any> }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const entries = Object.entries(tree).sort(([a, av], [b, bv]) => {
    const aDir = typeof av === 'object';
    const bDir = typeof bv === 'object';
    if (aDir !== bDir) return aDir ? -1 : 1;
    return a.localeCompare(b);
  });
  return (
    <div>
      {entries.map(([name, node]) => {
        if (typeof node === 'object') {
          const key = `${name}/`;
          const isOpen = open[key] !== false;
          return (
            <div key={key}>
              <button
                className="flex w-full items-center gap-1 rounded px-1 py-0.5 text-left text-sm hover:bg-muted"
                onClick={() => setOpen((p) => ({ ...p, [key]: !isOpen }))}
              >
                {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                <span className="truncate">{name}</span>
              </button>
              {isOpen && <div className="ml-3 border-l pl-2"><FileTreeNode tree={node} /></div>}
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}

export function FeatureDeploymentWorkspacePage() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState<FdAttempt | null>(null);
  const [files, setFiles] = useState<string[]>([]);
  const [openFiles, setOpenFiles] = useState<OpenFile[]>([]);
  const [activePath, setActivePath] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<string>('');
  const [remaining, setRemaining] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const [panelTab, setPanelTab] = useState<PanelTab>('terminal');
  const [terminalLines, setTerminalLines] = useState<string[]>(['Feature Deployment terminal ready.']);
  const [command, setCommand] = useState('');
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [buildOutput, setBuildOutput] = useState('');
  const [testOutput, setTestOutput] = useState('');
  const [appLogs, setAppLogs] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [preview, setPreview] = useState<FdPreviewStart | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewKey, setPreviewKey] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [fileSearch, setFileSearch] = useState('');
  const [working, setWorking] = useState('');
  const [monacoTheme, setMonacoTheme] = useState<'vs-dark' | 'light'>('vs-dark');
  const [leftWidth, setLeftWidth] = useState(260);
  const [rightWidth, setRightWidth] = useState(380);

  const editorRef = useRef<any>(null);
  const openFilesRef = useRef<OpenFile[]>([]);
  const savingRef = useRef(false);
  const deadlineRef = useRef<number>(0);
  const dragRef = useRef<{ side: 'left' | 'right'; startX: number; startWidth: number } | null>(null);
  openFilesRef.current = openFiles;

  const pushError = (message: string) => {
    setErrors((prev) => [`[${new Date().toLocaleTimeString()}] ${message}`, ...prev].slice(0, 100));
  };

  const refreshFiles = useCallback(async () => {
    if (!attemptId) return [] as string[];
    const list: any = await featureDeploymentApi.listFiles(attemptId);
    const next = Array.isArray(list.files) ? list.files : [];
    setFiles(next);
    return next;
  }, [attemptId]);

  const openFile = useCallback(async (path: string) => {
    if (!attemptId) return;
    if (openFilesRef.current.some((f) => f.path === path)) {
      setActivePath(path);
      return;
    }
    try {
      const file = await featureDeploymentApi.readFile(attemptId, path);
      const content = String(file.content ?? '');
      setOpenFiles((prev) => (prev.some((f) => f.path === path) ? prev : [...prev, { path, content, savedContent: content }]));
      setActivePath(path);
    } catch (e: any) {
      pushError(e?.message || `Could not open ${path}`);
    }
  }, [attemptId]);

  useEffect(() => {
    if (!attemptId) return;
    (async () => {
      try {
        const data: any = await featureDeploymentApi.getAttempt(attemptId);
        setAttempt(data.attempt);
        deadlineRef.current = Date.now() + Number(data.attempt.timeRemainingSeconds || 0) * 1000;
        setRemaining(Number(data.attempt.timeRemainingSeconds || 0));
        const list = await refreshFiles();
        setLoading(false);
        const initial = list.find((f) => /readme\.md$/i.test(f)) || list.find((f) => /package\.json$/.test(f)) || list[0];
        if (initial) openFile(initial);
      } catch (e: any) {
        setError(e?.message || 'Failed to load workspace');
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attemptId]);

  useEffect(() => {
    const timer = setInterval(() => {
      const left = Math.max(0, Math.floor((deadlineRef.current - Date.now()) / 1000));
      setRemaining(left);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (openFilesRef.current.some((f) => f.content !== f.savedContent)) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  useEffect(() => {
    const move = (e: MouseEvent) => {
      if (!dragRef.current) return;
      const dx = e.clientX - dragRef.current.startX;
      if (dragRef.current.side === 'left') setLeftWidth(Math.min(480, Math.max(180, dragRef.current.startWidth + dx)));
      else setRightWidth(Math.min(720, Math.max(260, dragRef.current.startWidth - dx)));
    };
    const up = () => { dragRef.current = null; };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
  }, []);

  const persistDirty = useCallback(async (): Promise<boolean> => {
    if (!attemptId) return false;
    const dirty = openFilesRef.current.filter((f) => f.content !== f.savedContent);
    if (dirty.length === 0) {
      setSaveStatus('saved');
      return true;
    }
    if (savingRef.current) return false;
    if (!navigator.onLine) {
      setSaveStatus('error');
      pushError('You are offline. Changes are stored in this tab but not saved.');
      return false;
    }
    savingRef.current = true;
    setSaveStatus('saving');
    try {
      const res: any = await featureDeploymentApi.save(
        attemptId,
        dirty.map((f) => ({ path: f.path, content: f.content })),
        { timeSpentSeconds: attempt ? Math.max(0, Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000)) : undefined },
      );
      const sent = new Map(dirty.map((f) => [f.path, f.content]));
      setOpenFiles((prev) => prev.map((f) => (sent.has(f.path) ? { ...f, savedContent: sent.get(f.path) as string } : f)));
      setLastSavedAt(new Date(res?.savedAt || Date.now()).toLocaleTimeString());
      const remainingDirty = openFilesRef.current.some((f) => sent.has(f.path) ? false : f.content !== f.savedContent);
      setSaveStatus(remainingDirty ? 'dirty' : 'saved');
      return true;
    } catch (e: any) {
      setSaveStatus('error');
      pushError(e?.message || 'Autosave failed');
      return false;
    } finally {
      savingRef.current = false;
    }
  }, [attemptId, attempt]);

  // Debounced autosave after editor changes.
  useEffect(() => {
    const dirty = openFiles.some((f) => f.content !== f.savedContent);
    if (!dirty) return;
    setSaveStatus('dirty');
    const timer = setTimeout(() => { persistDirty(); }, 1200);
    return () => clearTimeout(timer);
  }, [openFiles, persistDirty]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        persistDirty();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [persistDirty]);

  const updateContent = (value: string) => {
    setOpenFiles((prev) => prev.map((f) => (f.path === activePath ? { ...f, content: value } : f)));
  };

  const closeTab = (path: string) => {
    const file = openFilesRef.current.find((f) => f.path === path);
    if (file && file.content !== file.savedContent) {
      if (!window.confirm('This file has unsaved changes. Close it anyway?')) return;
    }
    setOpenFiles((prev) => {
      const next = prev.filter((f) => f.path !== path);
      if (activePath === path) setActivePath(next[0]?.path || '');
      return next;
    });
  };

  const createFile = async () => {
    if (!attemptId) return;
    const path = window.prompt('New file path (for example src/feature.js)');
    if (!path) return;
    try {
      await featureDeploymentApi.createFile(attemptId, path.trim(), '');
      await refreshFiles();
      await openFile(path.trim());
    } catch (e: any) {
      pushError(e?.message || 'Could not create file');
    }
  };

  const createFolder = async () => {
    if (!attemptId) return;
    const path = window.prompt('New folder path (for example src/features)');
    if (!path) return;
    try {
      await featureDeploymentApi.createFolder(attemptId, path.trim());
      await refreshFiles();
    } catch (e: any) {
      pushError(e?.message || 'Could not create folder');
    }
  };

  const renameActive = async () => {
    if (!attemptId || !activePath) return;
    const toPath = window.prompt('Rename or move file to', activePath);
    if (!toPath || toPath === activePath) return;
    try {
      await featureDeploymentApi.renameFile(attemptId, activePath, toPath.trim());
      await refreshFiles();
      setOpenFiles((prev) => prev.map((f) => (f.path === activePath ? { ...f, path: toPath.trim() } : f)));
      setActivePath(toPath.trim());
    } catch (e: any) {
      pushError(e?.message || 'Could not rename file');
    }
  };

  const deleteActive = async () => {
    if (!attemptId || !activePath) return;
    if (!window.confirm(`Delete ${activePath}?`)) return;
    try {
      await featureDeploymentApi.deleteFile(attemptId, activePath);
      setOpenFiles((prev) => prev.filter((f) => f.path !== activePath));
      setActivePath('');
      await refreshFiles();
    } catch (e: any) {
      pushError(e?.message || 'Could not delete file');
    }
  };

  const resetProject = async () => {
    if (!attemptId) return;
    if (!window.confirm('Restore all starter project files? Your current changes will be lost.')) return;
    try {
      setWorking('Resetting project...');
      await featureDeploymentApi.reset(attemptId);
      setOpenFiles([]);
      setActivePath('');
      const list = await refreshFiles();
      setSaveStatus('saved');
      if (list[0]) await openFile(list[0]);
    } catch (e: any) {
      pushError(e?.message || 'Reset failed');
    } finally {
      setWorking('');
    }
  };

  const runCommand = async () => {
    if (!attemptId || !command.trim()) return;
    const cmd = command.trim();
    setWorking('Running command...');
    setTerminalLines((prev) => [...prev, `$ ${cmd}`]);
    setCommand('');
    setCommandHistory((prev) => [cmd, ...prev.filter((c) => c !== cmd)].slice(0, 20));
    try {
      await persistDirty();
      const result = await featureDeploymentApi.runCommand(attemptId, cmd);
      setTerminalLines((prev) => [...prev, formatCommandOutput(result)]);
      if (result.exitCode !== 0) pushError(`Command failed (${result.exitCode ?? 'no exit code'}): ${cmd}`);
    } catch (e: any) {
      setTerminalLines((prev) => [...prev, `Error: ${e?.message || 'Command failed'}`]);
      pushError(e?.message || 'Command failed');
    } finally {
      setWorking('');
    }
  };

  const build = async () => {
    if (!attemptId) return;
    setPanelTab('build');
    setWorking('Building...');
    try {
      await persistDirty();
      const result: any = await featureDeploymentApi.build(attemptId);
      setBuildOutput(formatCommandOutput(result.build));
      if (result.build.exitCode !== 0) pushError(`Build failed with exit code ${result.build.exitCode ?? 'unknown'}`);
    } catch (e: any) {
      setBuildOutput(`Build failed to start: ${e?.message || 'error'}`);
      pushError(e?.message || 'Build failed');
    } finally {
      setWorking('');
    }
  };

  const runTests = async () => {
    if (!attemptId) return;
    setPanelTab('test');
    setWorking('Running tests...');
    try {
      await persistDirty();
      const result: any = await featureDeploymentApi.test(attemptId);
      setTestOutput(formatCommandOutput(result.test));
      if (result.test.exitCode !== 0) pushError(`Tests failed with exit code ${result.test.exitCode ?? 'unknown'}`);
    } catch (e: any) {
      setTestOutput(`Tests failed to start: ${e?.message || 'error'}`);
      pushError(e?.message || 'Test run failed');
    } finally {
      setWorking('');
    }
  };

  const loadPreviewLogs = async () => {
    if (!attemptId) return;
    try {
      const data = await featureDeploymentApi.previewLogs(attemptId);
      setAppLogs(data.logs || '(no application logs yet)');
    } catch (e: any) {
      setAppLogs(`Could not load logs: ${e?.message || 'error'}`);
    }
  };

  const startPreview = async () => {
    if (!attemptId) return;
    setPreviewLoading(true);
    try {
      await persistDirty();
      const result = await featureDeploymentApi.startPreview(attemptId);
      setPreview(result);
      if (result.started && result.token) {
        const path = result.previewPath || `/feature-deployment/preview/${result.token}/`;
        setPreviewUrl(`${apiBaseURL}${path}`);
        setPreviewKey((k) => k + 1);
        setPanelTab('logs');
        setTimeout(loadPreviewLogs, 800);
      } else {
        pushError(result.message || 'Preview could not start');
      }
    } catch (e: any) {
      pushError(e?.message || 'Preview failed');
    } finally {
      setPreviewLoading(false);
    }
  };

  const stopPreview = async () => {
    if (!attemptId) return;
    try {
      await featureDeploymentApi.stopPreview(attemptId);
      setPreview(null);
      setPreviewUrl('');
    } catch (e: any) {
      pushError(e?.message || 'Could not stop preview');
    }
  };

  const refreshPreview = async () => {
    setPreviewKey((k) => k + 1);
    await loadPreviewLogs();
  };

  const submit = async () => {
    if (!attemptId) return;
    if (!window.confirm('Submit the project for evaluation? You cannot edit it after submission.')) return;
    setWorking('Submitting and evaluating...');
    try {
      const ok = await persistDirty();
      if (!ok) {
        if (!window.confirm('Some changes may not be saved. Submit anyway?')) {
          setWorking('');
          return;
        }
      }
      const filesToSend = openFilesRef.current.map((f) => ({ path: f.path, content: f.content }));
      await featureDeploymentApi.submit(attemptId, filesToSend, {
        timeSpentSeconds: attempt ? Math.max(0, Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000)) : undefined,
      });
      navigate(`/feature-deployment/attempts/${attemptId}/result`);
    } catch (e: any) {
      pushError(e?.message || 'Submission failed');
      setWorking('');
    }
  };

  const exit = async () => {
    const dirty = openFilesRef.current.some((f) => f.content !== f.savedContent);
    if (dirty) await persistDirty();
    if (window.confirm('Exit the workspace? You can resume this attempt later before it expires.')) {
      navigate('/feature-deployment');
    }
  };

  const filteredFiles = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    return q ? files.filter((f) => f.toLowerCase().includes(q)) : files;
  }, [files, fileSearch]);

  const fileTree = useMemo(() => buildFileTree(files), [files]);
  const activeFile = openFiles.find((f) => f.path === activePath);
  const dirtyCount = openFiles.filter((f) => f.content !== f.savedContent).length;
  const saveLabel = saveStatus === 'saving' ? 'Saving...' : saveStatus === 'dirty' ? `Unsaved (${dirtyCount})` : saveStatus === 'error' ? 'Save failed' : lastSavedAt ? `Saved ${lastSavedAt}` : 'Saved';

  if (loading) return <div className="p-6">Loading workspace...</div>;
  if (error || !attempt) return <div className="p-6 text-red-600">{error || 'Attempt not found'}</div>;

  return (
    <div className="flex h-screen flex-col bg-background">
      <header className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <div className="mr-2 min-w-0">
          <div className="truncate text-sm font-semibold">{attempt.assessment?.title || 'Feature Deployment'}</div>
          <div className="truncate text-xs text-muted-foreground">{attempt.template?.name} · Attempt #{attempt.attemptNumber || 1}</div>
        </div>
        <div className={`flex items-center gap-1 rounded-md border px-2 py-1 text-sm font-mono ${remaining <= 300 ? 'border-red-400 text-red-600' : ''}`}>
          <Clock className="h-4 w-4" /> {formatClock(remaining)}
        </div>
        <span className={`hidden rounded px-2 py-1 text-xs sm:inline ${online ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>{online ? 'Connected' : 'Offline'}</span>
        <span className={`rounded px-2 py-1 text-xs ${saveStatus === 'error' ? 'bg-red-100 text-red-800' : saveStatus === 'dirty' ? 'bg-amber-100 text-amber-800' : 'bg-muted'}`}>{saveLabel}</span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button onClick={() => persistDirty()} disabled={saveStatus === 'saving'} className="flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted"><Save className="h-3.5 w-3.5" /> Save</button>
          <button onClick={() => { setMonacoTheme((t) => (t === 'vs-dark' ? 'light' : 'vs-dark')); }} className="rounded-md border px-2 py-1.5 text-xs hover:bg-muted">{monacoTheme === 'vs-dark' ? 'Light theme' : 'Dark theme'}</button>
          <button onClick={build} disabled={!!working} className="rounded-md border px-2 py-1.5 text-xs hover:bg-muted">Build</button>
          <button onClick={runTests} disabled={!!working} className="rounded-md border px-2 py-1.5 text-xs hover:bg-muted">Test</button>
          <button onClick={startPreview} disabled={previewLoading || !!working} className="flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted"><Play className="h-3.5 w-3.5" /> {preview?.started ? 'Restart preview' : 'Run preview'}</button>
          <button onClick={submit} disabled={!!working} className="rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground disabled:opacity-60">Submit</button>
          <button onClick={exit} className="rounded-md border px-2 py-1.5 text-xs hover:bg-muted">Exit</button>
        </div>
      </header>
      {working && <div className="border-b bg-muted px-3 py-1 text-xs text-muted-foreground">{working}</div>}

      <div className="flex min-h-0 flex-1">
        <aside className="flex min-h-0 flex-col border-r" style={{ width: leftWidth }}>
          <div className="flex flex-wrap items-center gap-1 border-b p-2">
            <button title="New file" onClick={createFile} className="rounded p-1 hover:bg-muted"><FilePlus className="h-4 w-4" /></button>
            <button title="New folder" onClick={createFolder} className="rounded p-1 hover:bg-muted"><FolderPlus className="h-4 w-4" /></button>
            <button title="Rename active file" onClick={renameActive} disabled={!activePath} className="rounded p-1 hover:bg-muted disabled:opacity-40"><Code2 className="h-4 w-4" /></button>
            <button title="Delete active file" onClick={deleteActive} disabled={!activePath} className="rounded p-1 text-red-600 hover:bg-muted disabled:opacity-40"><Trash2 className="h-4 w-4" /></button>
            <button title="Restore starter files" onClick={resetProject} className="rounded p-1 hover:bg-muted"><Eraser className="h-4 w-4" /></button>
          </div>
          <div className="p-2">
            <input value={fileSearch} onChange={(e) => setFileSearch(e.target.value)} placeholder="Search files" className="w-full rounded border bg-background px-2 py-1 text-xs" />
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-2 pb-2">
            {fileSearch.trim() ? (
              <div className="space-y-0.5">
                {filteredFiles.map((f) => (
                  <button key={f} onClick={() => openFile(f)} className={`block w-full truncate rounded px-1 py-0.5 text-left text-sm hover:bg-muted ${f === activePath ? 'bg-muted font-medium' : ''}`}>
                    {openFiles.find((o) => o.path === f && o.content !== o.savedContent) ? '● ' : ''}{f}
                  </button>
                ))}
              </div>
            ) : (
              <>
                <FileTreeNode tree={fileTree} />
                <div className="mt-2 border-t pt-2">
                  {files.map((f) => (
                    <button key={f} onClick={() => openFile(f)} className={`block w-full truncate rounded px-1 py-0.5 text-left text-xs hover:bg-muted ${f === activePath ? 'bg-muted font-medium' : ''}`}>
                      {openFiles.find((o) => o.path === f && o.content !== o.savedContent) ? '● ' : ''}{f}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </aside>
        <div className="w-1 cursor-col-resize bg-border/60 hover:bg-primary/40" onMouseDown={(e) => { dragRef.current = { side: 'left', startX: e.clientX, startWidth: leftWidth }; }} />

        <main className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center border-b bg-muted/30">
            <div className="flex min-w-0 flex-1 overflow-x-auto">
              {openFiles.map((f) => (
                <div key={f.path} className={`flex max-w-[220px] items-center gap-1 border-r px-2 py-1 text-xs ${f.path === activePath ? 'bg-background font-medium' : ''}`}>
                  <button className="truncate" onClick={() => setActivePath(f.path)} title={f.path}>
                    {f.content !== f.savedContent ? '● ' : ''}{f.path.split('/').pop()}
                  </button>
                  <button onClick={() => closeTab(f.path)} className="rounded p-0.5 hover:bg-muted"><X className="h-3 w-3" /></button>
                </div>
              ))}
            </div>
            <button
              title="Format document"
              onClick={() => editorRef.current?.getAction?.('editor.action.formatDocument')?.run?.()}
              className="border-l px-2 py-1 text-xs hover:bg-muted"
            >Format</button>
            <button title="Toggle preview" onClick={() => setShowPreview((v) => !v)} className="border-l px-2 py-1 hover:bg-muted">
              {showPreview ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
            </button>
          </div>
          <div className="min-h-0 flex-1">
            {activeFile ? (
              <Editor
                height="100%"
                path={activeFile.path}
                language={languageFor(activeFile.path)}
                theme={monacoTheme}
                value={activeFile.content}
                onChange={(v) => updateContent(v ?? '')}
                onMount={(editor) => { editorRef.current = editor; }}
                options={{
                  fontSize: 13,
                  minimap: { enabled: false },
                  automaticLayout: true,
                  tabSize: 2,
                  scrollBeyondLastLine: false,
                  wordWrap: 'off',
                  formatOnPaste: true,
                  find: { addExtraSpaceOnTop: false },
                }}
              />
            ) : (
              <div className="p-6 text-sm text-muted-foreground">Open a file from the explorer to start editing.</div>
            )}
          </div>

          <section className="flex h-56 flex-col border-t">
            <div className="flex items-center gap-1 overflow-x-auto border-b px-2">
              {([
                ['terminal', 'Terminal'], ['build', 'Build Output'], ['test', 'Test Results'], ['logs', 'Application Logs'], ['errors', `Errors (${errors.length})`], ['history', 'Execution History'],
              ] as Array<[PanelTab, string]>).map(([key, label]) => (
                <button key={key} onClick={() => { setPanelTab(key); if (key === 'logs') loadPreviewLogs(); }} className={`whitespace-nowrap border-b-2 px-2 py-1.5 text-xs ${panelTab === key ? 'border-primary font-medium' : 'border-transparent text-muted-foreground'}`}>{label}</button>
              ))}
              <button onClick={() => { setTerminalLines(['Feature Deployment terminal ready.']); setErrors([]); }} className="ml-auto text-xs text-muted-foreground hover:underline">Clear local output</button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-2 font-mono text-xs">
              {panelTab === 'terminal' && (
                <div className="space-y-1">
                  {terminalLines.map((line, i) => <pre key={i} className="whitespace-pre-wrap">{line}</pre>)}
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-muted-foreground">$</span>
                    <input
                      value={command}
                      onChange={(e) => setCommand(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') runCommand(); }}
                      placeholder="npm test"
                      className="flex-1 rounded border bg-background px-2 py-1 font-mono text-xs"
                    />
                    <button onClick={runCommand} disabled={!!working} className="rounded border px-2 py-1 hover:bg-muted">Run</button>
                  </div>
                  {commandHistory.length > 0 && (
                    <div className="pt-1 text-muted-foreground">Recent: {commandHistory.slice(0, 6).map((c) => <button key={c} onClick={() => setCommand(c)} className="mr-2 underline">{c}</button>)}</div>
                  )}
                </div>
              )}
              {panelTab === 'build' && <pre className="whitespace-pre-wrap">{buildOutput || 'Run Build to see output.'}</pre>}
              {panelTab === 'test' && <pre className="whitespace-pre-wrap">{testOutput || 'Run Test to see results.'}</pre>}
              {panelTab === 'logs' && (
                <div>
                  <button onClick={loadPreviewLogs} className="mb-2 rounded border px-2 py-1 hover:bg-muted">Refresh logs</button>
                  <pre className="whitespace-pre-wrap">{appLogs || 'Start the preview to see application logs.'}</pre>
                </div>
              )}
              {panelTab === 'errors' && (
                errors.length === 0 ? <div className="text-muted-foreground">No errors reported.</div> :
                  errors.map((e, i) => <div key={i} className="mb-1 flex gap-1 text-red-600"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{e}</div>)
              )}
              {panelTab === 'history' && (
                commandHistory.length === 0 ? <div className="text-muted-foreground">No commands run yet.</div> :
                  <div className="space-y-1">{commandHistory.map((c, i) => <div key={i}>{c}</div>)}</div>
              )}
            </div>
          </section>
        </main>

        {showPreview && (
          <>
            <div className="w-1 cursor-col-resize bg-border/60 hover:bg-primary/40" onMouseDown={(e) => { dragRef.current = { side: 'right', startX: e.clientX, startWidth: rightWidth }; }} />
            <aside className="flex min-h-0 flex-col border-l" style={{ width: rightWidth }}>
              <div className="flex items-center gap-1 border-b p-2 text-xs">
                <span className="font-semibold">Application Preview</span>
                <span className={`ml-auto rounded px-1.5 py-0.5 ${preview?.started ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-muted-foreground'}`}>{preview?.started ? 'Running' : 'Stopped'}</span>
              </div>
              <div className="flex flex-wrap gap-1 border-b p-2">
                <button onClick={startPreview} disabled={previewLoading} className="flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted"><Play className="h-3.5 w-3.5" /> Start</button>
                <button onClick={refreshPreview} disabled={!preview?.started} className="flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted disabled:opacity-40"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
                <button onClick={stopPreview} disabled={!preview?.started} className="flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted disabled:opacity-40"><Square className="h-3.5 w-3.5" /> Stop</button>
                <button onClick={() => previewUrl && window.open(previewUrl, '_blank', 'noopener,noreferrer')} disabled={!previewUrl} className="rounded border px-2 py-1 text-xs hover:bg-muted disabled:opacity-40">Open larger</button>
              </div>
              <div className="min-h-0 flex-1 bg-white">
                {preview?.started && previewUrl ? (
                  <iframe
                    key={previewKey}
                    title="Application preview"
                    src={previewUrl}
                    sandbox="allow-scripts allow-forms"
                    className="h-full w-full border-0"
                  />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-xs text-muted-foreground">
                    <Terminal className="h-6 w-6" />
                    <p>Start the preview to run the project on an isolated origin.</p>
                    {preview?.message && <p className="text-red-600">{preview.message}</p>}
                  </div>
                )}
              </div>
            </aside>
          </>
        )}
      </div>
    </div>
  );
}
export default FeatureDeploymentWorkspacePage;
