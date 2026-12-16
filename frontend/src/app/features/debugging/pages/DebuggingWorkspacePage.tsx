import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import {
  AlertTriangle,
  Bug,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  FileCode2,
  History,
  Lightbulb,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Terminal,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '../../../components/ui/button';
import { debuggingApi, type SubmissionPayload } from '../services/debugging';
import type {
  DebuggingAttempt,
  RunCodeResponse,
  RunTestResult,
} from '../types';
import {
  difficultyClass,
  entryContent,
  formatClock,
  groupLabel,
  remainingFromServer,
  resolveLanguageSwitch,
  statusLabel,
  templateForLanguage,
  testsPassedSummary,
} from '../debuggingUtils';

type BottomTab = 'testcases' | 'output' | 'compiler' | 'runtime' | 'details' | 'hints';
type AutosaveState = 'saved' | 'saving' | 'unsaved' | 'error';

const TABS: Array<{ id: BottomTab; label: string }> = [
  { id: 'testcases', label: 'Test Cases' },
  { id: 'output', label: 'Output' },
  { id: 'compiler', label: 'Compiler Errors' },
  { id: 'runtime', label: 'Runtime Errors' },
  { id: 'details', label: 'Execution Details' },
  { id: 'hints', label: 'Debugging Hints' },
];

function StatusPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
      ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
    }`}>
      {ok ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}{label}
    </span>
  );
}

function TestResultCard({ result }: { result: RunTestResult }) {
  const passed = result.passed;
  return (
    <div className={`rounded-xl border p-3 ${passed ? 'border-emerald-200 bg-emerald-50/40' : 'border-rose-200 bg-rose-50/40'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {passed ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <XCircle className="h-4 w-4 text-rose-600" />}
          <span className="text-sm font-semibold text-foreground">{result.label || `Test ${result.index + 1}`}</span>
          <span className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">{groupLabel(result.group)}</span>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span>{statusLabel(result.status)}</span>
          <span>{result.runtimeMs} ms</span>
          {result.memoryKb != null && <span>{result.memoryKb} KB</span>}
        </div>
      </div>
      <div className="mt-2 grid gap-2 text-xs md:grid-cols-3">
        <div>
          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Input</p>
          <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-background p-2 font-mono text-[11px]">{result.input || '(empty)'}</pre>
        </div>
        <div>
          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Expected output</p>
          <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-background p-2 font-mono text-[11px]">{result.expectedOutput || '(empty)'}</pre>
        </div>
        <div>
          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Actual output</p>
          <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-background p-2 font-mono text-[11px]">{result.actualOutput || '(no output)'}</pre>
        </div>
      </div>
      {result.error && (
        <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-rose-100/60 p-2 font-mono text-[11px] text-rose-800">{result.error}</pre>
      )}
    </div>
  );
}

export function DebuggingWorkspacePage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const navigate = useNavigate();

  const [attempt, setAttempt] = useState<DebuggingAttempt | null>(null);
  const [language, setLanguage] = useState('');
  const [files, setFiles] = useState<Array<{ name: string; content: string }>>([]);
  const [activeFile, setActiveFile] = useState('');
  const [editorTheme, setEditorTheme] = useState<'vs' | 'vs-dark'>('vs');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<BottomTab>('testcases');
  const [autosave, setAutosave] = useState<AutosaveState>('saved');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [running, setRunning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [runResponse, setRunResponse] = useState<RunCodeResponse | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [revealingHint, setRevealingHint] = useState<number | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);

  const editorRef = useRef<any>(null);
  const lastSavedKeyRef = useRef('');
  const filesRef = useRef<Array<{ name: string; content: string }>>([]);
  const languageRef = useRef('');
  const autoSubmittedRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { filesRef.current = files; }, [files]);
  useEffect(() => { languageRef.current = language; }, [language]);

  const applyEditorState = (lang: string, nextFiles: Array<{ name: string; content: string }>, templateEntry?: string) => {
    const normalized = nextFiles.length > 0 ? nextFiles : [];
    const entry = normalized.find(f => f.name === templateEntry) || normalized[0];
    setLanguage(lang);
    setFiles(normalized);
    setActiveFile(entry?.name || '');
    languageRef.current = lang;
    filesRef.current = normalized;
  };

  const load = useCallback(async (opts: { silent?: boolean } = {}) => {
    if (!attemptId) return;
    if (!opts.silent) setLoading(true);
    setError(null);
    try {
      const res = await debuggingApi.getAttempt(attemptId);
      const a = res.attempt;
      setAttempt(a);
      if (a.status === 'EVALUATED') {
        navigate(`/debugging/attempts/${attemptId}/result`, { replace: true });
        return;
      }
      const template = templateForLanguage(a.problem.templates, a.language);
      const initialFiles = a.files && a.files.length > 0
        ? a.files
        : (template?.files || []).map(f => ({ name: f.name, content: f.content }));
      const initialLanguage = a.language || template?.language || '';
      applyEditorState(initialLanguage, initialFiles, template?.entryPoint);
      lastSavedKeyRef.current = JSON.stringify({ language: initialLanguage, files: initialFiles });
      setSavedAt(a.lastSavedAt);
      setAutosave('saved');
      const remainingAtFetch = remainingFromServer(a.serverTime, a.timeRemainingSeconds, Date.now());
      setRemaining(remainingAtFetch);
      if (a.status !== 'IN_PROGRESS') {
        navigate(`/debugging/attempts/${attemptId}/result`, { replace: true });
      }
    } catch (e: any) {
      setError(e?.message || 'Unable to load this attempt.');
    } finally {
      if (!opts.silent) setLoading(false);
    }
  }, [attemptId, navigate]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attemptId]);

  const currentTemplate = useMemo(
    () => (attempt ? templateForLanguage(attempt.problem.templates, language) : null),
    [attempt, language],
  );

  const activeContent = useMemo(
    () => files.find(f => f.name === activeFile)?.content ?? '',
    [files, activeFile],
  );

  const buildPayload = useCallback((): SubmissionPayload => {
    const currentFiles = filesRef.current;
    const tpl = attempt ? templateForLanguage(attempt.problem.templates, languageRef.current) : null;
    const entry = currentFiles.find(f => f.name === (tpl?.entryPoint || '')) || currentFiles[0];
    return {
      language: languageRef.current,
      sourceCode: entry?.content ?? '',
      files: currentFiles.map(f => ({ name: f.name, content: f.content })),
    };
  }, [attempt]);

  // ── Timer ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!attempt || attempt.status !== 'IN_PROGRESS') return;
    const timer = setInterval(() => {
      setRemaining(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [attempt]);

  const handleSubmit = useCallback(async (opts: { auto?: boolean } = {}) => {
    if (!attemptId || submitting) return;
    if (!opts.auto && !window.confirm('Submit your current solution? You cannot edit it after submission.')) return;
    setSubmitting(true);
    try {
      if (saveTimerRef.current) { clearTimeout(saveTimerRef.current); saveTimerRef.current = null; }
      const payload = buildPayload();
      await debuggingApi.submitAttempt(attemptId, payload);
      toast.success(opts.auto ? 'Time is up. Your solution was submitted.' : 'Solution submitted.');
      navigate(`/debugging/attempts/${attemptId}/result`);
    } catch (e: any) {
      const message = e?.message || 'Unable to submit your solution.';
      toast.error(message);
      if (/already submitted|being submitted/i.test(message)) {
        navigate(`/debugging/attempts/${attemptId}/result`);
      }
    } finally {
      setSubmitting(false);
    }
  }, [attemptId, submitting, buildPayload, navigate]);

  // Auto-submit when the timer reaches zero (once).
  useEffect(() => {
    if (!attempt || attempt.status !== 'IN_PROGRESS') return;
    if (remaining > 0 || autoSubmittedRef.current) return;
    if (attempt.timeRemainingSeconds <= 0 && remaining === 0 && !attempt.lastSavedAt) return;
    autoSubmittedRef.current = true;
    void handleSubmit({ auto: true });
  }, [remaining, attempt, handleSubmit]);

  // ── Autosave (debounced) ───────────────────────────────────────────────────
  const saveNow = useCallback(async (silent = true): Promise<boolean> => {
    if (!attemptId || !attempt || attempt.status !== 'IN_PROGRESS') return false;
    const payload = buildPayload();
    const key = JSON.stringify({ language: payload.language, files: payload.files });
    if (key === lastSavedKeyRef.current) {
      setAutosave('saved');
      return true;
    }
    setAutosave('saving');
    try {
      const res = await debuggingApi.saveAttempt(attemptId, payload);
      lastSavedKeyRef.current = key;
      setAutosave('saved');
      setSavedAt(res.savedAt);
      return true;
    } catch (e: any) {
      setAutosave('error');
      if (!silent) toast.error(e?.message || 'Autosave failed. Your code is still in the editor.');
      return false;
    }
  }, [attemptId, attempt, buildPayload]);

  useEffect(() => {
    if (!attempt || attempt.status !== 'IN_PROGRESS' || loading) return;
    const key = JSON.stringify({ language, files });
    if (key === lastSavedKeyRef.current) return;
    setAutosave('unsaved');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => { void saveNow(true); }, 1500);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files, language]);

  // ── Actions ────────────────────────────────────────────────────────────────
  const handleRun = useCallback(async () => {
    if (!attemptId || running || submitting) return;
    if (remaining <= 0) { toast.error('Time is up. Your saved code will be submitted.'); return; }
    setRunning(true);
    setRunError(null);
    try {
      const res = await debuggingApi.runCode(attemptId, buildPayload());
      setRunResponse(res);
      setActiveTab('testcases');
      lastSavedKeyRef.current = JSON.stringify({ language: languageRef.current, files: filesRef.current });
      setAutosave('saved');
      setSavedAt(new Date().toISOString());
      setAttempt(prev => (prev ? { ...prev, runCount: res.runCount, runLimit: res.runLimit } : prev));
    } catch (e: any) {
      setRunError(e?.message || 'Code execution failed. Your work is saved.');
      setActiveTab('details');
    } finally {
      setRunning(false);
    }
  }, [attemptId, running, submitting, remaining, buildPayload]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        void handleRun();
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveNow(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRun, saveNow]);

  const handleLanguageChange = (nextLanguage: string) => {
    if (!attempt || nextLanguage === language || submitting) return;
    if (!attempt.problem.templates.some(t => t.language === nextLanguage)) return;
    const resolved = resolveLanguageSwitch(attempt.problem.templates, attempt.drafts || [], nextLanguage);
    const tpl = templateForLanguage(attempt.problem.templates, nextLanguage);
    applyEditorState(nextLanguage, resolved.files, tpl?.entryPoint);
    setRunResponse(null);
    setRunError(null);
    setActiveTab('testcases');
    toast.success(`Switched to ${tpl?.label || nextLanguage}. Your previous draft is kept per language.`);
  };

  const handleResetToBuggy = () => {
    if (!attempt || submitting) return;
    if (!window.confirm('Reset the editor to the original buggy code for this language?')) return;
    const tpl = templateForLanguage(attempt.problem.templates, language);
    const originalFiles = (tpl?.files || []).map(f => ({ name: f.name, content: f.content }));
    applyEditorState(language, originalFiles, tpl?.entryPoint);
    setRunResponse(null);
    toast.success('Editor reset to the original buggy code.');
  };

  const handleRestoreSaved = async () => {
    if (!attemptId || submitting) return;
    setAutosave('saving');
    try {
      const res = await debuggingApi.getAttempt(attemptId);
      const a = res.attempt;
      if (a.status !== 'IN_PROGRESS') {
        navigate(`/debugging/attempts/${attemptId}/result`, { replace: true });
        return;
      }
      const tpl = templateForLanguage(a.problem.templates, a.language);
      const savedFiles = a.files && a.files.length > 0
        ? a.files
        : (tpl?.files || []).map(f => ({ name: f.name, content: f.content }));
      applyEditorState(a.language, savedFiles, tpl?.entryPoint);
      lastSavedKeyRef.current = JSON.stringify({ language: a.language, files: savedFiles });
      setAutosave('saved');
      setSavedAt(a.lastSavedAt);
      toast.success('Restored the last saved code.');
    } catch (e: any) {
      setAutosave('error');
      toast.error(e?.message || 'Unable to restore the last saved code.');
    }
  };

  const handleRevealHint = async (hintIndex: number) => {
    if (!attemptId || revealingHint != null || !attempt) return;
    const hint = attempt.hints.find(h => h.index === hintIndex);
    if (!hint || hint.revealed) return;
    if (hint.penaltyMarks > 0 && !window.confirm(`Reveal this hint? It applies a ${hint.penaltyMarks}-mark penalty to this attempt.`)) return;
    setRevealingHint(hintIndex);
    setHintError(null);
    try {
      const res = await debuggingApi.revealHint(attemptId, hintIndex);
      setAttempt(prev => (prev ? { ...prev, hints: res.hints } : prev));
      setActiveTab('hints');
    } catch (e: any) {
      setHintError(e?.message || 'Unable to reveal this hint.');
    } finally {
      setRevealingHint(null);
    }
  };

  const formatEditor = () => {
    try { editorRef.current?.getAction?.('editor.action.formatDocument')?.run?.(); } catch { /* ignore */ }
  };

  // ── Derived render data ────────────────────────────────────────────────────
  const results = runResponse?.results ?? [];
  const visibleTests = attempt?.problem.publicTestCases ?? [];
  const compileErrors = results.filter(r => r.status === 'compile_error');
  const runtimeErrors = results.filter(r => ['runtime_error', 'timeout', 'memory_limit'].includes(r.status));
  const testSummary = testsPassedSummary(results);
  const remainingHints = (attempt?.hints || []).filter(h => !h.revealed).length;
  const totalHints = (attempt?.hints || []).length;
  const autosaveText: Record<AutosaveState, string> = {
    saved: savedAt ? 'Saved' : 'Saved',
    saving: 'Saving…',
    unsaved: 'Unsaved changes',
    error: 'Save failed',
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center gap-2 bg-slate-50 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading debugging workspace…
      </div>
    );
  }

  if (error || !attempt) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md rounded-2xl border border-border bg-card p-6 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-rose-500" />
          <h1 className="mt-2 text-lg font-bold text-foreground">Unable to open this attempt</h1>
          <p className="mt-1 text-sm text-muted-foreground">{error || 'Attempt not found.'}</p>
          <div className="mt-4 flex justify-center gap-2">
            <Button variant="outline" onClick={() => navigate('/debugging')}>Back to dashboard</Button>
            <Button onClick={() => void load()}><RefreshCw className="h-4 w-4" /> Retry</Button>
          </div>
        </div>
      </div>
    );
  }

  const problem = attempt.problem;
  const lowTime = remaining > 0 && remaining <= 300;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50">
      {/* Top bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-white px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => navigate('/debugging')} aria-label="Exit debugging workspace">
            <ChevronLeft className="h-4 w-4" /> Exit
          </Button>
          <h1 className="truncate text-sm font-bold text-foreground md:text-base" title={problem.title}>{problem.title}</h1>
          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${difficultyClass(problem.difficulty)}`}>{problem.difficulty}</span>
          <span className="hidden rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 sm:inline">{problem.topic}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={language}
            onChange={e => handleLanguageChange(e.target.value)}
            aria-label="Programming language"
            disabled={submitting}
            className="rounded-md border border-border bg-white px-2 py-1.5 text-xs"
          >
            {problem.templates.map(t => (
              <option key={t.language} value={t.language}>{t.label}</option>
            ))}
          </select>

          <div className={`flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-bold tabular-nums ${
            lowTime ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-700'
          }`} title="Time remaining">
            <Clock className="h-3.5 w-3.5" /> {formatClock(remaining)}
          </div>

          <span className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium ${
            autosave === 'error' ? 'bg-rose-50 text-rose-700'
            : autosave === 'saved' ? 'bg-emerald-50 text-emerald-700'
            : 'bg-amber-50 text-amber-700'
          }`} title="Autosave status">
            {autosave === 'saving' ? <Loader2 className="h-3 w-3 animate-spin" /> : autosave === 'saved' ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
            {autosaveText[autosave]}
          </span>

          <Button variant="outline" size="sm" onClick={() => void handleRun()} disabled={running || submitting || remaining <= 0}>
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Run Code
          </Button>
          <Button size="sm" onClick={() => void handleSubmit()} disabled={submitting || remaining <= 0}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Submit Solution
          </Button>
        </div>
      </div>

      {runError && (
        <div className="flex shrink-0 items-center gap-2 border-b border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {runError}
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left sidebar: problem description */}
        {leftOpen && (
          <aside className="hidden w-[34%] max-w-[520px] shrink-0 flex-col overflow-y-auto border-r bg-white lg:flex">
            <div className="border-b p-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <Bug className="h-4 w-4 text-primary" /> Problem Description
                </h2>
                <Button variant="ghost" size="sm" onClick={() => setLeftOpen(false)} aria-label="Collapse problem panel">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="space-y-4 p-4 text-sm">
              {problem.bugCount != null && (
                <div className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                  <Bug className="h-3.5 w-3.5" /> This problem contains {problem.bugCount} intentional bug{problem.bugCount === 1 ? '' : 's'}.
                </div>
              )}
              <div>
                <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Statement</h3>
                <p className="whitespace-pre-wrap leading-relaxed text-slate-700">{problem.problemStatement}</p>
              </div>
              {problem.expectedBehavior && (
                <div>
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Expected behavior</h3>
                  <p className="whitespace-pre-wrap text-slate-700">{problem.expectedBehavior}</p>
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                {problem.inputFormat && (
                  <div>
                    <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Input format</h3>
                    <p className="whitespace-pre-wrap text-xs text-slate-700">{problem.inputFormat}</p>
                  </div>
                )}
                {problem.outputFormat && (
                  <div>
                    <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Output format</h3>
                    <p className="whitespace-pre-wrap text-xs text-slate-700">{problem.outputFormat}</p>
                  </div>
                )}
              </div>
              {problem.constraints.length > 0 && (
                <div>
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Constraints</h3>
                  <ul className="list-disc space-y-1 pl-5 text-xs text-slate-700">
                    {problem.constraints.map((c, i) => <li key={i}>{c}</li>)}
                  </ul>
                </div>
              )}
              {problem.instructions.length > 0 && (
                <div>
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Instructions</h3>
                  <ul className="list-disc space-y-1 pl-5 text-xs text-slate-700">
                    {problem.instructions.map((c, i) => <li key={i}>{c}</li>)}
                  </ul>
                </div>
              )}
              {problem.examples.length > 0 && (
                <div>
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Examples</h3>
                  <div className="space-y-2">
                    {problem.examples.map((ex, i) => (
                      <div key={i} className="rounded-lg border bg-slate-50 p-2.5 text-xs">
                        <p className="font-semibold text-muted-foreground">Example {i + 1}</p>
                        <p className="mt-1 font-mono text-[11px]">Input: {ex.input}</p>
                        <p className="font-mono text-[11px]">Output: {ex.output}</p>
                        {ex.explanation && <p className="mt-1 text-muted-foreground">{ex.explanation}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {visibleTests.length > 0 && (
                <div>
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Visible test cases</h3>
                  <div className="space-y-2">
                    {visibleTests.map(t => (
                      <div key={t.id} className="rounded-lg border p-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-700">{t.label}</span>
                          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-muted-foreground">{groupLabel(t.group)}</span>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap break-words font-mono text-[11px] text-slate-600">Input: {t.input || '(empty)'}</p>
                        <p className="whitespace-pre-wrap break-words font-mono text-[11px] text-slate-600">Expected: {t.expectedOutput || '(empty)'}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {problem.templates.length > 0 && (
                <div>
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Available hints</h3>
                  {totalHints > 0 ? (
                    <p className="text-xs text-muted-foreground">
                      {totalHints - remainingHints} of {totalHints} hints revealed. Use the Debugging Hints tab to unlock hints in order. Each hint may reduce your score.
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">Hints are not available for this problem.</p>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}

        {!leftOpen && (
          <button
            type="button"
            onClick={() => setLeftOpen(true)}
            className="hidden shrink-0 flex-col items-center justify-center gap-1 border-r bg-white px-1.5 text-[10px] font-semibold text-muted-foreground hover:bg-slate-50 lg:flex"
            aria-label="Expand problem panel"
          >
            <ChevronRight className="h-4 w-4" /> Problem
          </button>
        )}

        {/* Center: editor + bottom panel */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Editor toolbar / file tabs */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-white px-3 py-1.5">
            <div className="flex min-w-0 items-center gap-1">
              {files.map(f => (
                <button
                  key={f.name}
                  type="button"
                  onClick={() => setActiveFile(f.name)}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${
                    activeFile === f.name ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-slate-100'
                  }`}
                >
                  <FileCode2 className="h-3.5 w-3.5" /> {f.name}
                </button>
              ))}
              {currentTemplate && (
                <span className="hidden rounded-md bg-slate-100 px-2 py-0.5 text-[10px] text-muted-foreground sm:inline">
                  {currentTemplate.label}{currentTemplate.runtimeVersion ? ` · ${currentTemplate.runtimeVersion}` : ''}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button variant="ghost" size="sm" onClick={formatEditor} title="Format code">
                <Code2 className="h-3.5 w-3.5" /> Format
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setEditorTheme(t => (t === 'vs' ? 'vs-dark' : 'vs'))} title="Toggle editor theme">
                {editorTheme === 'vs' ? 'Dark theme' : 'Light theme'}
              </Button>
              <Button variant="ghost" size="sm" onClick={handleResetToBuggy} title="Reset editor to the original buggy code" disabled={submitting}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset to buggy code
              </Button>
              <Button variant="ghost" size="sm" onClick={() => void handleRestoreSaved()} title="Restore the last saved code" disabled={submitting}>
                <History className="h-3.5 w-3.5" /> Restore saved
              </Button>
            </div>
          </div>

          <div className="min-h-[42%] flex-1 border-b">
            <Editor
              height="100%"
              language={currentTemplate?.monaco || 'plaintext'}
              value={activeContent}
              theme={editorTheme}
              onChange={value => {
                const next = value ?? '';
                setFiles(prev => prev.map(f => (f.name === activeFile ? { ...f, content: next } : f)));
              }}
              onMount={editor => { editorRef.current = editor; }}
              options={{
                fontSize: 13,
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                automaticLayout: true,
                tabSize: 2,
                lineNumbers: 'on',
                autoIndent: 'full',
                formatOnPaste: true,
                find: { addExtraSpaceOnTop: true },
                wordWrap: 'on',
                readOnly: submitting,
              }}
            />
          </div>

          {/* Bottom panel */}
          <div className="flex min-h-[30%] shrink-0 flex-col overflow-hidden bg-white" style={{ height: '34%' }}>
            <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b px-2">
              {TABS.map(tab => {
                const badge = tab.id === 'testcases' && runResponse ? `${runResponse.summary.passed}/${runResponse.summary.total}` : null;
                const errCount = tab.id === 'compiler' ? compileErrors.length : tab.id === 'runtime' ? runtimeErrors.length : null;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`whitespace-nowrap border-b-2 px-2.5 py-2 text-[11px] font-semibold transition ${
                      activeTab === tab.id ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {tab.label}
                    {badge && <span className="ml-1 rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-600">{badge}</span>}
                    {errCount != null && errCount > 0 && <span className="ml-1 rounded-full bg-rose-100 px-1.5 text-[10px] text-rose-700">{errCount}</span>}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {activeTab === 'testcases' && (
                <div className="space-y-2">
                  {!runResponse && (
                    <div className="rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">
                      Run your code to test it against the visible test cases.
                      {visibleTests.length > 0 && (
                        <div className="mt-2 flex flex-wrap justify-center gap-1">
                          {visibleTests.map(t => (
                            <span key={t.id} className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px]">{t.label}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {runResponse && results.length === 0 && (
                    <p className="text-xs text-muted-foreground">No test results returned.</p>
                  )}
                  {results.map(r => <TestResultCard key={`${r.index}-${r.label}`} result={r} />)}
                </div>
              )}

              {activeTab === 'output' && (
                <div className="space-y-2">
                  {!runResponse ? (
                    <p className="text-xs text-muted-foreground">Run your code to see the output for each visible test case.</p>
                  ) : results.map(r => (
                    <div key={r.index} className="rounded-lg border bg-slate-50 p-2.5">
                      <p className="text-[11px] font-semibold text-muted-foreground">{r.label} · {statusLabel(r.status)}</p>
                      <pre className="mt-1 whitespace-pre-wrap break-words font-mono text-[11px] text-slate-700">{r.actualOutput || '(no output)'}</pre>
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'compiler' && (
                <div className="space-y-2">
                  {!runResponse ? (
                    <p className="text-xs text-muted-foreground">Compilation messages will appear here after you run your code.</p>
                  ) : compileErrors.length === 0 ? (
                    <p className="text-xs text-emerald-700">No compilation errors. Compilation status: {runResponse.summary.compileStatus}.</p>
                  ) : compileErrors.map(r => (
                    <pre key={r.index} className="whitespace-pre-wrap break-words rounded-lg border border-rose-200 bg-rose-50 p-2.5 font-mono text-[11px] text-rose-800">{r.error || 'Compilation failed.'}</pre>
                  ))}
                </div>
              )}

              {activeTab === 'runtime' && (
                <div className="space-y-2">
                  {!runResponse ? (
                    <p className="text-xs text-muted-foreground">Runtime errors and timeouts will appear here after you run your code.</p>
                  ) : runtimeErrors.length === 0 ? (
                    <p className="text-xs text-emerald-700">No runtime errors. Runtime status: {runResponse.summary.runtimeStatus}.</p>
                  ) : runtimeErrors.map(r => (
                    <div key={r.index} className="rounded-lg border border-rose-200 bg-rose-50 p-2.5">
                      <p className="text-[11px] font-semibold text-rose-800">{r.label} · {statusLabel(r.status)}</p>
                      <pre className="mt-1 whitespace-pre-wrap break-words font-mono text-[11px] text-rose-800">{r.error || r.actualOutput || 'Runtime failure.'}</pre>
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'details' && (
                <div className="space-y-3 text-xs">
                  {runError && (
                    <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-rose-800">{runError}</div>
                  )}
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-lg border p-2.5">
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Compile status</p>
                      <p className="mt-0.5 font-semibold text-foreground">{runResponse ? runResponse.summary.compileStatus : '—'}</p>
                    </div>
                    <div className="rounded-lg border p-2.5">
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Runtime status</p>
                      <p className="mt-0.5 font-semibold text-foreground">{runResponse ? runResponse.summary.runtimeStatus : '—'}</p>
                    </div>
                    <div className="rounded-lg border p-2.5">
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Tests passed</p>
                      <p className="mt-0.5 font-semibold text-foreground">{runResponse ? `${runResponse.summary.passed} / ${runResponse.summary.total}` : '—'}</p>
                    </div>
                    <div className="rounded-lg border p-2.5">
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Runs used</p>
                      <p className="mt-0.5 font-semibold text-foreground">{attempt.runCount} / {attempt.runLimit}</p>
                    </div>
                  </div>
                  {runResponse && results.length > 0 && (
                    <div className="overflow-x-auto rounded-lg border">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-50 text-muted-foreground">
                          <tr>
                            <th className="px-2 py-1.5">Test</th>
                            <th className="px-2 py-1.5">Group</th>
                            <th className="px-2 py-1.5">Status</th>
                            <th className="px-2 py-1.5">Time</th>
                            <th className="px-2 py-1.5">Memory</th>
                          </tr>
                        </thead>
                        <tbody>
                          {results.map(r => (
                            <tr key={r.index} className="border-t">
                              <td className="px-2 py-1.5">{r.label}</td>
                              <td className="px-2 py-1.5">{groupLabel(r.group)}</td>
                              <td className="px-2 py-1.5">{statusLabel(r.status)}</td>
                              <td className="px-2 py-1.5">{r.runtimeMs} ms</td>
                              <td className="px-2 py-1.5">{r.memoryKb != null ? `${r.memoryKb} KB` : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    Execution metadata is recorded for this attempt. Full logs are not kept indefinitely.
                  </p>
                </div>
              )}

              {activeTab === 'hints' && (
                <div className="space-y-2">
                  {hintError && (
                    <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">{hintError}</div>
                  )}
                  {totalHints === 0 ? (
                    <p className="text-xs text-muted-foreground">No hints are configured for this problem.</p>
                  ) : (
                    attempt.hints.map(h => (
                      <div key={h.index} className="rounded-xl border p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                            <Lightbulb className="h-4 w-4 text-amber-500" /> Hint {h.order}
                            {h.penaltyMarks > 0 && !h.revealed && (
                              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">-{h.penaltyMarks} marks</span>
                            )}
                          </div>
                          {h.revealed ? (
                            <StatusPill ok label="Revealed" />
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={!h.available || revealingHint != null || remaining <= 0}
                              onClick={() => void handleRevealHint(h.index)}
                            >
                              {revealingHint === h.index ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lightbulb className="h-3.5 w-3.5" />}
                              Reveal hint
                            </Button>
                          )}
                        </div>
                        {h.revealed ? (
                          <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900">{h.text}</p>
                        ) : (
                          <p className="mt-2 text-[11px] text-muted-foreground">
                            {h.available
                              ? 'Available now. Revealing it applies the penalty shown above.'
                              : h.availableAfterMinutes > 0
                                ? `Unlocks ${h.availableAfterMinutes} minute${h.availableAfterMinutes === 1 ? '' : 's'} after the attempt starts. Reveal earlier hints first.`
                                : 'Reveal the previous hint first.'}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </main>

        {/* Right sidebar */}
        {rightOpen && (
          <aside className="hidden w-64 shrink-0 flex-col overflow-y-auto border-l bg-white p-3 xl:flex">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Debugging Insights</h2>
              <Button variant="ghost" size="sm" onClick={() => setRightOpen(false)} aria-label="Collapse insights panel">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
            <div className="space-y-2.5 text-xs">
              <div className="rounded-xl border p-3">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Visible tests passed</p>
                <p className="mt-0.5 text-lg font-black text-foreground">
                  {runResponse ? `${testSummary.passed}/${testSummary.total}` : `—/${visibleTests.length}`}
                </p>
              </div>
              <div className="rounded-xl border p-3">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Last execution</p>
                <p className="mt-0.5 font-semibold text-foreground">
                  {runResponse ? statusLabel(runResponse.summary.runtimeStatus === 'OK' ? (runResponse.summary.passed === runResponse.summary.total ? 'passed' : 'failed') : runResponse.summary.runtimeStatus.toLowerCase()) : 'Not run yet'}
                </p>
                {runResponse && (
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {runResponse.summary.passed}/{runResponse.summary.total} passed · runs {runResponse.runCount}/{runResponse.runLimit}
                  </p>
                )}
              </div>
              <div className={`rounded-xl border p-3 ${lowTime ? 'border-rose-200 bg-rose-50' : ''}`}>
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Remaining time</p>
                <p className={`mt-0.5 text-lg font-black tabular-nums ${lowTime ? 'text-rose-700' : 'text-foreground'}`}>{formatClock(remaining)}</p>
              </div>
              <div className="rounded-xl border p-3">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Available hints</p>
                <p className="mt-0.5 font-semibold text-foreground">{totalHints === 0 ? 'None' : `${remainingHints} remaining`}</p>
                {remainingHints > 0 && (
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Reveal from the Debugging Hints tab.</p>
                )}
              </div>
              {problem.bugCategories.length > 0 && (
                <div className="rounded-xl border p-3">
                  <p className="text-[10px] font-bold uppercase text-muted-foreground">Bug categories</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {problem.bugCategories.map(cat => (
                      <span key={cat} className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">{cat}</span>
                    ))}
                  </div>
                </div>
              )}
              <div className="rounded-xl border p-3">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Attempt</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Attempt #{attempt.attemptNumber} · {problem.maxMarks} marks · {problem.durationMinutes} min limit
                </p>
              </div>
              <div className="rounded-xl border border-dashed p-3 text-[11px] text-muted-foreground">
                <Terminal className="mb-1 h-3.5 w-3.5" />
                Shortcuts: Ctrl/Cmd + Enter runs code. Ctrl/Cmd + S saves now. Hidden tests run only when you submit.
              </div>
              <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 p-2 text-[11px] text-muted-foreground">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" /> Hidden test inputs and expected outputs are never shown.
              </div>
            </div>
          </aside>
        )}
        {!rightOpen && (
          <button
            type="button"
            onClick={() => setRightOpen(true)}
            className="hidden shrink-0 flex-col items-center justify-center gap-1 border-l bg-white px-1.5 text-[10px] font-semibold text-muted-foreground hover:bg-slate-50 xl:flex"
            aria-label="Expand insights panel"
          >
            <ChevronLeft className="h-4 w-4" /> Insights
          </button>
        )}
      </div>
    </div>
  );
}
