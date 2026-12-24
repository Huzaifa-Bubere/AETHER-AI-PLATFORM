import { useCallback, useEffect, useState } from 'react';
import {
  Archive, BarChart3, Copy, Database, Eye, FileCode2, Pencil, Play, Plus, RefreshCw, Send, Server, Trash2, X,
} from 'lucide-react';
import { devopsAdminApi } from '../services/devops';
import {
  DO_AI_POLICIES, DO_CATEGORIES, DO_DIFFICULTIES, DO_ENVIRONMENT_TYPES, DO_TASK_TYPES, DO_TECHNOLOGIES,
  DO_TEST_CATEGORIES, DO_TEST_VISIBILITIES, SAMPLE_CHECK_TEMPLATES, parseJsonField, parseLines, envTypeLabel,
} from '../utils';

type AdminTab = 'assessments' | 'environments' | 'analytics' | 'attempts' | 'audit';

const TABS: Array<[AdminTab, string]> = [
  ['assessments', 'Assessments'],
  ['environments', 'Environment Templates'],
  ['analytics', 'Candidate Analytics'],
  ['attempts', 'Attempts'],
  ['audit', 'Audit Logs'],
];

function emptyAssessmentForm() {
  return {
    title: '', description: '', scenario: '', category: 'linux', difficulty: 'Medium',
    technologies: '', requiredSkills: '', durationMinutes: '30', totalMarks: '100',
    attemptLimit: '5', allowReset: true, environmentTemplateId: '',
    aiMode: 'concepts', aiMaxRequests: '20', aiRecordUsage: true,
    passingPercentage: '40', aiFeedbackEnabled: true, availableFrom: '', availableUntil: '',
  };
}

function assessmentToForm(a: any) {
  return {
    title: a.title || '', description: a.description || '', scenario: a.scenario || '',
    category: a.category || 'linux', difficulty: a.difficulty || 'Medium',
    technologies: (a.technologies || []).join(', '), requiredSkills: (a.requiredSkills || []).join(', '),
    durationMinutes: String(a.durationMinutes ?? 30), totalMarks: String(a.totalMarks ?? 100),
    attemptLimit: String(a.attemptLimit ?? 5), allowReset: a.allowReset !== false,
    environmentTemplateId: a.environmentTemplateId || '',
    aiMode: a.aiAssistancePolicy?.mode || 'concepts', aiMaxRequests: String(a.aiAssistancePolicy?.maxRequests ?? 20),
    aiRecordUsage: a.aiAssistancePolicy?.recordUsage !== false,
    passingPercentage: String(a.evaluationConfiguration?.passingPercentage ?? 40),
    aiFeedbackEnabled: a.evaluationConfiguration?.aiFeedbackEnabled !== false,
    availableFrom: a.availability?.availableFrom ? String(a.availability.availableFrom).slice(0, 16) : '',
    availableUntil: a.availability?.availableUntil ? String(a.availability.availableUntil).slice(0, 16) : '',
  };
}

function formToAssessmentPayload(f: any) {
  return {
    title: f.title, description: f.description, scenario: f.scenario, category: f.category, difficulty: f.difficulty,
    technologies: f.technologies.split(',').map((s: string) => s.trim()).filter(Boolean),
    requiredSkills: f.requiredSkills.split(',').map((s: string) => s.trim()).filter(Boolean),
    durationMinutes: Number(f.durationMinutes) || 30, totalMarks: Number(f.totalMarks) || 100,
    attemptLimit: Number(f.attemptLimit) || 5, allowReset: Boolean(f.allowReset),
    environmentTemplateId: f.environmentTemplateId,
    aiAssistancePolicy: { mode: f.aiMode, maxRequests: Number(f.aiMaxRequests) || 0, recordUsage: Boolean(f.aiRecordUsage) },
    evaluationConfiguration: { passingPercentage: Number(f.passingPercentage) || 40, aiFeedbackEnabled: Boolean(f.aiFeedbackEnabled) },
    availability: { availableFrom: f.availableFrom || null, availableUntil: f.availableUntil || null },
  };
}

function emptyTaskForm() {
  return {
    title: '', order: '1', taskType: 'command', category: 'linux', difficulty: 'Medium', marks: '100',
    durationMinutes: '30', scenario: '', instructions: '', objectives: '', requiredTools: '', expectedFinalState: '',
    hints: '', dependencies: '', initialFiles: '[]', expectedStateConfiguration: '{}', evaluationConfiguration: '{}',
  };
}

function taskToForm(t: any) {
  return {
    title: t.title || '', order: String(t.order ?? 1), taskType: t.taskType || 'command', category: t.category || 'linux',
    difficulty: t.difficulty || 'Medium', marks: String(t.marks ?? 0), durationMinutes: String(t.durationMinutes ?? 30),
    scenario: t.scenario || '', instructions: t.instructions || '', objectives: (t.objectives || []).join('\n'),
    requiredTools: (t.requiredTools || []).join(', '), expectedFinalState: t.expectedFinalState || '',
    hints: (t.hints || []).join('\n'), dependencies: (t.dependencies || []).join(','),
    initialFiles: JSON.stringify(t.initialFiles || [], null, 2),
    expectedStateConfiguration: JSON.stringify(t.expectedStateConfiguration || {}, null, 2),
    evaluationConfiguration: JSON.stringify(t.evaluationConfiguration || {}, null, 2),
  };
}

function formToTaskPayload(f: any) {
  return {
    title: f.title, order: Number(f.order) || 1, taskType: f.taskType, category: f.category, difficulty: f.difficulty,
    marks: Number(f.marks) || 0, durationMinutes: Number(f.durationMinutes) || 30, scenario: f.scenario,
    instructions: f.instructions, objectives: parseLines(f.objectives),
    requiredTools: f.requiredTools.split(',').map((s: string) => s.trim()).filter(Boolean),
    expectedFinalState: f.expectedFinalState, hints: parseLines(f.hints),
    dependencies: f.dependencies.split(',').map((s: string) => s.trim()).filter(Boolean),
    initialFiles: parseJsonField(f.initialFiles, 'Initial files', []),
    expectedStateConfiguration: parseJsonField(f.expectedStateConfiguration, 'Expected state configuration', {}),
    evaluationConfiguration: parseJsonField(f.evaluationConfiguration, 'Evaluation configuration', {}),
  };
}

function emptyTestForm() {
  return {
    testName: '', testCategory: 'state', visibility: 'hidden', marks: '0', order: '0', expectedResult: '',
    evaluatorConfiguration: JSON.stringify({ checks: [], command: '', script: null }, null, 2),
  };
}

function testToForm(t: any) {
  return {
    testName: t.testName || '', testCategory: t.testCategory || 'state', visibility: t.visibility || 'hidden',
    marks: String(t.marks ?? 0), order: String(t.order ?? 0), expectedResult: t.expectedResult || '',
    evaluatorConfiguration: JSON.stringify(t.evaluatorConfiguration || {}, null, 2),
  };
}

function formToTestPayload(f: any) {
  return {
    testName: f.testName, testCategory: f.testCategory, visibility: f.visibility, marks: Number(f.marks) || 0,
    order: Number(f.order) || 0, expectedResult: f.expectedResult,
    evaluatorConfiguration: parseJsonField(f.evaluatorConfiguration, 'Evaluator configuration', {}),
  };
}

function emptyEnvForm() {
  return {
    name: '', description: '', environmentType: 'linux-sandbox', runtimeImageOrSimulator: 'virtual-shell',
    operatingSystem: 'Linux (virtual shell)', installedTools: 'git, node, npm, bash, sh',
    environmentVariables: '{}', startupConfiguration: '{"allowedCommands":["git","node","npm","bash","sh"]}',
    initialFiles: '[]', resourceLimits: '{"cpuLimit":1,"memoryLimitMb":512,"diskLimitMb":50,"processLimit":32,"commandTimeoutMs":15000}',
    networkPolicy: '{"mode":"local-only","allowedHosts":["127.0.0.1","localhost"]}',
    cleanupPolicy: '{"destroyOnSubmit":true,"ttlMinutes":120}',
  };
}

function envToForm(e: any) {
  return {
    name: e.name || '', description: e.description || '', environmentType: e.environmentType || 'linux-sandbox',
    runtimeImageOrSimulator: e.runtimeImageOrSimulator || '', operatingSystem: e.operatingSystem || '',
    installedTools: (e.installedTools || []).join(', '),
    environmentVariables: JSON.stringify(e.environmentVariables || {}, null, 2),
    startupConfiguration: JSON.stringify(e.startupConfiguration || {}, null, 2),
    initialFiles: JSON.stringify(e.initialFiles || [], null, 2),
    resourceLimits: JSON.stringify(e.resourceLimits || {}, null, 2),
    networkPolicy: JSON.stringify(e.networkPolicy || {}, null, 2),
    cleanupPolicy: JSON.stringify(e.cleanupPolicy || {}, null, 2),
  };
}

function formToEnvPayload(f: any) {
  return {
    name: f.name, description: f.description, environmentType: f.environmentType,
    runtimeImageOrSimulator: f.runtimeImageOrSimulator, operatingSystem: f.operatingSystem,
    installedTools: f.installedTools.split(',').map((s: string) => s.trim()).filter(Boolean),
    environmentVariables: parseJsonField(f.environmentVariables, 'Environment variables', {}),
    startupConfiguration: parseJsonField(f.startupConfiguration, 'Startup configuration', {}),
    initialFiles: parseJsonField(f.initialFiles, 'Initial files', []),
    resourceLimits: parseJsonField(f.resourceLimits, 'Resource limits', {}),
    networkPolicy: parseJsonField(f.networkPolicy, 'Network policy', {}),
    cleanupPolicy: parseJsonField(f.cleanupPolicy, 'Cleanup policy', {}),
  };
}

const inputCls = 'w-full rounded-md border bg-background px-2 py-1.5 text-sm';
const labelCls = 'mb-1 block text-xs font-medium text-muted-foreground';

export function AdminDevOpsPage() {
  const [tab, setTab] = useState<AdminTab>('assessments');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [assessments, setAssessments] = useState<any[]>([]);
  const [envs, setEnvs] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [attempts, setAttempts] = useState<any[]>([]);
  const [attemptPage, setAttemptPage] = useState(1);
  const [attemptPages, setAttemptPages] = useState(1);
  const [attemptDetail, setAttemptDetail] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const [selected, setSelected] = useState<any>(null);
  const [showAssessmentForm, setShowAssessmentForm] = useState(false);
  const [assessmentForm, setAssessmentForm] = useState<any>(emptyAssessmentForm());
  const [editingAssessmentId, setEditingAssessmentId] = useState('');
  const [taskModal, setTaskModal] = useState<{ taskId?: string } | null>(null);
  const [taskForm, setTaskForm] = useState<any>(emptyTaskForm());
  const [testModal, setTestModal] = useState<{ testId?: string } | null>(null);
  const [testForm, setTestForm] = useState<any>(emptyTestForm());
  const [envForm, setEnvForm] = useState<any>(emptyEnvForm());
  const [envEditingId, setEnvEditingId] = useState('');
  const [showEnvForm, setShowEnvForm] = useState(false);
  const [preview, setPreview] = useState<any>(null);

  const notify = (msg: string) => { setMessage(msg); setError(''); setTimeout(() => setMessage(''), 4000); };
  const fail = (e: any, fallback: string) => { setError(e?.message || fallback); };

  const loadAssessments = useCallback(async () => {
    setLoading(true);
    try { setAssessments((await devopsAdminApi.listAssessments()) || []); } catch (e) { fail(e, 'Failed to load assessments'); } finally { setLoading(false); }
  }, []);
  const loadEnvs = useCallback(async () => {
    try { setEnvs((await devopsAdminApi.listEnvironments()) || []); } catch (e) { fail(e, 'Failed to load environments'); }
  }, []);
  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try { setAnalytics(await devopsAdminApi.analytics()); } catch (e) { fail(e, 'Failed to load analytics'); } finally { setLoading(false); }
  }, []);
  const loadAttempts = useCallback(async (page = 1) => {
    try {
      const res = await devopsAdminApi.listAttempts({ page, limit: 20 });
      setAttempts(res.attempts || []);
      setAttemptPage(res.pagination?.page || page);
      setAttemptPages(res.pagination?.pages || 1);
    } catch (e) { fail(e, 'Failed to load attempts'); }
  }, []);
  const loadAudit = useCallback(async () => {
    try { setAuditLogs((await devopsAdminApi.auditLogs({ limit: 100 })) || []); } catch (e) { fail(e, 'Failed to load audit logs'); }
  }, []);

  useEffect(() => {
    if (tab === 'assessments') { void loadAssessments(); void loadEnvs(); }
    if (tab === 'environments') void loadEnvs();
    if (tab === 'analytics') void loadAnalytics();
    if (tab === 'attempts') void loadAttempts(1);
    if (tab === 'audit') void loadAudit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const openAssessment = async (id: string) => {
    try {
      const detail = await devopsAdminApi.getAssessment(id);
      setSelected(detail);
    } catch (e) { fail(e, 'Failed to load assessment'); }
  };

  const refreshSelected = async () => { if (selected?._id) await openAssessment(String(selected._id)); };

  const newAssessment = () => {
    setEditingAssessmentId('');
    setAssessmentForm(emptyAssessmentForm());
    setShowAssessmentForm(true);
  };
  const editAssessment = (a: any) => {
    setEditingAssessmentId(String(a._id));
    setAssessmentForm(assessmentToForm(a));
    setShowAssessmentForm(true);
  };
  const saveAssessment = async () => {
    try {
      const payload = formToAssessmentPayload(assessmentForm);
      const saved = editingAssessmentId
        ? await devopsAdminApi.updateAssessment(editingAssessmentId, payload)
        : await devopsAdminApi.createAssessment(payload);
      setShowAssessmentForm(false);
      notify(editingAssessmentId ? 'Assessment updated — active attempts keep their original version.' : 'Assessment created');
      await loadAssessments();
      setSelected(saved);
    } catch (e) { fail(e, 'Could not save assessment'); }
  };
  const assessmentAction = async (action: 'publish' | 'unpublish' | 'archive' | 'duplicate' | 'delete', id: string) => {
    if (action === 'delete' && !window.confirm('Delete this assessment and its tasks/tests?')) return;
    try {
      if (action === 'publish') await devopsAdminApi.publishAssessment(id);
      if (action === 'unpublish') await devopsAdminApi.unpublishAssessment(id);
      if (action === 'archive') await devopsAdminApi.archiveAssessment(id);
      if (action === 'duplicate') await devopsAdminApi.duplicateAssessment(id);
      if (action === 'delete') { await devopsAdminApi.deleteAssessment(id); setSelected(null); }
      notify(`Assessment ${action} complete`);
      await loadAssessments();
      if (action !== 'delete' && action !== 'duplicate') await openAssessment(id);
    } catch (e) { fail(e, `Could not ${action} assessment`); }
  };
  const previewAssessment = async (id: string) => {
    try { setPreview(await devopsAdminApi.previewAssessment(id)); } catch (e) { fail(e, 'Could not preview assessment'); }
  };
  const seedSamples = async () => {
    if (!window.confirm('Seed or update the 16 editable sample DevOps assessments? Existing samples with the same title are updated.')) return;
    setLoading(true);
    try {
      const res = await devopsAdminApi.seed();
      notify(`Seeded ${res.assessments?.length || 0} assessments and ${res.templates?.length || 0} templates${res.failures?.length ? ` (${res.failures.length} failures)` : ''}`);
      await loadAssessments(); await loadEnvs();
    } catch (e) { fail(e, 'Seed failed'); } finally { setLoading(false); }
  };

  // Tasks
  const openNewTask = () => { setTaskModal({}); setTaskForm({ ...emptyTaskForm(), category: selected?.category || 'linux', difficulty: selected?.difficulty || 'Medium' }); };
  const openEditTask = (t: any) => { setTaskModal({ taskId: String(t._id) }); setTaskForm(taskToForm(t)); };
  const saveTask = async () => {
    if (!selected?._id) return;
    try {
      const payload = formToTaskPayload(taskForm);
      if (taskModal?.taskId) await devopsAdminApi.updateTask(taskModal.taskId, payload);
      else await devopsAdminApi.createTask(String(selected._id), payload);
      notify(taskModal?.taskId ? 'Task updated' : 'Task created');
      await refreshSelected(); await loadAssessments();
    } catch (e) { fail(e, 'Could not save task'); }
  };
  const deleteTask = async (taskId: string) => {
    if (!window.confirm('Delete this task and its tests?')) return;
    try { await devopsAdminApi.deleteTask(taskId); notify('Task deleted'); await refreshSelected(); await loadAssessments(); } catch (e) { fail(e, 'Could not delete task'); }
  };
  const duplicateTask = async (taskId: string) => {
    try { await devopsAdminApi.duplicateTask(taskId); notify('Task duplicated'); await refreshSelected(); } catch (e) { fail(e, 'Could not duplicate task'); }
  };

  // Tests
  const openNewTest = (taskId: string) => { setTestModal({}); setTestForm({ ...emptyTestForm(), _taskId: taskId } as any); };
  const openEditTest = (t: any) => { setTestModal({ testId: String(t._id) }); setTestForm({ ...testToForm(t), _taskId: String(t.taskId) } as any); };
  const saveTest = async () => {
    const taskId = (testForm as any)._taskId;
    try {
      const payload = formToTestPayload(testForm);
      if (testModal?.testId) await devopsAdminApi.updateTest(testModal.testId, payload);
      else await devopsAdminApi.createTest({ ...payload, taskId });
      notify(testModal?.testId ? 'Test updated' : 'Test created');
      setTestModal(null);
      await refreshSelected(); await loadAssessments();
    } catch (e) { fail(e, 'Could not save test'); }
  };
  const deleteTest = async (testId: string) => {
    if (!window.confirm('Delete this test case?')) return;
    try { await devopsAdminApi.deleteTest(testId); notify('Test deleted'); await refreshSelected(); await loadAssessments(); } catch (e) { fail(e, 'Could not delete test'); }
  };

  // Environments
  const newEnv = () => { setEnvEditingId(''); setEnvForm(emptyEnvForm()); setShowEnvForm(true); };
  const editEnv = (e: any) => { setEnvEditingId(String(e._id)); setEnvForm(envToForm(e)); setShowEnvForm(true); };
  const saveEnv = async () => {
    try {
      const payload = formToEnvPayload(envForm);
      if (envEditingId) await devopsAdminApi.updateEnvironment(envEditingId, payload);
      else await devopsAdminApi.createEnvironment(payload);
      setShowEnvForm(false);
      notify(envEditingId ? 'Environment template updated' : 'Environment template created');
      await loadEnvs();
    } catch (e) { fail(e, 'Could not save environment template'); }
  };
  const deleteEnv = async (id: string) => {
    if (!window.confirm('Delete this environment template?')) return;
    try { await devopsAdminApi.deleteEnvironment(id); notify('Environment template deleted'); await loadEnvs(); } catch (e) { fail(e, 'Could not delete environment template'); }
  };

  const openAttemptDetail = async (id: string) => {
    try { setAttemptDetail(await devopsAdminApi.getAttempt(id)); } catch (e) { fail(e, 'Could not load attempt'); }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><Server className="h-6 w-6" /> DevOps Round Admin</h1>
          <p className="mt-1 text-sm text-muted-foreground">Manage assessments, environment templates, tasks, visible/hidden tests, analytics and attempts.</p>
        </div>
        <button onClick={seedSamples} disabled={loading} className="flex items-center gap-1 rounded-md border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50"><Database className="h-4 w-4" /> Seed sample assessments</button>
      </div>

      <div className="flex flex-wrap gap-1 rounded-lg border bg-card p-1">
        {TABS.map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} className={`rounded-md px-3 py-1.5 text-sm ${tab === id ? 'bg-secondary font-medium' : 'hover:bg-muted'}`}>{label}</button>
        ))}
      </div>

      {message && <div className="rounded-md border border-emerald-300 bg-emerald-50 p-2 text-sm text-emerald-800">{message}</div>}
      {error && <div className="rounded-md border border-red-300 bg-red-50 p-2 text-sm text-red-700">{error}</div>}

      {/* ------------------------------ ASSESSMENTS ------------------------------ */}
      {tab === 'assessments' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Assessments ({assessments.length})</h2>
            <button onClick={newAssessment} className="flex items-center gap-1 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground"><Plus className="h-4 w-4" /> New assessment</button>
          </div>
          {loading && assessments.length === 0 && <div className="text-sm text-muted-foreground">Loading...</div>}
          {!loading && assessments.length === 0 && <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No assessments yet. Create one or seed the sample assessments.</div>}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {assessments.map((a) => (
              <div key={a._id} className="rounded-xl border bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold leading-tight">{a.title}</h3>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${a.status === 'PUBLISHED' ? 'bg-emerald-100 text-emerald-800' : a.status === 'ARCHIVED' ? 'bg-muted' : 'bg-amber-100 text-amber-800'}`}>{a.status}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{a.description}</p>
                <div className="mt-2 flex flex-wrap gap-1 text-xs">
                  <span className="rounded bg-muted px-2 py-0.5">{a.categoryLabel}</span>
                  <span className="rounded bg-muted px-2 py-0.5">{a.difficulty}</span>
                  <span className="rounded bg-muted px-2 py-0.5">{a.taskCount} task(s)</span>
                  <span className="rounded bg-muted px-2 py-0.5">{a.testCount} test(s)</span>
                  <span className="rounded bg-muted px-2 py-0.5">{a.configuredMarks}/{a.totalMarks} marks</span>
                  <span className="rounded bg-muted px-2 py-0.5">v{a.version}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  <button onClick={() => openAssessment(String(a._id))} className="rounded border px-2 py-1 text-xs hover:bg-muted">Open</button>
                  <button onClick={() => previewAssessment(String(a._id))} className="flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted"><Eye className="h-3 w-3" /> Preview</button>
                  <button onClick={() => editAssessment(a)} className="flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted"><Pencil className="h-3 w-3" /> Edit</button>
                  <button onClick={() => void assessmentAction('duplicate', String(a._id))} className="flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted"><Copy className="h-3 w-3" /> Duplicate</button>
                  {a.status !== 'PUBLISHED' && <button onClick={() => void assessmentAction('publish', String(a._id))} className="flex items-center gap-1 rounded border px-2 py-1 text-xs text-emerald-700 hover:bg-muted"><Send className="h-3 w-3" /> Publish</button>}
                  {a.status === 'PUBLISHED' && <button onClick={() => void assessmentAction('unpublish', String(a._id))} className="rounded border px-2 py-1 text-xs hover:bg-muted">Unpublish</button>}
                  {a.status !== 'ARCHIVED' && <button onClick={() => void assessmentAction('archive', String(a._id))} className="flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted"><Archive className="h-3 w-3" /> Archive</button>}
                  <button onClick={() => void assessmentAction('delete', String(a._id))} className="flex items-center gap-1 rounded border px-2 py-1 text-xs text-red-600 hover:bg-muted"><Trash2 className="h-3 w-3" /> Delete</button>
                </div>
              </div>
            ))}
          </div>

          {selected && (
            <div className="rounded-xl border bg-card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">Tasks for “{selected.title}”</h2>
                <div className="flex gap-2">
                  <button onClick={openNewTask} className="flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground"><Plus className="h-4 w-4" /> New task</button>
                  <button onClick={() => setSelected(null)} className="rounded-md border px-3 py-1.5 text-sm">Close</button>
                </div>
              </div>
              {(selected.tasks || []).length === 0 ? <p className="text-sm text-muted-foreground">No tasks configured yet.</p> : (
                <div className="space-y-3">
                  {selected.tasks.map((t: any) => {
                    const tests = (selected.tests || []).filter((x: any) => String(x.taskId) === String(t._id));
                    return (
                      <div key={String(t._id)} className="rounded-lg border p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-medium">{t.order}. {t.title}</div>
                            <div className="text-xs text-muted-foreground">{t.taskType} · {t.category} · {t.marks} marks · {t.durationMinutes} min · {tests.length} tests ({(tests.filter((x: any) => x.visibility === 'visible')).length} visible / {(tests.filter((x: any) => x.visibility === 'hidden')).length} hidden)</div>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            <button onClick={() => openEditTask(t)} className="rounded border px-2 py-1 text-xs hover:bg-muted">Edit</button>
                            <button onClick={() => void duplicateTask(String(t._id))} className="rounded border px-2 py-1 text-xs hover:bg-muted">Duplicate</button>
                            <button onClick={() => void deleteTask(String(t._id))} className="rounded border px-2 py-1 text-xs text-red-600 hover:bg-muted">Delete</button>
                          </div>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground line-clamp-3">{t.instructions}</p>
                        <div className="mt-2">
                          <div className="mb-1 flex items-center justify-between">
                            <span className="text-xs font-semibold text-muted-foreground">Test cases</span>
                            <button onClick={() => openNewTest(String(t._id))} className="rounded border px-2 py-0.5 text-xs hover:bg-muted">Add test</button>
                          </div>
                          {tests.length === 0 ? <p className="text-xs text-muted-foreground">No tests yet.</p> : (
                            <ul className="space-y-1">
                              {tests.map((tc: any) => (
                                <li key={String(tc._id)} className="flex flex-wrap items-center justify-between gap-2 rounded border px-2 py-1 text-xs">
                                  <span>
                                    <span className={`mr-1 rounded px-1.5 py-0.5 ${tc.visibility === 'hidden' ? 'bg-indigo-100 text-indigo-800' : 'bg-emerald-100 text-emerald-800'}`}>{tc.visibility}</span>
                                    <strong>{tc.testName}</strong> · {tc.testCategory} · {tc.marks} marks {tc.expectedResult ? `— ${tc.expectedResult}` : ''}
                                  </span>
                                  <span className="flex gap-1">
                                    <button onClick={() => openEditTest(tc)} className="rounded border px-1.5 py-0.5 hover:bg-muted">Edit</button>
                                    <button onClick={() => void deleteTest(String(tc._id))} className="rounded border px-1.5 py-0.5 text-red-600 hover:bg-muted">Delete</button>
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ------------------------------ ENVIRONMENTS ------------------------------ */}
      {tab === 'environments' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Environment templates ({envs.length})</h2>
            <button onClick={newEnv} className="flex items-center gap-1 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground"><Plus className="h-4 w-4" /> New template</button>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {envs.map((e) => (
              <div key={e._id} className="rounded-xl border bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold">{e.name}</h3>
                  <span className="rounded bg-muted px-2 py-0.5 text-xs">v{e.version}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{e.description}</p>
                <div className="mt-2 flex flex-wrap gap-1 text-xs">
                  <span className="rounded bg-muted px-2 py-0.5">{envTypeLabel(e.environmentType)}</span>
                  {(e.installedTools || []).map((tool: string) => <span key={tool} className="rounded bg-muted px-2 py-0.5">{tool}</span>)}
                </div>
                <div className="mt-2 text-xs text-muted-foreground">{e.initialFiles?.length || 0} initial files · network {(e.networkPolicy?.mode || 'local-only')}</div>
                <div className="mt-3 flex gap-1">
                  <button onClick={() => editEnv(e)} className="rounded border px-2 py-1 text-xs hover:bg-muted">Edit</button>
                  <button onClick={() => void deleteEnv(String(e._id))} className="rounded border px-2 py-1 text-xs text-red-600 hover:bg-muted">Delete</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ------------------------------ ANALYTICS ------------------------------ */}
      {tab === 'analytics' && (
        <div className="space-y-4">
          {!analytics ? <div className="text-sm text-muted-foreground">Loading analytics...</div> : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ['Total attempts', analytics.totals.totalAttempts],
                  ['Completion rate', analytics.totals.completionRate == null ? '—' : `${Math.round(analytics.totals.completionRate * 100)}%`],
                  ['Average score', analytics.totals.averageScore == null ? '—' : analytics.totals.averageScore.toFixed(2)],
                  ['Highest score', analytics.totals.highestScore ?? '—'],
                  ['Average completion time', analytics.totals.averageCompletionTimeSeconds == null ? '—' : `${Math.round(analytics.totals.averageCompletionTimeSeconds / 60)} min`],
                  ['Published assessments', `${analytics.totals.publishedAssessments}/${analytics.totals.totalAssessments}`],
                  ['Environment templates', analytics.totals.environmentTemplates],
                  ['Total tasks', analytics.totals.totalTasks],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-xl border bg-card p-4">
                    <div className="text-xs text-muted-foreground">{label}</div>
                    <div className="mt-1 text-xl font-bold">{String(value)}</div>
                  </div>
                ))}
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <section className="rounded-xl border bg-card p-4">
                  <h3 className="mb-2 font-semibold">Category-wise performance</h3>
                  {(analytics.categoryPerformance || []).length === 0 ? <p className="text-sm text-muted-foreground">No data.</p> : (
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-xs text-muted-foreground"><th>Category</th><th>Attempts</th><th>Completed</th><th>Avg %</th><th>Best %</th></tr></thead>
                      <tbody>{analytics.categoryPerformance.map((c: any) => (
                        <tr key={c.category} className="border-t"><td className="py-1">{c.category}</td><td>{c.attempts}</td><td>{c.completed}</td><td>{c.averagePercentage == null ? '—' : c.averagePercentage.toFixed(1)}</td><td>{c.bestPercentage ?? '—'}</td></tr>
                      ))}</tbody>
                    </table>
                  )}
                </section>
                <section className="rounded-xl border bg-card p-4">
                  <h3 className="mb-2 font-semibold">Most frequently failed tasks</h3>
                  {(analytics.mostFailedTasks || []).length === 0 ? <p className="text-sm text-muted-foreground">No data.</p> : (
                    <ul className="space-y-1 text-sm">{analytics.mostFailedTasks.slice(0, 10).map((t: any) => (
                      <li key={t.taskId} className="flex justify-between gap-2 border-b py-1"><span className="truncate">{t.title} ({t.category})</span><span className="shrink-0 text-xs text-muted-foreground">{Math.round((t.successRate || 0) * 100)}% pass · {t.attempts} attempts</span></li>
                    ))}</ul>
                  )}
                </section>
                <section className="rounded-xl border bg-card p-4">
                  <h3 className="mb-2 font-semibold">Common failures / configuration mistakes</h3>
                  {(analytics.mostFailedChecks || []).length === 0 ? <p className="text-sm text-muted-foreground">No data.</p> : (
                    <ul className="space-y-1 text-sm">{analytics.mostFailedChecks.slice(0, 12).map((c: any, i: number) => (
                      <li key={i} className="flex justify-between gap-2 border-b py-1"><span className="truncate">{c.taskTitle} → {c.check} ({c.category})</span><span className="shrink-0 text-xs text-muted-foreground">{c.failed} failures</span></li>
                    ))}</ul>
                  )}
                </section>
                <section className="rounded-xl border bg-card p-4">
                  <h3 className="mb-2 font-semibold">Candidate performance</h3>
                  {(analytics.candidates || []).length === 0 ? <p className="text-sm text-muted-foreground">No candidates yet.</p> : (
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-xs text-muted-foreground"><th>User</th><th>Attempts</th><th>Completed</th><th>Best</th><th>Avg %</th></tr></thead>
                      <tbody>{analytics.candidates.map((c: any) => (
                        <tr key={c.userId} className="border-t"><td className="py-1 font-mono text-xs">{c.userId}</td><td>{c.attempts}</td><td>{c.completed}</td><td>{c.bestScore ?? '—'}</td><td>{c.averagePercentage == null ? '—' : c.averagePercentage.toFixed(1)}</td></tr>
                      ))}</tbody>
                    </table>
                  )}
                </section>
              </div>
              <section className="rounded-xl border bg-card p-4">
                <h3 className="mb-2 font-semibold">Recent submissions</h3>
                {(analytics.recentSubmissions || []).length === 0 ? <p className="text-sm text-muted-foreground">No submissions yet.</p> : (
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs text-muted-foreground"><th>Submitted</th><th>User</th><th>Assessment</th><th>Score</th><th>Percent</th></tr></thead>
                    <tbody>{analytics.recentSubmissions.map((s: any) => (
                      <tr key={s.attemptId} className="border-t"><td className="py-1">{s.submittedAt ? new Date(s.submittedAt).toLocaleString() : '—'}</td><td className="font-mono text-xs">{s.userId}</td><td>{s.assessmentTitle}</td><td>{s.score}</td><td>{s.percentage}%</td></tr>
                    ))}</tbody>
                  </table>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* ------------------------------ ATTEMPTS ------------------------------ */}
      {tab === 'attempts' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Attempts</h2>
            <button onClick={() => void loadAttempts(attemptPage)} className="flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted"><RefreshCw className="h-3 w-3" /> Refresh</button>
          </div>
          <div className="overflow-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted-foreground"><th className="p-2">Attempt</th><th className="p-2">User</th><th className="p-2">Assessment</th><th className="p-2">Status</th><th className="p-2">Score</th><th className="p-2">Started</th><th className="p-2"></th></tr></thead>
              <tbody>
                {attempts.map((a) => (
                  <tr key={String(a._id)} className="border-t">
                    <td className="p-2 font-mono text-xs">{String(a._id).slice(-8)}</td>
                    <td className="p-2 font-mono text-xs">{a.userId}</td>
                    <td className="p-2">{a.assessmentTitle}</td>
                    <td className="p-2 text-xs">{a.status}</td>
                    <td className="p-2">{a.score == null ? '—' : `${a.score}${a.percentage != null ? ` (${a.percentage}%)` : ''}`}</td>
                    <td className="p-2 text-xs">{a.startedAt ? new Date(a.startedAt).toLocaleString() : '—'}</td>
                    <td className="p-2"><button onClick={() => void openAttemptDetail(String(a._id))} className="rounded border px-2 py-0.5 text-xs hover:bg-muted">Inspect</button></td>
                  </tr>
                ))}
                {attempts.length === 0 && <tr><td colSpan={7} className="p-4 text-center text-sm text-muted-foreground">No attempts yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <button disabled={attemptPage <= 1} onClick={() => void loadAttempts(attemptPage - 1)} className="rounded border px-2 py-1 disabled:opacity-40">Previous</button>
            <span>Page {attemptPage} of {attemptPages}</span>
            <button disabled={attemptPage >= attemptPages} onClick={() => void loadAttempts(attemptPage + 1)} className="rounded border px-2 py-1 disabled:opacity-40">Next</button>
          </div>
        </div>
      )}

      {/* ------------------------------ AUDIT ------------------------------ */}
      {tab === 'audit' && (
        <div className="rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground"><th className="p-2">Time</th><th className="p-2">Action</th><th className="p-2">Actor</th><th className="p-2">Entity</th><th className="p-2">Metadata</th></tr></thead>
            <tbody>
              {auditLogs.map((l, i) => (
                <tr key={i} className="border-t"><td className="p-2 text-xs">{new Date(l.createdAt).toLocaleString()}</td><td className="p-2 text-xs">{l.action}</td><td className="p-2 font-mono text-xs">{l.actorId}</td><td className="p-2 text-xs">{l.entityType} {String(l.entityId).slice(-8)}</td><td className="p-2 font-mono text-[11px]">{JSON.stringify(l.metadata)}</td></tr>
              ))}
              {auditLogs.length === 0 && <tr><td colSpan={5} className="p-4 text-center text-sm text-muted-foreground">No audit logs.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {/* ------------------------------ ASSESSMENT FORM MODAL ------------------------------ */}
      {showAssessmentForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-auto rounded-xl bg-background p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">{editingAssessmentId ? 'Edit assessment' : 'New assessment'}</h2>
              <button onClick={() => setShowAssessmentForm(false)}><X className="h-4 w-4" /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><label className={labelCls}>Title</label><input className={inputCls} value={assessmentForm.title} onChange={(e) => setAssessmentForm({ ...assessmentForm, title: e.target.value })} /></div>
              <div className="sm:col-span-2"><label className={labelCls}>Description</label><textarea className={inputCls} rows={2} value={assessmentForm.description} onChange={(e) => setAssessmentForm({ ...assessmentForm, description: e.target.value })} /></div>
              <div className="sm:col-span-2"><label className={labelCls}>Scenario</label><textarea className={inputCls} rows={2} value={assessmentForm.scenario} onChange={(e) => setAssessmentForm({ ...assessmentForm, scenario: e.target.value })} /></div>
              <div><label className={labelCls}>Category</label><select className={inputCls} value={assessmentForm.category} onChange={(e) => setAssessmentForm({ ...assessmentForm, category: e.target.value })}>{DO_CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
              <div><label className={labelCls}>Difficulty</label><select className={inputCls} value={assessmentForm.difficulty} onChange={(e) => setAssessmentForm({ ...assessmentForm, difficulty: e.target.value })}>{DO_DIFFICULTIES.map((d) => <option key={d}>{d}</option>)}</select></div>
              <div><label className={labelCls}>Environment template</label><select className={inputCls} value={assessmentForm.environmentTemplateId} onChange={(e) => setAssessmentForm({ ...assessmentForm, environmentTemplateId: e.target.value })}><option value="">Select template</option>{envs.map((e) => <option key={e._id} value={e._id}>{e.name}</option>)}</select></div>
              <div><label className={labelCls}>Technologies (comma separated)</label><input className={inputCls} value={assessmentForm.technologies} onChange={(e) => setAssessmentForm({ ...assessmentForm, technologies: e.target.value })} placeholder="Linux, Docker" /></div>
              <div><label className={labelCls}>Required skills (comma separated)</label><input className={inputCls} value={assessmentForm.requiredSkills} onChange={(e) => setAssessmentForm({ ...assessmentForm, requiredSkills: e.target.value })} /></div>
              <div><label className={labelCls}>Duration (minutes)</label><input type="number" className={inputCls} value={assessmentForm.durationMinutes} onChange={(e) => setAssessmentForm({ ...assessmentForm, durationMinutes: e.target.value })} /></div>
              <div><label className={labelCls}>Total marks</label><input type="number" className={inputCls} value={assessmentForm.totalMarks} onChange={(e) => setAssessmentForm({ ...assessmentForm, totalMarks: e.target.value })} /></div>
              <div><label className={labelCls}>Attempt limit</label><input type="number" className={inputCls} value={assessmentForm.attemptLimit} onChange={(e) => setAssessmentForm({ ...assessmentForm, attemptLimit: e.target.value })} /></div>
              <div><label className={labelCls}>AI assistance policy</label><select className={inputCls} value={assessmentForm.aiMode} onChange={(e) => setAssessmentForm({ ...assessmentForm, aiMode: e.target.value })}>{DO_AI_POLICIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
              <div><label className={labelCls}>AI max requests</label><input type="number" className={inputCls} value={assessmentForm.aiMaxRequests} onChange={(e) => setAssessmentForm({ ...assessmentForm, aiMaxRequests: e.target.value })} /></div>
              <div><label className={labelCls}>Passing percentage</label><input type="number" className={inputCls} value={assessmentForm.passingPercentage} onChange={(e) => setAssessmentForm({ ...assessmentForm, passingPercentage: e.target.value })} /></div>
              <div><label className={labelCls}>Available from</label><input type="datetime-local" className={inputCls} value={assessmentForm.availableFrom} onChange={(e) => setAssessmentForm({ ...assessmentForm, availableFrom: e.target.value })} /></div>
              <div><label className={labelCls}>Available until</label><input type="datetime-local" className={inputCls} value={assessmentForm.availableUntil} onChange={(e) => setAssessmentForm({ ...assessmentForm, availableUntil: e.target.value })} /></div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={assessmentForm.allowReset} onChange={(e) => setAssessmentForm({ ...assessmentForm, allowReset: e.target.checked })} /> Allow environment reset</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={assessmentForm.aiRecordUsage} onChange={(e) => setAssessmentForm({ ...assessmentForm, aiRecordUsage: e.target.checked })} /> Record AI usage</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={assessmentForm.aiFeedbackEnabled} onChange={(e) => setAssessmentForm({ ...assessmentForm, aiFeedbackEnabled: e.target.checked })} /> AI post-assessment feedback</label>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setShowAssessmentForm(false)} className="rounded-md border px-4 py-2 text-sm">Cancel</button>
              <button onClick={() => void saveAssessment()} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Save assessment</button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------ TASK FORM MODAL ------------------------------ */}
      {taskModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-auto rounded-xl bg-background p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">{taskModal.taskId ? 'Edit task' : 'New task'}</h2>
              <button onClick={() => setTaskModal(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><label className={labelCls}>Title</label><input className={inputCls} value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} /></div>
              <div><label className={labelCls}>Order</label><input type="number" className={inputCls} value={taskForm.order} onChange={(e) => setTaskForm({ ...taskForm, order: e.target.value })} /></div>
              <div><label className={labelCls}>Task type</label><select className={inputCls} value={taskForm.taskType} onChange={(e) => setTaskForm({ ...taskForm, taskType: e.target.value })}>{DO_TASK_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
              <div><label className={labelCls}>Category</label><select className={inputCls} value={taskForm.category} onChange={(e) => setTaskForm({ ...taskForm, category: e.target.value })}>{DO_CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
              <div><label className={labelCls}>Difficulty</label><select className={inputCls} value={taskForm.difficulty} onChange={(e) => setTaskForm({ ...taskForm, difficulty: e.target.value })}>{DO_DIFFICULTIES.map((d) => <option key={d}>{d}</option>)}</select></div>
              <div><label className={labelCls}>Marks</label><input type="number" className={inputCls} value={taskForm.marks} onChange={(e) => setTaskForm({ ...taskForm, marks: e.target.value })} /></div>
              <div><label className={labelCls}>Duration (minutes)</label><input type="number" className={inputCls} value={taskForm.durationMinutes} onChange={(e) => setTaskForm({ ...taskForm, durationMinutes: e.target.value })} /></div>
              <div className="sm:col-span-2"><label className={labelCls}>Scenario</label><textarea className={inputCls} rows={2} value={taskForm.scenario} onChange={(e) => setTaskForm({ ...taskForm, scenario: e.target.value })} /></div>
              <div className="sm:col-span-2"><label className={labelCls}>Instructions (problem statement)</label><textarea className={inputCls} rows={4} value={taskForm.instructions} onChange={(e) => setTaskForm({ ...taskForm, instructions: e.target.value })} /></div>
              <div><label className={labelCls}>Objectives (one per line)</label><textarea className={inputCls} rows={3} value={taskForm.objectives} onChange={(e) => setTaskForm({ ...taskForm, objectives: e.target.value })} /></div>
              <div><label className={labelCls}>Required tools / commands (comma separated)</label><input className={inputCls} value={taskForm.requiredTools} onChange={(e) => setTaskForm({ ...taskForm, requiredTools: e.target.value })} /></div>
              <div className="sm:col-span-2"><label className={labelCls}>Expected final state (candidate-visible)</label><textarea className={inputCls} rows={2} value={taskForm.expectedFinalState} onChange={(e) => setTaskForm({ ...taskForm, expectedFinalState: e.target.value })} /></div>
              <div><label className={labelCls}>Hints (one per line)</label><textarea className={inputCls} rows={3} value={taskForm.hints} onChange={(e) => setTaskForm({ ...taskForm, hints: e.target.value })} /></div>
              <div><label className={labelCls}>Dependencies (comma separated task ids)</label><input className={inputCls} value={taskForm.dependencies} onChange={(e) => setTaskForm({ ...taskForm, dependencies: e.target.value })} /></div>
              <div className="sm:col-span-2"><label className={labelCls}>Initial files (JSON array of {"{path, content}"})</label><textarea className={`${inputCls} font-mono text-xs`} rows={4} value={taskForm.initialFiles} onChange={(e) => setTaskForm({ ...taskForm, initialFiles: e.target.value })} /></div>
              <div><label className={labelCls}>Expected state configuration (JSON)</label><textarea className={`${inputCls} font-mono text-xs`} rows={3} value={taskForm.expectedStateConfiguration} onChange={(e) => setTaskForm({ ...taskForm, expectedStateConfiguration: e.target.value })} /></div>
              <div><label className={labelCls}>Evaluation configuration (JSON)</label><textarea className={`${inputCls} font-mono text-xs`} rows={3} value={taskForm.evaluationConfiguration} onChange={(e) => setTaskForm({ ...taskForm, evaluationConfiguration: e.target.value })} /></div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setTaskModal(null)} className="rounded-md border px-4 py-2 text-sm">Cancel</button>
              <button onClick={() => void saveTask()} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Save task</button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------ TEST FORM MODAL ------------------------------ */}
      {testModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-auto rounded-xl bg-background p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold"><FileCode2 className="h-4 w-4" /> {testModal.testId ? 'Edit test case' : 'New test case'}</h2>
              <button onClick={() => setTestModal(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className={labelCls}>Test name (letters, numbers, - or _)</label><input className={inputCls} value={testForm.testName} onChange={(e) => setTestForm({ ...testForm, testName: e.target.value })} /></div>
              <div><label className={labelCls}>Category</label><select className={inputCls} value={testForm.testCategory} onChange={(e) => setTestForm({ ...testForm, testCategory: e.target.value })}>{DO_TEST_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
              <div><label className={labelCls}>Visibility</label><select className={inputCls} value={testForm.visibility} onChange={(e) => setTestForm({ ...testForm, visibility: e.target.value })}>{DO_TEST_VISIBILITIES.map((v) => <option key={v}>{v}</option>)}</select></div>
              <div><label className={labelCls}>Marks</label><input type="number" className={inputCls} value={testForm.marks} onChange={(e) => setTestForm({ ...testForm, marks: e.target.value })} /></div>
              <div><label className={labelCls}>Order</label><input type="number" className={inputCls} value={testForm.order} onChange={(e) => setTestForm({ ...testForm, order: e.target.value })} /></div>
              <div><label className={labelCls}>Expected result (candidate-visible title)</label><input className={inputCls} value={testForm.expectedResult} onChange={(e) => setTestForm({ ...testForm, expectedResult: e.target.value })} /></div>
              <div className="sm:col-span-2">
                <label className={labelCls}>Evaluator configuration (JSON) — checks array, optional hidden command/script</label>
                <div className="mb-1 flex items-center gap-2">
                  <select className="rounded-md border bg-background px-2 py-1 text-xs" defaultValue="" onChange={(e) => {
                    const tpl = SAMPLE_CHECK_TEMPLATES.find((x) => x.label === e.target.value);
                    if (!tpl) return;
                    try {
                      const current = parseJsonField(testForm.evaluatorConfiguration, 'Evaluator configuration', {} as any);
                      const parsed = JSON.parse(tpl.value);
                      // merge new checks into existing config
                      const existing = Array.isArray(current.checks) ? current.checks : [];
                      setTestForm({ ...testForm, evaluatorConfiguration: JSON.stringify({ ...current, checks: [...existing, ...parsed] }, null, 2) });
                    } catch { /* ignore */ }
                    e.target.value = '';
                  }}>
                    <option value="">Insert check template...</option>
                    {SAMPLE_CHECK_TEMPLATES.map((t) => <option key={t.label} value={t.label}>{t.label}</option>)}
                  </select>
                  <span className="text-[11px] text-muted-foreground">Hidden scripts/checks never appear in the candidate workspace.</span>
                </div>
                <textarea className={`${inputCls} font-mono text-xs`} rows={12} value={testForm.evaluatorConfiguration} onChange={(e) => setTestForm({ ...testForm, evaluatorConfiguration: e.target.value })} />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setTestModal(null)} className="rounded-md border px-4 py-2 text-sm">Cancel</button>
              <button onClick={() => void saveTest()} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Save test</button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------ ENVIRONMENT FORM MODAL ------------------------------ */}
      {showEnvForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-auto rounded-xl bg-background p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">{envEditingId ? 'Edit environment template' : 'New environment template'}</h2>
              <button onClick={() => setShowEnvForm(false)}><X className="h-4 w-4" /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className={labelCls}>Name</label><input className={inputCls} value={envForm.name} onChange={(e) => setEnvForm({ ...envForm, name: e.target.value })} /></div>
              <div><label className={labelCls}>Environment type</label><select className={inputCls} value={envForm.environmentType} onChange={(e) => setEnvForm({ ...envForm, environmentType: e.target.value })}>{DO_ENVIRONMENT_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
              <div className="sm:col-span-2"><label className={labelCls}>Description</label><textarea className={inputCls} rows={2} value={envForm.description} onChange={(e) => setEnvForm({ ...envForm, description: e.target.value })} /></div>
              <div><label className={labelCls}>Runtime image or simulator</label><input className={inputCls} value={envForm.runtimeImageOrSimulator} onChange={(e) => setEnvForm({ ...envForm, runtimeImageOrSimulator: e.target.value })} /></div>
              <div><label className={labelCls}>Operating system</label><input className={inputCls} value={envForm.operatingSystem} onChange={(e) => setEnvForm({ ...envForm, operatingSystem: e.target.value })} /></div>
              <div className="sm:col-span-2"><label className={labelCls}>Installed tools (comma separated; e.g. git, node, npm, bash, sh, kubectl, docker)</label><input className={inputCls} value={envForm.installedTools} onChange={(e) => setEnvForm({ ...envForm, installedTools: e.target.value })} /></div>
              <div><label className={labelCls}>Environment variables (JSON)</label><textarea className={`${inputCls} font-mono text-xs`} rows={3} value={envForm.environmentVariables} onChange={(e) => setEnvForm({ ...envForm, environmentVariables: e.target.value })} /></div>
              <div><label className={labelCls}>Startup configuration (JSON)</label><textarea className={`${inputCls} font-mono text-xs`} rows={3} value={envForm.startupConfiguration} onChange={(e) => setEnvForm({ ...envForm, startupConfiguration: e.target.value })} /></div>
              <div><label className={labelCls}>Resource limits (JSON)</label><textarea className={`${inputCls} font-mono text-xs`} rows={3} value={envForm.resourceLimits} onChange={(e) => setEnvForm({ ...envForm, resourceLimits: e.target.value })} /></div>
              <div><label className={labelCls}>Network policy (JSON)</label><textarea className={`${inputCls} font-mono text-xs`} rows={3} value={envForm.networkPolicy} onChange={(e) => setEnvForm({ ...envForm, networkPolicy: e.target.value })} /></div>
              <div className="sm:col-span-2"><label className={labelCls}>Initial files (JSON array of {`{path, content}`})</label><textarea className={`${inputCls} font-mono text-xs`} rows={5} value={envForm.initialFiles} onChange={(e) => setEnvForm({ ...envForm, initialFiles: e.target.value })} /></div>
              <div><label className={labelCls}>Cleanup policy (JSON)</label><textarea className={`${inputCls} font-mono text-xs`} rows={2} value={envForm.cleanupPolicy} onChange={(e) => setEnvForm({ ...envForm, cleanupPolicy: e.target.value })} /></div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setShowEnvForm(false)} className="rounded-md border px-4 py-2 text-sm">Cancel</button>
              <button onClick={() => void saveEnv()} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Save template</button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------ PREVIEW MODAL ------------------------------ */}
      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-auto rounded-xl bg-background p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold"><Play className="h-4 w-4" /> Candidate preview: {preview.assessment?.title}</h2>
              <button onClick={() => setPreview(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-3 text-sm">
              {(preview.tasks || []).map((t: any) => (
                <div key={String(t._id)} className="rounded-md border p-3">
                  <div className="font-medium">{t.order}. {t.title} <span className="text-xs text-muted-foreground">({t.marks} marks)</span></div>
                  <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{t.instructions}</p>
                  <div className="mt-1 flex flex-wrap gap-1 text-xs">{(t.objectives || []).map((o: string, i: number) => <span key={i} className="rounded bg-muted px-2 py-0.5">{o}</span>)}</div>
                  <div className="mt-2 text-xs font-semibold text-muted-foreground">Visible tests (candidate view)</div>
                  <ul className="mt-1 space-y-0.5 text-xs">
                    {(preview.tests || []).filter((x: any) => String(x.taskId) === String(t._id) && x.visibility === 'visible').map((x: any) => (
                      <li key={String(x._id)}>• {x.testName} ({x.testCategory}, {x.marks} marks) — {x.expectedResult}</li>
                    ))}
                    {(preview.tests || []).filter((x: any) => String(x.taskId) === String(t._id) && x.visibility === 'visible').length === 0 && <li className="text-muted-foreground">None.</li>}
                  </ul>
                  <div className="mt-2 text-xs text-muted-foreground">Hidden tests: {(preview.tests || []).filter((x: any) => String(x.taskId) === String(t._id) && x.visibility === 'hidden').length} (not shown to candidates)</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------ ATTEMPT DETAIL MODAL ------------------------------ */}
      {attemptDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[92vh] w-full max-w-4xl overflow-auto rounded-xl bg-background p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Attempt inspection</h2>
              <button onClick={() => setAttemptDetail(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-3 text-sm">
              <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
                <div><strong>Attempt:</strong> <span className="font-mono text-xs">{String(attemptDetail.attempt?._id)}</span></div>
                <div><strong>User:</strong> <span className="font-mono text-xs">{attemptDetail.attempt?.userId}</span></div>
                <div><strong>Status:</strong> {attemptDetail.attempt?.status}</div>
                <div><strong>Score:</strong> {attemptDetail.attempt?.score ?? '—'} / {attemptDetail.attempt?.maxMarks ?? '—'} ({attemptDetail.attempt?.percentage ?? '—'}%)</div>
                <div><strong>Commands:</strong> {attemptDetail.attempt?.commandCount ?? 0}</div>
                <div><strong>Time spent:</strong> {attemptDetail.attempt?.timeSpentSeconds ?? 0}s</div>
              </div>
              <section>
                <h3 className="mb-1 font-semibold">Hidden configuration summary</h3>
                <div className="space-y-2">
                  {(attemptDetail.hiddenConfigurationSummary || []).map((t: any) => (
                    <div key={t.taskId} className="rounded border p-2 text-xs">
                      <div className="font-medium">Task {t.order} ({t.category})</div>
                      {(t.hiddenTests || []).length === 0 ? <div className="text-muted-foreground">No hidden tests.</div> : (
                        <ul className="mt-1 list-disc pl-4">{t.hiddenTests.map((h: any, i: number) => <li key={i}>{h.testName} ({h.testCategory}, {h.marks} marks) — {h.expectedResult}</li>)}</ul>
                      )}
                    </div>
                  ))}
                </div>
              </section>
              <section>
                <h3 className="mb-1 font-semibold">Evaluations</h3>
                {(attemptDetail.evaluations || []).map((ev: any) => (
                  <div key={String(ev._id)} className="mb-2 rounded border p-2 text-xs">
                    <div className="font-medium">Task {ev.taskOrder}: {ev.taskTitle} — {ev.totalScore}/{ev.maxMarks} ({ev.percentage}%)</div>
                    <ul className="mt-1 space-y-0.5">
                      {(ev.checkResults || []).map((c: any, i: number) => <li key={i} className={c.passed ? 'text-emerald-700' : 'text-red-700'}>{c.passed ? 'PASS' : 'FAIL'} · {c.id} ({c.visibility}, {c.testCategory}) — {c.detail}</li>)}
                    </ul>
                  </div>
                ))}
                {(attemptDetail.evaluations || []).length === 0 && <p className="text-muted-foreground">No evaluations yet.</p>}
              </section>
              <section>
                <h3 className="mb-1 font-semibold">Recent command executions</h3>
                <ul className="space-y-0.5 font-mono text-[11px]">
                  {(attemptDetail.executions || []).slice(0, 30).map((x: any, i: number) => (
                    <li key={i}>{new Date(x.timestamp).toLocaleTimeString()} · {x.workingDirectory} · exit {x.exitCode} · {x.commandMetadata?.command}</li>
                  ))}
                </ul>
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminDevOpsPage;
