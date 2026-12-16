import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  BarChart3,
  BookOpen,
  Bug,
  CheckCircle2,
  Code2,
  Copy,
  Edit3,
  Eye,
  FilePlus2,
  History,
  Languages,
  ListChecks,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Sliders,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Button } from '../../../components/ui/button';
import { debuggingAdminApi } from '../services/debugging';
import type {
  AdminAnalytics,
  AdminAttemptDetail,
  AdminAttemptSummary,
  AdminProblem,
  DebuggingProblemDetail,
} from '../types';

const DIFFICULTIES = ['Easy', 'Medium', 'Hard', 'Expert'];
const TOPICS = [
  'Arrays', 'Strings', 'Searching', 'Sorting', 'Recursion', 'Dynamic Programming',
  'Data Structures', 'Algorithms', 'Object-Oriented Programming', 'Database',
  'API and Backend', 'Frontend', 'Language-specific debugging',
];
const PROBLEM_TYPES: Array<[string, string]> = [
  ['logical', 'Logical Error'],
  ['syntax', 'Syntax Error'],
  ['runtime', 'Runtime Error'],
  ['edge_case', 'Edge Case Error'],
  ['performance', 'Performance Error'],
  ['memory', 'Memory Error'],
  ['api_backend', 'API and Backend Debugging'],
  ['frontend', 'Frontend Debugging'],
];
const LANGUAGES: Array<[string, string, string, string]> = [
  ['python', 'Python', 'python3', 'main.py'],
  ['javascript', 'JavaScript', 'node20', 'main.js'],
  ['typescript', 'TypeScript', 'typescript5', 'main.ts'],
  ['java', 'Java', 'java17', 'Main.java'],
  ['cpp', 'C++', 'c++17', 'main.cpp'],
  ['c', 'C', 'c11', 'main.c'],
  ['sql', 'SQL', 'sqlite3', 'query.sql'],
];
const CRITERIA_DEFS = [
  ['visible_tests', 'Correctness against visible tests'],
  ['hidden_tests', 'Hidden test cases'],
  ['edge_cases', 'Edge-case handling'],
  ['code_quality', 'Code quality'],
  ['performance', 'Performance'],
  ['time_efficiency', 'Time efficiency'],
] as const;
const BUG_CATEGORIES = [
  'logic', 'boundary', 'off_by_one', 'null_reference', 'type_error',
  'state_management', 'validation', 'error_handling', 'performance', 'memory',
  'syntax', 'api_contract', 'database_query',
];
const BUG_SEVERITIES = ['low', 'medium', 'high', 'critical'];
const TEST_GROUPS = ['normal', 'edge', 'boundary', 'performance', 'custom'];
const VALIDATION_MODES: Array<[string, string]> = [
  ['exact', 'Exact output'],
  ['json', 'JSON comparison'],
  ['custom', 'Custom (normalized)'],
];

const inputClass = 'w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs outline-none focus:border-primary';
const labelClass = 'mb-1 block text-[11px] font-semibold text-muted-foreground';
const textareaClass = 'w-full rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-[11px] outline-none focus:border-primary';

function fmtDate(value: string | null | undefined) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
}

function linesToArray(value: string): string[] {
  return String(value || '').split('\n').map(s => s.trim()).filter(Boolean);
}

function toLocalInput(value: string | null | undefined): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultCriteria() {
  return CRITERIA_DEFS.map(([key, label], i) => ({
    key,
    label,
    maxMarks: [10, 50, 15, 10, 10, 5][i],
  }));
}

function emptyDraft(): any {
  return {
    _id: undefined,
    title: '',
    slug: '',
    shortDescription: '',
    problemStatement: '',
    expectedBehavior: '',
    inputFormat: '',
    outputFormat: '',
    constraintsText: '',
    instructionsText: '',
    examples: [],
    difficulty: 'Easy',
    category: 'Arrays',
    tagsText: '',
    problemType: 'logical',
    languageTemplates: [],
    testCases: [],
    bugConfig: { showCount: false, bugs: [] },
    evaluationConfig: {
      criteria: defaultCriteria(),
      maxMarks: 100,
      hintsEnabled: true,
      hintPenaltyMarks: 5,
      hintsVisibleAfterSubmission: true,
      showBugCount: false,
      showBugCategories: false,
      showBuggyCodeAfterSubmit: true,
      showUserCodeAfterSubmit: true,
      showBugDescriptionsAfterSubmit: true,
      showReferenceSolutionAfterSubmit: false,
      aiFeedbackEnabled: true,
      runLimit: 20,
      timeoutMs: 5000,
      maxSourceBytes: 50000,
      passingPercentage: 40,
      responseTimeoutMs: 2000,
    },
    hints: [],
    estimatedMinutes: 20,
    durationMinutes: 30,
    maxAttempts: 5,
    visibility: 'PUBLIC',
    availableFrom: '',
    availableUntil: '',
    isPublished: false,
  };
}

function draftFromProblem(p: AdminProblem): any {
  const cfg = { ...emptyDraft().evaluationConfig, ...(p.evaluationConfig || {}) };
  const criteria = Array.isArray(cfg.criteria) && cfg.criteria.length
    ? cfg.criteria.map((c: any) => ({ key: c.key, label: c.label || c.key, maxMarks: Number(c.maxMarks) || 0 }))
    : defaultCriteria();
  return {
    _id: p._id,
    title: p.title || '',
    slug: p.slug || '',
    shortDescription: p.shortDescription || '',
    problemStatement: p.problemStatement || '',
    expectedBehavior: p.expectedBehavior || '',
    inputFormat: p.inputFormat || '',
    outputFormat: p.outputFormat || '',
    constraintsText: (p.constraints || []).join('\n'),
    instructionsText: (p.instructions || []).join('\n'),
    examples: (p.examples || []).map(e => ({ ...e })),
    difficulty: p.difficulty || 'Easy',
    category: p.category || 'Arrays',
    tagsText: (p.tags || []).join(', '),
    problemType: p.problemType || 'logical',
    languageTemplates: (p.languageTemplates || []).map(t => ({
      language: t.language,
      runtimeVersion: t.runtimeVersion || '',
      entryPoint: t.entryPoint || '',
      starterCodeVersion: t.starterCodeVersion || 1,
      files: (t.files || []).map(f => ({ name: f.name, content: f.content || '', isEntry: Boolean(f.isEntry) })),
      referenceSolution: t.referenceSolution || '',
    })),
    testCases: (p.testCases || []).map(t => ({
      _id: t._id,
      label: t.label || '',
      group: t.group || 'normal',
      visibility: t.visibility || 'public',
      input: t.input || '',
      expectedOutput: t.expectedOutput || '',
      validationMode: t.validationMode || 'exact',
      customValidator: t.customValidator || '',
      weight: Number(t.weight) || 1,
      timeoutMs: Number(t.timeoutMs) || 0,
    })),
    bugConfig: {
      showCount: Boolean(p.bugConfig?.showCount),
      bugs: (p.bugConfig?.bugs || []).map(b => ({ ...b })),
    },
    evaluationConfig: { ...cfg, criteria },
    hints: (p.hints || []).map(h => ({ ...h })),
    estimatedMinutes: p.estimatedMinutes ?? 20,
    durationMinutes: p.durationMinutes ?? 30,
    maxAttempts: p.maxAttempts ?? 5,
    visibility: p.visibility || 'PUBLIC',
    availableFrom: toLocalInput(p.availableFrom),
    availableUntil: toLocalInput(p.availableUntil),
    isPublished: Boolean(p.isPublished),
  };
}

function payloadFromDraft(d: any): any {
  const templates = (d.languageTemplates || []).map((t: any) => {
    const files = (t.files || []).map((f: any) => ({
      name: String(f.name || '').trim(),
      content: f.content || '',
      isEntry: Boolean(f.isEntry),
    }));
    if (files.length > 0 && !files.some((f: any) => f.isEntry)) files[0].isEntry = true;
    const entry = files.find((f: any) => f.isEntry) || files[0];
    return {
      language: t.language,
      runtimeVersion: t.runtimeVersion || '',
      entryPoint: String(t.entryPoint || entry?.name || '').trim(),
      starterCodeVersion: Number(t.starterCodeVersion) || 1,
      files,
      referenceSolution: t.referenceSolution || '',
    };
  });
  return {
    title: d.title,
    slug: d.slug,
    shortDescription: d.shortDescription,
    problemStatement: d.problemStatement,
    expectedBehavior: d.expectedBehavior,
    inputFormat: d.inputFormat,
    outputFormat: d.outputFormat,
    constraints: linesToArray(d.constraintsText),
    instructions: linesToArray(d.instructionsText),
    examples: (d.examples || []).filter((e: any) => e.input || e.output).map((e: any) => ({
      input: e.input || '',
      output: e.output || '',
      explanation: e.explanation || '',
    })),
    difficulty: d.difficulty,
    category: d.category,
    tags: String(d.tagsText || '').split(',').map((s: string) => s.trim()).filter(Boolean),
    problemType: d.problemType,
    supportedLanguages: templates.map((t: any) => t.language),
    languageTemplates: templates,
    testCases: (d.testCases || []).map((t: any) => {
      const out: any = {
        label: t.label || '',
        group: t.group || 'normal',
        visibility: t.visibility || 'public',
        input: t.input || '',
        expectedOutput: t.expectedOutput || '',
        validationMode: t.validationMode || 'exact',
        customValidator: t.customValidator || '',
        weight: Number(t.weight) || 1,
        timeoutMs: Number(t.timeoutMs) || 0,
      };
      if (t._id) out._id = t._id;
      return out;
    }),
    bugConfig: {
      showCount: Boolean(d.bugConfig?.showCount),
      bugs: (d.bugConfig?.bugs || []).map((b: any, i: number) => ({
        bugId: b.bugId || `bug-${i + 1}`,
        category: b.category || 'logic',
        severity: b.severity || 'medium',
        description: b.description || '',
        internalExplanation: b.internalExplanation || '',
        file: b.file || '',
        lineStart: Number(b.lineStart) || 0,
        lineEnd: Number(b.lineEnd) || 0,
        expectedCorrection: b.expectedCorrection || '',
        marks: Number(b.marks) || 0,
      })),
    },
    evaluationConfig: {
      ...d.evaluationConfig,
      criteria: (d.evaluationConfig.criteria || []).map((c: any) => ({
        key: c.key,
        label: c.label,
        maxMarks: Number(c.maxMarks) || 0,
      })),
      maxMarks: Number(d.evaluationConfig.maxMarks) || 100,
    },
    hints: (d.hints || []).filter((h: any) => h.text && String(h.text).trim()).map((h: any, i: number) => ({
      hintId: h.hintId || `hint-${i + 1}`,
      order: i + 1,
      text: h.text,
      availableAfterMinutes: Number(h.availableAfterMinutes) || 0,
      penaltyMarks: Number(h.penaltyMarks) || 0,
      isActive: h.isActive !== false,
    })),
    estimatedMinutes: Number(d.estimatedMinutes) || 20,
    durationMinutes: Number(d.durationMinutes) || 30,
    maxAttempts: Number(d.maxAttempts) || 5,
    visibility: d.visibility || 'PUBLIC',
    availableFrom: d.availableFrom || null,
    availableUntil: d.availableUntil || null,
    isPublished: Boolean(d.isPublished),
  };
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-medium">
      <span>{label}</span>
      <input type="checkbox" checked={Boolean(checked)} onChange={e => onChange(e.target.checked)} className="h-3.5 w-3.5" />
    </label>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-black text-foreground">{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function AdminDebuggingPage() {
  const [tab, setTab] = useState<'problems' | 'attempts' | 'analytics'>('problems');
  const [problems, setProblems] = useState<AdminProblem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTab, setEditorTab] = useState<'basics' | 'languages' | 'tests' | 'bugs' | 'evaluation' | 'hints'>('basics');
  const [draft, setDraft] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [preview, setPreview] = useState<DebuggingProblemDetail | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [attempts, setAttempts] = useState<AdminAttemptSummary[]>([]);
  const [attemptsLoading, setAttemptsLoading] = useState(false);
  const [attemptFilter, setAttemptFilter] = useState('');
  const [attemptDetail, setAttemptDetail] = useState<AdminAttemptDetail | null>(null);
  const [attemptDetailLoading, setAttemptDetailLoading] = useState(false);

  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  const loadProblems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;
      const list = await debuggingAdminApi.listProblems(params);
      setProblems(list);
    } catch (e: any) {
      setError(e?.message || 'Unable to load debugging problems.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    if (tab === 'problems') void loadProblems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, statusFilter]);

  const loadAttempts = useCallback(async () => {
    setAttemptsLoading(true);
    try {
      const params: Record<string, any> = { limit: 50 };
      if (attemptFilter) params.status = attemptFilter;
      const res = await debuggingAdminApi.listAttempts(params);
      setAttempts(res.attempts || []);
    } catch (e: any) {
      toast.error(e?.message || 'Unable to load attempts.');
    } finally {
      setAttemptsLoading(false);
    }
  }, [attemptFilter]);

  useEffect(() => {
    if (tab === 'attempts') void loadAttempts();
  }, [tab, loadAttempts]);

  const loadAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    try {
      setAnalytics(await debuggingAdminApi.analytics());
    } catch (e: any) {
      toast.error(e?.message || 'Unable to load analytics.');
    } finally {
      setAnalyticsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'analytics') void loadAnalytics();
  }, [tab, loadAnalytics]);

  const openCreate = () => {
    setDraft(emptyDraft());
    setEditorTab('basics');
    setSaveError(null);
    setEditorOpen(true);
  };

  const openEdit = async (id: string) => {
    try {
      const full = await debuggingAdminApi.getProblem(id);
      setDraft(draftFromProblem(full));
      setEditorTab('basics');
      setSaveError(null);
      setEditorOpen(true);
    } catch (e: any) {
      toast.error(e?.message || 'Unable to open this problem.');
    }
  };

  const saveDraft = async () => {
    if (!draft) return;
    setSaving(true);
    setSaveError(null);
    try {
      const payload = payloadFromDraft(draft);
      if (draft._id) {
        await debuggingAdminApi.updateProblem(draft._id, payload);
        toast.success('Problem updated.');
      } else {
        await debuggingAdminApi.createProblem(payload);
        toast.success('Problem created.');
      }
      setEditorOpen(false);
      setDraft(null);
      await loadProblems();
    } catch (e: any) {
      setSaveError(e?.message || 'Unable to save this problem.');
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (id: string, action: string, fn: () => Promise<any>, successMessage: string) => {
    setBusyId(id);
    try {
      await fn();
      toast.success(successMessage);
      await loadProblems();
    } catch (e: any) {
      toast.error(e?.message || 'Action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (p: AdminProblem) => {
    if (!window.confirm(`Delete "${p.title}"? Problems with existing attempts are archived instead of deleted.`)) return;
    setBusyId(p._id);
    try {
      const res = await debuggingAdminApi.deleteProblem(p._id);
      toast.success(res.message || 'Problem removed.');
      await loadProblems();
    } catch (e: any) {
      toast.error(e?.message || 'Delete failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const res = await debuggingAdminApi.seed();
      toast.success(`Seed complete: ${res.created} created, ${res.updated} updated${res.failed ? `, ${res.failed} failed` : ''}.`);
      await loadProblems();
    } catch (e: any) {
      toast.error(e?.message || 'Seed failed.');
    } finally {
      setSeeding(false);
    }
  };

  const openPreview = async (id: string) => {
    setPreviewLoading(true);
    try {
      setPreview(await debuggingAdminApi.previewProblem(id));
    } catch (e: any) {
      toast.error(e?.message || 'Unable to load preview.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const openAttemptDetail = async (id: string) => {
    setAttemptDetailLoading(true);
    try {
      setAttemptDetail(await debuggingAdminApi.getAttempt(id));
    } catch (e: any) {
      toast.error(e?.message || 'Unable to load attempt.');
    } finally {
      setAttemptDetailLoading(false);
    }
  };

  // ── Draft mutation helpers ────────────────────────────────────────────────
  const patch = (partial: any) => setDraft((d: any) => (d ? { ...d, ...partial } : d));
  const patchConfig = (partial: any) => setDraft((d: any) => (d ? { ...d, evaluationConfig: { ...d.evaluationConfig, ...partial } } : d));

  const addTemplate = (language: string) => {
    if (!draft || draft.languageTemplates.some((t: any) => t.language === language)) return;
    const def = LANGUAGES.find(l => l[0] === language);
    if (!def) return;
    const newTemplate = {
      language,
      runtimeVersion: def[2],
      entryPoint: def[3],
      starterCodeVersion: 1,
      files: [{ name: def[3], content: '', isEntry: true }],
      referenceSolution: '',
    };
    patch({ languageTemplates: [...draft.languageTemplates, newTemplate] });
  };

  const patchTemplate = (idx: number, partial: any) => {
    if (!draft) return;
    patch({
      languageTemplates: draft.languageTemplates.map((t: any, i: number) => (i === idx ? { ...t, ...partial } : t)),
    });
  };

  const addTestCase = (visibility: 'public' | 'hidden') => {
    if (!draft) return;
    const next = {
      label: visibility === 'public' ? `Public test ${draft.testCases.filter((t: any) => t.visibility === 'public').length + 1}` : `Hidden test ${draft.testCases.filter((t: any) => t.visibility === 'hidden').length + 1}`,
      group: 'normal',
      visibility,
      input: '',
      expectedOutput: '',
      validationMode: 'exact',
      customValidator: '',
      weight: 1,
      timeoutMs: 0,
    };
    patch({ testCases: [...draft.testCases, next] });
  };

  const patchTestCase = (idx: number, partial: any) => {
    if (!draft) return;
    patch({ testCases: draft.testCases.map((t: any, i: number) => (i === idx ? { ...t, ...partial } : t)) });
  };

  const addBug = () => {
    if (!draft) return;
    const bug = {
      bugId: `bug-${(draft.bugConfig.bugs || []).length + 1}`,
      category: 'logic',
      severity: 'medium',
      description: '',
      internalExplanation: '',
      file: draft.languageTemplates[0]?.entryPoint || '',
      lineStart: 0,
      lineEnd: 0,
      expectedCorrection: '',
      marks: 0,
    };
    patch({ bugConfig: { ...draft.bugConfig, bugs: [...(draft.bugConfig.bugs || []), bug] } });
  };

  const patchBug = (idx: number, partial: any) => {
    if (!draft) return;
    patch({
      bugConfig: {
        ...draft.bugConfig,
        bugs: (draft.bugConfig.bugs || []).map((b: any, i: number) => (i === idx ? { ...b, ...partial } : b)),
      },
    });
  };

  const addHint = () => {
    if (!draft) return;
    patch({
      hints: [...(draft.hints || []), {
        hintId: `hint-${(draft.hints || []).length + 1}`,
        order: (draft.hints || []).length + 1,
        text: '',
        availableAfterMinutes: 0,
        penaltyMarks: Number(draft.evaluationConfig.hintPenaltyMarks) || 0,
        isActive: true,
      }],
    });
  };

  const patchHint = (idx: number, partial: any) => {
    if (!draft) return;
    patch({ hints: draft.hints.map((h: any, i: number) => (i === idx ? { ...h, ...partial } : h)) });
  };

  const criteriaTotal = useMemo(() => {
    if (!draft) return 0;
    return (draft.evaluationConfig?.criteria || []).reduce((s: number, c: any) => s + (Number(c.maxMarks) || 0), 0);
  }, [draft]);

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary">Admin · Debugging Round</p>
          <h1 className="mt-1 text-2xl font-black text-foreground">Debugging Problem Management</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create debugging problems, configure buggy code, test cases, bug metadata, hints and scoring.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin"><Button variant="outline" size="sm"><ArrowLeft className="h-4 w-4" /> Admin home</Button></Link>
          <Button variant="outline" size="sm" onClick={() => void loadProblems()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={() => void handleSeed()} disabled={seeding}>
            {seeding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Seed samples
          </Button>
          <Button size="sm" onClick={openCreate}><FilePlus2 className="h-4 w-4" /> New problem</Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-card p-1">
        {([
          ['problems', 'Problems', BookOpen],
          ['attempts', 'Attempts', History],
          ['analytics', 'Analytics', BarChart3],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${
              tab === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-slate-100'
            }`}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {/* ── Problems tab ────────────────────────────────────────────────────── */}
      {tab === 'problems' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 rounded-2xl border border-border bg-card p-3">
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') void loadProblems(); }}
              placeholder="Search title, description or tags"
              className="min-w-[220px] flex-1 rounded-lg border border-border bg-background px-3 py-2 text-xs"
            />
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="rounded-lg border border-border bg-background px-3 py-2 text-xs"
            >
              <option value="">All statuses</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>
            <Button size="sm" onClick={() => void loadProblems()}><RefreshCw className="h-4 w-4" /> Search</Button>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              <AlertTriangle className="h-4 w-4" /> {error}
              <Button size="sm" variant="outline" className="ml-auto" onClick={() => void loadProblems()}>Retry</Button>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-card p-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading problems…
            </div>
          ) : problems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
              <Bug className="mx-auto h-8 w-8 text-muted-foreground" />
              <h2 className="mt-2 font-semibold">No debugging problems yet</h2>
              <p className="mt-1 text-sm text-muted-foreground">Create a problem or seed the sample problems to get started.</p>
              <div className="mt-3 flex justify-center gap-2">
                <Button size="sm" onClick={openCreate}><Plus className="h-4 w-4" /> New problem</Button>
                <Button size="sm" variant="outline" onClick={() => void handleSeed()}><Sparkles className="h-4 w-4" /> Seed samples</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {problems.map(p => {
                const publicCount = (p.testCases || []).filter(t => t.visibility === 'public').length;
                const hiddenCount = (p.testCases || []).filter(t => t.visibility === 'hidden').length;
                const busy = busyId === p._id;
                return (
                  <div key={p._id} className="rounded-2xl border border-border bg-card p-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-sm font-bold text-foreground">{p.title}</h3>
                          {p.archived ? (
                            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">Archived</span>
                          ) : p.isPublished ? (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">Published</span>
                          ) : (
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">Draft</span>
                          )}
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">{p.difficulty}</span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">{p.category}</span>
                          <span className="text-[10px] text-muted-foreground">v{p.version}</span>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{p.shortDescription || 'No short description.'}</p>
                        <p className="mt-1.5 text-[11px] text-muted-foreground">
                          Languages: {(p.supportedLanguages || []).join(', ') || '—'} · Public tests: {publicCount} · Hidden tests: {hiddenCount} · Bugs: {(p.bugConfig?.bugs || []).length} · Hints: {(p.hints || []).length} · Attempts: {p.attemptsCount ?? 0} · {p.maxMarks} marks · {p.durationMinutes} min
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => void openEdit(p._id)}><Edit3 className="h-3.5 w-3.5" /> Edit</Button>
                        <Button size="sm" variant="outline" onClick={() => void openPreview(p._id)}><Eye className="h-3.5 w-3.5" /> Preview</Button>
                        <Button
                          size="sm" variant="outline" disabled={busy}
                          onClick={() => void runAction(p._id, 'duplicate', () => debuggingAdminApi.duplicateProblem(p._id), 'Problem duplicated as a draft.')}
                        ><Copy className="h-3.5 w-3.5" /> Duplicate</Button>
                        {p.isPublished ? (
                          <Button
                            size="sm" variant="outline" disabled={busy}
                            onClick={() => void runAction(p._id, 'unpublish', () => debuggingAdminApi.unpublishProblem(p._id), 'Problem unpublished.')}
                          >Unpublish</Button>
                        ) : (
                          <Button
                            size="sm" variant="outline" disabled={busy}
                            onClick={() => void runAction(p._id, 'publish', () => debuggingAdminApi.publishProblem(p._id), 'Problem published.')}
                          ><CheckCircle2 className="h-3.5 w-3.5" /> Publish</Button>
                        )}
                        <Button
                          size="sm" variant="outline" disabled={busy}
                          onClick={() => void runAction(p._id, 'archive', () => debuggingAdminApi.archiveProblem(p._id), 'Problem archived.')}
                        ><Archive className="h-3.5 w-3.5" /> Archive</Button>
                        <Button size="sm" variant="destructive" disabled={busy} onClick={() => void handleDelete(p)}>
                          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Delete
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── Attempts tab ────────────────────────────────────────────────────── */}
      {tab === 'attempts' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-3">
            <select
              value={attemptFilter}
              onChange={e => setAttemptFilter(e.target.value)}
              className="rounded-lg border border-border bg-background px-3 py-2 text-xs"
            >
              <option value="">All statuses</option>
              <option value="IN_PROGRESS">In progress</option>
              <option value="EVALUATED">Evaluated</option>
            </select>
            <Button size="sm" variant="outline" onClick={() => void loadAttempts()}><RefreshCw className="h-4 w-4" /> Refresh</Button>
          </div>
          {attemptsLoading ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border bg-card p-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading attempts…
            </div>
          ) : attempts.length === 0 ? (
            <div className="rounded-2xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">No attempts yet.</div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-border bg-card">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Problem</th>
                    <th className="px-3 py-2">User</th>
                    <th className="px-3 py-2">Language</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Score</th>
                    <th className="px-3 py-2">Submitted</th>
                    <th className="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {attempts.map(a => (
                    <tr key={a.id} className="border-t">
                      <td className="px-3 py-2 font-medium text-foreground">{a.title || a.problemId}</td>
                      <td className="px-3 py-2 font-mono text-[10px] text-muted-foreground">{a.userId}</td>
                      <td className="px-3 py-2">{a.language}</td>
                      <td className="px-3 py-2">{a.status}</td>
                      <td className="px-3 py-2 font-semibold">{a.score != null ? `${a.score}/${a.maxMarks} (${a.percentage}%)` : '—'}</td>
                      <td className="px-3 py-2 text-muted-foreground">{fmtDate(a.submittedAt)}</td>
                      <td className="px-3 py-2 text-right">
                        <Button size="sm" variant="outline" onClick={() => void openAttemptDetail(a.id)}>View</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Analytics tab ───────────────────────────────────────────────────── */}
      {tab === 'analytics' && (
        <div className="space-y-4">
          {analyticsLoading || !analytics ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border bg-card p-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading analytics…
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <StatCard label="Problems" value={String(analytics.totals.totalProblems)} sub={`${analytics.totals.publishedProblems} published · ${analytics.totals.archivedProblems} archived`} />
                <StatCard label="Attempts" value={String(analytics.totals.totalAttempts)} sub={`${analytics.totals.completedAttempts} completed · ${analytics.totals.inProgressAttempts} in progress`} />
                <StatCard label="Completion rate" value={analytics.totals.completionRate != null ? `${analytics.totals.completionRate}%` : '—'} />
                <StatCard label="Average score" value={analytics.totals.averageScorePercentage != null ? `${analytics.totals.averageScorePercentage}%` : '—'} sub={analytics.totals.averageTimeSeconds != null ? `Avg time ${Math.round(analytics.totals.averageTimeSeconds)}s` : undefined} />
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-2xl border border-border bg-card p-4">
                  <h2 className="mb-2 text-sm font-bold">Most difficult problems</h2>
                  {analytics.mostDifficult.length === 0 ? <p className="text-xs text-muted-foreground">No evaluated attempts yet.</p> : (
                    <table className="w-full text-left text-xs">
                      <thead className="text-muted-foreground"><tr><th className="py-1">Problem</th><th className="py-1">Attempts</th><th className="py-1">Avg score</th></tr></thead>
                      <tbody>
                        {analytics.mostDifficult.map(p => (
                          <tr key={p.id} className="border-t"><td className="py-1.5">{p.title}</td><td>{p.attempts}</td><td>{p.averagePercentage ?? '—'}%</td></tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
                <div className="rounded-2xl border border-border bg-card p-4">
                  <h2 className="mb-2 text-sm font-bold">Most commonly failed problems</h2>
                  {analytics.mostFailed.length === 0 ? <p className="text-xs text-muted-foreground">No evaluated attempts yet.</p> : (
                    <table className="w-full text-left text-xs">
                      <thead className="text-muted-foreground"><tr><th className="py-1">Problem</th><th className="py-1">Attempts</th><th className="py-1">Pass rate</th></tr></thead>
                      <tbody>
                        {analytics.mostFailed.map(p => (
                          <tr key={p.id} className="border-t"><td className="py-1.5">{p.title}</td><td>{p.attempts}</td><td>{p.passRate ?? '—'}%</td></tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-3">
                <div className="rounded-2xl border border-border bg-card p-4">
                  <h2 className="mb-2 text-sm font-bold">Language-wise performance</h2>
                  {analytics.byLanguage.length === 0 ? <p className="text-xs text-muted-foreground">No attempts yet.</p> : (
                    <table className="w-full text-left text-xs">
                      <thead className="text-muted-foreground"><tr><th className="py-1">Language</th><th className="py-1">Attempts</th><th className="py-1">Avg score</th></tr></thead>
                      <tbody>
                        {analytics.byLanguage.map(l => (
                          <tr key={l.language} className="border-t"><td className="py-1.5">{l.label}</td><td>{l.attempts}</td><td>{l.averagePercentage != null ? `${l.averagePercentage}%` : '—'}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
                <div className="rounded-2xl border border-border bg-card p-4">
                  <h2 className="mb-2 text-sm font-bold">Topic-wise performance</h2>
                  {analytics.byTopic.length === 0 ? <p className="text-xs text-muted-foreground">No attempts yet.</p> : (
                    <table className="w-full text-left text-xs">
                      <thead className="text-muted-foreground"><tr><th className="py-1">Topic</th><th className="py-1">Attempts</th><th className="py-1">Avg score</th></tr></thead>
                      <tbody>
                        {analytics.byTopic.map(t => (
                          <tr key={t.topic} className="border-t"><td className="py-1.5">{t.topic}</td><td>{t.attempts}</td><td>{t.averagePercentage != null ? `${t.averagePercentage}%` : '—'}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
                <div className="rounded-2xl border border-border bg-card p-4">
                  <h2 className="mb-2 text-sm font-bold">Test case failure statistics</h2>
                  {analytics.testCaseStats.length === 0 ? <p className="text-xs text-muted-foreground">No test results yet.</p> : (
                    <table className="w-full text-left text-xs">
                      <thead className="text-muted-foreground"><tr><th className="py-1">Tests</th><th className="py-1">Group</th><th className="py-1">Passed</th><th className="py-1">Failed</th></tr></thead>
                      <tbody>
                        {analytics.testCaseStats.map(s => (
                          <tr key={`${s.visibility}-${s.group}`} className="border-t">
                            <td className="py-1.5 capitalize">{s.visibility}</td><td>{s.group}</td><td>{s.passed}</td><td>{s.failed}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-card p-4">
                <h2 className="mb-2 text-sm font-bold">User-wise performance</h2>
                {analytics.byUser.length === 0 ? <p className="text-xs text-muted-foreground">No attempts yet.</p> : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-muted-foreground"><tr><th className="px-2 py-1">User ID</th><th className="px-2 py-1">Attempts</th><th className="px-2 py-1">Completed</th><th className="px-2 py-1">Avg score</th><th className="px-2 py-1">Avg time</th></tr></thead>
                      <tbody>
                        {analytics.byUser.map(u => (
                          <tr key={u.userId} className="border-t">
                            <td className="px-2 py-1.5 font-mono text-[10px]">{u.userId}</td>
                            <td className="px-2 py-1.5">{u.attempts}</td>
                            <td className="px-2 py-1.5">{u.completed}</td>
                            <td className="px-2 py-1.5">{u.averagePercentage != null ? `${u.averagePercentage}%` : '—'}</td>
                            <td className="px-2 py-1.5">{u.averageTimeSeconds != null ? `${Math.round(u.averageTimeSeconds)}s` : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-border bg-card p-4">
                <h2 className="mb-2 text-sm font-bold">Per-problem performance</h2>
                {analytics.problems.length === 0 ? <p className="text-xs text-muted-foreground">No problems yet.</p> : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-muted-foreground"><tr><th className="px-2 py-1">Problem</th><th className="px-2 py-1">Topic</th><th className="px-2 py-1">Attempts</th><th className="px-2 py-1">Completed</th><th className="px-2 py-1">Avg score</th><th className="px-2 py-1">Pass rate</th></tr></thead>
                      <tbody>
                        {analytics.problems.map(p => (
                          <tr key={p.id} className="border-t">
                            <td className="px-2 py-1.5 font-medium">{p.title}</td>
                            <td className="px-2 py-1.5">{p.category}</td>
                            <td className="px-2 py-1.5">{p.attempts}</td>
                            <td className="px-2 py-1.5">{p.completed}</td>
                            <td className="px-2 py-1.5">{p.averagePercentage != null ? `${p.averagePercentage}%` : '—'}</td>
                            <td className="px-2 py-1.5">{p.passRate != null ? `${p.passRate}%` : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Preview modal ───────────────────────────────────────────────────── */}
      {(preview || previewLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-card shadow-xl">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <h2 className="flex items-center gap-1.5 text-sm font-bold"><Eye className="h-4 w-4 text-primary" /> Candidate preview{preview ? ` · ${preview.title}` : ''}</h2>
              <Button variant="ghost" size="sm" onClick={() => setPreview(null)}><X className="h-4 w-4" /></Button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-4 text-sm">
              {previewLoading || !preview ? (
                <div className="flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading preview…</div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5">{preview.difficulty}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5">{preview.topic}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5">{preview.durationMinutes} min</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5">{preview.maxMarks} marks</span>
                    {preview.bugCount != null && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">{preview.bugCount} bugs visible</span>}
                  </div>
                  <p className="whitespace-pre-wrap text-slate-700">{preview.problemStatement}</p>
                  {preview.expectedBehavior && <div><h3 className="mb-1 text-xs font-bold uppercase text-muted-foreground">Expected behavior</h3><p className="whitespace-pre-wrap text-sm">{preview.expectedBehavior}</p></div>}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div><h3 className="mb-1 text-xs font-bold uppercase text-muted-foreground">Input format</h3><p className="text-xs">{preview.inputFormat}</p></div>
                    <div><h3 className="mb-1 text-xs font-bold uppercase text-muted-foreground">Output format</h3><p className="text-xs">{preview.outputFormat}</p></div>
                  </div>
                  <div>
                    <h3 className="mb-1 text-xs font-bold uppercase text-muted-foreground">Languages</h3>
                    <div className="flex flex-wrap gap-1.5">
                      {preview.templates.map(t => (
                        <span key={t.language} className="rounded-md border px-2 py-0.5 text-[11px]">{t.label} · {t.entryPoint}</span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h3 className="mb-1 text-xs font-bold uppercase text-muted-foreground">Visible tests ({preview.publicTestCases.length})</h3>
                    <div className="space-y-2">
                      {preview.publicTestCases.map(t => (
                        <div key={t.id} className="rounded-lg border p-2 text-xs">
                          <p className="font-semibold">{t.label}</p>
                          <p className="font-mono text-[11px]">Input: {t.input || '(empty)'}</p>
                          <p className="font-mono text-[11px]">Expected: {t.expectedOutput || '(empty)'}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                  <p className="rounded-lg bg-slate-50 p-2 text-[11px] text-muted-foreground">
                    This is the candidate view. Hidden tests, bug internals and reference solutions are not included.
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Attempt detail modal ────────────────────────────────────────────── */}
      {(attemptDetail || attemptDetailLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-card shadow-xl">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <h2 className="flex items-center gap-1.5 text-sm font-bold"><History className="h-4 w-4 text-primary" /> Attempt detail</h2>
              <Button variant="ghost" size="sm" onClick={() => { setAttemptDetail(null); setAttemptDetailLoading(false); }}><X className="h-4 w-4" /></Button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-4 text-sm">
              {attemptDetailLoading || !attemptDetail ? (
                <div className="flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading attempt…</div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5">{attemptDetail.snapshotProblem.title}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5">{attemptDetail.language}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5">{attemptDetail.status}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5">Attempt #{attemptDetail.attemptNumber} · v{attemptDetail.problemVersion}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5">Score {attemptDetail.score ?? '—'}/{attemptDetail.maxMarks} ({attemptDetail.percentage ?? '—'}%)</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5">Time {attemptDetail.timeSpentSeconds}s</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">User: {attemptDetail.userId} · Started {fmtDate(attemptDetail.startedAt)} · Submitted {fmtDate(attemptDetail.submittedAt)} · Runs {attemptDetail.runCount}</p>

                  {attemptDetail.evaluation ? (
                    <>
                      <div>
                        <h3 className="mb-1 text-xs font-bold uppercase text-muted-foreground">Criterion scores</h3>
                        <div className="overflow-x-auto rounded-lg border">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-muted-foreground"><tr><th className="px-2 py-1.5">Criterion</th><th className="px-2 py-1.5">Marks</th><th className="px-2 py-1.5">Details</th></tr></thead>
                            <tbody>
                              {attemptDetail.evaluation.criterionScores.map(c => (
                                <tr key={c.key} className="border-t"><td className="px-2 py-1.5">{c.label}</td><td className="px-2 py-1.5 font-semibold">{c.earned}/{c.maxMarks}</td><td className="px-2 py-1.5 text-muted-foreground">{c.detail}</td></tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {attemptDetail.evaluation.hintPenalty > 0 && <p className="mt-1 text-xs text-amber-700">Hint penalty: -{attemptDetail.evaluation.hintPenalty}</p>}
                      </div>

                      <div>
                        <h3 className="mb-1 text-xs font-bold uppercase text-muted-foreground">Test results (admin view)</h3>
                        <div className="space-y-1.5">
                          {attemptDetail.evaluation.testResults.map(t => (
                            <div key={t.index} className={`rounded-lg border p-2 text-xs ${t.passed ? 'border-emerald-200 bg-emerald-50/40' : 'border-rose-200 bg-rose-50/40'}`}>
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span className="font-semibold">{t.label || `Test ${t.index + 1}`} <span className="font-normal text-muted-foreground">({t.visibility}, {t.group})</span></span>
                                <span>{t.passed ? 'Passed' : t.status} · {t.runtimeMs} ms</span>
                              </div>
                              <div className="mt-1 grid gap-1 text-[11px] md:grid-cols-3">
                                <pre className="overflow-auto whitespace-pre-wrap rounded bg-background p-1.5 font-mono">Input: {t.input || '(empty)'}</pre>
                                <pre className="overflow-auto whitespace-pre-wrap rounded bg-background p-1.5 font-mono">Expected: {t.expectedOutput || '(empty)'}</pre>
                                <pre className="overflow-auto whitespace-pre-wrap rounded bg-background p-1.5 font-mono">Actual: {t.actualOutput || '(no output)'}</pre>
                              </div>
                              {t.error && <pre className="mt-1 whitespace-pre-wrap rounded bg-rose-100 p-1.5 font-mono text-[11px] text-rose-800">{t.error}</pre>}
                            </div>
                          ))}
                        </div>
                      </div>

                      {attemptDetail.evaluation.aiFeedback?.available && (
                        <div>
                          <h3 className="mb-1 text-xs font-bold uppercase text-muted-foreground">AI feedback</h3>
                          <p className="rounded-lg bg-primary/5 p-2.5 text-xs">{attemptDetail.evaluation.aiFeedback.summary}</p>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">No evaluation recorded for this attempt yet.</p>
                  )}

                  <div className="grid gap-3 lg:grid-cols-2">
                    <div>
                      <h3 className="mb-1 text-xs font-bold uppercase text-muted-foreground">Submitted code</h3>
                      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-slate-100">{attemptDetail.sourceCode || '(empty)'}</pre>
                    </div>
                    <div>
                      <h3 className="mb-1 text-xs font-bold uppercase text-muted-foreground">Bug configuration (snapshot)</h3>
                      <div className="max-h-64 space-y-1.5 overflow-auto">
                        {(attemptDetail.snapshotProblem.bugConfig?.bugs || []).map(b => (
                          <div key={b.bugId} className="rounded-lg border p-2 text-[11px]">
                            <p className="font-semibold">{b.bugId} · {b.category} · {b.severity}</p>
                            <p>{b.description}</p>
                            {b.internalExplanation && <p className="text-muted-foreground">Internal: {b.internalExplanation}</p>}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Problem editor modal ────────────────────────────────────────────── */}
      {editorOpen && draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3" role="dialog" aria-modal="true">
          <div className="flex h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-card shadow-xl">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <div>
                <h2 className="text-sm font-bold">{draft._id ? `Edit problem · ${draft.title}` : 'Create debugging problem'}</h2>
                <p className="text-[11px] text-muted-foreground">All data is stored in the database. Hidden tests and bug metadata never reach candidate APIs.</p>
              </div>
              <div className="flex items-center gap-1.5">
                <Button variant="ghost" size="sm" onClick={() => { setEditorOpen(false); setDraft(null); setSaveError(null); }}><X className="h-4 w-4" /></Button>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap gap-1 overflow-x-auto border-b px-3 py-1.5">
              {([
                ['basics', 'Basics', BookOpen],
                ['languages', 'Buggy Code & Languages', Code2],
                ['tests', 'Test Cases', ListChecks],
                ['bugs', 'Bug Configuration', Bug],
                ['evaluation', 'Evaluation', Sliders],
                ['hints', 'Hints', Sparkles],
              ] as const).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setEditorTab(id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                    editorTab === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" /> {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {saveError && (
                <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {saveError}
                </div>
              )}

              {/* Basics */}
              {editorTab === 'basics' && (
                <div className="space-y-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    <div><label className={labelClass}>Title *</label><input className={inputClass} value={draft.title} onChange={e => patch({ title: e.target.value })} /></div>
                    <div><label className={labelClass}>Slug (leave empty to generate from title)</label><input className={inputClass} value={draft.slug} onChange={e => patch({ slug: e.target.value })} /></div>
                  </div>
                  <div><label className={labelClass}>Short description</label><textarea className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs" rows={2} value={draft.shortDescription} onChange={e => patch({ shortDescription: e.target.value })} /></div>
                  <div><label className={labelClass}>Full problem statement *</label><textarea className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs" rows={5} value={draft.problemStatement} onChange={e => patch({ problemStatement: e.target.value })} /></div>
                  <div><label className={labelClass}>Expected behavior</label><textarea className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs" rows={3} value={draft.expectedBehavior} onChange={e => patch({ expectedBehavior: e.target.value })} /></div>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div><label className={labelClass}>Input format</label><textarea className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs" rows={2} value={draft.inputFormat} onChange={e => patch({ inputFormat: e.target.value })} /></div>
                    <div><label className={labelClass}>Output format</label><textarea className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs" rows={2} value={draft.outputFormat} onChange={e => patch({ outputFormat: e.target.value })} /></div>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div><label className={labelClass}>Constraints (one per line)</label><textarea className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs" rows={3} value={draft.constraintsText} onChange={e => patch({ constraintsText: e.target.value })} /></div>
                    <div><label className={labelClass}>Instructions (one per line)</label><textarea className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs" rows={3} value={draft.instructionsText} onChange={e => patch({ instructionsText: e.target.value })} /></div>
                  </div>
                  <div className="grid gap-3 md:grid-cols-4">
                    <div>
                      <label className={labelClass}>Difficulty</label>
                      <select className={inputClass} value={draft.difficulty} onChange={e => patch({ difficulty: e.target.value })}>
                        {DIFFICULTIES.map(d => <option key={d} value={d}>{d}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Category / Topic</label>
                      <select className={inputClass} value={draft.category} onChange={e => patch({ category: e.target.value })}>
                        {TOPICS.map(t => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Problem type</label>
                      <select className={inputClass} value={draft.problemType} onChange={e => patch({ problemType: e.target.value })}>
                        {PROBLEM_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Tags (comma separated)</label>
                      <input className={inputClass} value={draft.tagsText} onChange={e => patch({ tagsText: e.target.value })} />
                    </div>
                  </div>
                  <div className="grid gap-3 md:grid-cols-5">
                    <div><label className={labelClass}>Estimated minutes</label><input type="number" className={inputClass} value={draft.estimatedMinutes} onChange={e => patch({ estimatedMinutes: Number(e.target.value) })} /></div>
                    <div><label className={labelClass}>Duration (minutes)</label><input type="number" className={inputClass} value={draft.durationMinutes} onChange={e => patch({ durationMinutes: Number(e.target.value) })} /></div>
                    <div><label className={labelClass}>Max attempts</label><input type="number" className={inputClass} value={draft.maxAttempts} onChange={e => patch({ maxAttempts: Number(e.target.value) })} /></div>
                    <div>
                      <label className={labelClass}>Visibility</label>
                      <select className={inputClass} value={draft.visibility} onChange={e => patch({ visibility: e.target.value })}>
                        <option value="PUBLIC">Public</option>
                        <option value="HIDDEN">Hidden</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Publication status</label>
                      <select className={inputClass} value={draft.isPublished ? 'published' : 'draft'} onChange={e => patch({ isPublished: e.target.value === 'published' })}>
                        <option value="draft">Draft (unpublished)</option>
                        <option value="published">Published</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div><label className={labelClass}>Available from (optional)</label><input type="datetime-local" className={inputClass} value={draft.availableFrom || ''} onChange={e => patch({ availableFrom: e.target.value })} /></div>
                    <div><label className={labelClass}>Available until (optional)</label><input type="datetime-local" className={inputClass} value={draft.availableUntil || ''} onChange={e => patch({ availableUntil: e.target.value })} /></div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className={labelClass}>Examples</label>
                      <Button size="sm" variant="outline" onClick={() => patch({ examples: [...(draft.examples || []), { input: '', output: '', explanation: '' }] })}><Plus className="h-3.5 w-3.5" /> Add example</Button>
                    </div>
                    <div className="space-y-2">
                      {(draft.examples || []).map((ex: any, i: number) => (
                        <div key={i} className="rounded-xl border p-2.5">
                          <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                            Example {i + 1}
                            <Button size="sm" variant="ghost" onClick={() => patch({ examples: draft.examples.filter((_: any, j: number) => j !== i) })}><Trash2 className="h-3.5 w-3.5" /></Button>
                          </div>
                          <div className="grid gap-2 md:grid-cols-3">
                            <input className={inputClass} placeholder="Input" value={ex.input} onChange={e => patch({ examples: draft.examples.map((x: any, j: number) => (j === i ? { ...x, input: e.target.value } : x)) })} />
                            <input className={inputClass} placeholder="Output" value={ex.output} onChange={e => patch({ examples: draft.examples.map((x: any, j: number) => (j === i ? { ...x, output: e.target.value } : x)) })} />
                            <input className={inputClass} placeholder="Explanation (optional)" value={ex.explanation || ''} onChange={e => patch({ examples: draft.examples.map((x: any, j: number) => (j === i ? { ...x, explanation: e.target.value } : x)) })} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Languages / buggy code */}
              {editorTab === 'languages' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed p-3">
                    <Languages className="h-4 w-4 text-primary" />
                    <span className="text-xs font-semibold">Add a language template:</span>
                    {LANGUAGES.filter(l => !draft.languageTemplates.some((t: any) => t.language === l[0])).map(l => (
                      <Button key={l[0]} size="sm" variant="outline" onClick={() => addTemplate(l[0])}><Plus className="h-3.5 w-3.5" /> {l[1]}</Button>
                    ))}
                    {draft.languageTemplates.length >= LANGUAGES.length && <span className="text-[11px] text-muted-foreground">All languages added.</span>}
                  </div>
                  {draft.languageTemplates.length === 0 && (
                    <p className="rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">Add at least one language template with the initial buggy code.</p>
                  )}
                  {draft.languageTemplates.map((tpl: any, ti: number) => (
                    <div key={tpl.language} className="space-y-3 rounded-xl border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold">{LANGUAGES.find(l => l[0] === tpl.language)?.[1] || tpl.language}</h3>
                        <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => patch({ languageTemplates: draft.languageTemplates.filter((_: any, i: number) => i !== ti) })}>
                          <Trash2 className="h-3.5 w-3.5" /> Remove language
                        </Button>
                      </div>
                      <div className="grid gap-3 md:grid-cols-4">
                        <div><label className={labelClass}>Runtime version</label><input className={inputClass} value={tpl.runtimeVersion} onChange={e => patchTemplate(ti, { runtimeVersion: e.target.value })} /></div>
                        <div><label className={labelClass}>Entry point file</label><input className={inputClass} value={tpl.entryPoint} onChange={e => patchTemplate(ti, { entryPoint: e.target.value })} /></div>
                        <div><label className={labelClass}>Starter code version</label><input type="number" className={inputClass} value={tpl.starterCodeVersion} onChange={e => patchTemplate(ti, { starterCodeVersion: Number(e.target.value) })} /></div>
                      </div>
                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <label className={labelClass}>Initial buggy source files</label>
                          <Button size="sm" variant="outline" onClick={() => patchTemplate(ti, { files: [...tpl.files, { name: `helper${tpl.files.length + 1}.txt`, content: '', isEntry: false }] })}>
                            <Plus className="h-3.5 w-3.5" /> Add file
                          </Button>
                        </div>
                        <div className="space-y-2">
                          {tpl.files.map((f: any, fi: number) => (
                            <div key={fi} className="space-y-1.5 rounded-lg border p-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  className="w-48 rounded-lg border border-border bg-card px-2 py-1 font-mono text-[11px]"
                                  value={f.name}
                                  placeholder="file name"
                                  onChange={e => patchTemplate(ti, { files: tpl.files.map((x: any, i: number) => (i === fi ? { ...x, name: e.target.value } : x)) })}
                                />
                                <label className="flex items-center gap-1 text-[11px]">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(f.isEntry)}
                                    onChange={e => patchTemplate(ti, {
                                      files: tpl.files.map((x: any, i: number) => ({ ...x, isEntry: i === fi ? e.target.checked : false })),
                                      entryPoint: e.target.checked ? f.name : tpl.entryPoint,
                                    })}
                                  /> Entry file
                                </label>
                                {tpl.files.length > 1 && (
                                  <Button size="sm" variant="ghost" className="ml-auto text-rose-600" onClick={() => patchTemplate(ti, { files: tpl.files.filter((_: any, i: number) => i !== fi) })}>
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
                              <textarea
                                className={textareaClass}
                                rows={10}
                                placeholder="Initial buggy code (loaded into the editor when the candidate starts)"
                                value={f.content}
                                onChange={e => patchTemplate(ti, { files: tpl.files.map((x: any, i: number) => (i === fi ? { ...x, content: e.target.value } : x)) })}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className={labelClass}>Reference solution (hidden until admin allows post-submission disclosure)</label>
                        <textarea className={textareaClass} rows={5} value={tpl.referenceSolution || ''} onChange={e => patchTemplate(ti, { referenceSolution: e.target.value })} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Test cases */}
              {editorTab === 'tests' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" onClick={() => addTestCase('public')}><Plus className="h-3.5 w-3.5" /> Add public test</Button>
                    <Button size="sm" variant="outline" onClick={() => addTestCase('hidden')}><Plus className="h-3.5 w-3.5" /> Add hidden test</Button>
                    <span className="text-[11px] text-muted-foreground">
                      {draft.testCases.filter((t: any) => t.visibility === 'public').length} public · {draft.testCases.filter((t: any) => t.visibility === 'hidden').length} hidden.
                      Hidden tests are only executed on the server at submit time and never returned to candidates.
                    </span>
                  </div>
                  {draft.testCases.length === 0 && (
                    <p className="rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">No test cases yet. Add at least one public and one hidden test.</p>
                  )}
                  {draft.testCases.map((t: any, i: number) => (
                    <div key={i} className={`space-y-2 rounded-xl border p-3 ${t.visibility === 'hidden' ? 'border-amber-200 bg-amber-50/30' : ''}`}>
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="min-w-[150px] flex-1"><label className={labelClass}>Label</label><input className={inputClass} value={t.label} onChange={e => patchTestCase(i, { label: e.target.value })} /></div>
                        <div>
                          <label className={labelClass}>Visibility</label>
                          <select className={inputClass} value={t.visibility} onChange={e => patchTestCase(i, { visibility: e.target.value })}>
                            <option value="public">Public (visible)</option>
                            <option value="hidden">Hidden</option>
                          </select>
                        </div>
                        <div>
                          <label className={labelClass}>Group</label>
                          <select className={inputClass} value={t.group} onChange={e => patchTestCase(i, { group: e.target.value })}>
                            {TEST_GROUPS.map(g => <option key={g} value={g}>{g}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className={labelClass}>Validation</label>
                          <select className={inputClass} value={t.validationMode} onChange={e => patchTestCase(i, { validationMode: e.target.value })}>
                            {VALIDATION_MODES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                          </select>
                        </div>
                        <div className="w-20"><label className={labelClass}>Weight</label><input type="number" step="0.1" className={inputClass} value={t.weight} onChange={e => patchTestCase(i, { weight: Number(e.target.value) })} /></div>
                        <div className="w-24"><label className={labelClass}>Timeout ms</label><input type="number" className={inputClass} value={t.timeoutMs} onChange={e => patchTestCase(i, { timeoutMs: Number(e.target.value) })} /></div>
                        <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => patch({ testCases: draft.testCases.filter((_: any, j: number) => j !== i) })}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                      <div className="grid gap-2 md:grid-cols-2">
                        <div><label className={labelClass}>Input (stdin)</label><textarea className={textareaClass} rows={3} value={t.input} onChange={e => patchTestCase(i, { input: e.target.value })} /></div>
                        <div><label className={labelClass}>Expected output</label><textarea className={textareaClass} rows={3} value={t.expectedOutput} onChange={e => patchTestCase(i, { expectedOutput: e.target.value })} /></div>
                      </div>
                      {t.validationMode === 'custom' && (
                        <div>
                          <label className={labelClass}>Custom validator note (stored for admin reference; normalized comparison is used at runtime)</label>
                          <textarea className={textareaClass} rows={2} value={t.customValidator || ''} onChange={e => patchTestCase(i, { customValidator: e.target.value })} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Bugs */}
              {editorTab === 'bugs' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <Toggle label="Show bug count to candidates" checked={draft.bugConfig.showCount} onChange={v => patch({ bugConfig: { ...draft.bugConfig, showCount: v } })} />
                    <Toggle label="Show bug categories to candidates" checked={draft.evaluationConfig.showBugCategories} onChange={v => patchConfig({ showBugCategories: v })} />
                    <Button size="sm" onClick={addBug}><Plus className="h-3.5 w-3.5" /> Add bug</Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Bug metadata is confidential until the assessment completes, and only when post-submission disclosure is enabled.
                  </p>
                  {(draft.bugConfig.bugs || []).length === 0 && (
                    <p className="rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">No bugs configured yet.</p>
                  )}
                  {(draft.bugConfig.bugs || []).map((b: any, i: number) => (
                    <div key={i} className="space-y-2 rounded-xl border p-3">
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="w-28"><label className={labelClass}>Bug ID</label><input className={inputClass} value={b.bugId} onChange={e => patchBug(i, { bugId: e.target.value })} /></div>
                        <div>
                          <label className={labelClass}>Category</label>
                          <select className={inputClass} value={b.category} onChange={e => patchBug(i, { category: e.target.value })}>
                            {BUG_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className={labelClass}>Severity</label>
                          <select className={inputClass} value={b.severity} onChange={e => patchBug(i, { severity: e.target.value })}>
                            {BUG_SEVERITIES.map(s => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </div>
                        <div className="w-32"><label className={labelClass}>File</label><input className={inputClass} value={b.file} onChange={e => patchBug(i, { file: e.target.value })} /></div>
                        <div className="w-20"><label className={labelClass}>Line start</label><input type="number" className={inputClass} value={b.lineStart} onChange={e => patchBug(i, { lineStart: Number(e.target.value) })} /></div>
                        <div className="w-20"><label className={labelClass}>Line end</label><input type="number" className={inputClass} value={b.lineEnd} onChange={e => patchBug(i, { lineEnd: Number(e.target.value) })} /></div>
                        <div className="w-20"><label className={labelClass}>Marks</label><input type="number" className={inputClass} value={b.marks} onChange={e => patchBug(i, { marks: Number(e.target.value) })} /></div>
                        <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => patch({ bugConfig: { ...draft.bugConfig, bugs: draft.bugConfig.bugs.filter((_: any, j: number) => j !== i) } })}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                      <div className="grid gap-2 md:grid-cols-3">
                        <div><label className={labelClass}>Description</label><textarea className="w-full rounded-lg border border-border bg-card px-2 py-1.5 text-xs" rows={2} value={b.description} onChange={e => patchBug(i, { description: e.target.value })} /></div>
                        <div><label className={labelClass}>Internal explanation</label><textarea className="w-full rounded-lg border border-border bg-card px-2 py-1.5 text-xs" rows={2} value={b.internalExplanation} onChange={e => patchBug(i, { internalExplanation: e.target.value })} /></div>
                        <div><label className={labelClass}>Expected correction</label><textarea className="w-full rounded-lg border border-border bg-card px-2 py-1.5 text-xs" rows={2} value={b.expectedCorrection} onChange={e => patchBug(i, { expectedCorrection: e.target.value })} /></div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Evaluation */}
              {editorTab === 'evaluation' && (
                <div className="space-y-4">
                  <div className="grid gap-3 md:grid-cols-3">
                    <div>
                      <label className={labelClass}>Maximum marks *</label>
                      <input type="number" className={inputClass} value={draft.evaluationConfig.maxMarks} onChange={e => patchConfig({ maxMarks: Number(e.target.value) })} />
                    </div>
                    <div>
                      <label className={labelClass}>Passing percentage</label>
                      <input type="number" className={inputClass} value={draft.evaluationConfig.passingPercentage} onChange={e => patchConfig({ passingPercentage: Number(e.target.value) })} />
                    </div>
                    <div>
                      <label className={labelClass}>Hint penalty marks (default per hint)</label>
                      <input type="number" className={inputClass} value={draft.evaluationConfig.hintPenaltyMarks} onChange={e => patchConfig({ hintPenaltyMarks: Number(e.target.value) })} />
                    </div>
                  </div>
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className={labelClass}>Scoring criteria</label>
                      <span className={`text-[11px] font-semibold ${Math.abs(criteriaTotal - Number(draft.evaluationConfig.maxMarks)) < 0.01 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        Total {criteriaTotal} / {draft.evaluationConfig.maxMarks} marks
                      </span>
                    </div>
                    <div className="overflow-x-auto rounded-xl border">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-muted-foreground">
                          <tr><th className="px-3 py-2">Criterion</th><th className="px-3 py-2">Label</th><th className="px-3 py-2">Max marks</th></tr>
                        </thead>
                        <tbody>
                          {draft.evaluationConfig.criteria.map((c: any, i: number) => (
                            <tr key={c.key} className="border-t">
                              <td className="px-3 py-1.5 font-mono text-[11px]">{c.key}</td>
                              <td className="px-3 py-1.5">
                                <input className={inputClass} value={c.label} onChange={e => patchConfig({ criteria: draft.evaluationConfig.criteria.map((x: any, j: number) => (j === i ? { ...x, label: e.target.value } : x)) })} />
                              </td>
                              <td className="w-28 px-3 py-1.5">
                                <input type="number" className={inputClass} value={c.maxMarks} onChange={e => patchConfig({ criteria: draft.evaluationConfig.criteria.map((x: any, j: number) => (j === i ? { ...x, maxMarks: Number(e.target.value) } : x)) })} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Criteria must add up to the maximum marks. Scoring is server-side; AI feedback never overrides test results.
                    </p>
                  </div>
                  <div className="grid gap-3 md:grid-cols-4">
                    <div><label className={labelClass}>Run limit per attempt</label><input type="number" className={inputClass} value={draft.evaluationConfig.runLimit} onChange={e => patchConfig({ runLimit: Number(e.target.value) })} /></div>
                    <div><label className={labelClass}>Timeout per test (ms)</label><input type="number" className={inputClass} value={draft.evaluationConfig.timeoutMs} onChange={e => patchConfig({ timeoutMs: Number(e.target.value) })} /></div>
                    <div><label className={labelClass}>Max source bytes</label><input type="number" className={inputClass} value={draft.evaluationConfig.maxSourceBytes} onChange={e => patchConfig({ maxSourceBytes: Number(e.target.value) })} /></div>
                    <div><label className={labelClass}>Response timeout (ms, reserved)</label><input type="number" className={inputClass} value={draft.evaluationConfig.responseTimeoutMs} onChange={e => patchConfig({ responseTimeoutMs: Number(e.target.value) })} /></div>
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    <Toggle label="Hints enabled" checked={draft.evaluationConfig.hintsEnabled} onChange={v => patchConfig({ hintsEnabled: v })} />
                    <Toggle label="Hints visible after submission" checked={draft.evaluationConfig.hintsVisibleAfterSubmission} onChange={v => patchConfig({ hintsVisibleAfterSubmission: v })} />
                    <Toggle label="Show bug count to candidates" checked={draft.evaluationConfig.showBugCount} onChange={v => patchConfig({ showBugCount: v })} />
                    <Toggle label="Show bug categories to candidates" checked={draft.evaluationConfig.showBugCategories} onChange={v => patchConfig({ showBugCategories: v })} />
                    <Toggle label="Show original buggy code after submission" checked={draft.evaluationConfig.showBuggyCodeAfterSubmit} onChange={v => patchConfig({ showBuggyCodeAfterSubmit: v })} />
                    <Toggle label="Show candidate code after submission" checked={draft.evaluationConfig.showUserCodeAfterSubmit} onChange={v => patchConfig({ showUserCodeAfterSubmit: v })} />
                    <Toggle label="Show bug descriptions after submission" checked={draft.evaluationConfig.showBugDescriptionsAfterSubmit} onChange={v => patchConfig({ showBugDescriptionsAfterSubmit: v })} />
                    <Toggle label="Show reference solution after submission" checked={draft.evaluationConfig.showReferenceSolutionAfterSubmit} onChange={v => patchConfig({ showReferenceSolutionAfterSubmit: v })} />
                    <Toggle label="AI feedback enabled" checked={draft.evaluationConfig.aiFeedbackEnabled} onChange={v => patchConfig({ aiFeedbackEnabled: v })} />
                  </div>
                </div>
              )}

              {/* Hints */}
              {editorTab === 'hints' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" onClick={addHint}><Plus className="h-3.5 w-3.5" /> Add hint</Button>
                    <span className="text-[11px] text-muted-foreground">Hints reveal progressively in order. Leave availability at 0 to unlock immediately after the previous hint.</span>
                  </div>
                  {(draft.hints || []).length === 0 && (
                    <p className="rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">No hints configured.</p>
                  )}
                  {(draft.hints || []).map((h: any, i: number) => (
                    <div key={i} className="space-y-2 rounded-xl border p-3">
                      <div className="flex flex-wrap items-end gap-2">
                        <span className="text-xs font-bold text-muted-foreground">Hint {i + 1}</span>
                        <div className="w-32"><label className={labelClass}>Unlock after (min)</label><input type="number" className={inputClass} value={h.availableAfterMinutes} onChange={e => patchHint(i, { availableAfterMinutes: Number(e.target.value) })} /></div>
                        <div className="w-28"><label className={labelClass}>Penalty marks</label><input type="number" className={inputClass} value={h.penaltyMarks} onChange={e => patchHint(i, { penaltyMarks: Number(e.target.value) })} /></div>
                        <label className="flex items-center gap-1 pb-1 text-[11px]"><input type="checkbox" checked={h.isActive !== false} onChange={e => patchHint(i, { isActive: e.target.checked })} /> Active</label>
                        <Button size="sm" variant="ghost" className="ml-auto text-rose-600" onClick={() => patch({ hints: draft.hints.filter((_: any, j: number) => j !== i) })}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                      <textarea className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs" rows={2} placeholder="Hint text shown to the candidate after reveal" value={h.text} onChange={e => patchHint(i, { text: e.target.value })} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3">
              <p className="text-[11px] text-muted-foreground">
                {draft._id ? `Editing version ${draft._id ? 'will increment on save' : ''}` : 'New problems start as drafts unless you publish them.'}
              </p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => { setEditorOpen(false); setDraft(null); setSaveError(null); }} disabled={saving}>Cancel</Button>
                <Button size="sm" onClick={() => void saveDraft()} disabled={saving}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save problem
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
