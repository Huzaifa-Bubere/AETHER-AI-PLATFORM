import { useEffect, useMemo, useState } from 'react';
import { aiCodingAdminApi } from '../services/aiCoding';
import { parseJsonField, parseLines } from '../utils';

const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];
const CATEGORIES = ['Web Development', 'Full-stack', 'Backend', 'Frontend', 'Python', 'Java', 'Data Processing', 'Authentication', 'API Development'];
const AI_POLICIES: Array<[string, string]> = [
  ['none', 'No AI assistance'],
  ['concepts', 'Conceptual hints only'],
  ['error_explanation', 'Error explanation only'],
  ['code_review', 'Code review and suggestions'],
  ['full', 'Full AI coding assistance'],
];
const TRANSITIONS: Array<[string, string]> = [
  ['after_evaluation', 'Unlock Stage 2 after Stage 1 evaluation'],
  ['auto_after_submit', 'Unlock Stage 2 automatically after Stage 1 submission'],
  ['manual_approval', 'Require administrator approval after Stage 1'],
];

const EMPTY_STAGE1_DEFECTS = JSON.stringify([
  {
    defectId: 'defect-1',
    title: 'Describe the defect internally',
    description: 'What is broken in the starter project.',
    category: 'logic',
    difficulty: 'Medium',
    affectedFiles: ['src/app.js'],
    expectedBehavior: 'What correct behaviour looks like.',
    hiddenTestIds: ['defect-1'],
    marks: 25,
    hints: ['Optional admin hint'],
    timeAllocationMinutes: 20,
    requiredRegressionChecks: [],
    hiddenTests: [],
  },
], null, 2);

const EMPTY_STAGE2_REQUIREMENTS = JSON.stringify([
  {
    requirementId: 'req-1',
    title: 'Feature requirement',
    description: 'Describe the required behaviour.',
    category: 'functional',
    mandatory: true,
    weight: 1,
    validationCriteria: 'How the hidden check validates it.',
    testIds: ['req-1'],
  },
], null, 2);

const EMPTY_TESTS = JSON.stringify([{ path: 'tests/hidden.test.js', content: "// hidden test content - never shown to candidates" }], null, 2);

const EMPTY_FORM: any = {
  title: '',
  description: '',
  problemDescription: '',
  existingFunctionality: '',
  category: CATEGORIES[0],
  difficulty: 'Medium',
  technologyStack: 'Node.js, JavaScript',
  projectTemplateId: '',
  totalMarks: 100,
  stage1Marks: 50,
  stage2Marks: 50,
  stage2Enabled: true,
  attemptLimit: 5,
  allowReset: false,
  aiMode: 'concepts',
  aiMaxRequests: 20,
  aiRecordUsage: true,
  transitionMode: 'after_evaluation',
  availableFrom: '',
  availableUntil: '',
  stage1Title: 'Stage 1: Project Repair and Debugging',
  stage1Instructions: 'The project contains intentional defects. Repair them without breaking existing functionality.',
  stage1Duration: 45,
  stage1Objectives: 'Run the visible tests\nRepair the broken behaviour\nKeep existing functionality working',
  stage1Clues: '',
  stage1DefectsJson: EMPTY_STAGE1_DEFECTS,
  stage1HiddenTestsJson: EMPTY_TESTS,
  stage1RegressionTestsJson: '[]',
  stage1CriteriaJson: '',
  stage2Title: 'Stage 2: New Feature Implementation',
  stage2Instructions: 'Implement the new feature in the repaired project. Keep Stage 1 repairs intact.',
  stage2Duration: 45,
  stage2Objectives: '',
  stage2Acceptance: '',
  stage2RequirementsJson: EMPTY_STAGE2_REQUIREMENTS,
  stage2HiddenTestsJson: EMPTY_TESTS,
  stage2RegressionTestsJson: '[]',
  stage2CriteriaJson: '',
  testConfigJson: JSON.stringify({
    buildCommand: 'npm run build',
    testCommand: 'npm test',
    stage1: { hiddenTestCommand: 'node tests/repair.hidden.test.js', regressionTestCommand: 'node tests/regression.test.js' },
    stage2: { hiddenTestCommand: 'node tests/feature.hidden.test.js', regressionTestCommand: 'node tests/regression.test.js' },
  }, null, 2),
};

export function AdminAiCodingPage() {
  const [tab, setTab] = useState<'assessments' | 'templates' | 'attempts' | 'analytics'>('assessments');
  const [assessments, setAssessments] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [attemptsData, setAttemptsData] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState<any>(EMPTY_FORM);
  const [editingId, setEditingId] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [preview, setPreview] = useState<any>(null);
  const [attemptDetail, setAttemptDetail] = useState<any>(null);

  const [uploadName, setUploadName] = useState('');
  const [uploadDesc, setUploadDesc] = useState('');
  const [uploadStack, setUploadStack] = useState('Node.js, JavaScript');
  const [archiveFile, setArchiveFile] = useState<File | null>(null);
  const [gitUrl, setGitUrl] = useState('');
  const [gitRef, setGitRef] = useState('');
  const [gitName, setGitName] = useState('');
  const [templateBrowser, setTemplateBrowser] = useState<any>(null);
  const [selectedTemplateFile, setSelectedTemplateFile] = useState('');

  const flash = (text: string) => { setMessage(text); setError(''); setTimeout(() => setMessage(''), 6000); };
  const fail = (e: any) => { setError(e?.message || 'Request failed'); setMessage(''); };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [a, t] = await Promise.all([aiCodingAdminApi.listAssessments(), aiCodingAdminApi.listTemplates()]);
      setAssessments(Array.isArray(a) ? a : []);
      setTemplates(Array.isArray(t) ? t : []);
    } catch (e) { fail(e); } finally { setLoading(false); }
  };

  useEffect(() => { void loadAll(); }, []);

  const loadAnalytics = async () => { try { setAnalytics(await aiCodingAdminApi.analytics()); } catch (e) { fail(e); } };
  const loadAttempts = async () => { try { setAttemptsData(await aiCodingAdminApi.listAttempts({ limit: 50 })); } catch (e) { fail(e); } };

  const selectTab = (next: typeof tab) => {
    setTab(next);
    if (next === 'analytics') void loadAnalytics();
    if (next === 'attempts') void loadAttempts();
  };

  const updateField = (key: string, value: any) => setForm((prev: any) => ({ ...prev, [key]: value }));

  const assessmentPayload = () => {
    const defects = parseJsonField<any[]>(form.stage1DefectsJson, 'Stage 1 defects', []);
    const requirements = parseJsonField<any[]>(form.stage2RequirementsJson, 'Stage 2 requirements', []);
    if (!Array.isArray(defects) || defects.length === 0) throw new Error('Stage 1 needs at least one defect (JSON array)');
    if (Array.isArray(requirements) && form.stage2Enabled === false) { /* allowed */ }
    const stage1Criteria = parseJsonField<any[] | null>(form.stage1CriteriaJson, 'Stage 1 criteria', null);
    const stage2Criteria = parseJsonField<any[] | null>(form.stage2CriteriaJson, 'Stage 2 criteria', null);
    const stage1: any = {
      enabled: true,
      title: form.stage1Title,
      instructions: form.stage1Instructions,
      durationMinutes: Number(form.stage1Duration) || 45,
      objectives: parseLines(form.stage1Objectives),
      visibleClues: parseLines(form.stage1Clues),
      defects,
      hiddenTests: parseJsonField(form.stage1HiddenTestsJson, 'Stage 1 hidden tests', []),
      regressionTests: parseJsonField(form.stage1RegressionTestsJson, 'Stage 1 regression tests', []),
      transitionConfiguration: { mode: form.transitionMode },
    };
    if (Array.isArray(stage1Criteria) && stage1Criteria.length > 0) stage1.evaluationConfiguration = { criteria: stage1Criteria };
    const stage2: any = {
      enabled: form.stage2Enabled !== false,
      title: form.stage2Title,
      instructions: form.stage2Instructions,
      durationMinutes: Number(form.stage2Duration) || 45,
      objectives: parseLines(form.stage2Objectives).length > 0 ? parseLines(form.stage2Objectives) : parseLines(form.stage2Acceptance),
      requirements,
      acceptanceCriteria: parseLines(form.stage2Acceptance),
      hiddenTests: parseJsonField(form.stage2HiddenTestsJson, 'Stage 2 hidden tests', []),
      regressionTests: parseJsonField(form.stage2RegressionTestsJson, 'Stage 2 regression tests', []),
    };
    if (Array.isArray(stage2Criteria) && stage2Criteria.length > 0) stage2.evaluationConfiguration = { criteria: stage2Criteria };
    return {
      title: form.title,
      description: form.description,
      problemDescription: form.problemDescription,
      existingFunctionality: parseLines(form.existingFunctionality),
      category: form.category,
      difficulty: form.difficulty,
      technologyStack: form.technologyStack.split(',').map((s: string) => s.trim()).filter(Boolean),
      projectTemplateId: form.projectTemplateId,
      totalMarks: Number(form.totalMarks) || 100,
      stage1Marks: Number(form.stage1Marks) || 50,
      stage2Marks: form.stage2Enabled === false ? 0 : (Number(form.stage2Marks) || 50),
      stage2Enabled: form.stage2Enabled !== false,
      attemptLimit: Number(form.attemptLimit) || 5,
      allowReset: Boolean(form.allowReset),
      aiAssistancePolicy: { mode: form.aiMode, maxRequests: Number(form.aiMaxRequests) || 0, recordUsage: Boolean(form.aiRecordUsage) },
      availability: { availableFrom: form.availableFrom || null, availableUntil: form.availableUntil || null },
      testConfiguration: parseJsonField(form.testConfigJson, 'Test configuration', {}),
      stage1,
      stage2,
      status: editingId ? undefined : 'DRAFT',
    };
  };

  const startNew = () => {
    setEditingId('');
    setForm({ ...EMPTY_FORM, projectTemplateId: templates[0]?._id || '' });
    setShowForm(true);
    setPreview(null);
  };

  const startEdit = async (summary: any) => {
    try {
      const a = await aiCodingAdminApi.getAssessment(summary._id);
      const s1 = (a.stages || []).find((s: any) => s.stageType === 'repair') || {};
      const s2 = (a.stages || []).find((s: any) => s.stageType === 'feature') || {};
      setEditingId(String(a._id));
      setForm({
        ...EMPTY_FORM,
        title: a.title || '',
        description: a.description || '',
        problemDescription: a.problemDescription || '',
        existingFunctionality: (a.existingFunctionality || []).join('\n'),
        category: a.category || CATEGORIES[0],
        difficulty: a.difficulty || 'Medium',
        technologyStack: (a.technologyStack || []).join(', '),
        projectTemplateId: String(a.projectTemplateId || ''),
        totalMarks: a.totalMarks || 100,
        stage1Marks: a.stage1Marks || 50,
        stage2Marks: a.stage2Marks ?? 50,
        stage2Enabled: a.stage2Enabled !== false,
        attemptLimit: a.attemptLimit || 5,
        allowReset: Boolean(a.allowReset),
        aiMode: a.aiAssistancePolicy?.mode || 'concepts',
        aiMaxRequests: a.aiAssistancePolicy?.maxRequests ?? 20,
        aiRecordUsage: a.aiAssistancePolicy?.recordUsage !== false,
        transitionMode: s1.transitionConfiguration?.mode || 'after_evaluation',
        availableFrom: a.availability?.availableFrom ? String(a.availability.availableFrom).slice(0, 16) : '',
        availableUntil: a.availability?.availableUntil ? String(a.availability.availableUntil).slice(0, 16) : '',
        stage1Title: s1.title || EMPTY_FORM.stage1Title,
        stage1Instructions: s1.instructions || '',
        stage1Duration: s1.durationMinutes || 45,
        stage1Objectives: (s1.objectives || []).join('\n'),
        stage1Clues: (s1.visibleClues || []).join('\n'),
        stage1DefectsJson: JSON.stringify(s1.defects || [], null, 2),
        stage1HiddenTestsJson: JSON.stringify(s1.hiddenTests || [], null, 2),
        stage1RegressionTestsJson: JSON.stringify(s1.regressionTests || [], null, 2),
        stage1CriteriaJson: s1.evaluationConfiguration?.criteria?.length ? JSON.stringify(s1.evaluationConfiguration.criteria, null, 2) : '',
        stage2Title: s2.title || EMPTY_FORM.stage2Title,
        stage2Instructions: s2.instructions || '',
        stage2Duration: s2.durationMinutes || 45,
        stage2Objectives: (s2.objectives || []).join('\n'),
        stage2Acceptance: (s2.acceptanceCriteria || []).join('\n'),
        stage2RequirementsJson: JSON.stringify(s2.requirements || [], null, 2),
        stage2HiddenTestsJson: JSON.stringify(s2.hiddenTests || [], null, 2),
        stage2RegressionTestsJson: JSON.stringify(s2.regressionTests || [], null, 2),
        stage2CriteriaJson: s2.evaluationConfiguration?.criteria?.length ? JSON.stringify(s2.evaluationConfiguration.criteria, null, 2) : '',
        testConfigJson: JSON.stringify(a.testConfiguration || {}, null, 2),
      });
      setShowForm(true);
      setPreview(null);
    } catch (e) { fail(e); }
  };

  const saveAssessment = async () => {
    try {
      setLoading(true);
      const payload = assessmentPayload();
      if (!payload.projectTemplateId) throw new Error('Select a project template');
      if (editingId) {
        await aiCodingAdminApi.updateAssessment(editingId, payload);
        flash('Assessment updated. New version saved; active attempts keep their original version.');
      } else {
        await aiCodingAdminApi.createAssessment(payload);
        flash('Assessment created.');
      }
      setShowForm(false);
      await loadAll();
    } catch (e) { fail(e); } finally { setLoading(false); }
  };

  const runAction = async (label: string, action: () => Promise<any>) => {
    try { setLoading(true); await action(); flash(label); await loadAll(); } catch (e) { fail(e); } finally { setLoading(false); }
  };

  const showPreview = async (id: string) => { try { setPreview(await aiCodingAdminApi.previewAssessment(id)); } catch (e) { fail(e); } };

  const uploadArchive = async () => {
    if (!archiveFile) { setError('Choose a ZIP archive first.'); return; }
    if (!uploadName.trim()) { setError('Template name is required.'); return; }
    const fd = new FormData();
    fd.append('archive', archiveFile);
    fd.append('name', uploadName.trim());
    fd.append('description', uploadDesc);
    fd.append('technologyStack', uploadStack);
    fd.append('buildCommand', 'npm run build');
    fd.append('testCommand', 'npm test');
    fd.append('previewCommand', 'npm run dev');
    fd.append('startCommand', 'npm run dev');
    fd.append('allowedCommands', 'npm,node,npx,git,ls,cat,pwd');
    try {
      setLoading(true);
      const created = await aiCodingAdminApi.uploadTemplate(fd);
      flash(`Template uploaded: ${created.name}. Validate it, then publish.`);
      setArchiveFile(null);
      setUploadName('');
      setUploadDesc('');
      await loadAll();
    } catch (e) { fail(e); } finally { setLoading(false); }
  };

  const importGit = async () => {
    if (!gitUrl.trim()) { setError('Git repository URL is required.'); return; }
    try {
      setLoading(true);
      const created = await aiCodingAdminApi.importGitTemplate({
        repoUrl: gitUrl.trim(),
        ref: gitRef.trim() || undefined,
        name: gitName.trim() || undefined,
        description: 'Imported from Git repository',
        technologyStack: uploadStack,
        buildCommand: 'npm run build',
        testCommand: 'npm test',
        previewCommand: 'npm run dev',
        startCommand: 'npm run dev',
        allowedCommands: ['npm', 'node', 'npx', 'git', 'ls', 'cat', 'pwd'],
      });
      flash(`Repository imported as template: ${created.name}`);
      setGitUrl('');
      setGitRef('');
      setGitName('');
      await loadAll();
    } catch (e) { fail(e); } finally { setLoading(false); }
  };

  const openTemplateBrowser = async (id: string) => {
    try {
      const t = await aiCodingAdminApi.getTemplate(id);
      setTemplateBrowser(t);
      setSelectedTemplateFile(t.files?.[0]?.path || '');
    } catch (e) { fail(e); }
  };

  const inspectAttempt = async (id: string) => {
    try { setAttemptDetail(await aiCodingAdminApi.getAttempt(id)); } catch (e) { fail(e); }
  };

  const approveTransition = async (attemptId: string) => {
    try {
      await aiCodingAdminApi.approveTransition(attemptId);
      flash('Stage 2 unlocked for the candidate.');
      await loadAttempts();
      await inspectAttempt(attemptId);
    } catch (e) { fail(e); }
  };

  const selectedTemplateFileData = useMemo(
    () => templateBrowser?.files?.find((f: any) => f.path === selectedTemplateFile),
    [templateBrowser, selectedTemplateFile],
  );

  const inputClass = 'mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm';

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Admin · AI Coding Round</h1>
          <p className="text-sm text-muted-foreground">Manage project templates, two-stage assessments, defects, hidden tests, AI policies, attempts, and analytics.</p>
        </div>
        <button
          className="rounded-md border px-3 py-2 text-sm hover:bg-muted"
          onClick={async () => {
            if (!window.confirm('Seed or refresh the 12 sample assessments (4 Easy, 4 Medium, 4 Hard)?')) return;
            try {
              setLoading(true);
              const res = await aiCodingAdminApi.seed();
              flash(`Seed complete: ${res.templates?.length || 0} templates, ${res.assessments?.length || 0} assessments, ${res.failures?.length || 0} failures.`);
              await loadAll();
            } catch (e) { fail(e); } finally { setLoading(false); }
          }}
        >Seed sample assessments</button>
      </div>

      {message && <div className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
      {error && <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <div className="flex gap-1 overflow-x-auto border-b">
        {([['assessments', 'Assessments'], ['templates', 'Project Templates'], ['attempts', 'Attempts'], ['analytics', 'Analytics']] as Array<[typeof tab, string]>).map(([key, label]) => (
          <button key={key} onClick={() => selectTab(key)} className={`whitespace-nowrap border-b-2 px-4 py-2 text-sm ${tab === key ? 'border-primary font-medium' : 'border-transparent text-muted-foreground'}`}>{label}</button>
        ))}
      </div>
      {loading && <div className="text-sm text-muted-foreground">Working...</div>}

      {tab === 'assessments' && (
        <div className="space-y-4">
          <div className="flex justify-end"><button onClick={startNew} className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">Create assessment</button></div>
          {showForm && (
            <div className="rounded-xl border bg-card p-4">
              <h2 className="mb-3 font-semibold">{editingId ? 'Edit assessment' : 'New assessment'}</h2>
              <div className="grid gap-3 md:grid-cols-2">
                <label className="text-sm">Title<input className={inputClass} value={form.title} onChange={(e) => updateField('title', e.target.value)} /></label>
                <label className="text-sm">Project template<select className={inputClass} value={form.projectTemplateId} onChange={(e) => updateField('projectTemplateId', e.target.value)}>
                  <option value="">Select template</option>
                  {templates.map((t) => <option key={t._id} value={t._id}>{t.name} ({t.status})</option>)}
                </select></label>
                <label className="text-sm md:col-span-2">Description<textarea rows={2} className={inputClass} value={form.description} onChange={(e) => updateField('description', e.target.value)} /></label>
                <label className="text-sm md:col-span-2">Project description (shown to candidates)<textarea rows={3} className={inputClass} value={form.problemDescription} onChange={(e) => updateField('problemDescription', e.target.value)} /></label>
                <label className="text-sm md:col-span-2">Existing functionality (one per line)<textarea rows={3} className={inputClass} value={form.existingFunctionality} onChange={(e) => updateField('existingFunctionality', e.target.value)} /></label>
                <label className="text-sm">Category<select className={inputClass} value={form.category} onChange={(e) => updateField('category', e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
                <label className="text-sm">Difficulty<select className={inputClass} value={form.difficulty} onChange={(e) => updateField('difficulty', e.target.value)}>{DIFFICULTIES.map((d) => <option key={d}>{d}</option>)}</select></label>
                <label className="text-sm">Technology stack (comma separated)<input className={inputClass} value={form.technologyStack} onChange={(e) => updateField('technologyStack', e.target.value)} /></label>
                <label className="text-sm">Attempt limit<input type="number" className={inputClass} value={form.attemptLimit} onChange={(e) => updateField('attemptLimit', e.target.value)} /></label>
                <label className="text-sm">Total marks<input type="number" className={inputClass} value={form.totalMarks} onChange={(e) => updateField('totalMarks', e.target.value)} /></label>
                <label className="text-sm">Stage 1 marks<input type="number" className={inputClass} value={form.stage1Marks} onChange={(e) => updateField('stage1Marks', e.target.value)} /></label>
                <label className="text-sm">Stage 2 marks<input type="number" className={inputClass} value={form.stage2Marks} onChange={(e) => updateField('stage2Marks', e.target.value)} disabled={form.stage2Enabled === false} /></label>
                <label className="text-sm">Stage 2 enabled<select className={inputClass} value={form.stage2Enabled === false ? 'off' : 'on'} onChange={(e) => updateField('stage2Enabled', e.target.value === 'on')}><option value="on">Enabled</option><option value="off">Disabled</option></select></label>
                <label className="text-sm">AI assistance policy<select className={inputClass} value={form.aiMode} onChange={(e) => updateField('aiMode', e.target.value)}>{AI_POLICIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                <label className="text-sm">AI request limit per attempt<input type="number" className={inputClass} value={form.aiMaxRequests} onChange={(e) => updateField('aiMaxRequests', e.target.value)} /></label>
                <label className="text-sm">Record AI usage<select className={inputClass} value={form.aiRecordUsage ? 'on' : 'off'} onChange={(e) => updateField('aiRecordUsage', e.target.value === 'on')}><option value="on">Yes</option><option value="off">No</option></select></label>
                <label className="text-sm">Stage 2 unlock rule<select className={inputClass} value={form.transitionMode} onChange={(e) => updateField('transitionMode', e.target.value)}>{TRANSITIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                <label className="text-sm">Allow workspace reset<select className={inputClass} value={form.allowReset ? 'yes' : 'no'} onChange={(e) => updateField('allowReset', e.target.value === 'yes')}><option value="no">No</option><option value="yes">Yes (in-progress stages only)</option></select></label>
                <label className="text-sm">Available from<input type="datetime-local" className={inputClass} value={form.availableFrom} onChange={(e) => updateField('availableFrom', e.target.value)} /></label>
                <label className="text-sm">Available until<input type="datetime-local" className={inputClass} value={form.availableUntil} onChange={(e) => updateField('availableUntil', e.target.value)} /></label>
              </div>

              <h3 className="mb-2 mt-5 font-semibold">Stage 1 · Project Repair and Debugging</h3>
              <div className="grid gap-3 md:grid-cols-2">
                <label className="text-sm">Stage 1 title<input className={inputClass} value={form.stage1Title} onChange={(e) => updateField('stage1Title', e.target.value)} /></label>
                <label className="text-sm">Stage 1 duration (minutes)<input type="number" className={inputClass} value={form.stage1Duration} onChange={(e) => updateField('stage1Duration', e.target.value)} /></label>
                <label className="text-sm md:col-span-2">Stage 1 instructions<textarea rows={3} className={inputClass} value={form.stage1Instructions} onChange={(e) => updateField('stage1Instructions', e.target.value)} /></label>
                <label className="text-sm">Stage 1 objectives (one per line)<textarea rows={3} className={inputClass} value={form.stage1Objectives} onChange={(e) => updateField('stage1Objectives', e.target.value)} /></label>
                <label className="text-sm">Visible clues to candidate (one per line, optional)<textarea rows={3} className={inputClass} value={form.stage1Clues} onChange={(e) => updateField('stage1Clues', e.target.value)} /></label>
                <label className="text-sm md:col-span-2">Defects JSON (internal; never exposed to candidates). Fields: defectId, title, description, category, difficulty, affectedFiles, expectedBehavior, hiddenTestIds, marks, hints, timeAllocationMinutes, requiredRegressionChecks, hiddenTests.
                  <textarea rows={8} className={`${inputClass} font-mono text-xs`} value={form.stage1DefectsJson} onChange={(e) => updateField('stage1DefectsJson', e.target.value)} />
                </label>
                <label className="text-sm">Stage 1 hidden test files JSON [{'{{'}path, content{'}}'}]
                  <textarea rows={5} className={`${inputClass} font-mono text-xs`} value={form.stage1HiddenTestsJson} onChange={(e) => updateField('stage1HiddenTestsJson', e.target.value)} />
                </label>
                <label className="text-sm">Stage 1 regression test files JSON
                  <textarea rows={5} className={`${inputClass} font-mono text-xs`} value={form.stage1RegressionTestsJson} onChange={(e) => updateField('stage1RegressionTestsJson', e.target.value)} />
                </label>
                <label className="text-sm md:col-span-2">Stage 1 criteria JSON (optional; empty = default scaled to stage marks). Each item: {'{{'}key, label, maxMarks{'}}'}; maxMarks total must equal Stage 1 marks.
                  <textarea rows={3} className={`${inputClass} font-mono text-xs`} value={form.stage1CriteriaJson} onChange={(e) => updateField('stage1CriteriaJson', e.target.value)} />
                </label>
              </div>

              <h3 className="mb-2 mt-5 font-semibold">Stage 2 · New Feature Implementation</h3>
              <div className="grid gap-3 md:grid-cols-2">
                <label className="text-sm">Stage 2 title<input className={inputClass} value={form.stage2Title} onChange={(e) => updateField('stage2Title', e.target.value)} /></label>
                <label className="text-sm">Stage 2 duration (minutes)<input type="number" className={inputClass} value={form.stage2Duration} onChange={(e) => updateField('stage2Duration', e.target.value)} /></label>
                <label className="text-sm md:col-span-2">Stage 2 instructions<textarea rows={3} className={inputClass} value={form.stage2Instructions} onChange={(e) => updateField('stage2Instructions', e.target.value)} /></label>
                <label className="text-sm">Stage 2 objectives (one per line)<textarea rows={3} className={inputClass} value={form.stage2Objectives} onChange={(e) => updateField('stage2Objectives', e.target.value)} /></label>
                <label className="text-sm">Acceptance criteria (one per line)<textarea rows={3} className={inputClass} value={form.stage2Acceptance} onChange={(e) => updateField('stage2Acceptance', e.target.value)} /></label>
                <label className="text-sm md:col-span-2">Requirements JSON. Fields: requirementId, title, description, category, mandatory, weight, validationCriteria, testIds.
                  <textarea rows={8} className={`${inputClass} font-mono text-xs`} value={form.stage2RequirementsJson} onChange={(e) => updateField('stage2RequirementsJson', e.target.value)} />
                </label>
                <label className="text-sm">Stage 2 hidden test files JSON
                  <textarea rows={5} className={`${inputClass} font-mono text-xs`} value={form.stage2HiddenTestsJson} onChange={(e) => updateField('stage2HiddenTestsJson', e.target.value)} />
                </label>
                <label className="text-sm">Stage 2 regression test files JSON
                  <textarea rows={5} className={`${inputClass} font-mono text-xs`} value={form.stage2RegressionTestsJson} onChange={(e) => updateField('stage2RegressionTestsJson', e.target.value)} />
                </label>
                <label className="text-sm md:col-span-2">Stage 2 criteria JSON (optional; empty = default scaled to stage marks)
                  <textarea rows={3} className={`${inputClass} font-mono text-xs`} value={form.stage2CriteriaJson} onChange={(e) => updateField('stage2CriteriaJson', e.target.value)} />
                </label>
                <label className="text-sm md:col-span-2">Test configuration JSON (build/test commands and per-stage hidden/regression commands)
                  <textarea rows={6} className={`${inputClass} font-mono text-xs`} value={form.testConfigJson} onChange={(e) => updateField('testConfigJson', e.target.value)} />
                </label>
              </div>
              <div className="mt-4 flex gap-2">
                <button onClick={saveAssessment} className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">{editingId ? 'Save changes' : 'Create assessment'}</button>
                <button onClick={() => setShowForm(false)} className="rounded-md border px-3 py-2 text-sm">Cancel</button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            {assessments.map((a) => (
              <div key={a._id} className="rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold">{a.title}</div>
                    <div className="text-xs text-muted-foreground">{a.difficulty} · {a.category} · {a.totalMarks} marks · {a.totalDuration} min · v{a.version} · {a.status}</div>
                    <div className="mt-1 text-xs text-muted-foreground">Stage marks: {a.stage1Marks} + {a.stage2Marks} · AI: {a.aiAssistancePolicy?.mode} · Attempts: {a.attemptLimit}</div>
                  </div>
                  <div className="flex flex-wrap gap-1 text-xs">
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => startEdit(a)}>Edit</button>
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => showPreview(a._id)}>Preview</button>
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => runAction('Assessment published.', () => aiCodingAdminApi.publishAssessment(a._id))}>Publish</button>
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => runAction('Assessment unpublished.', () => aiCodingAdminApi.unpublishAssessment(a._id))}>Unpublish</button>
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => runAction('Assessment archived.', () => aiCodingAdminApi.archiveAssessment(a._id))}>Archive</button>
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => runAction('Assessment duplicated.', () => aiCodingAdminApi.duplicateAssessment(a._id))}>Duplicate</button>
                    <button className="rounded border px-2 py-1 text-red-600 hover:bg-muted" onClick={async () => { if (window.confirm('Delete this assessment?')) await runAction('Assessment deleted.', () => aiCodingAdminApi.deleteAssessment(a._id)); }}>Delete</button>
                  </div>
                </div>
              </div>
            ))}
            {assessments.length === 0 && <div className="rounded border border-dashed p-8 text-center text-sm text-muted-foreground">No assessments yet. Seed sample assessments or create one.</div>}
          </div>

          {preview && (
            <div className="rounded-xl border bg-card p-4">
              <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Assessment preview</h2><button className="rounded border px-2 py-1 text-xs" onClick={() => setPreview(null)}>Close</button></div>
              <pre className="max-h-96 overflow-auto rounded bg-muted p-3 text-xs">{JSON.stringify(preview, null, 2)}</pre>
            </div>
          )}
        </div>
      )}

      {tab === 'templates' && (
        <div className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border bg-card p-4">
              <h2 className="mb-2 font-semibold">Upload project ZIP</h2>
              <p className="mb-2 text-xs text-muted-foreground">ZIP archives are validated in memory. Path traversal, symlinks, binaries, node_modules, .git, and oversized archives are rejected.</p>
              <div className="space-y-2">
                <input className="w-full rounded border bg-background px-2 py-1.5 text-sm" placeholder="Template name" value={uploadName} onChange={(e) => setUploadName(e.target.value)} />
                <input className="w-full rounded border bg-background px-2 py-1.5 text-sm" placeholder="Description" value={uploadDesc} onChange={(e) => setUploadDesc(e.target.value)} />
                <input className="w-full rounded border bg-background px-2 py-1.5 text-sm" placeholder="Technology stack (comma separated)" value={uploadStack} onChange={(e) => setUploadStack(e.target.value)} />
                <input type="file" accept=".zip,application/zip" onChange={(e) => setArchiveFile(e.target.files?.[0] || null)} className="w-full text-sm" />
                <button onClick={uploadArchive} className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">Upload template</button>
              </div>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <h2 className="mb-2 font-semibold">Import approved Git repository</h2>
              <p className="mb-2 text-xs text-muted-foreground">Only HTTPS URLs from approved hosts are allowed (default: github.com). Set AG_GIT_ALLOWED_HOSTS or FD_GIT_ALLOWED_HOSTS to change this.</p>
              <div className="space-y-2">
                <input className="w-full rounded border bg-background px-2 py-1.5 text-sm" placeholder="https://github.com/owner/repo" value={gitUrl} onChange={(e) => setGitUrl(e.target.value)} />
                <div className="grid grid-cols-2 gap-2">
                  <input className="rounded border bg-background px-2 py-1.5 text-sm" placeholder="Branch or tag (optional)" value={gitRef} onChange={(e) => setGitRef(e.target.value)} />
                  <input className="rounded border bg-background px-2 py-1.5 text-sm" placeholder="Template name (optional)" value={gitName} onChange={(e) => setGitName(e.target.value)} />
                </div>
                <button onClick={importGit} className="rounded-md border px-3 py-2 text-sm hover:bg-muted">Import repository</button>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {templates.map((t) => (
              <div key={t._id} className="rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold">{t.name}</div>
                    <div className="text-xs text-muted-foreground">{t.technologyStack?.join(', ')} · {t.files?.length || 0} files · v{t.version} · {t.status} · {t.sourceOrigin}</div>
                    <div className="text-xs text-muted-foreground">Build: {t.buildCommand} · Test: {t.testCommand} · Preview: {t.previewCommand}</div>
                    <div className="text-xs text-muted-foreground">Environment variables: {(t.environmentConfiguration?.requiredEnvVars || []).join(', ') || 'none'} · Database: {t.databaseRequirements?.engine || 'not set'}</div>
                    <div className="text-xs text-muted-foreground">Baseline checks: {t.baselineTestResults ? `build ${t.baselineTestResults.buildPassed ? 'passed' : 'failed'} / tests ${t.baselineTestResults.testsPassed ? 'passed' : 'failed'} (${t.baselineTestResults.checkedAt || 'recorded'})` : 'not run'}</div>
                  </div>
                  <div className="flex flex-wrap gap-1 text-xs">
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => openTemplateBrowser(t._id)}>View files</button>
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={async () => {
                      const name = window.prompt('Template name', t.name || '');
                      if (name === null) return;
                      const description = window.prompt('Description', t.description || '');
                      if (description === null) return;
                      const buildCommand = window.prompt('Build command', t.buildCommand || 'npm run build');
                      if (buildCommand === null) return;
                      const testCommand = window.prompt('Test command', t.testCommand || 'npm test');
                      if (testCommand === null) return;
                      const previewCommand = window.prompt('Preview command', t.previewCommand || 'npm run dev');
                      if (previewCommand === null) return;
                      const allowedCommands = window.prompt('Allowed commands (comma separated)', (t.allowedCommands || []).join(','));
                      if (allowedCommands === null) return;
                      await runAction('Template updated.', () => aiCodingAdminApi.updateTemplate(t._id, {
                        name, description, buildCommand, testCommand, previewCommand,
                        startCommand: t.startCommand || previewCommand,
                        allowedCommands: allowedCommands.split(',').map((s) => s.trim()).filter(Boolean),
                      }));
                    }}>Edit metadata</button>
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => runAction('Template validated (baseline recorded).', () => aiCodingAdminApi.validateTemplate(t._id))}>Validate</button>
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => runAction('Template published.', () => aiCodingAdminApi.publishTemplate(t._id))}>Publish</button>
                    <button className="rounded border px-2 py-1 text-red-600 hover:bg-muted" onClick={async () => { if (window.confirm(`Delete template ${t.name}?`)) await runAction('Template deleted.', () => aiCodingAdminApi.deleteTemplate(t._id)); }}>Delete</button>
                  </div>
                </div>
              </div>
            ))}
            {templates.length === 0 && <div className="rounded border border-dashed p-8 text-center text-sm text-muted-foreground">No templates yet. Upload a ZIP or import an approved Git repository.</div>}
          </div>

          {templateBrowser && (
            <div className="rounded-xl border bg-card p-4">
              <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Project files · {templateBrowser.name}</h2><button className="rounded border px-2 py-1 text-xs" onClick={() => setTemplateBrowser(null)}>Close</button></div>
              <div className="grid gap-3 md:grid-cols-[280px_1fr]">
                <div className="max-h-96 space-y-1 overflow-auto">
                  {(templateBrowser.files || []).map((f: any) => (
                    <button key={f.path} onClick={() => setSelectedTemplateFile(f.path)} className={`block w-full truncate rounded px-2 py-1 text-left text-xs ${selectedTemplateFile === f.path ? 'bg-muted font-medium' : 'hover:bg-muted/60'}`}>{f.path}</button>
                  ))}
                </div>
                <pre className="max-h-96 overflow-auto rounded bg-muted p-3 text-xs">{selectedTemplateFileData?.content || 'Select a file to inspect it.'}</pre>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'attempts' && (
        <div className="space-y-3">
          <button onClick={loadAttempts} className="rounded border px-3 py-1.5 text-sm hover:bg-muted">Refresh attempts</button>
          <div className="overflow-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/60"><tr><th className="p-2">Attempt</th><th className="p-2">User</th><th className="p-2">Assessment</th><th className="p-2">Stage</th><th className="p-2">Status</th><th className="p-2">Score</th><th className="p-2">Submitted</th><th className="p-2" /></tr></thead>
              <tbody>
                {(attemptsData?.attempts || []).map((a: any) => {
                  const awaiting = (a.stageStatuses?.['2'] ?? a.stageStatuses?.[2]) === 'AWAITING_APPROVAL';
                  return (
                    <tr key={a._id} className="border-t">
                      <td className="p-2 font-mono text-xs">{String(a._id).slice(-8)}</td>
                      <td className="p-2 font-mono text-xs">{a.userId}</td>
                      <td className="p-2">{a.assessmentTitle}</td>
                      <td className="p-2">{a.currentStage}</td>
                      <td className="p-2">{a.status}{awaiting ? ' · awaiting approval' : ''}</td>
                      <td className="p-2">{a.score ?? '—'}</td>
                      <td className="p-2 text-xs">{a.submittedAt ? new Date(a.submittedAt).toLocaleString() : '—'}</td>
                      <td className="p-2"><button className="rounded border px-2 py-1 text-xs hover:bg-muted" onClick={() => inspectAttempt(a._id)}>Inspect</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {attemptsData && (attemptsData.attempts || []).length === 0 && <div className="text-sm text-muted-foreground">No attempts yet.</div>}
          {attemptDetail && (
            <div className="rounded-xl border bg-card p-4">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-semibold">Attempt inspection</h2>
                <button className="rounded border px-2 py-1 text-xs" onClick={() => setAttemptDetail(null)}>Close</button>
              </div>
              <div className="mb-2 text-sm">
                Score: {attemptDetail.attempt?.score ?? '—'} · Status: {attemptDetail.attempt?.status} · Stage 1: {attemptDetail.attempt?.stageStatuses?.['1'] ?? attemptDetail.attempt?.stageStatuses?.[1]} · Stage 2: {attemptDetail.attempt?.stageStatuses?.['2'] ?? attemptDetail.attempt?.stageStatuses?.[2]}
              </div>
              {((attemptDetail.attempt?.stageStatuses?.['2'] ?? attemptDetail.attempt?.stageStatuses?.[2]) === 'AWAITING_APPROVAL') && (
                <button onClick={() => approveTransition(String(attemptDetail.attempt._id))} className="mb-3 rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground">Approve Stage 2 unlock</button>
              )}
              {(attemptDetail.evaluations || []).map((ev: any) => (
                <div key={ev._id} className="mb-3 rounded border p-3 text-xs">
                  <div className="mb-1 font-semibold">Stage {ev.stage} ({ev.stageType}) · {ev.totalScore}/{ev.maxMarks} · {ev.percentage}%</div>
                  <div className="mb-2 grid gap-1 md:grid-cols-2">
                    {(ev.criterionScores || []).map((c: any) => <div key={c.key}>{c.label}: {c.earned}/{c.maxMarks} — {c.detail}</div>)}
                  </div>
                  <pre className="max-h-48 overflow-auto rounded bg-muted p-2">{JSON.stringify({ defects: ev.defectResults, acceptance: ev.acceptanceResults, regression: { passed: ev.regressionResults?.passed, preserved: ev.regressionResults?.preservedStage1Defects }, distinctions: ev.distinctions, aiFeedback: ev.aiFeedback }, null, 2)}</pre>
                </div>
              ))}
              <div className="text-xs text-muted-foreground">Protected hidden configuration ({attemptDetail.hiddenConfigurationSummary?.hiddenTestFiles?.stage1?.length || 0} Stage 1 files, {attemptDetail.hiddenConfigurationSummary?.hiddenTestFiles?.stage2?.length || 0} Stage 2 files). Hidden test source is never returned.</div>
            </div>
          )}
        </div>
      )}

      {tab === 'analytics' && (
        <div className="space-y-4">
          {!analytics && <div className="text-sm text-muted-foreground">Loading analytics...</div>}
          {analytics && (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ['Participants', `${analytics.totals?.totalParticipants ?? 0} started / ${analytics.totals?.participantsCompleted ?? 0} completed`],
                  ['Attempts', `${analytics.totals?.completedAttempts ?? 0} completed / ${analytics.totals?.totalAttempts ?? 0}`],
                  ['Stage completion', `Stage 1: ${analytics.totals?.stage1Completed ?? 0} · Stage 2: ${analytics.totals?.stage2Completed ?? 0}`],
                  ['Average score', analytics.totals?.averageScore == null ? '—' : `${Math.round(analytics.totals.averageScore * 100) / 100} / 100`],
                  ['Highest score', analytics.totals?.highestScore ?? '—'],
                  ['Lowest score', analytics.totals?.lowestScore ?? '—'],
                  ['Average completion time', analytics.totals?.averageCompletionTimeSeconds == null ? '—' : `${Math.round(analytics.totals.averageCompletionTimeSeconds / 60)} min`],
                  ['Completion rate', analytics.totals?.completionRate == null ? '—' : `${Math.round(analytics.totals.completionRate * 100)}%`],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-xl border bg-card p-4"><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 text-lg font-bold">{value}</div></div>
                ))}
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border bg-card p-4">
                  <h2 className="mb-2 font-semibold">Stage 1 vs Stage 2 performance</h2>
                  <div className="space-y-1 text-sm">
                    <div>Stage 1: {analytics.stagePerformance?.stage1?.evaluations ?? 0} evaluations · average {analytics.stagePerformance?.stage1?.averagePercentage == null ? '—' : `${Math.round(analytics.stagePerformance.stage1.averagePercentage)}%`} · passed {analytics.stagePerformance?.stage1?.passed ?? 0}</div>
                    <div>Stage 2: {analytics.stagePerformance?.stage2?.evaluations ?? 0} evaluations · average {analytics.stagePerformance?.stage2?.averagePercentage == null ? '—' : `${Math.round(analytics.stagePerformance.stage2.averagePercentage)}%`} · passed {analytics.stagePerformance?.stage2?.passed ?? 0}</div>
                  </div>
                  <h3 className="mb-1 mt-3 text-sm font-semibold">Test pass rates</h3>
                  <div className="text-sm">Visible: {analytics.testPassRates?.visible == null ? '—' : `${Math.round(analytics.testPassRates.visible * 100)}%`} · Hidden: {analytics.testPassRates?.hidden == null ? '—' : `${Math.round(analytics.testPassRates.hidden * 100)}%`} · Regression: {analytics.testPassRates?.regression == null ? '—' : `${Math.round(analytics.testPassRates.regression * 100)}%`}</div>
                </div>
                <div className="rounded-xl border bg-card p-4">
                  <h2 className="mb-2 font-semibold">Most frequently failed defects</h2>
                  {(analytics.mostFailedDefects || []).length === 0 ? <div className="text-sm text-muted-foreground">No defect failures yet.</div> : (
                    <ul className="space-y-1 text-sm">{analytics.mostFailedDefects.map((r: any) => <li key={r.defectId} className="flex justify-between gap-2"><span>{r.title}</span><span className="text-muted-foreground">{r.failed} failures</span></li>)}</ul>
                  )}
                  <h2 className="mb-2 mt-4 font-semibold">Most frequently failed requirements</h2>
                  {(analytics.mostFailedRequirements || []).length === 0 ? <div className="text-sm text-muted-foreground">No requirement failures yet.</div> : (
                    <ul className="space-y-1 text-sm">{analytics.mostFailedRequirements.map((r: any) => <li key={r.requirementId} className="flex justify-between gap-2"><span>{r.title}</span><span className="text-muted-foreground">{r.failed} failures</span></li>)}</ul>
                  )}
                </div>
                <div className="rounded-xl border bg-card p-4">
                  <h2 className="mb-2 font-semibold">Technology performance</h2>
                  {(analytics.technologyPerformance || []).length === 0 ? <div className="text-sm text-muted-foreground">No data.</div> : (
                    <ul className="space-y-1 text-sm">{analytics.technologyPerformance.map((t: any) => <li key={t.technology} className="flex justify-between gap-2"><span>{t.technology}</span><span>{t.attempts} attempts · {t.completed} completed · avg {t.averagePercentage == null ? '—' : `${Math.round(t.averagePercentage)}%`}</span></li>)}</ul>
                  )}
                </div>
                <div className="rounded-xl border bg-card p-4">
                  <h2 className="mb-2 font-semibold">Candidate performance</h2>
                  {(analytics.userPerformance || []).length === 0 ? <div className="text-sm text-muted-foreground">No data.</div> : (
                    <div className="max-h-64 overflow-auto">
                      <table className="w-full text-left text-xs">
                        <thead><tr><th>User</th><th>Attempts</th><th>Completed</th><th>Best</th><th>Avg</th></tr></thead>
                        <tbody>
                          {(analytics.userPerformance || []).map((u: any) => (
                            <tr key={u.userId}><td className="font-mono">{String(u.userId).slice(-8)}</td><td>{u.attempts}</td><td>{u.completed}</td><td>{u.bestScore ?? '—'}</td><td>{u.averagePercentage == null ? '—' : `${Math.round(u.averagePercentage)}%`}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default AdminAiCodingPage;
