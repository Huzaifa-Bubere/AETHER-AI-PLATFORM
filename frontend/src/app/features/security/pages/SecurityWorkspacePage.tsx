import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import {
  AlertTriangle, BookOpen, Bot, CheckCircle2, ChevronDown, ChevronRight, Clock, Code2, Eraser, FilePlus, FolderPlus,
  PanelRightClose, PanelRightOpen, Play, Plus, RefreshCw, Save, Send, ShieldCheck, Terminal, Trash2, X, XCircle,
} from 'lucide-react';
import { securityApi } from '../services/security';
import { buildFileTree, emptyFinding, formatClock, formatCommandOutput, languageFor, SEC_AI_TYPES_BY_POLICY, SEC_CATEGORIES, categoryLabel } from '../utils';
import type { SecAiResponse, SecAttemptResponse, SecFinding, SecSecurityCheckResponse, SecSubmitResponse } from '../types';

interface OpenFile {
  path: string;
  content: string;
  savedContent: string;
}

type PanelTab = 'output' | 'test' | 'security' | 'problems' | 'history';
type RightTab = 'problem' | 'findings' | 'ai';

function FileTreeNode({ tree, activePath, dirtyPaths, onOpen, depth = 0 }: { tree: Record<string, any>; activePath: string; dirtyPaths: Set<string>; onOpen: (p: string) => void; depth?: number }) {
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const entries = Object.entries(tree).sort(([a, av], [b, bv]) => {
    const aDir = typeof av === 'object';
    const bDir = typeof bv === 'object';
    if (aDir !== bDir) return aDir ? -1 : 1;
    return a.localeCompare(b);
  });
  return (
    <div>
      {entries.map(([name, node]) => {
        const key = `${depth}/${name}`;
        if (typeof node === 'object') {
          const isOpen = !closed[key];
          return (
            <div key={key}>
              <button className="flex w-full items-center gap-1 rounded px-1 py-0.5 text-left text-sm hover:bg-muted" onClick={() => setClosed((p) => ({ ...p, [key]: isOpen }))}>
                {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                <span className="truncate">{name}</span>
              </button>
              {isOpen && <div className="ml-3 border-l pl-2"><FileTreeNode tree={node} activePath={activePath} dirtyPaths={dirtyPaths} onOpen={onOpen} depth={depth + 1} /></div>}
            </div>
          );
        }
        const filePath = String(node);
        const isDirty = dirtyPaths.has(filePath);
        const ext = filePath.split('.').pop() || '';
        return (
          <button key={key} onClick={() => onOpen(filePath)} title={filePath} className={`flex w-full items-center gap-1 truncate rounded px-1 py-0.5 text-left text-sm hover:bg-muted ${filePath === activePath ? 'bg-muted font-medium' : ''}`}>
            <Code2 className="h-3 w-3 shrink-0 text-muted-foreground" />
            <span className="truncate">{isDirty ? '● ' : ''}{name}</span>
            <span className="ml-auto text-[10px] text-muted-foreground">{ext}</span>
          </button>
        );
      })}
    </div>
  );
}

export function SecurityWorkspacePage() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const [attemptData, setAttemptData] = useState<SecAttemptResponse | null>(null);
  const [files, setFiles] = useState<string[]>([]);
  const [openFiles, setOpenFiles] = useState<OpenFile[]>([]);
  const [activePath, setActivePath] = useState('');
  const [findings, setFindings] = useState<SecFinding[]>([]);
  const [savedFindings, setSavedFindings] = useState('[]');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [lastSavedAt, setLastSavedAt] = useState('');
  const [remaining, setRemaining] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const [panelTab, setPanelTab] = useState<PanelTab>('output');
  const [rightTab, setRightTab] = useState<RightTab>('problem');
  const [showRight, setShowRight] = useState(true);
  const [runOutput, setRunOutput] = useState('');
  const [testOutput, setTestOutput] = useState('');
  const [securityOutput, setSecurityOutput] = useState('');
  const [securityCheck, setSecurityCheck] = useState<SecSecurityCheckResponse | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [working, setWorking] = useState('');
  const [fileSearch, setFileSearch] = useState('');
  const [monacoTheme, setMonacoTheme] = useState<'vs-dark' | 'light'>('vs-dark');
  const [leftWidth, setLeftWidth] = useState(240);
  const [rightWidth, setRightWidth] = useState(430);
  const [aiType, setAiType] = useState('concept');
  const [aiMessage, setAiMessage] = useState('');
  const [aiResponse, setAiResponse] = useState<SecAiResponse | null>(null);
  const [aiError, setAiError] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiUsed, setAiUsed] = useState(0);
  const [showHints, setShowHints] = useState(false);

  const editorRef = useRef<any>(null);
  const openFilesRef = useRef<OpenFile[]>([]);
  const findingsRef = useRef<SecFinding[]>([]);
  const persistedFindingsRef = useRef('[]');
  const savingRef = useRef(false);
  const deadlineRef = useRef(0);
  const dragRef = useRef<{ side: 'left' | 'right'; startX: number; startWidth: number } | null>(null);
  openFilesRef.current = openFiles;
  findingsRef.current = findings;
  persistedFindingsRef.current = savedFindings;

  const attempt = attemptData?.attempt || null;
  const currentTask = attemptData?.currentTask || null;
  const policyMode = attempt?.assessment?.aiAssistancePolicy?.mode || 'none';
  const aiOptions = SEC_AI_TYPES_BY_POLICY[policyMode] || [];
  const taskOrder = attempt?.currentTask || 1;
  const taskStatus = attempt ? (attempt.taskStatuses?.[String(taskOrder)] ?? (attempt.taskStatuses as any)?.[taskOrder]) : '';
  const editable = Boolean(attempt && attempt.status === 'IN_PROGRESS' && taskStatus === 'IN_PROGRESS' && remaining > 0);

  const pushError = (message: string) => setErrors((prev) => [`[${new Date().toLocaleTimeString()}] ${message}`, ...prev].slice(0, 100));

  const refreshFiles = useCallback(async () => {
    if (!attemptId) return [] as string[];
    const list: any = await securityApi.listFiles(attemptId);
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
      const file = await securityApi.readFile(attemptId, path);
      const content = String(file.content ?? '');
      setOpenFiles((prev) => (prev.some((f) => f.path === path) ? prev : [...prev, { path, content, savedContent: content }]));
      setActivePath(path);
    } catch (e: any) {
      pushError(e?.message || `Could not open ${path}`);
    }
  }, [attemptId]);

  const applyAttemptData = useCallback((data: SecAttemptResponse) => {
    setAttemptData(data);
    setAiUsed(Number(data.attempt.aiUsage?.count || 0));
    deadlineRef.current = Date.now() + Number(data.attempt.timeRemainingSeconds || 0) * 1000;
    setRemaining(Number(data.attempt.timeRemainingSeconds || 0));
    const incoming = Array.isArray(data.attempt.findings) ? data.attempt.findings : [];
    setFindings(incoming);
    setSavedFindings(JSON.stringify(incoming));
    if (data.attempt.status === 'EVALUATED') {
      navigate(`/security/attempts/${attemptId}/result`);
    }
  }, [attemptId, navigate]);

  const loadWorkspace = useCallback(async (openInitial = true) => {
    if (!attemptId) return;
    try {
      await securityApi.startWorkspace(attemptId).catch(() => undefined);
      const data = await securityApi.getAttempt(attemptId);
      applyAttemptData(data);
      setOpenFiles([]);
      setActivePath('');
      const list = await refreshFiles();
      if (openInitial) {
        const initial = list.find((f) => /readme\.md$/i.test(f)) || list.find((f) => /^src\//.test(f)) || list[0];
        if (initial) await openFile(initial);
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to load workspace');
    }
  }, [attemptId, applyAttemptData, refreshFiles, openFile]);

  useEffect(() => {
    void loadWorkspace().finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attemptId]);

  useEffect(() => {
    const timer = setInterval(() => {
      setRemaining(Math.max(0, Math.floor((deadlineRef.current - Date.now()) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
  }, []);

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      const dirtyFiles = openFilesRef.current.some((f) => f.content !== f.savedContent);
      const dirtyFindings = JSON.stringify(findingsRef.current) !== persistedFindingsRef.current;
      if (dirtyFiles || dirtyFindings) {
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
      if (dragRef.current.side === 'left') setLeftWidth(Math.min(440, Math.max(170, dragRef.current.startWidth + dx)));
      else setRightWidth(Math.min(760, Math.max(280, dragRef.current.startWidth - dx)));
    };
    const up = () => { dragRef.current = null; };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
  }, []);

  const persistDirty = useCallback(async (): Promise<boolean> => {
    if (!attemptId) return false;
    const dirty = openFilesRef.current.filter((f) => f.content !== f.savedContent);
    const findingsNow = findingsRef.current;
    const findingsDirty = JSON.stringify(findingsNow) !== persistedFindingsRef.current;
    if (dirty.length === 0 && !findingsDirty) {
      setSaveStatus('saved');
      return true;
    }
    if (!editable) {
      setSaveStatus('error');
      return false;
    }
    if (savingRef.current) return false;
    if (!navigator.onLine) {
      setSaveStatus('error');
      pushError('You are offline. Changes are kept in this tab but are not saved.');
      return false;
    }
    savingRef.current = true;
    setSaveStatus('saving');
    try {
      const res: any = await securityApi.saveFiles(
        attemptId,
        dirty.map((f) => ({ path: f.path, content: f.content })),
        {
          findings: findingsNow,
          timeSpentSeconds: attempt ? Math.max(0, Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000)) : undefined,
        },
      );
      const sent = new Map(dirty.map((f) => [f.path, f.content]));
      const sentFindings = JSON.stringify(findingsNow);
      setOpenFiles((prev) => prev.map((f) => (sent.has(f.path) ? { ...f, savedContent: sent.get(f.path) as string } : f)));
      setSavedFindings(sentFindings);
      persistedFindingsRef.current = sentFindings;
      setLastSavedAt(new Date(res?.savedAt || Date.now()).toLocaleTimeString());
      const remainingDirty = openFilesRef.current.some((f) => (sent.has(f.path) ? false : f.content !== f.savedContent)) || JSON.stringify(findingsRef.current) !== sentFindings;
      setSaveStatus(remainingDirty ? 'dirty' : 'saved');
      return true;
    } catch (e: any) {
      setSaveStatus('error');
      pushError(e?.message || 'Autosave failed');
      return false;
    } finally {
      savingRef.current = false;
    }
  }, [attemptId, attempt, editable]);

  const dirtyFiles = openFiles.some((f) => f.content !== f.savedContent);
  const dirtyFindings = JSON.stringify(findings) !== savedFindings;
  useEffect(() => {
    if (!dirtyFiles && !dirtyFindings) return;
    setSaveStatus('dirty');
    const timer = setTimeout(() => { if (editable) void persistDirty(); }, 1200);
    return () => clearTimeout(timer);
  }, [openFiles, findings, dirtyFiles, dirtyFindings, persistDirty, editable]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void persistDirty();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [persistDirty]);

  const updateContent = (value: string) => {
    if (!editable) return;
    setOpenFiles((prev) => prev.map((f) => (f.path === activePath ? { ...f, content: value } : f)));
  };

  const closeTab = (path: string) => {
    const file = openFilesRef.current.find((f) => f.path === path);
    if (file && file.content !== file.savedContent && !window.confirm('This file has unsaved changes. Close it anyway?')) return;
    setOpenFiles((prev) => {
      const next = prev.filter((f) => f.path !== path);
      if (activePath === path) setActivePath(next[0]?.path || '');
      return next;
    });
  };

  const createFile = async () => {
    if (!attemptId || !editable) return;
    const path = window.prompt('New file path (for example src/helper.js)');
    if (!path) return;
    try {
      await securityApi.createFile(attemptId, path.trim(), '');
      await refreshFiles();
      await openFile(path.trim());
    } catch (e: any) { pushError(e?.message || 'Could not create file'); }
  };

  const createFolder = async () => {
    if (!attemptId || !editable) return;
    const path = window.prompt('New folder path (for example src/security)');
    if (!path) return;
    try {
      await securityApi.createFolder(attemptId, path.trim());
      await refreshFiles();
    } catch (e: any) { pushError(e?.message || 'Could not create folder'); }
  };

  const renameActive = async () => {
    if (!attemptId || !activePath || !editable) return;
    const toPath = window.prompt('Rename or move file to', activePath);
    if (!toPath || toPath === activePath) return;
    try {
      await securityApi.renameFile(attemptId, activePath, toPath.trim());
      await refreshFiles();
      setOpenFiles((prev) => prev.map((f) => (f.path === activePath ? { ...f, path: toPath.trim() } : f)));
      setActivePath(toPath.trim());
    } catch (e: any) { pushError(e?.message || 'Could not rename file'); }
  };

  const deleteActive = async () => {
    if (!attemptId || !activePath || !editable) return;
    if (!window.confirm(`Delete ${activePath}?`)) return;
    try {
      await securityApi.deleteFile(attemptId, activePath);
      setOpenFiles((prev) => prev.filter((f) => f.path !== activePath));
      setActivePath('');
      await refreshFiles();
    } catch (e: any) { pushError(e?.message || 'Could not delete file'); }
  };

  const resetProject = async () => {
    if (!attemptId || !editable) return;
    if (!window.confirm('Restore the original vulnerable starter files and clear your current findings? Your changes for this task will be lost.')) return;
    try {
      setWorking('Resetting task...');
      await securityApi.reset(attemptId);
      setSecurityCheck(null);
      setSecurityOutput('');
      await loadWorkspace();
      setSaveStatus('saved');
    } catch (e: any) { pushError(e?.message || 'Reset failed'); } finally { setWorking(''); }
  };

  const runApplication = async () => {
    if (!attemptId || !editable) return;
    setPanelTab('output');
    setWorking('Running application...');
    try {
      await persistDirty();
      const data = await securityApi.run(attemptId, { target: 'build' });
      setRunOutput(formatCommandOutput(data.result));
      if (data.result?.exitCode !== 0) pushError(`Application build/run failed with exit code ${data.result?.exitCode ?? 'unknown'}`);
    } catch (e: any) {
      setRunOutput(`Run failed to start: ${e?.message || 'error'}`);
      pushError(e?.message || 'Run failed');
    } finally { setWorking(''); }
  };

  const runTests = async () => {
    if (!attemptId || !editable) return;
    setPanelTab('test');
    setWorking('Running tests...');
    try {
      await persistDirty();
      const data = await securityApi.run(attemptId, { target: 'test' });
      setTestOutput(formatCommandOutput(data.result));
      if (data.result?.exitCode !== 0) pushError(`Functional tests failed with exit code ${data.result?.exitCode ?? 'unknown'}`);
    } catch (e: any) {
      setTestOutput(`Tests failed to start: ${e?.message || 'error'}`);
      pushError(e?.message || 'Test run failed');
    } finally { setWorking(''); }
  };

  const runSecurityChecks = async () => {
    if (!attemptId || !editable) return;
    setPanelTab('security');
    setWorking('Running visible security checks...');
    try {
      await persistDirty();
      const data = await securityApi.securityCheck(attemptId);
      setSecurityCheck(data);
      setSecurityOutput(formatCommandOutput(data.result));
      if (!data.passed) pushError('One or more visible security checks failed.');
    } catch (e: any) {
      setSecurityOutput(`Security checks failed to start: ${e?.message || 'error'}`);
      pushError(e?.message || 'Security check run failed');
    } finally { setWorking(''); }
  };

  const askAi = async () => {
    if (!attemptId || aiLoading) return;
    setAiError('');
    if (!aiMessage.trim() && aiType !== 'code_review' && aiType !== 'findings_review') {
      setAiError('Describe what you need help with.');
      return;
    }
    setAiLoading(true);
    try {
      const activeFile = openFilesRef.current.find((f) => f.path === activePath);
      const res = await securityApi.aiAssist(attemptId, {
        type: aiType,
        message: aiMessage.trim(),
        filePath: activePath || undefined,
        code: activeFile?.content,
      });
      setAiResponse(res);
      setAiUsed(Number(res.usage?.used ?? aiUsed + 1));
    } catch (e: any) {
      setAiError(e?.message || 'AI assistance is unavailable');
    } finally { setAiLoading(false); }
  };

  const updateFinding = (index: number, key: keyof SecFinding, value: string) => {
    if (!editable) return;
    setFindings((prev) => prev.map((f, i) => (i === index ? { ...f, [key]: value } : f)));
  };
  const addFinding = () => {
    if (!editable) return;
    setFindings((prev) => [...prev, { ...emptyFinding(), vulnerabilityCategory: currentTask?.vulnerabilityCategory || '' }]);
  };
  const removeFinding = (index: number) => {
    if (!editable) return;
    setFindings((prev) => prev.filter((_, i) => i !== index));
  };

  const submitTask = async () => {
    if (!attemptId || !editable) return;
    const isFinal = taskOrder >= (attempt?.taskCount || 1);
    if (!isFinal) {
      if (!window.confirm('Submit this task? It will be evaluated and the next task will start in a fresh workspace.')) return;
    } else if (!window.confirm('Submit your final task? Your workspace will be evaluated and closed.')) {
      return;
    }
    setWorking('Submitting and evaluating...');
    try {
      const ok = await persistDirty();
      if (!ok && !window.confirm('Some changes may not be saved. Submit anyway?')) {
        setWorking('');
        return;
      }
      const filesToSend = openFilesRef.current.map((f) => ({ path: f.path, content: f.content }));
      const res: SecSubmitResponse = await securityApi.submitTask(attemptId, {
        files: filesToSend,
        findings: findingsRef.current,
        timeSpentSeconds: attempt ? Math.max(0, Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000)) : undefined,
      });
      if (res.final || res.attempt?.status === 'EVALUATED') {
        navigate(`/security/attempts/${attemptId}/result`);
        return;
      }
      setSecurityCheck(null);
      setSecurityOutput('');
      setTestOutput('');
      setRunOutput('');
      await loadWorkspace();
      setRightTab('problem');
      setPanelTab('history');
      pushError(`Task ${res.taskOrder} submitted. Task ${res.nextTaskOrder} is now active.`);
    } catch (e: any) {
      pushError(e?.message || 'Submission failed');
      window.alert(e?.message || 'Submission failed');
    } finally { setWorking(''); }
  };

  const exit = async () => {
    const dirty = openFilesRef.current.some((f) => f.content !== f.savedContent) || JSON.stringify(findingsRef.current) !== persistedFindingsRef.current;
    if (dirty && editable) await persistDirty();
    if (window.confirm('Exit the workspace? You can resume this attempt later before it expires.')) navigate('/security');
  };

  const filteredFiles = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    return q ? files.filter((f) => f.toLowerCase().includes(q)) : files;
  }, [files, fileSearch]);
  const fileTree = useMemo(() => buildFileTree(files), [files]);
  const dirtyPaths = useMemo(() => new Set(openFiles.filter((f) => f.content !== f.savedContent).map((f) => f.path)), [openFiles]);
  const activeFile = openFiles.find((f) => f.path === activePath);
  const dirtyCount = dirtyPaths.size + (dirtyFindings ? 1 : 0);
  const saveLabel = saveStatus === 'saving' ? 'Saving...' : saveStatus === 'dirty' ? `Unsaved (${dirtyCount})` : saveStatus === 'error' ? 'Save failed' : lastSavedAt ? `Saved ${lastSavedAt}` : 'Saved';

  if (loading) return <div className="p-6">Loading workspace...</div>;
  if (error || !attempt || !currentTask) return <div className="p-6 text-red-600">{error || 'Attempt not found'}</div>;

  return (
    <div className="flex h-screen flex-col bg-background">
      <header className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <div className="mr-2 min-w-0">
          <div className="truncate text-sm font-semibold">{attempt.assessment?.title || 'Security Round'}</div>
          <div className="truncate text-xs text-muted-foreground">Task {taskOrder} of {attempt.taskCount} · {currentTask.title} · Attempt #{attempt.attemptNumber}</div>
        </div>
        <span className="rounded bg-indigo-100 px-2 py-1 text-xs text-indigo-800">{categoryLabel(currentTask.vulnerabilityCategory)}</span>
        <span className="hidden rounded bg-muted px-2 py-1 text-xs md:inline">{currentTask.marks} marks</span>
        <div className={`flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-sm ${remaining <= 300 ? 'border-red-400 text-red-600' : ''}`}>
          <Clock className="h-4 w-4" /> {formatClock(remaining)}
        </div>
        <span className={`hidden rounded px-2 py-1 text-xs sm:inline ${online ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>{online ? 'Connected' : 'Offline'}</span>
        <span className={`rounded px-2 py-1 text-xs ${saveStatus === 'error' ? 'bg-red-100 text-red-800' : saveStatus === 'dirty' ? 'bg-amber-100 text-amber-800' : 'bg-muted'}`}>{saveLabel}</span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button onClick={() => persistDirty()} disabled={!editable || saveStatus === 'saving'} className="flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-40"><Save className="h-3.5 w-3.5" /> Save</button>
          <button onClick={() => setMonacoTheme((t) => (t === 'vs-dark' ? 'light' : 'vs-dark'))} className="rounded-md border px-2 py-1.5 text-xs hover:bg-muted">{monacoTheme === 'vs-dark' ? 'Light theme' : 'Dark theme'}</button>
          <button onClick={runApplication} disabled={!editable || !!working} className="flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-40"><Play className="h-3.5 w-3.5" /> Run Application</button>
          <button onClick={runTests} disabled={!editable || !!working} className="rounded-md border px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-40">Run Tests</button>
          <button onClick={runSecurityChecks} disabled={!editable || !!working} className="flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-40"><ShieldCheck className="h-3.5 w-3.5" /> Run Security Checks</button>
          <button onClick={submitTask} disabled={!editable || !!working} className="rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground disabled:opacity-50">
            {taskOrder >= (attempt.taskCount || 1) ? 'Submit Final Task' : 'Submit Task'}
          </button>
          <button onClick={exit} className="rounded-md border px-2 py-1.5 text-xs hover:bg-muted">Exit</button>
        </div>
      </header>
      <div className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
        <span>AI assistance: <strong>{attempt.assessment?.aiAssistancePolicy?.label || 'No AI assistance'}</strong></span>
        <span>· Requests used: {aiUsed} / {attempt.assessment?.aiAssistancePolicy?.maxRequests ?? 0}</span>
        <span>· Hidden security checks run only when you submit</span>
        {editable && <button onClick={resetProject} className="ml-auto flex items-center gap-1 rounded border px-2 py-0.5 hover:bg-muted"><Eraser className="h-3 w-3" /> Reset task</button>}
      </div>
      {working && <div className="border-b bg-muted px-3 py-1 text-xs text-muted-foreground">{working}</div>}
      {!editable && attempt.status === 'IN_PROGRESS' && (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {remaining <= 0 ? (
            <span>Time for this attempt has expired. The workspace can no longer be edited.</span>
          ) : (
            <>
              <span>This task is not editable in its current state.</span>
              <button onClick={() => loadWorkspace(false)} className="rounded border border-amber-400 px-2 py-0.5 hover:bg-amber-100"><RefreshCw className="mr-1 inline h-3 w-3" />Refresh status</button>
            </>
          )}
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <aside className="flex min-h-0 flex-col border-r" style={{ width: leftWidth }}>
          <div className="flex flex-wrap items-center gap-1 border-b p-2">
            <button title="New file" onClick={createFile} disabled={!editable} className="rounded p-1 hover:bg-muted disabled:opacity-40"><FilePlus className="h-4 w-4" /></button>
            <button title="New folder" onClick={createFolder} disabled={!editable} className="rounded p-1 hover:bg-muted disabled:opacity-40"><FolderPlus className="h-4 w-4" /></button>
            <button title="Rename active file" onClick={renameActive} disabled={!editable || !activePath} className="rounded p-1 hover:bg-muted disabled:opacity-40"><Code2 className="h-4 w-4" /></button>
            <button title="Delete active file" onClick={deleteActive} disabled={!editable || !activePath} className="rounded p-1 text-red-600 hover:bg-muted disabled:opacity-40"><Trash2 className="h-4 w-4" /></button>
          </div>
          <div className="p-2">
            <input value={fileSearch} onChange={(e) => setFileSearch(e.target.value)} placeholder="Search files by name" className="w-full rounded border bg-background px-2 py-1 text-xs" />
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-2 pb-2">
            {fileSearch.trim() ? (
              <div className="space-y-0.5">
                {filteredFiles.map((f) => (
                  <button key={f} onClick={() => openFile(f)} className={`block w-full truncate rounded px-1 py-0.5 text-left text-sm hover:bg-muted ${f === activePath ? 'bg-muted font-medium' : ''}`}>
                    {dirtyPaths.has(f) ? '● ' : ''}{f}
                  </button>
                ))}
              </div>
            ) : (
              <FileTreeNode tree={fileTree} activePath={activePath} dirtyPaths={dirtyPaths} onOpen={openFile} />
            )}
          </div>
        </aside>
        <div className="w-1 cursor-col-resize bg-border/60 hover:bg-primary/40" onMouseDown={(e) => { dragRef.current = { side: 'left', startX: e.clientX, startWidth: leftWidth }; }} />

        <main className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center border-b bg-muted/30">
            <div className="flex min-w-0 flex-1 overflow-x-auto">
              {openFiles.map((f) => (
                <div key={f.path} className={`flex max-w-[220px] items-center gap-1 border-r px-2 py-1 text-xs ${f.path === activePath ? 'bg-background font-medium' : ''}`}>
                  <button className="truncate" onClick={() => setActivePath(f.path)} title={f.path}>{f.content !== f.savedContent ? '● ' : ''}{f.path.split('/').pop()}</button>
                  <button onClick={() => closeTab(f.path)} className="rounded p-0.5 hover:bg-muted"><X className="h-3 w-3" /></button>
                </div>
              ))}
            </div>
            <button title="Format document" onClick={() => editorRef.current?.getAction?.('editor.action.formatDocument')?.run?.()} className="border-l px-2 py-1 text-xs hover:bg-muted">Format</button>
            <button title="Toggle right panel" onClick={() => setShowRight((v) => !v)} className="border-l px-2 py-1 hover:bg-muted">
              {showRight ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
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
                  readOnly: !editable,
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
                ['output', 'Run Output'], ['test', 'Test Results'], ['security', 'Security Checks'], ['problems', `Problems (${errors.length})`], ['history', `Submission History (${attemptData?.submissions?.length || 0})`],
              ] as Array<[PanelTab, string]>).map(([key, label]) => (
                <button key={key} onClick={() => setPanelTab(key)} className={`whitespace-nowrap border-b-2 px-2 py-1.5 text-xs ${panelTab === key ? 'border-primary font-medium' : 'border-transparent text-muted-foreground'}`}>{label}</button>
              ))}
              <button onClick={() => { setRunOutput(''); setTestOutput(''); setSecurityOutput(''); setSecurityCheck(null); setErrors([]); }} className="ml-auto whitespace-nowrap text-xs text-muted-foreground hover:underline">Clear local output</button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-2 font-mono text-xs">
              {panelTab === 'output' && <pre className="whitespace-pre-wrap">{runOutput || 'Use Run Application to build/start the local project and see output here.'}</pre>}
              {panelTab === 'test' && <pre className="whitespace-pre-wrap">{testOutput || 'Use Run Tests to run the visible functional tests.'}</pre>}
              {panelTab === 'security' && (
                <div className="space-y-2 font-sans">
                  {securityCheck ? (
                    <>
                      <div className={`flex items-center gap-2 rounded border p-2 text-xs ${securityCheck.passed ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-red-300 bg-red-50 text-red-800'}`}>
                        {securityCheck.passed ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                        <span>{securityCheck.passed ? 'All visible security checks passed.' : 'Some visible security checks failed.'}</span>
                      </div>
                      <div className="space-y-1">
                        {(securityCheck.checks || []).map((c) => (
                          <div key={c.id} className="flex items-center justify-between gap-2 rounded border px-2 py-1 text-xs">
                            <span>{c.title || c.id}</span>
                            <span className={c.passed ? 'text-emerald-700' : 'text-red-700'}>{c.passed ? 'PASS' : 'FAIL'}</span>
                          </div>
                        ))}
                      </div>
                      <pre className="whitespace-pre-wrap rounded bg-muted p-2 font-mono">{securityOutput}</pre>
                      {securityCheck.note && <div className="text-[11px] text-muted-foreground">{securityCheck.note}</div>}
                    </>
                  ) : (
                    <pre className="whitespace-pre-wrap font-mono">{securityOutput || 'Use Run Security Checks to run the visible security checks. Hidden checks run only during evaluation.'}</pre>
                  )}
                </div>
              )}
              {panelTab === 'problems' && (
                errors.length === 0 ? <div className="text-muted-foreground">No problems reported.</div> :
                  errors.map((e, i) => <div key={i} className="mb-1 flex gap-1 text-red-600"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{e}</div>)
              )}
              {panelTab === 'history' && (
                <div className="space-y-3 font-sans">
                  {(attemptData?.submissions || []).length === 0 ? <div className="text-muted-foreground">No task submissions yet.</div> : (
                    <table className="w-full text-left text-xs">
                      <thead><tr className="text-muted-foreground"><th className="p-1">Task</th><th className="p-1">Submitted</th><th className="p-1">Status</th><th className="p-1">Score</th></tr></thead>
                      <tbody>
                        {(attemptData?.submissions || []).map((s: any) => (
                          <tr key={String(s._id)} className="border-t">
                            <td className="p-1">Task {s.taskOrder}</td>
                            <td className="p-1">{s.submittedAt ? new Date(s.submittedAt).toLocaleString() : '—'}</td>
                            <td className="p-1">{s.evaluationStatus}</td>
                            <td className="p-1">{s.evaluationResult ? `${s.evaluationResult.totalScore}/${s.evaluationResult.maxMarks}` : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>
          </section>
        </main>

        {showRight && (
          <>
            <div className="w-1 cursor-col-resize bg-border/60 hover:bg-primary/40" onMouseDown={(e) => { dragRef.current = { side: 'right', startX: e.clientX, startWidth: rightWidth }; }} />
            <aside className="flex min-h-0 flex-col border-l" style={{ width: rightWidth }}>
              <div className="flex items-center gap-1 overflow-x-auto border-b p-2 text-xs">
                {([
                  ['problem', 'Problem Statement', BookOpen],
                  ['findings', `Findings (${findings.length})`, AlertTriangle],
                  ['ai', 'AI Assistant', Bot],
                ] as Array<[RightTab, string, any]>).map(([key, label, Icon]) => (
                  <button key={key} onClick={() => setRightTab(key)} className={`flex items-center gap-1 rounded px-2 py-1 ${rightTab === key ? 'bg-muted font-medium' : 'text-muted-foreground hover:bg-muted/60'}`}>
                    <Icon className="h-3.5 w-3.5" /> {label}
                  </button>
                ))}
              </div>

              {rightTab === 'problem' && (
                <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3 text-sm">
                  <div>
                    <h3 className="font-semibold">Task {currentTask.order}: {currentTask.title}</h3>
                    <p className="text-xs text-muted-foreground">{currentTask.marks} marks · {currentTask.timeAllocationMinutes} min · {currentTask.difficulty} · {currentTask.programmingLanguage}</p>
                  </div>
                  {attempt.assessment?.scenario && (
                    <div>
                      <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Scenario</h4>
                      <p className="whitespace-pre-wrap text-xs text-muted-foreground">{attempt.assessment.scenario}</p>
                    </div>
                  )}
                  {attempt.assessment?.securityObjective && (
                    <div>
                      <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Security objective</h4>
                      <p className="whitespace-pre-wrap text-xs text-muted-foreground">{attempt.assessment.securityObjective}</p>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1 text-xs">
                    <span className="rounded bg-indigo-100 px-2 py-0.5 text-indigo-800">{currentTask.vulnerabilityType || categoryLabel(currentTask.vulnerabilityCategory)}</span>
                    {currentTask.riskLevel && <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-900">Risk: {currentTask.riskLevel}</span>}
                  </div>
                  <div>
                    <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Instructions</h4>
                    <p className="whitespace-pre-wrap text-xs text-muted-foreground">{currentTask.instructions}</p>
                  </div>
                  <div>
                    <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Expected behavior</h4>
                    <p className="whitespace-pre-wrap text-xs text-muted-foreground">{currentTask.expectedBehavior}</p>
                  </div>
                  {(currentTask.hints || []).length > 0 && (
                    <div>
                      <button onClick={() => setShowHints((v) => !v)} className="text-xs font-semibold underline">{showHints ? 'Hide hints' : 'Show hints'}</button>
                      {showHints && <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">{currentTask.hints.map((h) => <li key={h}>{h}</li>)}</ul>}
                    </div>
                  )}
                  <div>
                    <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Allowed tools</h4>
                    <div className="flex flex-wrap gap-1 text-xs">{(currentTask.allowedTools || ['node']).map((t) => <span key={t} className="rounded bg-muted px-2 py-0.5 font-mono">{t}</span>)}</div>
                  </div>
                  <div>
                    <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Visible checks</h4>
                    <ul className="space-y-1 text-xs">
                      {(currentTask.visibleTests || []).map((v) => <li key={v.testName} className="rounded border p-1.5"><span className="font-mono">{v.path}</span> · {v.testCategory}</li>)}
                    </ul>
                    <p className="mt-1 text-[11px] text-muted-foreground">Hidden security checks: {currentTask.hiddenTestCount}. They run only when you submit.</p>
                  </div>
                  <div>
                    <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Submission requirements</h4>
                    <ul className="list-disc pl-5 text-xs text-muted-foreground">{(currentTask.submissionRequirements || []).map((s) => <li key={s}>{s}</li>)}</ul>
                  </div>
                </div>
              )}

              {rightTab === 'findings' && (
                <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3 text-sm">
                  <div className="rounded border bg-muted/40 p-2 text-xs">
                    {currentTask.findingsRequired ? 'Findings are required for this task. Record the vulnerability, root cause, impact and remediation.' : 'Findings are optional for this task, but they help document your analysis.'}
                  </div>
                  <button onClick={addFinding} disabled={!editable} className="flex w-full items-center justify-center gap-1 rounded-md border px-3 py-2 text-xs hover:bg-muted disabled:opacity-40"><Plus className="h-3.5 w-3.5" /> Add finding</button>
                  {findings.length === 0 && <div className="text-xs text-muted-foreground">No findings recorded yet.</div>}
                  {findings.map((f, i) => (
                    <div key={i} className="space-y-2 rounded border p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">Finding {i + 1}</span>
                        <button onClick={() => removeFinding(i)} disabled={!editable} className="rounded p-1 text-red-600 hover:bg-muted disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                      <label className="block">Vulnerability category
                        <select value={f.vulnerabilityCategory} onChange={(e) => updateFinding(i, 'vulnerabilityCategory', e.target.value)} disabled={!editable} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-xs">
                          <option value="">Select category</option>
                          <option value={currentTask.vulnerabilityCategory}>{categoryLabel(currentTask.vulnerabilityCategory)}</option>
                          {SEC_CATEGORIES.map(([c]) => c).filter((c) => c !== currentTask.vulnerabilityCategory).map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}
                        </select>
                      </label>
                      <label className="block">Affected file
                        <input value={f.affectedFile} onChange={(e) => updateFinding(i, 'affectedFile', e.target.value)} disabled={!editable} placeholder="src/app.js" className="mt-1 w-full rounded border bg-background px-2 py-1.5 font-mono text-xs" />
                      </label>
                      <label className="block">Affected code location
                        <input value={f.affectedLocation} onChange={(e) => updateFinding(i, 'affectedLocation', e.target.value)} disabled={!editable} placeholder="function name or line" className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-xs" />
                      </label>
                      <label className="block">Root cause
                        <textarea rows={3} value={f.rootCause} onChange={(e) => updateFinding(i, 'rootCause', e.target.value)} disabled={!editable} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-xs" />
                      </label>
                      <label className="block">Security impact
                        <textarea rows={2} value={f.securityImpact} onChange={(e) => updateFinding(i, 'securityImpact', e.target.value)} disabled={!editable} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-xs" />
                      </label>
                      <label className="block">Proposed remediation
                        <textarea rows={3} value={f.proposedRemediation} onChange={(e) => updateFinding(i, 'proposedRemediation', e.target.value)} disabled={!editable} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-xs" />
                      </label>
                    </div>
                  ))}
                </div>
              )}

              {rightTab === 'ai' && (
                <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3 text-sm">
                  {policyMode === 'none' ? (
                    <div className="rounded border p-3 text-xs text-muted-foreground">AI assistance is disabled for this assessment. You must solve the task without AI help.</div>
                  ) : (
                    <>
                      <div className="rounded border bg-muted/40 p-2 text-xs">
                        <strong>Policy:</strong> {attempt.assessment?.aiAssistancePolicy?.label || policyMode}. AI gives guidance only and never completes the task for you. AI output never changes your score.
                      </div>
                      <div className="text-xs text-muted-foreground">Requests used: {aiUsed} / {attempt.assessment?.aiAssistancePolicy?.maxRequests ?? 0}</div>
                      <label className="block text-xs">
                        Assistance type
                        <select value={aiType} onChange={(e) => setAiType(e.target.value)} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm">
                          {aiOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                      </label>
                      <label className="block text-xs">
                        Attached file
                        <div className="mt-1 truncate rounded border bg-muted px-2 py-1 font-mono">{activePath || 'No file open'}</div>
                      </label>
                      <label className="block text-xs">
                        Your question or error message
                        <textarea rows={4} value={aiMessage} onChange={(e) => setAiMessage(e.target.value)} placeholder="Paste an error or describe what you are trying to understand" className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" />
                      </label>
                      <button onClick={askAi} disabled={aiLoading || !editable || aiUsed >= (attempt.assessment?.aiAssistancePolicy?.maxRequests ?? 0)} className="flex w-full items-center justify-center gap-1 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-50">
                        <Send className="h-4 w-4" /> {aiLoading ? 'Thinking...' : 'Ask AI Assistant'}
                      </button>
                      {aiError && <div className="rounded border border-red-300 bg-red-50 p-2 text-xs text-red-700">{aiError}</div>}
                      {aiResponse && (
                        <div className="space-y-2 rounded border p-3 text-sm">
                          <div className="flex items-center gap-1 text-xs font-medium text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> {aiResponse.policyLabel}</div>
                          <p className="whitespace-pre-wrap">{aiResponse.answer}</p>
                          {aiResponse.hints?.length > 0 && (
                            <div><div className="text-xs font-semibold">Hints</div><ul className="list-disc pl-5 text-xs">{aiResponse.hints.map((h) => <li key={h}>{h}</li>)}</ul></div>
                          )}
                          {aiResponse.nextSteps?.length > 0 && (
                            <div><div className="text-xs font-semibold">Next steps</div><ul className="list-disc pl-5 text-xs">{aiResponse.nextSteps.map((h) => <li key={h}>{h}</li>)}</ul></div>
                          )}
                          <p className="text-xs text-muted-foreground">{aiResponse.disclaimer}</p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </aside>
          </>
        )}
      </div>
    </div>
  );
}

export default SecurityWorkspacePage;
