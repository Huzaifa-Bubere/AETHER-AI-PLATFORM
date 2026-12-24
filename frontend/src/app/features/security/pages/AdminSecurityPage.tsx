import { useCallback, useEffect, useState } from 'react';
import {
  Archive, BarChart3, BookOpen, Copy, FileText, Play, Plus, RefreshCw, Save, ShieldAlert, Trash2, UploadCloud, X,
} from 'lucide-react';
import { securityAdminApi } from '../services/security';
import {
  SEC_AI_POLICIES, SEC_CATEGORIES, SEC_DIFFICULTIES, SEC_LANGUAGES, SEC_TYPES, categoryLabel, parseJsonField, parseLines, typeLabel,
} from '../utils';

type AdminTab = 'assessments' | 'attempts' | 'analytics' | 'audit';

const EMPTY_ASSESSMENT_FORM = {
  title: '', description: '', scenario: '', securityObjective: '', category: 'sql-injection', difficulty: 'Medium',
  assessmentType: 'vulnerable_code_repair', supportedLanguages: 'JavaScript', durationMinutes: '45', totalMarks: '100',
  attemptLimit: '5', findingsRequired: 'false', aiMode: 'concepts', aiMaxRequests: '5', passingPercentage: '40',
  submissionRules: '', criteria: '', availableFrom: '', availableUntil: '',
};

function defaultTaskForm(nextOrder: number) {
  return {
    order: String(nextOrder), title: '', description: '', vulnerabilityCategory: 'sql-injection', vulnerabilityType: '',
    difficulty: 'Medium', programmingLanguage: 'JavaScript', instructions: '', expectedBehavior: '', hints: '',
    marks: '100', timeAllocationMinutes: '30', findingsRequired: false, projectTemplateReference: '',
    initialFiles: '[]', testConfiguration: '{}', vulnerability: '{}',
  };
}

const EMPTY_TEST_FORM = { testName: '', testCategory: 'security', visibility: 'hidden', path: 'tests/security.hidden.test.js', content: '', expectedResult: '', marks: '0', order: '0' };

function isoToLocal(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function assessmentToForm(a: any) {
  return {
    title: a.title || '', description: a.description || '', scenario: a.scenario || '', securityObjective: a.securityObjective || '',
    category: a.category || 'sql-injection', difficulty: a.difficulty || 'Medium', assessmentType: a.assessmentType || 'vulnerable_code_repair',
    supportedLanguages: (a.supportedLanguages || ['JavaScript']).join(', '), durationMinutes: String(a.durationMinutes ?? 45),
    totalMarks: String(a.totalMarks ?? 100), attemptLimit: String(a.attemptLimit ?? 5), findingsRequired: String(Boolean(a.findingsRequired)),
    aiMode: a.aiAssistancePolicy?.mode || 'concepts', aiMaxRequests: String(a.aiAssistancePolicy?.maxRequests ?? 5),
    passingPercentage: String(a.passingPercentage ?? 40), submissionRules: (a.submissionRules || []).join('\n'),
    criteria: a.evaluationCriteria ? JSON.stringify(a.evaluationCriteria, null, 2) : '',
    availableFrom: isoToLocal(a.availableFrom), availableUntil: isoToLocal(a.availableUntil),
  };
}

function Level({ label, value, tone = 'muted' }: { label: string; value: any; tone?: 'muted' | 'green' | 'amber' | 'red' | 'blue' }) {
  const tones: Record<string, string> = {
    muted: 'bg-muted', green: 'bg-emerald-100 text-emerald-800', amber: 'bg-amber-100 text-amber-900', red: 'bg-red-100 text-red-800', blue: 'bg-indigo-100 text-indigo-800',
  };
  return <span className={`rounded px-2 py-0.5 text-xs ${tones[tone]}`}>{label}: {String(value)}</span>;
}

export function AdminSecurityPage() {
  const [tab, setTab] = useState<AdminTab>('assessments');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const reload = () => setRefreshKey((k) => k + 1);

  // Assessments list + detail
  const [assessments, setAssessments] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [showAssessmentForm, setShowAssessmentForm] = useState(false);
  const [editingAssessmentId, setEditingAssessmentId] = useState<string | null>(null);
  const [assessmentForm, setAssessmentForm] = useState<any>({ ...EMPTY_ASSESSMENT_FORM });
  const [preview, setPreview] = useState<any>(null);

  // Tasks & tests
  const [taskForm, setTaskForm] = useState<any>(defaultTaskForm(1));
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [tests, setTests] = useState<any[]>([]);
  const [showTestForm, setShowTestForm] = useState(false);
  const [editingTestId, setEditingTestId] = useState<string | null>(null);
  const [testForm, setTestForm] = useState<any>({ ...EMPTY_TEST_FORM });

  // Attempts / analytics / audit
  const [attempts, setAttempts] = useState<any>({ attempts: [], total: 0 });
  const [attemptFilter, setAttemptFilter] = useState({ status: '', assessmentId: '' });
  const [attemptDetail, setAttemptDetail] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const fail = (e: any, fallback: string) => setError(e?.message || e?.error || fallback);

  const loadAssessments = useCallback(async () => {
    try {
      const data: any = await securityAdminApi.listAssessments({ search: search || undefined, status: statusFilter || undefined });
      setAssessments(Array.isArray(data) ? data : (data?.assessments || []));
    } catch (e) { fail(e, 'Failed to load assessments'); }
  }, [search, statusFilter]);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    try {
      const data: any = await securityAdminApi.getAssessment(id);
      setDetail(data?.assessment || data);
    } catch (e) { fail(e, 'Failed to load assessment details'); } finally { setDetailLoading(false); }
  }, []);

  const loadTests = useCallback(async (taskId: string) => {
    try {
      const data: any = await securityAdminApi.listTests({ taskId });
      setTests(Array.isArray(data) ? data : (data?.tests || []));
    } catch (e) { fail(e, 'Failed to load tests'); }
  }, []);

  useEffect(() => { if (tab === 'assessments') void loadAssessments(); }, [tab, loadAssessments, refreshKey]);
  useEffect(() => {
    if (tab === 'attempts') {
      (async () => {
        try { const data: any = await securityAdminApi.listAttempts({ status: attemptFilter.status || undefined, assessmentId: attemptFilter.assessmentId || undefined, limit: 100 }); setAttempts(data || { attempts: [], total: 0 }); }
        catch (e) { fail(e, 'Failed to load attempts'); }
      })();
    }
    if (tab === 'analytics') {
      (async () => { try { setAnalytics(await securityAdminApi.analytics()); } catch (e) { fail(e, 'Failed to load analytics'); } })();
    }
    if (tab === 'audit') {
      (async () => { try { const data: any = await securityAdminApi.auditLogs({ limit: 100 }); setAuditLogs(Array.isArray(data) ? data : (data?.logs || [])); } catch (e) { fail(e, 'Failed to load audit logs'); } })();
    }
  }, [tab, attemptFilter, refreshKey]);

  const activateAssessment = async (id: string) => {
    setExpandedTaskId(null); setShowTaskForm(false); setEditingTaskId(null); setShowTestForm(false); setTests([]);
    await loadDetail(id);
  };

  // ---- Assessment CRUD ----
  const openCreateAssessment = () => {
    setEditingAssessmentId(null); setAssessmentForm({ ...EMPTY_ASSESSMENT_FORM }); setShowAssessmentForm(true); setError('');
  };
  const openEditAssessment = () => {
    if (!detail) return;
    setEditingAssessmentId(detail._id || detail.id); setAssessmentForm(assessmentToForm(detail)); setShowAssessmentForm(true); setError('');
  };
  const saveAssessment = async () => {
    setError('');
    try {
      const criteria = parseJsonField(assessmentForm.criteria, 'Evaluation criteria JSON', undefined);
      const payload: any = {
        title: assessmentForm.title.trim(),
        description: assessmentForm.description,
        scenario: assessmentForm.scenario,
        securityObjective: assessmentForm.securityObjective,
        category: assessmentForm.category,
        difficulty: assessmentForm.difficulty,
        assessmentType: assessmentForm.assessmentType,
        supportedLanguages: assessmentForm.supportedLanguages.split(',').map((s: string) => s.trim()).filter(Boolean),
        durationMinutes: Number(assessmentForm.durationMinutes),
        totalMarks: Number(assessmentForm.totalMarks),
        attemptLimit: Number(assessmentForm.attemptLimit),
        findingsRequired: assessmentForm.findingsRequired === 'true',
        aiAssistancePolicy: { mode: assessmentForm.aiMode, maxRequests: Number(assessmentForm.aiMaxRequests) },
        passingPercentage: Number(assessmentForm.passingPercentage),
        submissionRules: parseLines(assessmentForm.submissionRules),
        availableFrom: assessmentForm.availableFrom ? new Date(assessmentForm.availableFrom).toISOString() : null,
        availableUntil: assessmentForm.availableUntil ? new Date(assessmentForm.availableUntil).toISOString() : null,
      };
      if (criteria !== undefined) payload.evaluationCriteria = criteria;
      setBusy('Saving assessment...');
      const saved: any = editingAssessmentId
        ? await securityAdminApi.updateAssessment(editingAssessmentId, payload)
        : await securityAdminApi.createAssessment(payload);
      const id = saved?._id || saved?.assessment?._id || editingAssessmentId;
      setShowAssessmentForm(false);
      setNotice(editingAssessmentId ? 'Assessment updated.' : 'Assessment created as draft.');
      reload();
      if (id) { await loadDetail(id); }
    } catch (e) { fail(e, 'Could not save assessment'); } finally { setBusy(''); }
  };

  const assessmentAction = async (label: string, fn: () => Promise<any>) => {
    setError(''); setNotice('');
    try {
      setBusy(label);
      await fn();
      setNotice(`${label} completed.`);
      reload();
      if (detail) await loadDetail(detail._id || detail.id);
    } catch (e) { fail(e, `${label} failed`); } finally { setBusy(''); }
  };

  const deleteAssessment = async (id: string) => {
    if (!window.confirm('Delete this assessment and its tasks/tests? This cannot be undone.')) return;
    try {
      await securityAdminApi.deleteAssessment(id);
      if (detail && (detail._id || detail.id) === id) setDetail(null);
      setNotice('Assessment deleted.');
      reload();
    } catch (e) { fail(e, 'Could not delete assessment'); }
  };

  const previewAssessment = async (id: string) => {
    try { setPreview(await securityAdminApi.previewAssessment(id)); } catch (e) { fail(e, 'Preview failed'); }
  };

  const seed = async () => {
    if (!window.confirm('Create or update the sample security assessments? Existing attempts are kept.')) return;
    setBusy('Seeding sample assessments...'); setError(''); setNotice('');
    try {
      const res: any = await securityAdminApi.seed();
      setNotice(`Seed finished: ${res?.created ?? 0} created, ${res?.updated ?? 0} updated, ${res?.skipped ?? 0} skipped.`);
      reload();
    } catch (e) { fail(e, 'Seeding failed'); } finally { setBusy(''); }
  };

  // ---- Tasks ----
  const openCreateTask = () => {
    setEditingTaskId(null);
    setTaskForm(defaultTaskForm((detail?.tasks?.length || 0) + 1));
    setShowTaskForm(true); setError('');
  };
  const openEditTask = (t: any) => {
    setEditingTaskId(t._id || t.taskId);
    setTaskForm({
      order: String(t.order ?? 1), title: t.title || '', description: t.description || '', vulnerabilityCategory: t.vulnerabilityCategory || 'sql-injection',
      vulnerabilityType: t.vulnerabilityType || '', difficulty: t.difficulty || 'Medium', programmingLanguage: t.programmingLanguage || 'JavaScript',
      instructions: t.instructions || '', expectedBehavior: t.expectedBehavior || '', hints: (t.hints || []).join('\n'), marks: String(t.marks ?? 100),
      timeAllocationMinutes: String(t.timeAllocationMinutes ?? 30), findingsRequired: Boolean(t.findingsRequired), projectTemplateReference: t.projectTemplateReference || '',
      initialFiles: t.initialFiles && t.initialFiles.length ? JSON.stringify(t.initialFiles, null, 2) : '[]',
      testConfiguration: t.testConfiguration && Object.keys(t.testConfiguration).length ? JSON.stringify(t.testConfiguration, null, 2) : '{}',
      vulnerability: t.vulnerability && Object.keys(t.vulnerability).length ? JSON.stringify(t.vulnerability, null, 2) : '{}',
    });
    setShowTaskForm(true); setError('');
  };
  const saveTask = async () => {
    if (!detail) return;
    setError('');
    try {
      const payload: any = {
        order: Number(taskForm.order), title: taskForm.title.trim(), description: taskForm.description,
        vulnerabilityCategory: taskForm.vulnerabilityCategory, vulnerabilityType: taskForm.vulnerabilityType, difficulty: taskForm.difficulty,
        programmingLanguage: taskForm.programmingLanguage, instructions: taskForm.instructions, expectedBehavior: taskForm.expectedBehavior,
        hints: parseLines(taskForm.hints), marks: Number(taskForm.marks), timeAllocationMinutes: Number(taskForm.timeAllocationMinutes),
        findingsRequired: Boolean(taskForm.findingsRequired), projectTemplateReference: taskForm.projectTemplateReference,
        initialFiles: parseJsonField(taskForm.initialFiles, 'Initial files JSON', []),
        testConfiguration: parseJsonField(taskForm.testConfiguration, 'Test configuration JSON', {}),
        vulnerability: parseJsonField(taskForm.vulnerability, 'Vulnerability JSON', {}),
      };
      setBusy('Saving task...');
      const assessmentId = detail._id || detail.id;
      if (editingTaskId) await securityAdminApi.updateTask(editingTaskId, payload);
      else await securityAdminApi.createTask(assessmentId, payload);
      setShowTaskForm(false); setEditingTaskId(null);
      setNotice('Task saved.');
      await loadDetail(assessmentId);
      reload();
    } catch (e) { fail(e, 'Could not save task'); } finally { setBusy(''); }
  };
  const deleteTask = async (taskId: string) => {
    if (!detail || !window.confirm('Delete this task, its tests, and its initial files from the assessment?')) return;
    try {
      await securityAdminApi.deleteTask(taskId);
      if (expandedTaskId === taskId) { setExpandedTaskId(null); setTests([]); setShowTestForm(false); }
      setNotice('Task deleted.');
      await loadDetail(detail._id || detail.id);
      reload();
    } catch (e) { fail(e, 'Could not delete task'); }
  };

  // ---- Tests ----
  const toggleTests = async (taskId: string) => {
    if (expandedTaskId === taskId) { setExpandedTaskId(null); setShowTestForm(false); setTests([]); return; }
    setExpandedTaskId(taskId); setShowTestForm(false); setEditingTestId(null); setTests([]);
    await loadTests(taskId);
  };
  const openTestForm = (t?: any) => {
    if (t) {
      setEditingTestId(t._id || t.testId);
      setTestForm({
        testName: t.testName || '', testCategory: t.testCategory || 'security', visibility: t.visibility || 'hidden',
        path: t.testConfiguration?.path || '', content: t.testConfiguration?.content || '', expectedResult: t.expectedResult || '',
        marks: String(t.marks ?? 0), order: String(t.order ?? 0),
      });
    } else {
      setEditingTestId(null);
      setTestForm({ ...EMPTY_TEST_FORM, order: String(tests.length) });
    }
    setShowTestForm(true); setError('');
  };
  const saveTest = async () => {
    if (!expandedTaskId) return;
    setError('');
    try {
      const payload = {
        taskId: expandedTaskId, testName: testForm.testName.trim(), testCategory: testForm.testCategory, visibility: testForm.visibility,
        testConfiguration: { path: testForm.path.trim(), content: testForm.content }, expectedResult: testForm.expectedResult,
        marks: Number(testForm.marks || 0), order: Number(testForm.order || 0),
      };
      setBusy('Saving test case...');
      if (editingTestId) await securityAdminApi.updateTest(editingTestId, payload);
      else await securityAdminApi.createTest(payload);
      setShowTestForm(false); setEditingTestId(null);
      setNotice('Test case saved.');
      await loadTests(expandedTaskId);
      if (detail) await loadDetail(detail._id || detail.id);
    } catch (e) { fail(e, 'Could not save test case'); } finally { setBusy(''); }
  };
  const deleteTest = async (testId: string) => {
    if (!expandedTaskId || !window.confirm('Delete this test case?')) return;
    try {
      await securityAdminApi.deleteTest(testId);
      await loadTests(expandedTaskId);
      setNotice('Test case deleted.');
    } catch (e) { fail(e, 'Could not delete test case'); }
  };

  const detailId = detail?._id || detail?.id;

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><ShieldAlert className="h-6 w-6" /> Security Round Administration</h1>
          <p className="text-sm text-muted-foreground">Manage security assessments, tasks, visible/hidden tests, candidate attempts, analytics, and audit history.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={seed} disabled={!!busy} className="flex items-center gap-1 rounded-md border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50"><UploadCloud className="h-4 w-4" /> Seed Samples</button>
          <button onClick={reload} className="flex items-center gap-1 rounded-md border px-3 py-2 text-sm hover:bg-muted"><RefreshCw className="h-4 w-4" /> Refresh</button>
          {tab === 'assessments' && <button onClick={openCreateAssessment} className="flex items-center gap-1 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground"><Plus className="h-4 w-4" /> New Assessment</button>}
        </div>
      </div>

      <div className="flex flex-wrap gap-1 border-b">
        {([
          ['assessments', 'Assessments & Tests', FileText], ['attempts', 'Attempts', Play], ['analytics', 'Analytics', BarChart3], ['audit', 'Audit Logs', BookOpen],
        ] as Array<[AdminTab, string, any]>).map(([key, label, Icon]) => (
          <button key={key} onClick={() => { setTab(key); setError(''); setNotice(''); }} className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm ${tab === key ? 'border-primary font-medium' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {error && <div className="flex items-start justify-between gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700"><span>{error}</span><button onClick={() => setError('')}><X className="h-4 w-4" /></button></div>}
      {notice && <div className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
      {busy && <div className="rounded-md border bg-muted p-2 text-xs text-muted-foreground">{busy}</div>}

      {tab === 'assessments' && (
        <>
          {showAssessmentForm && (
            <section className="space-y-3 rounded-xl border bg-card p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">{editingAssessmentId ? 'Edit assessment' : 'Create assessment'}</h2>
                <button onClick={() => setShowAssessmentForm(false)} className="rounded p-1 hover:bg-muted"><X className="h-4 w-4" /></button>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <label className="text-xs md:col-span-2">Title<input value={assessmentForm.title} onChange={(e) => setAssessmentForm({ ...assessmentForm, title: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                <label className="text-xs">Category
                  <select value={assessmentForm.category} onChange={(e) => setAssessmentForm({ ...assessmentForm, category: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm">
                    {SEC_CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                <label className="text-xs md:col-span-3">Description<textarea rows={2} value={assessmentForm.description} onChange={(e) => setAssessmentForm({ ...assessmentForm, description: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                <label className="text-xs md:col-span-3">Scenario<textarea rows={3} value={assessmentForm.scenario} onChange={(e) => setAssessmentForm({ ...assessmentForm, scenario: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                <label className="text-xs md:col-span-3">Security objective<textarea rows={2} value={assessmentForm.securityObjective} onChange={(e) => setAssessmentForm({ ...assessmentForm, securityObjective: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                <label className="text-xs">Difficulty<select value={assessmentForm.difficulty} onChange={(e) => setAssessmentForm({ ...assessmentForm, difficulty: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm">{SEC_DIFFICULTIES.map((d) => <option key={d}>{d}</option>)}</select></label>
                <label className="text-xs md:col-span-2">Assessment type<select value={assessmentForm.assessmentType} onChange={(e) => setAssessmentForm({ ...assessmentForm, assessmentType: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm">{SEC_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                <label className="text-xs">Supported languages (comma separated)<input value={assessmentForm.supportedLanguages} onChange={(e) => setAssessmentForm({ ...assessmentForm, supportedLanguages: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                <label className="text-xs">Duration (minutes)<input type="number" value={assessmentForm.durationMinutes} onChange={(e) => setAssessmentForm({ ...assessmentForm, durationMinutes: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                <label className="text-xs">Total marks<input type="number" value={assessmentForm.totalMarks} onChange={(e) => setAssessmentForm({ ...assessmentForm, totalMarks: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                <label className="text-xs">Attempt limit<input type="number" value={assessmentForm.attemptLimit} onChange={(e) => setAssessmentForm({ ...assessmentForm, attemptLimit: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                <label className="text-xs">Passing percentage<input type="number" value={assessmentForm.passingPercentage} onChange={(e) => setAssessmentForm({ ...assessmentForm, passingPercentage: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                <label className="text-xs">Findings required<select value={assessmentForm.findingsRequired} onChange={(e) => setAssessmentForm({ ...assessmentForm, findingsRequired: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm"><option value="false">No</option><option value="true">Yes</option></select></label>
                <label className="text-xs">AI assistance policy<select value={assessmentForm.aiMode} onChange={(e) => setAssessmentForm({ ...assessmentForm, aiMode: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm">{SEC_AI_POLICIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                <label className="text-xs">AI request limit<input type="number" value={assessmentForm.aiMaxRequests} onChange={(e) => setAssessmentForm({ ...assessmentForm, aiMaxRequests: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                <label className="text-xs">Available from<input type="datetime-local" value={assessmentForm.availableFrom} onChange={(e) => setAssessmentForm({ ...assessmentForm, availableFrom: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                <label className="text-xs">Available until<input type="datetime-local" value={assessmentForm.availableUntil} onChange={(e) => setAssessmentForm({ ...assessmentForm, availableUntil: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                <label className="text-xs md:col-span-3">Submission rules (one per line)<textarea rows={3} value={assessmentForm.submissionRules} onChange={(e) => setAssessmentForm({ ...assessmentForm, submissionRules: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                <label className="text-xs md:col-span-3">Evaluation criteria JSON (optional; leave blank for defaults)
                  <textarea rows={5} value={assessmentForm.criteria} onChange={(e) => setAssessmentForm({ ...assessmentForm, criteria: e.target.value })} placeholder='[{"key":"vulnerabilityIdentification","label":"Vulnerability identification","weight":15}]' className="mt-1 w-full rounded border bg-background px-2 py-1.5 font-mono text-xs" />
                </label>
              </div>
              <div className="flex gap-2">
                <button onClick={saveAssessment} disabled={!!busy} className="flex items-center gap-1 rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-50"><Save className="h-4 w-4" /> Save assessment</button>
                <button onClick={() => setShowAssessmentForm(false)} className="rounded-md border px-4 py-2 text-sm">Cancel</button>
              </div>
            </section>
          )}

          <section className="rounded-xl border bg-card">
            <div className="flex flex-wrap items-center gap-2 border-b p-3">
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title or description" className="min-w-[200px] flex-1 rounded border bg-background px-2 py-1.5 text-sm" />
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded border bg-background px-2 py-1.5 text-sm" aria-label="Status filter">
                <option value="">All statuses</option><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option><option value="ARCHIVED">Archived</option>
              </select>
              <span className="text-xs text-muted-foreground">{assessments.length} assessment(s)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead><tr className="border-b text-muted-foreground"><th className="p-2">Title</th><th className="p-2">Category / Type</th><th className="p-2">Level</th><th className="p-2">Status</th><th className="p-2">Tasks</th><th className="p-2">Marks / Duration</th><th className="p-2">AI</th><th className="p-2">Actions</th></tr></thead>
                <tbody>
                  {assessments.map((a) => {
                    const id = a._id || a.id;
                    return (
                      <tr key={id} className={`border-b ${detailId === id ? 'bg-muted/60' : ''}`}>
                        <td className="p-2"><button className="text-left font-medium hover:underline" onClick={() => activateAssessment(id)}>{a.title}</button><div className="text-[11px] text-muted-foreground">v{a.version ?? 1}</div></td>
                        <td className="p-2">{a.categoryLabel || categoryLabel(a.category)}<div className="text-muted-foreground">{a.assessmentTypeLabel || typeLabel(a.assessmentType)}</div></td>
                        <td className="p-2">{a.difficulty}</td>
                        <td className="p-2"><Level label="Status" value={a.status} tone={a.status === 'PUBLISHED' ? 'green' : a.status === 'ARCHIVED' ? 'muted' : 'amber'} /></td>
                        <td className="p-2">{a.taskCount ?? a.tasks?.length ?? 0}</td>
                        <td className="p-2">{a.totalMarks} / {a.durationMinutes} min</td>
                        <td className="p-2">{a.aiAssistancePolicy?.mode || a.aiMode || '—'}</td>
                        <td className="p-2">
                          <div className="flex flex-wrap gap-1">
                            <button onClick={() => activateAssessment(id)} className="rounded border px-2 py-1 hover:bg-muted">Manage</button>
                            {a.status !== 'PUBLISHED' && <button onClick={() => assessmentAction('Publish', () => securityAdminApi.publishAssessment(id))} className="rounded border px-2 py-1 hover:bg-muted">Publish</button>}
                            {a.status === 'PUBLISHED' && <button onClick={() => assessmentAction('Unpublish', () => securityAdminApi.unpublishAssessment(id))} className="rounded border px-2 py-1 hover:bg-muted">Unpublish</button>}
                            {a.status !== 'ARCHIVED' && <button onClick={() => assessmentAction('Archive', () => securityAdminApi.archiveAssessment(id))} className="rounded border px-2 py-1 hover:bg-muted"><Archive className="inline h-3 w-3" /> Archive</button>}
                            <button onClick={() => assessmentAction('Duplicate', () => securityAdminApi.duplicateAssessment(id))} className="rounded border px-2 py-1 hover:bg-muted"><Copy className="inline h-3 w-3" /> Duplicate</button>
                            <button onClick={() => previewAssessment(id)} className="rounded border px-2 py-1 hover:bg-muted">Preview</button>
                            <button onClick={() => deleteAssessment(id)} className="rounded border px-2 py-1 text-red-600 hover:bg-muted"><Trash2 className="h-3 w-3" /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {assessments.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">No assessments yet. Use Seed Samples or create one.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          {detailLoading && <div className="text-sm text-muted-foreground">Loading assessment details...</div>}

          {detail && !detailLoading && (
            <section className="space-y-4 rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{detail.title}</h2>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Level label="Status" value={detail.status} tone={detail.status === 'PUBLISHED' ? 'green' : 'amber'} />
                    <Level label="Category" value={categoryLabel(detail.category)} tone="blue" />
                    <Level label="Type" value={detail.assessmentTypeLabel || typeLabel(detail.assessmentType)} />
                    <Level label="Difficulty" value={detail.difficulty} />
                    <Level label="Version" value={detail.version ?? 1} />
                    <Level label="Marks" value={detail.totalMarks} />
                    <Level label="Duration" value={`${detail.durationMinutes} min`} />
                    <Level label="Attempts" value={detail.attemptLimit} />
                    <Level label="AI" value={`${detail.aiAssistancePolicy?.label || detail.aiAssistancePolicy?.mode} (${detail.aiAssistancePolicy?.maxRequests ?? 0})`} />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button onClick={openEditAssessment} className="rounded-md border px-3 py-1.5 text-sm hover:bg-muted">Edit assessment</button>
                  <button onClick={openCreateTask} className="flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground"><Plus className="h-4 w-4" /> Add task</button>
                </div>
              </div>

              {(detail.evaluationCriteria || []).length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {detail.evaluationCriteria.map((c: any) => <Level key={c.key} label={c.label} value={`${c.maxMarks ?? c.weight} marks`} />)}
                </div>
              )}

              {showTaskForm && (
                <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
                  <h3 className="text-sm font-semibold">{editingTaskId ? 'Edit task' : 'Add task'}</h3>
                  <div className="grid gap-3 md:grid-cols-4">
                    <label className="text-xs">Order<input type="number" value={taskForm.order} onChange={(e) => setTaskForm({ ...taskForm, order: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                    <label className="text-xs md:col-span-3">Title<input value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                    <label className="text-xs md:col-span-4">Description<textarea rows={2} value={taskForm.description} onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                    <label className="text-xs">Vulnerability category<select value={taskForm.vulnerabilityCategory} onChange={(e) => setTaskForm({ ...taskForm, vulnerabilityCategory: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm">{SEC_CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                    <label className="text-xs">Vulnerability type<input value={taskForm.vulnerabilityType} onChange={(e) => setTaskForm({ ...taskForm, vulnerabilityType: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                    <label className="text-xs">Difficulty<select value={taskForm.difficulty} onChange={(e) => setTaskForm({ ...taskForm, difficulty: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm">{SEC_DIFFICULTIES.map((d) => <option key={d}>{d}</option>)}</select></label>
                    <label className="text-xs">Language<select value={taskForm.programmingLanguage} onChange={(e) => setTaskForm({ ...taskForm, programmingLanguage: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm">{SEC_LANGUAGES.map((d) => <option key={d}>{d}</option>)}</select></label>
                    <label className="text-xs">Marks<input type="number" value={taskForm.marks} onChange={(e) => setTaskForm({ ...taskForm, marks: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                    <label className="text-xs">Time allocation (minutes)<input type="number" value={taskForm.timeAllocationMinutes} onChange={(e) => setTaskForm({ ...taskForm, timeAllocationMinutes: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                    <label className="flex items-center gap-2 pt-4 text-xs"><input type="checkbox" checked={taskForm.findingsRequired} onChange={(e) => setTaskForm({ ...taskForm, findingsRequired: e.target.checked })} /> Findings required</label>
                    <label className="text-xs">Project template reference<input value={taskForm.projectTemplateReference} onChange={(e) => setTaskForm({ ...taskForm, projectTemplateReference: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                    <label className="text-xs md:col-span-4">Instructions<textarea rows={3} value={taskForm.instructions} onChange={(e) => setTaskForm({ ...taskForm, instructions: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                    <label className="text-xs md:col-span-4">Expected behavior<textarea rows={2} value={taskForm.expectedBehavior} onChange={(e) => setTaskForm({ ...taskForm, expectedBehavior: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                    <label className="text-xs md:col-span-4">Hints (one per line)<textarea rows={2} value={taskForm.hints} onChange={(e) => setTaskForm({ ...taskForm, hints: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                    <label className="text-xs md:col-span-2">Initial files JSON (path + content)<textarea rows={8} value={taskForm.initialFiles} onChange={(e) => setTaskForm({ ...taskForm, initialFiles: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 font-mono text-xs" /></label>
                    <label className="text-xs">Test configuration JSON<textarea rows={8} value={taskForm.testConfiguration} onChange={(e) => setTaskForm({ ...taskForm, testConfiguration: e.target.value })} placeholder='{"buildCommand":"node scripts/build.js","testCommand":"node tests/visible.test.js","securityCheckCommand":"node tests/security.visible.test.js","regressionCommand":"node tests/regression.test.js","hiddenSecurityCommand":"node tests/security.hidden.test.js","allowedCommands":["node"]}' className="mt-1 w-full rounded border bg-background px-2 py-1.5 font-mono text-xs" /></label>
                    <label className="text-xs">Vulnerability JSON (type, rootCause, affectedFiles, expectedRemediation, riskLevel, educationalExplanation, keywords)<textarea rows={8} value={taskForm.vulnerability} onChange={(e) => setTaskForm({ ...taskForm, vulnerability: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 font-mono text-xs" /></label>
                    <label className="text-xs md:col-span-4">Submission requirements (one per line on separate task metadata is derived from findings required)</label>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={saveTask} disabled={!!busy || !taskForm.title.trim()} className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50">Save task</button>
                    <button onClick={() => { setShowTaskForm(false); setEditingTaskId(null); }} className="rounded-md border px-3 py-1.5 text-sm">Cancel</button>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <h3 className="text-sm font-semibold">Tasks ({(detail.tasks || []).length})</h3>
                {(detail.tasks || []).length === 0 && <div className="rounded border border-dashed p-4 text-sm text-muted-foreground">No tasks yet. Add a task before publishing.</div>}
                {(detail.tasks || []).slice().sort((a: any, b: any) => Number(a.order) - Number(b.order)).map((t: any) => {
                  const tid = t._id || t.taskId;
                  const expanded = expandedTaskId === tid;
                  return (
                    <div key={tid} className="rounded-lg border">
                      <div className="flex flex-wrap items-start justify-between gap-2 p-3">
                        <div>
                          <div className="text-sm font-medium">Task {t.order}: {t.title}</div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            <Level label="Category" value={categoryLabel(t.vulnerabilityCategory)} />
                            <Level label="Difficulty" value={t.difficulty} />
                            <Level label="Language" value={t.programmingLanguage} />
                            <Level label="Marks" value={t.marks} tone="blue" />
                            <Level label="Time" value={`${t.timeAllocationMinutes} min`} />
                            <Level label="Files" value={(t.initialFiles || []).length} />
                            <Level label="Findings" value={t.findingsRequired ? 'Required' : 'Optional'} tone={t.findingsRequired ? 'amber' : 'muted'} />
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <button onClick={() => toggleTests(tid)} className="rounded border px-2 py-1 text-xs hover:bg-muted">{expanded ? 'Hide tests' : 'Tests'}</button>
                          <button onClick={() => openEditTask(t)} className="rounded border px-2 py-1 text-xs hover:bg-muted">Edit task</button>
                          <button onClick={() => deleteTask(tid)} className="rounded border px-2 py-1 text-xs text-red-600 hover:bg-muted"><Trash2 className="h-3 w-3" /></button>
                        </div>
                      </div>
                      {expanded && (
                        <div className="space-y-2 border-t bg-muted/20 p-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold">Test cases ({(tests || []).length})</span>
                            <button onClick={() => openTestForm()} className="flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted"><Plus className="h-3 w-3" /> Add test case</button>
                          </div>
                          {showTestForm && (
                            <div className="space-y-2 rounded border bg-background p-3">
                              <div className="grid gap-2 md:grid-cols-4">
                                <label className="text-xs">Test name<input value={testForm.testName} onChange={(e) => setTestForm({ ...testForm, testName: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                                <label className="text-xs">Test category<select value={testForm.testCategory} onChange={(e) => setTestForm({ ...testForm, testCategory: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm"><option value="functional">functional</option><option value="security">security</option><option value="regression">regression</option></select></label>
                                <label className="text-xs">Visibility<select value={testForm.visibility} onChange={(e) => setTestForm({ ...testForm, visibility: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm"><option value="visible">visible</option><option value="hidden">hidden</option></select></label>
                                <label className="text-xs">Order<input type="number" value={testForm.order} onChange={(e) => setTestForm({ ...testForm, order: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                                <label className="text-xs md:col-span-2">Test path<input value={testForm.path} onChange={(e) => setTestForm({ ...testForm, path: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 font-mono text-sm" /></label>
                                <label className="text-xs">Expected result<input value={testForm.expectedResult} onChange={(e) => setTestForm({ ...testForm, expectedResult: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                                <label className="text-xs">Marks<input type="number" value={testForm.marks} onChange={(e) => setTestForm({ ...testForm, marks: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm" /></label>
                                <label className="text-xs md:col-span-4">Test file content<textarea rows={8} value={testForm.content} onChange={(e) => setTestForm({ ...testForm, content: e.target.value })} className="mt-1 w-full rounded border bg-background px-2 py-1.5 font-mono text-xs" /></label>
                              </div>
                              <div className="flex gap-2">
                                <button onClick={saveTest} disabled={!!busy || !testForm.testName.trim() || !testForm.path.trim()} className="rounded bg-primary px-3 py-1.5 text-xs text-primary-foreground disabled:opacity-50">Save test</button>
                                <button onClick={() => { setShowTestForm(false); setEditingTestId(null); }} className="rounded border px-3 py-1.5 text-xs">Cancel</button>
                              </div>
                            </div>
                          )}
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead><tr className="border-b text-muted-foreground"><th className="p-1.5">Name</th><th className="p-1.5">Category</th><th className="p-1.5">Visibility</th><th className="p-1.5">Path</th><th className="p-1.5">Expected</th><th className="p-1.5">Actions</th></tr></thead>
                              <tbody>
                                {(tests || []).map((tst: any) => (
                                  <tr key={tst._id} className="border-b">
                                    <td className="p-1.5 font-mono">{tst.testName}</td>
                                    <td className="p-1.5">{tst.testCategory}</td>
                                    <td className="p-1.5"><Level label="Vis" value={tst.visibility} tone={tst.visibility === 'hidden' ? 'amber' : 'muted'} /></td>
                                    <td className="p-1.5 font-mono">{tst.testConfiguration?.path}</td>
                                    <td className="p-1.5">{tst.expectedResult || '—'}</td>
                                    <td className="p-1.5">
                                      <div className="flex gap-1">
                                        <button onClick={() => openTestForm(tst)} className="rounded border px-2 py-0.5 hover:bg-muted">Edit</button>
                                        <button onClick={() => deleteTest(tst._id)} className="rounded border px-2 py-0.5 text-red-600 hover:bg-muted">Delete</button>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                                {(tests || []).length === 0 && <tr><td colSpan={6} className="p-3 text-muted-foreground">No test cases configured for this task.</td></tr>}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {!detail && !detailLoading && (
            <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Select an assessment above (Manage) to edit its details, tasks, and visible or hidden test cases.</div>
          )}
        </>
      )}

      {tab === 'attempts' && (
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap gap-2">
            <select value={attemptFilter.status} onChange={(e) => setAttemptFilter({ ...attemptFilter, status: e.target.value })} className="rounded border bg-background px-2 py-1.5 text-sm" aria-label="Attempt status">
              <option value="">All statuses</option><option value="IN_PROGRESS">IN_PROGRESS</option><option value="SUBMITTED">SUBMITTED</option><option value="EVALUATED">EVALUATED</option><option value="ABANDONED">ABANDONED</option>
            </select>
            <select value={attemptFilter.assessmentId} onChange={(e) => setAttemptFilter({ ...attemptFilter, assessmentId: e.target.value })} className="rounded border bg-background px-2 py-1.5 text-sm" aria-label="Assessment filter">
              <option value="">All assessments</option>
              {assessments.map((a) => <option key={a._id} value={a._id}>{a.title}</option>)}
            </select>
            <span className="ml-auto text-xs text-muted-foreground">Total: {attempts.total ?? (attempts.attempts || []).length}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b text-muted-foreground"><th className="p-2">User</th><th className="p-2">Assessment</th><th className="p-2">Attempt</th><th className="p-2">Status</th><th className="p-2">Score</th><th className="p-2">AI used</th><th className="p-2">Started</th><th className="p-2">Ended</th><th className="p-2"></th></tr></thead>
              <tbody>
                {(attempts.attempts || []).map((a: any) => (
                  <tr key={a._id} className="border-b">
                    <td className="p-2 font-mono">{String(a.userId || '').slice(0, 10)}</td>
                    <td className="p-2">{a.assessmentTitle || a.assessmentId}</td>
                    <td className="p-2">#{a.attemptNumber ?? 1}</td>
                    <td className="p-2"><Level label="Status" value={a.status} tone={a.status === 'EVALUATED' ? 'green' : a.status === 'IN_PROGRESS' ? 'amber' : 'muted'} /></td>
                    <td className="p-2">{a.percentage == null ? '—' : `${a.percentage}% (${a.score ?? 0}/${a.maxMarks ?? 0})`}</td>
                    <td className="p-2">{a.aiUsage?.count ?? 0}</td>
                    <td className="p-2">{a.startedAt ? new Date(a.startedAt).toLocaleString() : '—'}</td>
                    <td className="p-2">{a.endTime ? new Date(a.endTime).toLocaleString() : '—'}</td>
                    <td className="p-2"><button onClick={async () => { try { setAttemptDetail(await securityAdminApi.getAttempt(a._id)); } catch (e) { fail(e, 'Could not load attempt'); } }} className="rounded border px-2 py-1 hover:bg-muted">Inspect</button></td>
                  </tr>
                ))}
                {(attempts.attempts || []).length === 0 && <tr><td colSpan={9} className="p-4 text-center text-muted-foreground">No attempts found.</td></tr>}
              </tbody>
            </table>
          </div>
          {attemptDetail && (
            <div className="rounded-lg border bg-muted/20 p-3">
              <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold">Attempt detail</h3><button onClick={() => setAttemptDetail(null)} className="rounded p-1 hover:bg-muted"><X className="h-4 w-4" /></button></div>
              <pre className="max-h-[60vh] overflow-auto rounded bg-background p-3 text-[11px]">{JSON.stringify(attemptDetail, null, 2)}</pre>
            </div>
          )}
        </section>
      )}

      {tab === 'analytics' && (
        <section className="space-y-4">
          {!analytics ? <div className="text-sm text-muted-foreground">Loading analytics...</div> : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ['Assessments', analytics.totals?.assessments ?? 0], ['Published', analytics.totals?.publishedAssessments ?? 0],
                  ['Attempts', analytics.totals?.attempts ?? 0], ['Evaluated', analytics.totals?.evaluatedAttempts ?? 0],
                  ['Average score', analytics.totals?.averageScore == null ? '—' : `${analytics.totals.averageScore}%`],
                  ['Pass rate', analytics.totals?.passRate == null ? '—' : `${analytics.totals.passRate}%`],
                  ['Active candidates', analytics.totals?.activeCandidates ?? '—'], ['AI requests', analytics.totals?.aiRequests ?? 0],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-xl border bg-card p-4"><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 text-xl font-semibold">{String(value)}</div></div>
                ))}
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border bg-card p-4">
                  <h3 className="mb-2 text-sm font-semibold">Category performance</h3>
                  <table className="w-full text-left text-xs">
                    <thead><tr className="border-b text-muted-foreground"><th className="p-1.5">Category</th><th className="p-1.5">Attempts</th><th className="p-1.5">Avg score</th><th className="p-1.5">Pass rate</th></tr></thead>
                    <tbody>
                      {(analytics.categoryPerformance || []).map((c: any) => (
                        <tr key={c.category} className="border-b"><td className="p-1.5">{categoryLabel(c.category)}</td><td className="p-1.5">{c.attempts}</td><td className="p-1.5">{c.averageScore == null ? '—' : `${c.averageScore}%`}</td><td className="p-1.5">{c.passRate == null ? '—' : `${c.passRate}%`}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="rounded-xl border bg-card p-4">
                  <h3 className="mb-2 text-sm font-semibold">Language performance</h3>
                  <table className="w-full text-left text-xs">
                    <thead><tr className="border-b text-muted-foreground"><th className="p-1.5">Language</th><th className="p-1.5">Tasks</th><th className="p-1.5">Avg score</th></tr></thead>
                    <tbody>
                      {(analytics.languagePerformance || []).map((c: any, i: number) => (
                        <tr key={i} className="border-b"><td className="p-1.5">{c.language}</td><td className="p-1.5">{c.attempts ?? c.tasks ?? '—'}</td><td className="p-1.5">{c.averageScore == null ? '—' : `${c.averageScore}%`}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="rounded-xl border bg-card p-4">
                  <h3 className="mb-2 text-sm font-semibold">Most missed vulnerabilities</h3>
                  <ul className="space-y-1 text-xs">{(analytics.mostMissedVulnerabilities || []).map((x: any, i: number) => <li key={i} className="flex justify-between border-b py-1"><span>{categoryLabel(x.category || x.vulnerability || x.key)}</span><span className="text-muted-foreground">{x.count ?? x.missed ?? 0}</span></li>)}</ul>
                  {(analytics.mostMissedVulnerabilities || []).length === 0 && <div className="text-xs text-muted-foreground">No data yet.</div>}
                </div>
                <div className="rounded-xl border bg-card p-4">
                  <h3 className="mb-2 text-sm font-semibold">Common security mistakes</h3>
                  <ul className="space-y-1 text-xs">{(analytics.commonSecurityMistakes || []).map((x: any, i: number) => <li key={i} className="border-b py-1">{x.label || x.mistake || x.reason} <span className="text-muted-foreground">({x.count ?? 0})</span></li>)}</ul>
                  {(analytics.commonSecurityMistakes || []).length === 0 && <div className="text-xs text-muted-foreground">No data yet.</div>}
                </div>
              </div>
              <div className="rounded-xl border bg-card p-4">
                <h3 className="mb-2 text-sm font-semibold">Attempt history</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead><tr className="border-b text-muted-foreground"><th className="p-1.5">Assessment</th><th className="p-1.5">Attempt</th><th className="p-1.5">Status</th><th className="p-1.5">Score</th><th className="p-1.5">Started</th><th className="p-1.5">Submitted</th></tr></thead>
                    <tbody>
                      {(analytics.attemptHistory || []).map((a: any) => (
                        <tr key={a._id || a.attemptId} className="border-b"><td className="p-1.5">{a.assessmentTitle || a.assessmentId}</td><td className="p-1.5">#{a.attemptNumber ?? 1}</td><td className="p-1.5">{a.status}</td><td className="p-1.5">{a.percentage == null ? '—' : `${a.percentage}%`}</td><td className="p-1.5">{a.startedAt ? new Date(a.startedAt).toLocaleString() : '—'}</td><td className="p-1.5">{a.submittedAt ? new Date(a.submittedAt).toLocaleString() : '—'}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {tab === 'audit' && (
        <section className="rounded-xl border bg-card p-4">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b text-muted-foreground"><th className="p-1.5">When</th><th className="p-1.5">Actor</th><th className="p-1.5">Action</th><th className="p-1.5">Entity</th><th className="p-1.5">Details</th></tr></thead>
              <tbody>
                {(auditLogs || []).map((l: any) => (
                  <tr key={l._id} className="border-b">
                    <td className="p-1.5">{l.createdAt ? new Date(l.createdAt).toLocaleString() : '—'}</td>
                    <td className="p-1.5 font-mono">{String(l.actorId || l.userId || '').slice(0, 10)}</td>
                    <td className="p-1.5">{l.action}</td>
                    <td className="p-1.5">{l.entityType} {String(l.entityId || '').slice(0, 10)}</td>
                    <td className="p-1.5 text-muted-foreground">{l.metadata ? JSON.stringify(l.metadata).slice(0, 120) : '—'}</td>
                  </tr>
                ))}
                {(auditLogs || []).length === 0 && <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">No audit entries yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setPreview(null)}>
          <div className="max-h-[90vh] w-full max-w-3xl overflow-auto rounded-xl bg-background p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between"><h3 className="font-semibold">Candidate preview</h3><button onClick={() => setPreview(null)} className="rounded p-1 hover:bg-muted"><X className="h-4 w-4" /></button></div>
            <pre className="whitespace-pre-wrap rounded bg-muted p-3 text-xs">{JSON.stringify(preview, null, 2)}</pre>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminSecurityPage;
