import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import {
  AlertTriangle, Bot, CheckCircle2, ChevronDown, ChevronRight, Clock, Code2, Eraser, FilePlus, FolderPlus,
  PanelRightClose, PanelRightOpen, Play, RefreshCw, Save, Send, Square, Terminal, Trash2, X, Eye, BookOpen,
} from 'lucide-react';
import { aiCodingApi } from '../services/aiCoding';
import { apiBaseURL } from '../../../services/http';
import { buildFileTree, formatClock, formatCommandOutput, languageFor, stageLabel, stageStatusLabel } from '../utils';
import type { AcAiResponse, AcPreviewStart, AcStageResponse, AcSubmitResponse } from '../types';

interface OpenFile {
  path: string;
  content: string;
  savedContent: string;
}

type PanelTab = 'terminal' | 'build' | 'test' | 'logs' | 'problems' | 'history';
type RightTab = 'instructions' | 'preview' | 'ai';

const AI_TYPES_BY_POLICY: Record<string, Array<[string, string]>> = {
  none: [],
  concepts: [['concept', 'Conceptual hint'], ['file_explanation', 'Explain a project file']],
  error_explanation: [['error_explanation', 'Explain an error'], ['file_explanation', 'Explain a project file']],
  code_review: [['code_review', 'Review code'], ['error_explanation', 'Explain an error'], ['concept', 'Conceptual hint'], ['file_explanation', 'Explain a file'], ['edge_cases', 'Identify edge cases']],
  full: [['concept', 'Conceptual hint'], ['error_explanation', 'Explain an error'], ['debugging_approach', 'Debugging approach'], ['file_explanation', 'Explain a project file'], ['code_review', 'Review code'], ['edge_cases', 'Identify edge cases']],
};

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

export function AiCodingWorkspacePage() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const [stageData, setStageData] = useState<AcStageResponse | null>(null);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [files, setFiles] = useState<string[]>([]);
  const [openFiles, setOpenFiles] = useState<OpenFile[]>([]);
  const [activePath, setActivePath] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [lastSavedAt, setLastSavedAt] = useState('');
  const [remaining, setRemaining] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const [panelTab, setPanelTab] = useState<PanelTab>('terminal');
  const [rightTab, setRightTab] = useState<RightTab>('instructions');
  const [showRight, setShowRight] = useState(true);
  const [terminalLines, setTerminalLines] = useState<string[]>(['AI Coding Round terminal ready. Only approved commands are allowed.']);
  const [command, setCommand] = useState('');
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [runHistory, setRunHistory] = useState<string[]>([]);
  const [buildOutput, setBuildOutput] = useState('');
  const [testOutput, setTestOutput] = useState('');
  const [appLogs, setAppLogs] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [preview, setPreview] = useState<AcPreviewStart | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewKey, setPreviewKey] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [fileSearch, setFileSearch] = useState('');
  const [working, setWorking] = useState('');
  const [monacoTheme, setMonacoTheme] = useState<'vs-dark' | 'light'>('vs-dark');
  const [leftWidth, setLeftWidth] = useState(250);
  const [rightWidth, setRightWidth] = useState(400);
  const [aiType, setAiType] = useState('concept');
  const [aiMessage, setAiMessage] = useState('');
  const [aiResponse, setAiResponse] = useState<AcAiResponse | null>(null);
  const [aiError, setAiError] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiUsed, setAiUsed] = useState(0);

  const editorRef = useRef<any>(null);
  const openFilesRef = useRef<OpenFile[]>([]);
  const savingRef = useRef(false);
  const deadlineRef = useRef(0);
  const dragRef = useRef<{ side: 'left' | 'right'; startX: number; startWidth: number } | null>(null);
  openFilesRef.current = openFiles;

  const attempt = stageData?.attempt || null;
  const policyMode = attempt?.assessment?.aiAssistancePolicy?.mode || 'none';
  const aiOptions = AI_TYPES_BY_POLICY[policyMode] || [];
  const stageNumber = attempt?.currentStage || 1;
  const stageStatus = attempt ? (attempt.stageStatuses?.[String(stageNumber)] ?? (attempt.stageStatuses as any)?.[stageNumber]) : '';
  const awaitingApproval = Boolean(stageData?.awaitingApproval);
  const editable = Boolean(attempt && attempt.status === 'IN_PROGRESS' && stageStatus === 'IN_PROGRESS' && remaining > 0);
  const activeStage = stageData?.activeStage || null;

  const pushError = (message: string) => setErrors((prev) => [`[${new Date().toLocaleTimeString()}] ${message}`, ...prev].slice(0, 100));

  const refreshFiles = useCallback(async () => {
    if (!attemptId) return [] as string[];
    const list: any = await aiCodingApi.listFiles(attemptId);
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
      const file = await aiCodingApi.readFile(attemptId, path);
      const content = String(file.content ?? '');
      setOpenFiles((prev) => (prev.some((f) => f.path === path) ? prev : [...prev, { path, content, savedContent: content }]));
      setActivePath(path);
    } catch (e: any) {
      pushError(e?.message || `Could not open ${path}`);
    }
  }, [attemptId]);

  const applyStageData = useCallback(async (data: AcStageResponse) => {
    setStageData(data);
    setAiUsed(Number(data.attempt.aiUsage?.count || 0));
    deadlineRef.current = Date.now() + Number(data.attempt.timeRemainingSeconds || 0) * 1000;
    setRemaining(Number(data.attempt.timeRemainingSeconds || 0));
    if (data.attempt.status === 'EVALUATED') {
      navigate(`/ai-coding/attempts/${attemptId}/result`);
    }
  }, [attemptId, navigate]);

  const loadStage = useCallback(async (options: { openInitial?: boolean } = {}) => {
    if (!attemptId) return;
    try {
      await aiCodingApi.startWorkspace(attemptId).catch(() => undefined);
      const [data, attemptData] = await Promise.all([aiCodingApi.getStage(attemptId), aiCodingApi.getAttempt(attemptId)]);
      await applyStageData(data);
      setSubmissions(attemptData.submissions || []);
      const list = await refreshFiles();
      if (options.openInitial !== false) {
        const initial = list.find((f) => /readme\.md$/i.test(f)) || list.find((f) => /package\.json$/.test(f)) || list[0];
        if (initial) await openFile(initial);
      }
      setLoading(false);
    } catch (e: any) {
      setError(e?.message || 'Failed to load workspace');
      setLoading(false);
    }
  }, [attemptId, applyStageData, refreshFiles, openFile]);

  useEffect(() => {
    void loadStage();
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
      if (dragRef.current.side === 'left') setLeftWidth(Math.min(460, Math.max(170, dragRef.current.startWidth + dx)));
      else setRightWidth(Math.min(760, Math.max(260, dragRef.current.startWidth - dx)));
    };
    const up = () => { dragRef.current = null; };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
  }, []);

  const persistDirty = useCallback(async (): Promise<boolean> => {
    if (!attemptId) return false;
    const dirty = openFilesRef.current.filter((f) => f.content !== f.savedContent);
    if (dirty.length === 0) {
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
      const res: any = await aiCodingApi.saveFiles(
        attemptId,
        dirty.map((f) => ({ path: f.path, content: f.content })),
        { timeSpentSeconds: attempt ? Math.max(0, Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000)) : undefined },
      );
      const sent = new Map(dirty.map((f) => [f.path, f.content]));
      setOpenFiles((prev) => prev.map((f) => (sent.has(f.path) ? { ...f, savedContent: sent.get(f.path) as string } : f)));
      setLastSavedAt(new Date(res?.savedAt || Date.now()).toLocaleTimeString());
      const remainingDirty = openFilesRef.current.some((f) => (sent.has(f.path) ? false : f.content !== f.savedContent));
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

  useEffect(() => {
    const dirty = openFiles.some((f) => f.content !== f.savedContent);
    if (!dirty) return;
    setSaveStatus('dirty');
    const timer = setTimeout(() => { if (editable) void persistDirty(); }, 1200);
    return () => clearTimeout(timer);
  }, [openFiles, persistDirty, editable]);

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
    const path = window.prompt('New file path (for example src/feature.js)');
    if (!path) return;
    try {
      await aiCodingApi.createFile(attemptId, path.trim(), '');
      await refreshFiles();
      await openFile(path.trim());
    } catch (e: any) { pushError(e?.message || 'Could not create file'); }
  };

  const createFolder = async () => {
    if (!attemptId || !editable) return;
    const path = window.prompt('New folder path (for example src/analytics)');
    if (!path) return;
    try {
      await aiCodingApi.createFolder(attemptId, path.trim());
      await refreshFiles();
    } catch (e: any) { pushError(e?.message || 'Could not create folder'); }
  };

  const renameActive = async () => {
    if (!attemptId || !activePath || !editable) return;
    const toPath = window.prompt('Rename or move file to', activePath);
    if (!toPath || toPath === activePath) return;
    try {
      await aiCodingApi.renameFile(attemptId, activePath, toPath.trim());
      await refreshFiles();
      setOpenFiles((prev) => prev.map((f) => (f.path === activePath ? { ...f, path: toPath.trim() } : f)));
      setActivePath(toPath.trim());
    } catch (e: any) { pushError(e?.message || 'Could not rename file'); }
  };

  const deleteActive = async () => {
    if (!attemptId || !activePath || !editable) return;
    if (!window.confirm(`Delete ${activePath}?`)) return;
    try {
      await aiCodingApi.deleteFile(attemptId, activePath);
      setOpenFiles((prev) => prev.filter((f) => f.path !== activePath));
      setActivePath('');
      await refreshFiles();
    } catch (e: any) { pushError(e?.message || 'Could not delete file'); }
  };

  const resetProject = async () => {
    if (!attemptId || !editable) return;
    const message = stageNumber === 2
      ? 'Reset the workspace to your Stage 1 submitted project? Stage 2 changes will be lost.'
      : 'Restore the original starter project? Your current changes will be lost.';
    if (!window.confirm(message)) return;
    try {
      setWorking('Resetting project...');
      await aiCodingApi.reset(attemptId);
      setOpenFiles([]);
      setActivePath('');
      const list = await refreshFiles();
      setSaveStatus('saved');
      const first = list.find((f) => /readme\.md$/i.test(f)) || list[0];
      if (first) await openFile(first);
    } catch (e: any) { pushError(e?.message || 'Reset failed'); } finally { setWorking(''); }
  };

  const runCommand = async () => {
    if (!attemptId || !command.trim() || !editable) return;
    const cmd = command.trim();
    setWorking('Running command...');
    setTerminalLines((prev) => [...prev, `$ ${cmd}`]);
    setCommand('');
    setCommandHistory((prev) => [cmd, ...prev.filter((c) => c !== cmd)].slice(0, 20));
    try {
      await persistDirty();
      const data: any = await aiCodingApi.run(attemptId, { target: 'command', command: cmd });
      const output = formatCommandOutput(data.result);
      setTerminalLines((prev) => [...prev, output]);
      setRunHistory((prev) => [`${new Date().toLocaleTimeString()} · ${cmd} · exit ${data.result?.exitCode ?? 'n/a'}`, ...prev].slice(0, 30));
      if (data.result?.exitCode !== 0) pushError(`Command failed (${data.result?.exitCode ?? 'no exit code'}): ${cmd}`);
    } catch (e: any) {
      setTerminalLines((prev) => [...prev, `Error: ${e?.message || 'Command failed'}`]);
      pushError(e?.message || 'Command failed');
    } finally { setWorking(''); }
  };

  const build = async () => {
    if (!attemptId || !editable) return;
    setPanelTab('build');
    setWorking('Building project...');
    try {
      await persistDirty();
      const data: any = await aiCodingApi.run(attemptId, { target: 'build' });
      setBuildOutput(formatCommandOutput(data.build));
      setRunHistory((prev) => [`${new Date().toLocaleTimeString()} · build · exit ${data.build?.exitCode ?? 'n/a'}`, ...prev].slice(0, 30));
      if (data.build?.exitCode !== 0) pushError(`Build failed with exit code ${data.build?.exitCode ?? 'unknown'}`);
    } catch (e: any) {
      setBuildOutput(`Build failed to start: ${e?.message || 'error'}`);
      pushError(e?.message || 'Build failed');
    } finally { setWorking(''); }
  };

  const runTests = async () => {
    if (!attemptId || !editable) return;
    setPanelTab('test');
    setWorking('Running tests...');
    try {
      await persistDirty();
      const data = await aiCodingApi.test(attemptId);
      setTestOutput(formatCommandOutput(data.test));
      setRunHistory((prev) => [`${new Date().toLocaleTimeString()} · test · exit ${data.test?.exitCode ?? 'n/a'}`, ...prev].slice(0, 30));
      if (data.test?.exitCode !== 0) pushError(`Tests failed with exit code ${data.test?.exitCode ?? 'unknown'}`);
    } catch (e: any) {
      setTestOutput(`Tests failed to start: ${e?.message || 'error'}`);
      pushError(e?.message || 'Test run failed');
    } finally { setWorking(''); }
  };

  const loadPreviewLogs = async () => {
    if (!attemptId) return;
    try {
      const data = await aiCodingApi.previewLogs(attemptId);
      setAppLogs(data.logs || '(no application logs yet)');
    } catch (e: any) { setAppLogs(`Could not load logs: ${e?.message || 'error'}`); }
  };

  const startPreview = async () => {
    if (!attemptId || !editable) return;
    setPreviewLoading(true);
    try {
      await persistDirty();
      const result = await aiCodingApi.startPreview(attemptId);
      setPreview(result);
      if (result.started && result.token) {
        const path = result.previewPath || `/api/ai-coding/preview/${result.token}/`;
        setPreviewUrl(`${apiBaseURL}${path}`);
        setPreviewKey((k) => k + 1);
        setRightTab('preview');
        setTimeout(loadPreviewLogs, 800);
      } else {
        pushError(result.message || 'Preview could not start');
      }
    } catch (e: any) { pushError(e?.message || 'Preview failed'); } finally { setPreviewLoading(false); }
  };

  const stopPreview = async () => {
    if (!attemptId) return;
    try {
      await aiCodingApi.stopPreview(attemptId);
      setPreview(null);
      setPreviewUrl('');
    } catch (e: any) { pushError(e?.message || 'Could not stop preview'); }
  };

  const askAi = async () => {
    if (!attemptId || aiLoading) return;
    setAiError('');
    if (!aiMessage.trim() && aiType !== 'code_review' && aiType !== 'file_explanation') {
      setAiError('Describe what you need help with.');
      return;
    }
    setAiLoading(true);
    try {
      const activeFile = openFilesRef.current.find((f) => f.path === activePath);
      const res = await aiCodingApi.aiAssist(attemptId, {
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

  const submitStage = async () => {
    if (!attemptId || !editable) return;
    const isFinal = !stageData?.stage2Enabled || stageNumber === 2;
    const text = isFinal
      ? 'Submit this stage as your final submission? Your project will be evaluated and you cannot edit it after submission.'
      : 'Submit Stage 1 for evaluation? Stage 1 repairs are kept for Stage 2. You cannot edit Stage 1 after submission.';
    if (!window.confirm(text)) return;
    setWorking('Submitting and evaluating...');
    try {
      const ok = await persistDirty();
      if (!ok && !window.confirm('Some changes may not be saved. Submit anyway?')) {
        setWorking('');
        return;
      }
      const filesToSend = openFilesRef.current.map((f) => ({ path: f.path, content: f.content }));
      const res: AcSubmitResponse = await aiCodingApi.submitStage(attemptId, filesToSend, {
        timeSpentSeconds: attempt ? Math.max(0, Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000)) : undefined,
      });
      if (res.final || res.attempt?.status === 'EVALUATED') {
        navigate(`/ai-coding/attempts/${attemptId}/result`);
        return;
      }
      if (res.attempt) {
        setStageData((prev) => (prev ? {
          ...prev,
          attempt: res.attempt,
          awaitingApproval: Boolean(res.awaitingApproval),
          transition: res.transition || prev.transition,
        } : prev));
      }
      const refreshed = await aiCodingApi.getStage(attemptId);
      await applyStageData(refreshed);
      const attemptData = await aiCodingApi.getAttempt(attemptId);
      setSubmissions(attemptData.submissions || []);
      await refreshFiles();
      setOpenFiles((prev) => prev.map((f) => ({ ...f, savedContent: f.content })));
      setSaveStatus('saved');
      setRightTab('instructions');
      setPanelTab('history');
      if (res.awaitingApproval) pushError('Stage 1 submitted. Stage 2 is awaiting administrator approval.');
      else pushError('Stage 1 evaluated. Stage 2 is now active.');
    } catch (e: any) {
      pushError(e?.message || 'Submission failed');
      window.alert(e?.message || 'Submission failed');
    } finally { setWorking(''); }
  };

  const exit = async () => {
    const dirty = openFilesRef.current.some((f) => f.content !== f.savedContent);
    if (dirty && editable) await persistDirty();
    if (window.confirm('Exit the workspace? You can resume this attempt later before it expires.')) navigate('/ai-coding');
  };

  const filteredFiles = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    return q ? files.filter((f) => f.toLowerCase().includes(q)) : files;
  }, [files, fileSearch]);
  const fileTree = useMemo(() => buildFileTree(files), [files]);
  const dirtyPaths = useMemo(() => new Set(openFiles.filter((f) => f.content !== f.savedContent).map((f) => f.path)), [openFiles]);
  const activeFile = openFiles.find((f) => f.path === activePath);
  const dirtyCount = dirtyPaths.size;
  const saveLabel = saveStatus === 'saving' ? 'Saving...' : saveStatus === 'dirty' ? `Unsaved (${dirtyCount})` : saveStatus === 'error' ? 'Save failed' : lastSavedAt ? `Saved ${lastSavedAt}` : 'Saved';

  if (loading) return <div className="p-6">Loading workspace...</div>;
  if (error || !attempt) return <div className="p-6 text-red-600">{error || 'Attempt not found'}</div>;

  return (
    <div className="flex h-screen flex-col bg-background">
      <header className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <div className="mr-2 min-w-0">
          <div className="truncate text-sm font-semibold">{attempt.assessment?.title || 'AI Coding Round'}</div>
          <div className="truncate text-xs text-muted-foreground">{attempt.template?.name} · Attempt #{attempt.attemptNumber} · {stageLabel(stageNumber)}</div>
        </div>
        <span className={`rounded px-2 py-1 text-xs ${stageNumber === 2 ? 'bg-indigo-100 text-indigo-800' : 'bg-sky-100 text-sky-800'}`}>{stageLabel(stageNumber)}</span>
        <span className="hidden rounded bg-muted px-2 py-1 text-xs md:inline">Stage 1: {stageStatusLabel((attempt.stageStatuses?.['1'] ?? (attempt.stageStatuses as any)?.[1]) || 'LOCKED')}</span>
        {stageData?.stage2Enabled && <span className="hidden rounded bg-muted px-2 py-1 text-xs md:inline">Stage 2: {stageStatusLabel((attempt.stageStatuses?.['2'] ?? (attempt.stageStatuses as any)?.[2]) || 'LOCKED')}</span>}
        <div className={`flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-sm ${remaining <= 300 ? 'border-red-400 text-red-600' : ''}`}>
          <Clock className="h-4 w-4" /> {formatClock(remaining)}
        </div>
        <span className={`hidden rounded px-2 py-1 text-xs sm:inline ${online ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>{online ? 'Connected' : 'Offline'}</span>
        <span className={`rounded px-2 py-1 text-xs ${saveStatus === 'error' ? 'bg-red-100 text-red-800' : saveStatus === 'dirty' ? 'bg-amber-100 text-amber-800' : 'bg-muted'}`}>{saveLabel}</span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button onClick={() => persistDirty()} disabled={!editable || saveStatus === 'saving'} className="flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-40"><Save className="h-3.5 w-3.5" /> Save</button>
          <button onClick={() => setMonacoTheme((t) => (t === 'vs-dark' ? 'light' : 'vs-dark'))} className="rounded-md border px-2 py-1.5 text-xs hover:bg-muted">{monacoTheme === 'vs-dark' ? 'Light theme' : 'Dark theme'}</button>
          <button onClick={build} disabled={!editable || !!working} className="flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-40"><Play className="h-3.5 w-3.5" /> Run Project</button>
          <button onClick={runTests} disabled={!editable || !!working} className="rounded-md border px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-40">Run Tests</button>
          <button onClick={submitStage} disabled={!editable || !!working} className="rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground disabled:opacity-50">
            {stageNumber === 2 || !stageData?.stage2Enabled ? 'Submit Final Stage' : 'Submit Stage 1'}
          </button>
          <button onClick={exit} className="rounded-md border px-2 py-1.5 text-xs hover:bg-muted">Exit</button>
        </div>
      </header>
      <div className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
        <span>AI assistance: <strong>{attempt.assessment?.aiAssistancePolicy?.label || 'No AI assistance'}</strong></span>
        <span>· Requests used: {aiUsed} / {attempt.assessment?.aiAssistancePolicy?.maxRequests ?? 0}</span>
        <span>· Marks: Stage 1 {attempt.assessment?.stage1Marks} · Stage 2 {attempt.assessment?.stage2Marks}</span>
        {attempt.assessment?.allowReset && editable && <button onClick={resetProject} className="ml-auto flex items-center gap-1 rounded border px-2 py-0.5 hover:bg-muted"><Eraser className="h-3 w-3" /> Reset project</button>}
      </div>
      {working && <div className="border-b bg-muted px-3 py-1 text-xs text-muted-foreground">{working}</div>}
      {!editable && attempt.status === 'IN_PROGRESS' && (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {awaitingApproval ? (
            <>
              <span>Stage 1 is evaluated. Stage 2 requires administrator approval before it unlocks.</span>
              <button onClick={() => loadStage({ openInitial: false })} className="rounded border border-amber-400 px-2 py-0.5 hover:bg-amber-100"><RefreshCw className="mr-1 inline h-3 w-3" />Refresh status</button>
              <button onClick={() => navigate(`/ai-coding/attempts/${attemptId}/result`)} className="rounded border border-amber-400 px-2 py-0.5 hover:bg-amber-100">View Stage 1 result</button>
            </>
          ) : remaining <= 0 ? (
            <span>Time for this stage has expired. This attempt can no longer be edited.</span>
          ) : (
            <span>This stage is not editable in its current state.</span>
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
                ['terminal', 'Terminal'], ['build', 'Build Output'], ['test', 'Test Results'], ['logs', 'Runtime Logs'], ['problems', `Problems (${errors.length})`], ['history', `Submission History (${submissions.length})`],
              ] as Array<[PanelTab, string]>).map(([key, label]) => (
                <button key={key} onClick={() => { setPanelTab(key); if (key === 'logs') loadPreviewLogs(); }} className={`whitespace-nowrap border-b-2 px-2 py-1.5 text-xs ${panelTab === key ? 'border-primary font-medium' : 'border-transparent text-muted-foreground'}`}>{label}</button>
              ))}
              <button onClick={() => { setTerminalLines(['AI Coding Round terminal ready.']); setErrors([]); }} className="ml-auto whitespace-nowrap text-xs text-muted-foreground hover:underline">Clear local output</button>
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
                      placeholder="npm test (approved commands only)"
                      disabled={!editable}
                      className="flex-1 rounded border bg-background px-2 py-1 font-mono text-xs disabled:opacity-60"
                    />
                    <button onClick={runCommand} disabled={!editable || !!working} className="rounded border px-2 py-1 hover:bg-muted disabled:opacity-40">Run</button>
                  </div>
                  {commandHistory.length > 0 && (
                    <div className="pt-1 text-muted-foreground">Recent: {commandHistory.slice(0, 6).map((c) => <button key={c} onClick={() => setCommand(c)} className="mr-2 underline">{c}</button>)}</div>
                  )}
                </div>
              )}
              {panelTab === 'build' && <pre className="whitespace-pre-wrap">{buildOutput || 'Run Project to build and see output.'}</pre>}
              {panelTab === 'test' && <pre className="whitespace-pre-wrap">{testOutput || 'Run Tests to see results.'}</pre>}
              {panelTab === 'logs' && (
                <div>
                  <button onClick={loadPreviewLogs} className="mb-2 rounded border px-2 py-1 hover:bg-muted">Refresh logs</button>
                  <pre className="whitespace-pre-wrap">{appLogs || 'Start the preview to see application logs.'}</pre>
                </div>
              )}
              {panelTab === 'problems' && (
                errors.length === 0 ? <div className="text-muted-foreground">No problems reported.</div> :
                  errors.map((e, i) => <div key={i} className="mb-1 flex gap-1 text-red-600"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{e}</div>)
              )}
              {panelTab === 'history' && (
                <div className="space-y-3 font-sans">
                  {submissions.length === 0 ? <div className="text-muted-foreground">No stage submissions yet.</div> : (
                    <table className="w-full text-left text-xs">
                      <thead><tr className="text-muted-foreground"><th className="p-1">Stage</th><th className="p-1">Submitted</th><th className="p-1">Status</th><th className="p-1">Score</th></tr></thead>
                      <tbody>
                        {submissions.map((s: any) => (
                          <tr key={String(s._id)} className="border-t">
                            <td className="p-1">{s.stageType === 'feature' ? 'Stage 2 · Feature' : 'Stage 1 · Repair'}</td>
                            <td className="p-1">{s.submittedAt ? new Date(s.submittedAt).toLocaleString() : '—'}</td>
                            <td className="p-1">{s.evaluationStatus}</td>
                            <td className="p-1">{s.evaluationResult ? `${s.evaluationResult.totalScore}/${s.evaluationResult.maxMarks}` : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {runHistory.length > 0 && (
                    <div>
                      <div className="mb-1 font-medium text-muted-foreground">Recent runs</div>
                      {runHistory.map((r, i) => <div key={i} className="font-mono">{r}</div>)}
                    </div>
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
                  ['instructions', 'Instructions', BookOpen],
                  ['preview', 'Preview', Eye],
                  ['ai', 'AI Assistant', Bot],
                ] as Array<[RightTab, string, any]>).map(([key, label, Icon]) => (
                  <button key={key} onClick={() => setRightTab(key)} className={`flex items-center gap-1 rounded px-2 py-1 ${rightTab === key ? 'bg-muted font-medium' : 'text-muted-foreground hover:bg-muted/60'}`}>
                    <Icon className="h-3.5 w-3.5" /> {label}
                  </button>
                ))}
              </div>

              {rightTab === 'instructions' && (
                <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3 text-sm">
                  {activeStage ? (
                    <>
                      <div>
                        <h3 className="font-semibold">{activeStage.title}</h3>
                        <p className="text-xs text-muted-foreground">{activeStage.durationMinutes} minutes · {activeStage.marks} marks · Timer {formatClock(remaining)}</p>
                      </div>
                      <p className="whitespace-pre-wrap text-muted-foreground">{activeStage.instructions}</p>
                      {(activeStage.objectives || []).length > 0 && (
                        <div>
                          <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Objectives</h4>
                          <ul className="list-disc pl-5 text-xs text-muted-foreground">{activeStage.objectives.map((o) => <li key={o}>{o}</li>)}</ul>
                        </div>
                      )}
                      {(activeStage.visibleClues || []).length > 0 && (
                        <div className="rounded border p-2 text-xs"><strong>Clues:</strong> {(activeStage.visibleClues || []).join(' ')}</div>
                      )}
                      {(activeStage.requirements || []).length > 0 && (
                        <div>
                          <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Feature requirements</h4>
                          <ul className="space-y-1 text-xs">
                            {(activeStage.requirements || []).map((r) => (
                              <li key={r.requirementId} className="rounded border p-2">
                                <div className="font-medium">{r.title}</div>
                                <div className="text-muted-foreground">{r.description}</div>
                                {r.validationCriteria && <div className="mt-1 text-muted-foreground">Check: {r.validationCriteria}</div>}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {(activeStage.acceptanceCriteria || []).length > 0 && (
                        <div>
                          <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Acceptance criteria</h4>
                          <ul className="list-disc pl-5 text-xs text-muted-foreground">{activeStage.acceptanceCriteria.map((c) => <li key={c}>{c}</li>)}</ul>
                        </div>
                      )}
                    </>
                  ) : <div className="text-xs text-muted-foreground">No active stage.</div>}
                  {stageNumber === 1 && stageData?.stage2 && stageData.stage2Enabled && (
                    <div className="rounded border bg-muted/40 p-2 text-xs">
                      <div className="font-medium">Stage 2 preview (unlocks after Stage 1)</div>
                      <p className="mt-1 text-muted-foreground">{stageData.stage2.instructions}</p>
                      <p className="mt-1 text-muted-foreground">Your Stage 1 repaired project is kept for Stage 2.</p>
                    </div>
                  )}
                </div>
              )}

              {rightTab === 'preview' && (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="flex flex-wrap items-center gap-1 border-b p-2 text-xs">
                    <span className={`rounded px-1.5 py-0.5 ${preview?.started ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-muted-foreground'}`}>{preview?.started ? 'Running' : 'Stopped'}</span>
                    <button onClick={startPreview} disabled={!editable || previewLoading} className="flex items-center gap-1 rounded border px-2 py-1 hover:bg-muted disabled:opacity-40"><Play className="h-3.5 w-3.5" /> {preview?.started ? 'Restart' : 'Start'}</button>
                    <button onClick={() => setPreviewKey((k) => k + 1)} disabled={!preview?.started} className="rounded border px-2 py-1 hover:bg-muted disabled:opacity-40">Refresh</button>
                    <button onClick={stopPreview} disabled={!preview?.started} className="flex items-center gap-1 rounded border px-2 py-1 hover:bg-muted disabled:opacity-40"><Square className="h-3.5 w-3.5" /> Stop</button>
                  </div>
                  <div className="min-h-0 flex-1 bg-white">
                    {preview?.started && previewUrl ? (
                      <iframe key={previewKey} title="Application preview" src={previewUrl} sandbox="allow-scripts allow-forms" className="h-full w-full border-0" />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-xs text-muted-foreground">
                        <Terminal className="h-6 w-6" />
                        <p>Start the preview to run the project on an isolated origin.</p>
                        <p>The preview proxy never sends AETHER cookies or credentials.</p>
                        {preview?.message && <p className="text-red-600">{preview.message}</p>}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {rightTab === 'ai' && (
                <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3 text-sm">
                  {policyMode === 'none' ? (
                    <div className="rounded border p-3 text-xs text-muted-foreground">AI assistance is disabled for this assessment. You must solve the task without AI help.</div>
                  ) : (
                    <>
                      <div className="rounded border bg-muted/40 p-2 text-xs">
                        <strong>Policy:</strong> {attempt.assessment?.aiAssistancePolicy?.label || policyMode}. AI gives guidance only and never completes the task for you.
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
                        <textarea rows={4} value={aiMessage} onChange={(e) => setAiMessage(e.target.value)} placeholder="Paste an error or describe what you are trying to fix" className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" />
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

export default AiCodingWorkspacePage;
