import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import {
  AlertTriangle, Bot, CheckCircle2, ChevronRight, Clock, FilePlus2, FolderPlus, Lightbulb, Play, RefreshCw,
  RotateCcw, Save, Send, Server, Terminal, Trash2, XCircle,
} from 'lucide-react';
import { devopsApi } from '../services/devops';
import type { DoAiResponse, DoCheckResponse, DoEnvironmentInfo, DoTaskView, DoTerminalResult } from '../types';
import { DO_AI_TYPES_BY_POLICY, categoryLabel, formatDuration, languageFor, taskTypeLabel } from '../utils';

type TermLine = { kind: 'cmd' | 'stdout' | 'stderr' | 'info' | 'success'; text: string };
type PanelTab = 'task-results' | 'system-status' | 'build-output' | 'deployment-status' | 'test-results' | 'logs' | 'submission-history';

const PANEL_TABS: Array<[PanelTab, string]> = [
  ['task-results', 'Task Results'],
  ['test-results', 'Test Results'],
  ['system-status', 'System Status'],
  ['build-output', 'Build Output'],
  ['deployment-status', 'Deployment Status'],
  ['logs', 'Logs'],
  ['submission-history', 'Submission History'],
];

export function DevOpsWorkspacePage() {
  const { attemptId = '' } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');
  const [attempt, setAttempt] = useState<any>(null);
  const [tasks, setTasks] = useState<DoTaskView[]>([]);
  const [currentTaskId, setCurrentTaskId] = useState('');
  const [envInfo, setEnvInfo] = useState<DoEnvironmentInfo | null>(null);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [expired, setExpired] = useState(false);

  // Terminal state
  const [lines, setLines] = useState<TermLine[]>([]);
  const [command, setCommand] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [cwd, setCwd] = useState('/');
  const [running, setRunning] = useState(false);
  const [lastResult, setLastResult] = useState<DoTerminalResult | null>(null);
  const termEndRef = useRef<HTMLDivElement | null>(null);

  // Files
  const [files, setFiles] = useState<string[]>([]);
  const [openPath, setOpenPath] = useState('');
  const [fileContent, setFileContent] = useState('');
  const [originalContent, setOriginalContent] = useState('');
  const [fileLoading, setFileLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState('');

  // Panels
  const [tab, setTab] = useState<PanelTab>('task-results');
  const [checkResult, setCheckResult] = useState<DoCheckResponse | null>(null);
  const [checking, setChecking] = useState(false);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [recentExecutions, setRecentExecutions] = useState<any[]>([]);
  const [envStatus, setEnvStatus] = useState<DoEnvironmentInfo | null>(null);

  // Hints + AI
  const [hints, setHints] = useState<string[]>([]);
  const [hintNote, setHintNote] = useState('');
  const [aiType, setAiType] = useState('concept');
  const [aiMessage, setAiMessage] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<DoAiResponse | null>(null);
  const [aiError, setAiError] = useState('');

  // Submit / reset
  const [submitting, setSubmitting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const currentTask = useMemo(() => tasks.find((t) => t.taskId === currentTaskId) || tasks[0] || null, [tasks, currentTaskId]);
  const dirty = openPath !== '' && fileContent !== originalContent;
  const aiPolicyMode = attempt?.aiUsage?.policy || attempt?.assessment?.aiAssistancePolicy?.mode || 'none';
  const aiTypes = DO_AI_TYPES_BY_POLICY[aiPolicyMode] || [];
  const editable = attempt?.status === 'IN_PROGRESS' && !expired;

  const appendLine = useCallback((line: TermLine) => {
    setLines((prev) => [...prev.slice(-400), line]);
  }, []);

  const refreshFiles = useCallback(async () => {
    try {
      const res = await devopsApi.listFiles(attemptId);
      setFiles(res.files || []);
    } catch { /* keep current list */ }
  }, [attemptId]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await devopsApi.getAttempt(attemptId);
      setAttempt(data.attempt);
      setTasks((data.tasks || []) as any);
      setCurrentTaskId(data.attempt.currentTask || data.tasks?.[0]?.taskId || '');
      setCwd(data.attempt.terminalCwd || '/');
      setTimeRemaining(Number(data.attempt.timeRemainingSeconds) || 0);
      setExpired(Number(data.attempt.timeRemainingSeconds) <= 0);
      setSubmissions(data.submissions || []);
      setRecentExecutions(data.recentExecutions || []);
      setSavedAt(data.attempt.lastSavedAt || '');
      if (data.attempt.status === 'EVALUATED') {
        navigate(`/devops/attempts/${attemptId}/result`, { replace: true });
        return;
      }
      const [env, fileList, connection] = await Promise.all([
        devopsApi.startEnvironment(attemptId).catch(() => null),
        devopsApi.listFiles(attemptId).catch(() => ({ files: [] as string[] })),
        devopsApi.terminalConnect(attemptId).catch(() => null),
      ]);
      if (env) { setEnvInfo(env); setEnvStatus(env); }
      setFiles(fileList.files || []);
      if (connection) {
        setCwd(connection.cwd || data.attempt.terminalCwd || '/');
        setHistory(Array.isArray(connection.history) ? connection.history : []);
        if (Array.isArray(connection.history) && connection.history.length > 0) {
          setLines(connection.history.slice(-15).map((h: string) => ({ kind: 'cmd' as const, text: h })));
        }
      }
      appendLine({ kind: 'info', text: 'Connected to isolated DevOps workspace. Type `help` to list available commands.' });
    } catch (e: any) {
      setError(e?.message || 'Failed to load attempt');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attemptId]);

  useEffect(() => { void loadAll(); }, [loadAll]);

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev <= 1) { setExpired(true); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    termEndRef.current?.scrollIntoView({ block: 'end' });
  }, [lines]);

  const runCommand = async (raw?: string) => {
    const cmd = String(raw ?? command).trim();
    if (!cmd || running || !editable) return;
    setCommand('');
    appendLine({ kind: 'cmd', text: `${cwd} $ ${cmd}` });
    setRunning(true);
    try {
      const res = await devopsApi.terminalExecute(attemptId, cmd);
      if (res.stdout) appendLine({ kind: 'stdout', text: res.stdout.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '') });
      if (res.stderr) appendLine({ kind: 'stderr', text: res.stderr });
      if (!res.stdout && !res.stderr) appendLine({ kind: 'info', text: `(exit code ${res.exitCode})` });
      if (res.simulated) appendLine({ kind: 'info', text: '[simulated locally — no host Docker socket or external network]' });
      setCwd(res.cwd || cwd);
      setLastResult(res);
      setTimeRemaining(Number(res.timeRemainingSeconds) || 0);
      setHistory((prev) => [...prev.slice(-198), cmd]);
      setHistoryIdx(-1);
      setAttempt((prev: any) => prev ? { ...prev, commandCount: res.commandCount ?? (prev.commandCount || 0) + 1, terminalCwd: res.cwd } : prev);
      await refreshFiles();
    } catch (e: any) {
      appendLine({ kind: 'stderr', text: e?.message || 'Command failed' });
    } finally {
      setRunning(false);
    }
  };

  const onTerminalKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { e.preventDefault(); void runCommand(); return; }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (history.length === 0) return;
      const next = historyIdx < 0 ? history.length - 1 : Math.max(0, historyIdx - 1);
      setHistoryIdx(next);
      setCommand(history[next] || '');
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIdx < 0) return;
      const next = historyIdx + 1;
      if (next >= history.length) { setHistoryIdx(-1); setCommand(''); }
      else { setHistoryIdx(next); setCommand(history[next] || ''); }
      return;
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      setLines([]);
    }
  };

  const openFile = async (path: string) => {
    if (dirty && !window.confirm('Discard unsaved changes in the current file?')) return;
    setFileLoading(true);
    try {
      const res = await devopsApi.readFile(attemptId, path);
      setOpenPath(res.path);
      setFileContent(res.content);
      setOriginalContent(res.content);
    } catch (e: any) {
      setBanner(e?.message || 'Could not open file');
    } finally {
      setFileLoading(false);
    }
  };

  const saveCurrentFile = async () => {
    if (!openPath || !editable) return;
    setSaving(true);
    setBanner('');
    try {
      const res = await devopsApi.saveFiles(attemptId, [{ path: openPath, content: fileContent }]);
      setOriginalContent(fileContent);
      setSavedAt(res.savedAt || new Date().toISOString());
      setBanner(`Saved ${openPath}`);
      await refreshFiles();
    } catch (e: any) {
      setBanner(e?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const createFile = async () => {
    const path = window.prompt('New file path (for example deployment/deploy.sh)');
    if (!path || !editable) return;
    try {
      await devopsApi.createFile(attemptId, path.trim(), '');
      await refreshFiles();
      await openFile(path.trim());
    } catch (e: any) { setBanner(e?.message || 'Could not create file'); }
  };

  const createFolder = async () => {
    const path = window.prompt('New folder path (for example deployment)');
    if (!path || !editable) return;
    try {
      await devopsApi.createFolder(attemptId, path.trim());
      await refreshFiles();
    } catch (e: any) { setBanner(e?.message || 'Could not create folder'); }
  };

  const renameFile = async () => {
    if (!openPath) return;
    const toPath = window.prompt('Rename to path', openPath);
    if (!toPath || toPath === openPath || !editable) return;
    try {
      await devopsApi.renameFile(attemptId, openPath, toPath.trim());
      setOpenPath(toPath.trim());
      await refreshFiles();
    } catch (e: any) { setBanner(e?.message || 'Rename failed'); }
  };

  const deleteFile = async () => {
    if (!openPath) return;
    if (!window.confirm(`Delete ${openPath}?`)) return;
    try {
      await devopsApi.deleteFile(attemptId, openPath);
      setOpenPath('');
      setFileContent('');
      setOriginalContent('');
      await refreshFiles();
    } catch (e: any) { setBanner(e?.message || 'Delete failed'); }
  };

  const saveAllOpen = async () => {
    try {
      if (openPath) await devopsApi.saveFiles(attemptId, [{ path: openPath, content: fileContent }]);
      setOriginalContent(fileContent);
      setSavedAt(new Date().toISOString());
      setBanner('Work saved');
    } catch (e: any) { setBanner(e?.message || 'Save failed'); }
  };

  const checkCurrentTask = async () => {
    if (!currentTask || checking) return;
    setChecking(true);
    setBanner('');
    setTab('test-results');
    try {
      const res = await devopsApi.checkTask(attemptId, currentTask.taskId);
      setCheckResult(res);
      setAttempt((prev: any) => prev ? { ...prev, runCount: (prev.runCount || 0) + 1 } : prev);
    } catch (e: any) { setBanner(e?.message || 'Check failed'); }
    finally { setChecking(false); }
  };

  const revealHint = async () => {
    if (!currentTask) return;
    try {
      const res = await devopsApi.hints(attemptId, { taskId: currentTask.taskId, count: hints.length + 1 });
      const shown = (res.hints || []).map((h: any) => h.text);
      setHints(shown);
      setHintNote(res.note || '');
      setAttempt((prev: any) => prev ? { ...prev, hintCount: (prev.hintCount || 0) + 1 } : prev);
    } catch (e: any) { setBanner(e?.message || 'Could not load hint'); }
  };

  const askAi = async () => {
    if (!aiMessage.trim() && aiType !== 'config_explanation') { setAiError('Enter your question first.'); return; }
    setAiLoading(true);
    setAiError('');
    setAiResult(null);
    try {
      const res = await devopsApi.aiAssist(attemptId, { type: aiType, message: aiMessage, filePath: openPath || undefined });
      setAiResult(res);
      setAttempt((prev: any) => prev ? { ...prev, aiUsage: { ...prev.aiUsage, count: res.usage?.used ?? prev.aiUsage?.count } } : prev);
    } catch (e: any) { setAiError(e?.message || 'AI assistance failed'); }
    finally { setAiLoading(false); }
  };

  const doReset = async () => {
    setResetting(true);
    setShowResetConfirm(false);
    try {
      await devopsApi.reset(attemptId);
      setLines([]);
      setCwd('/');
      setOpenPath('');
      setFileContent('');
      setOriginalContent('');
      setCheckResult(null);
      setLastResult(null);
      setHistory([]);
      appendLine({ kind: 'info', text: 'Environment reset to its initial state.' });
      await refreshFiles();
      setBanner('Environment reset');
    } catch (e: any) { setBanner(e?.message || 'Reset failed'); }
    finally { setResetting(false); }
  };

  const doSubmit = async () => {
    setShowSubmitConfirm(false);
    setSubmitting(true);
    setBanner('');
    try {
      if (openPath && dirty) await devopsApi.saveFiles(attemptId, [{ path: openPath, content: fileContent }]);
      const res = await devopsApi.submit(attemptId, { idempotencyKey: `${attemptId}:final` });
      navigate(`/devops/attempts/${attemptId}/result`);
      void res;
    } catch (e: any) {
      setBanner(e?.message || 'Submission failed');
      setSubmitting(false);
    }
  };

  const refreshSystemStatus = async () => {
    try {
      const s = await devopsApi.environmentStatus(attemptId);
      setEnvStatus(s);
    } catch { /* ignore */ }
  };

  if (loading) return <div className="p-8 text-muted-foreground">Loading DevOps workspace...</div>;
  if (error) return (
    <div className="p-8">
      <div className="rounded-md border border-red-300 bg-red-50 p-4 text-sm text-red-700">{error}</div>
      <button onClick={() => navigate('/devops')} className="mt-4 rounded-md border px-4 py-2 text-sm">Back to DevOps Round</button>
    </div>
  );

  return (
    <div className="flex h-[calc(100vh-4rem)] min-h-[640px] flex-col gap-2 overflow-hidden p-3">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Terminal className="h-5 w-5" />
          <span className="truncate font-semibold">{attempt?.assessment?.title || 'DevOps Round'}</span>
          <span className="rounded bg-muted px-2 py-0.5 text-xs">{currentTask?.categoryLabel || categoryLabel(currentTask?.category || '')}</span>
          <span className="rounded bg-muted px-2 py-0.5 text-xs">{attempt?.assessment?.difficulty}</span>
          <span className="rounded bg-muted px-2 py-0.5 text-xs">{tasks.filter((t) => (attempt?.taskStatuses?.[t.taskId] === 'EVALUATED')).length}/{tasks.length} tasks done</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`flex items-center gap-1 rounded-md border px-2 py-1 text-sm font-medium ${expired ? 'border-red-300 bg-red-50 text-red-700' : timeRemaining < 300 ? 'border-amber-300 bg-amber-50 text-amber-800' : ''}`}>
            <Clock className="h-4 w-4" /> {formatDuration(timeRemaining)}
          </span>
          <button onClick={() => void saveAllOpen()} disabled={!editable || saving} className="flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50">
            <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save work'}
          </button>
          <button onClick={() => setShowResetConfirm(true)} disabled={!editable || resetting || attempt?.assessment?.allowReset === false} className="flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50">
            <RotateCcw className="h-4 w-4" /> Reset
          </button>
          <button onClick={() => setShowSubmitConfirm(true)} disabled={!editable || submitting} className="flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-50">
            <Send className="h-4 w-4" /> {submitting ? 'Submitting...' : 'Submit'}
          </button>
        </div>
      </div>

      {banner && <div className="rounded-md border bg-secondary px-3 py-1.5 text-xs">{banner}</div>}
      {expired && attempt?.status === 'IN_PROGRESS' && (
        <div className="flex items-center gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700"><AlertTriangle className="h-4 w-4" /> Time is up. Submit now to have your environment evaluated.</div>
      )}

      <div className="grid min-h-0 flex-1 gap-2 lg:grid-cols-[300px_minmax(0,1fr)_300px]">
        {/* Left: problem statement + tasks + hints + AI */}
        <div className="flex min-h-0 flex-col gap-2 overflow-auto rounded-lg border bg-card p-3 text-sm">
          <div>
            <h2 className="font-semibold">{currentTask?.title || 'No task'}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">{currentTask?.marks ?? 0} marks · {currentTask?.taskType ? taskTypeLabel(currentTask.taskType) : ''} · {currentTask?.durationMinutes ?? 0} min</p>
          </div>
          {currentTask ? (
            <>
              {(currentTask.scenario || currentTask.description) && (
                <section>
                  <h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Scenario</h3>
                  <p className="whitespace-pre-wrap text-xs">{currentTask.scenario || currentTask.description}</p>
                </section>
              )}
              <section>
                <h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Problem statement</h3>
                <p className="whitespace-pre-wrap text-xs">{currentTask.instructions}</p>
              </section>
              {(currentTask.objectives || []).length > 0 && (
                <section>
                  <h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Objectives</h3>
                  <ul className="list-disc space-y-0.5 pl-4 text-xs">
                    {currentTask.objectives.map((o, i) => <li key={i}>{o}</li>)}
                  </ul>
                </section>
              )}
              {currentTask.expectedFinalState && (
                <section>
                  <h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Expected final state</h3>
                  <p className="whitespace-pre-wrap text-xs">{currentTask.expectedFinalState}</p>
                </section>
              )}
              {(currentTask.requiredTools || []).length > 0 && (
                <section>
                  <h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Required commands / tools</h3>
                  <div className="flex flex-wrap gap-1">
                    {currentTask.requiredTools.map((t) => <span key={t} className="rounded bg-muted px-2 py-0.5 text-xs">{t}</span>)}
                  </div>
                </section>
              )}
              <section className="text-xs text-muted-foreground">
                Visible checks: {(currentTask.visibleTests || []).length} · Hidden checks: {currentTask.hiddenTestCount || 0}
              </section>
              <button onClick={checkCurrentTask} disabled={!editable || checking} className="flex items-center justify-center gap-1 rounded-md border px-3 py-1.5 text-xs hover:bg-muted disabled:opacity-50">
                <Play className="h-3.5 w-3.5" /> {checking ? 'Running checks...' : 'Run visible task checks'}
              </button>
            </>
          ) : <p className="text-xs text-muted-foreground">Select a task.</p>}

          {/* Tasks list */}
          <section>
            <h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Tasks</h3>
            <div className="space-y-1">
              {tasks.map((t) => (
                <button key={t.taskId} onClick={() => { setCurrentTaskId(t.taskId); setHints([]); setHintNote(''); setCheckResult(null); }}
                  className={`flex w-full items-center justify-between gap-1 rounded-md border px-2 py-1.5 text-left text-xs ${t.taskId === currentTask?.taskId ? 'border-primary bg-secondary' : 'hover:bg-muted'}`}>
                  <span className="truncate">{t.order}. {t.title}</span>
                  <span className="shrink-0 text-muted-foreground">{t.marks}m</span>
                </button>
              ))}
            </div>
          </section>

          {/* Hints */}
          <section className="rounded-md border p-2">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1 text-xs font-semibold"><Lightbulb className="h-3.5 w-3.5" /> Hints</h3>
              <button onClick={revealHint} disabled={!editable || !currentTask} className="rounded border px-2 py-0.5 text-xs hover:bg-muted disabled:opacity-50">View hint</button>
            </div>
            {hints.length === 0 ? <p className="text-xs text-muted-foreground">Hints reveal one at a time.</p> : (
              <ul className="list-disc space-y-1 pl-4 text-xs">{hints.map((h, i) => <li key={i}>{h}</li>)}</ul>
            )}
            {hintNote && <p className="mt-1 text-[11px] text-muted-foreground">{hintNote}</p>}
          </section>

          {/* AI */}
          <section className="rounded-md border p-2">
            <h3 className="mb-1 flex items-center gap-1 text-xs font-semibold"><Bot className="h-3.5 w-3.5" /> AI assistance</h3>
            <p className="mb-2 text-[11px] text-muted-foreground">Policy: {attempt?.aiUsage?.policyLabel || 'No AI assistance'} ({attempt?.aiUsage?.count || 0}/{attempt?.aiUsage?.limit ?? 0} used)</p>
            {aiPolicyMode === 'none' ? (
              <p className="text-xs text-muted-foreground">AI assistance is disabled for this assessment by the administrator.</p>
            ) : (
              <>
                <select value={aiType} onChange={(e) => setAiType(e.target.value)} className="mb-1 w-full rounded-md border bg-background px-2 py-1 text-xs">
                  {aiTypes.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <textarea value={aiMessage} onChange={(e) => setAiMessage(e.target.value)} rows={2} placeholder="Ask a conceptual question or paste a terminal error..." className="mb-1 w-full rounded-md border bg-background px-2 py-1 text-xs" />
                <button onClick={askAi} disabled={aiLoading} className="w-full rounded-md border px-2 py-1 text-xs hover:bg-muted disabled:opacity-50">{aiLoading ? 'Thinking...' : 'Ask AI'}</button>
                {aiError && <p className="mt-1 text-xs text-red-600">{aiError}</p>}
                {aiResult && (
                  <div className="mt-2 space-y-1 rounded-md bg-muted p-2 text-xs">
                    <p className="whitespace-pre-wrap">{aiResult.answer}</p>
                    {aiResult.hints?.length > 0 && <ul className="list-disc pl-4">{aiResult.hints.map((h, i) => <li key={i}>{h}</li>)}</ul>}
                    {aiResult.nextSteps?.length > 0 && <div><strong>Next steps:</strong><ul className="list-disc pl-4">{aiResult.nextSteps.map((s, i) => <li key={i}>{s}</li>)}</ul></div>}
                    <p className="text-[11px] text-muted-foreground">{aiResult.disclaimer}</p>
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        {/* Center: terminal + panels */}
        <div className="flex min-h-0 flex-col gap-2">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border bg-card">
            <div className="flex items-center justify-between border-b px-3 py-1.5">
              <div className="flex items-center gap-2 text-xs">
                <Terminal className="h-3.5 w-3.5" />
                <span className="font-semibold">Virtual Terminal</span>
                <span className="rounded bg-muted px-1.5 py-0.5 font-mono">{cwd}</span>
                {envInfo && <span className="text-muted-foreground">{envInfo.environmentType}</span>}
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => setLines([])} className="rounded border px-2 py-0.5 text-xs hover:bg-muted">Clear</button>
                <button onClick={() => void loadAll()} className="flex items-center gap-1 rounded border px-2 py-0.5 text-xs hover:bg-muted"><RefreshCw className="h-3 w-3" /> Reconnect</button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-auto bg-[#0b1020] p-3 font-mono text-xs leading-5 text-slate-100">
              {lines.length === 0 && <div className="text-slate-400">AETHER DevOps isolated terminal. Type a command and press Enter. Ctrl+L clears the screen.</div>}
              {lines.map((l, i) => (
                <div key={i} className={
                  l.kind === 'cmd' ? 'whitespace-pre-wrap text-emerald-300'
                    : l.kind === 'stderr' ? 'whitespace-pre-wrap text-red-300'
                      : l.kind === 'info' ? 'whitespace-pre-wrap text-slate-400'
                        : 'whitespace-pre-wrap text-slate-100'
                }>{l.text}</div>
              ))}
              {running && <div className="text-amber-300">running...</div>}
              <div ref={termEndRef} />
            </div>
            <div className="flex items-center gap-2 border-t px-3 py-2 font-mono text-xs">
              <span className="shrink-0 text-muted-foreground">{cwd} $</span>
              <input
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                onKeyDown={onTerminalKey}
                disabled={!editable || running}
                placeholder={editable ? 'Enter command (e.g. ls, help)' : 'Attempt is not editable'}
                className="flex-1 bg-transparent outline-none disabled:opacity-50"
                autoComplete="off"
                spellCheck={false}
                aria-label="Terminal command"
              />
              <button onClick={() => void runCommand()} disabled={!editable || running || !command.trim()} className="rounded border px-2 py-0.5 hover:bg-muted disabled:opacity-40">Run</button>
            </div>
          </div>

          {/* Output panels */}
          <div className="flex h-[220px] shrink-0 flex-col overflow-hidden rounded-lg border bg-card">
            <div className="flex flex-wrap gap-1 border-b px-2 py-1">
              {PANEL_TABS.map(([id, label]) => (
                <button key={id} onClick={() => setTab(id)} className={`rounded px-2 py-1 text-xs ${tab === id ? 'bg-secondary font-medium' : 'hover:bg-muted'}`}>{label}</button>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-3 text-xs">
              {tab === 'task-results' && (
                checkResult ? (
                  <div className="space-y-2">
                    <div className={`flex items-center gap-1 font-medium ${checkResult.passed ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {checkResult.passed ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                      {checkResult.passedCount}/{checkResult.total} visible checks passed for “{checkResult.taskTitle}”
                    </div>
                    <ul className="space-y-1">
                      {checkResult.results.map((r) => (
                        <li key={r.id} className={`rounded border px-2 py-1 ${r.passed ? 'border-emerald-200 bg-emerald-50' : 'border-red-200 bg-red-50'}`}>
                          <span className="font-medium">{r.passed ? 'PASS' : 'FAIL'} {r.id}</span> — {r.detail}
                        </li>
                      ))}
                    </ul>
                    {checkResult.note && <p className="text-muted-foreground">{checkResult.note}</p>}
                  </div>
                ) : <p className="text-muted-foreground">Run the visible task checks to see task results here. Hidden checks run only during final evaluation.</p>
              )}
              {tab === 'test-results' && (
                checkResult ? (
                  <ul className="space-y-1">{checkResult.results.map((r) => (
                    <li key={r.id} className={r.passed ? 'text-emerald-700' : 'text-red-700'}>{r.passed ? 'PASS' : 'FAIL'} · {r.id} ({r.testCategory}, {r.marks} marks) — {r.title || r.detail}</li>
                  ))}</ul>
                ) : <p className="text-muted-foreground">No visible test results yet.</p>
              )}
              {tab === 'system-status' && (
                <div className="space-y-1">
                  <button onClick={refreshSystemStatus} className="rounded border px-2 py-0.5 text-xs hover:bg-muted">Refresh status</button>
                  <div>Attempt status: <strong>{attempt?.status}</strong></div>
                  <div>Environment: <strong>{envStatus?.status || envInfo?.status || attempt?.environmentStatus}</strong> · type {envStatus?.environmentType || envInfo?.environmentType}</div>
                  <div>Workspace files: {envStatus?.fileCount ?? files.length} · Working directory: <code>{cwd}</code></div>
                  <div>Commands executed: {attempt?.commandCount || 0} · Task check runs: {attempt?.runCount || 0}</div>
                  <div>Tools: {(envInfo?.installedTools || []).join(', ') || '—'}</div>
                  <div>Allowed external commands: {(envInfo?.allowedCommands || []).join(', ') || '—'}</div>
                  <div>Network policy: {(envInfo?.networkPolicy?.mode || 'local-only')} (loopback only)</div>
                  <div>Simulated commands: {(envInfo?.simulatedCommands || []).join(', ')}</div>
                </div>
              )}
              {tab === 'build-output' && (
                <pre className="whitespace-pre-wrap font-mono">{lastResult ? `${lastResult.stdout}${lastResult.stderr ? `\n[stderr]\n${lastResult.stderr}` : ''}\n\n(exit ${lastResult.exitCode}, ${lastResult.durationMs} ms)` : 'Run a build or test command in the terminal to see output here.'}</pre>
              )}
              {tab === 'deployment-status' && (
                <div className="space-y-1">
                  <p className="text-muted-foreground">Docker, Docker Compose, and Kubernetes commands use a deterministic local simulator. Check container and manifest state with <code>docker ps</code>, <code>docker compose config</code>, or <code>kubectl get all</code>.</p>
                  <p>Last simulated command: {lastResult?.simulated ? lastResult.command : 'none yet'}</p>
                  <p>Environment status: {attempt?.environmentStatus}</p>
                </div>
              )}
              {tab === 'logs' && (
                recentExecutions.length === 0 ? <p className="text-muted-foreground">No command history yet.</p> : (
                  <ul className="space-y-1 font-mono">
                    {recentExecutions.map((log: any, i: number) => (
                      <li key={i} className="border-b pb-1">
                        <span className="text-muted-foreground">{new Date(log.timestamp).toLocaleTimeString()} · {log.workingDirectory} · exit {log.exitCode} · {log.executionDuration}ms</span>
                        <div className="whitespace-pre-wrap">{log.commandMetadata?.command} {log.outputPreview ? `\n${log.outputPreview}` : ''}</div>
                      </li>
                    ))}
                  </ul>
                )
              )}
              {tab === 'submission-history' && (
                submissions.length === 0 ? <p className="text-muted-foreground">No submissions yet. Submit the assessment to see your evaluation history.</p> : (
                  <ul className="space-y-1">{submissions.map((s: any) => (
                    <li key={s._id}>Submitted {new Date(s.submittedAt).toLocaleString()} · {s.evaluationStatus} · {s.score ?? '—'}/{s.maxMarks ?? '—'} ({s.percentage ?? '—'}%)</li>
                  ))}</ul>
                )
              )}
            </div>
          </div>
        </div>

        {/* Right: file explorer + editor */}
        <div className="flex min-h-0 flex-col gap-2 overflow-hidden rounded-lg border bg-card">
          <div className="flex items-center justify-between border-b px-3 py-1.5">
            <span className="text-xs font-semibold">File Explorer</span>
            <div className="flex items-center gap-1">
              <button title="New file" onClick={createFile} disabled={!editable} className="rounded border p-1 hover:bg-muted disabled:opacity-40"><FilePlus2 className="h-3.5 w-3.5" /></button>
              <button title="New folder" onClick={createFolder} disabled={!editable} className="rounded border p-1 hover:bg-muted disabled:opacity-40"><FolderPlus className="h-3.5 w-3.5" /></button>
              <button title="Refresh files" onClick={() => void refreshFiles()} className="rounded border p-1 hover:bg-muted"><RefreshCw className="h-3.5 w-3.5" /></button>
            </div>
          </div>
          <div className="max-h-40 shrink-0 overflow-auto border-b p-2">
            {files.length === 0 ? <p className="text-xs text-muted-foreground">No files yet. Create files in the terminal or with the buttons above.</p> : (
              <ul className="space-y-0.5 font-mono text-xs">
                {files.map((f) => (
                  <li key={f}>
                    <button onClick={() => void openFile(f)} className={`flex w-full items-center gap-1 rounded px-1 py-0.5 text-left hover:bg-muted ${openPath === f ? 'bg-secondary font-medium' : ''}`}>
                      <ChevronRight className="h-3 w-3 shrink-0" /> <span className="truncate">{f}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex min-h-0 flex-1 flex-col">
            {openPath ? (
              <>
                <div className="flex items-center justify-between gap-1 border-b px-2 py-1">
                  <span className="truncate font-mono text-[11px]" title={openPath}>{openPath}{dirty ? ' *' : ''}</span>
                  <div className="flex shrink-0 items-center gap-1">
                    <button title="Save file" onClick={() => void saveCurrentFile()} disabled={!editable || saving || !dirty} className="rounded border p-1 hover:bg-muted disabled:opacity-40"><Save className="h-3.5 w-3.5" /></button>
                    <button title="Rename file" onClick={() => void renameFile()} disabled={!editable} className="rounded border p-1 text-xs hover:bg-muted disabled:opacity-40">Ren</button>
                    <button title="Delete file" onClick={() => void deleteFile()} disabled={!editable} className="rounded border p-1 text-red-600 hover:bg-muted disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
                <div className="min-h-0 flex-1">
                  {fileLoading ? <div className="p-3 text-xs text-muted-foreground">Loading file...</div> : (
                    <Editor
                      height="100%"
                      language={languageFor(openPath)}
                      theme="vs-dark"
                      value={fileContent}
                      onChange={(v) => setFileContent(v ?? '')}
                      options={{ readOnly: !editable, minimap: { enabled: false }, fontSize: 12, wordWrap: 'on', scrollBeyondLastLine: false, automaticLayout: true }}
                    />
                  )}
                </div>
                <div className="border-t px-2 py-1 text-[11px] text-muted-foreground">{dirty ? 'Unsaved changes' : `Saved${savedAt ? ` ${new Date(savedAt).toLocaleTimeString()}` : ''}`}</div>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center p-4 text-center text-xs text-muted-foreground">
                Select a file to view or edit it. Supported: Dockerfile, docker-compose.yml, .gitignore, shell scripts, YAML, workflows, Kubernetes manifests, Nginx config and .env templates.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Submit confirmation */}
      {showSubmitConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-background p-5 shadow-xl">
            <h3 className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-5 w-5 text-amber-600" /> Submit assessment?</h3>
            <p className="mt-2 text-sm text-muted-foreground">Your current environment state will be snapshotted and evaluated on the server. You cannot continue editing after submission.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setShowSubmitConfirm(false)} className="rounded-md border px-4 py-2 text-sm">Cancel</button>
              <button onClick={() => void doSubmit()} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Submit final</button>
            </div>
          </div>
        </div>
      )}

      {/* Reset confirmation */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-background p-5 shadow-xl">
            <h3 className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-5 w-5 text-amber-600" /> Reset environment?</h3>
            <p className="mt-2 text-sm text-muted-foreground">All files and simulated state will return to the initial task state. This cannot be undone.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setShowResetConfirm(false)} className="rounded-md border px-4 py-2 text-sm">Cancel</button>
              <button onClick={() => void doReset()} className="rounded-md bg-red-600 px-4 py-2 text-sm text-white">Reset environment</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default DevOpsWorkspacePage;
