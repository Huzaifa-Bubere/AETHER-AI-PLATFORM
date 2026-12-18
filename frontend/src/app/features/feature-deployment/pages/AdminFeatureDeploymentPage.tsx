import { useEffect, useMemo, useState } from 'react';
import { featureDeploymentAdminApi } from '../services/featureDeployment';

const DEFAULT_CRITERIA = [
  { key: 'featureCorrectness', label: 'New feature correctness', maxMarks: 35 },
  { key: 'acceptanceCriteria', label: 'Acceptance criteria', maxMarks: 20 },
  { key: 'regressionSafety', label: 'Existing functionality preservation', maxMarks: 15 },
  { key: 'integrationQuality', label: 'Integration quality', maxMarks: 10 },
  { key: 'codeQuality', label: 'Code quality and maintainability', maxMarks: 10 },
  { key: 'errorHandling', label: 'Error handling and validation', maxMarks: 5 },
  { key: 'testsDocumentation', label: 'Tests and documentation', maxMarks: 5 },
];

const EMPTY_ASSESSMENT: any = {
  title: '',
  description: '',
  problemStatement: '',
  existingFunctionality: '',
  requiredFeature: '',
  functionalRequirements: '',
  nonFunctionalRequirements: '',
  acceptanceCriteria: '',
  restrictions: '',
  technologyStack: 'Node.js, JavaScript',
  difficulty: 'Intermediate',
  estimatedMinutes: 120,
  durationMinutes: 180,
  maxMarks: 100,
  maxAttempts: 5,
  templateId: '',
  requirementsJson: '[]',
  criteriaJson: JSON.stringify(DEFAULT_CRITERIA, null, 2),
  testConfigJson: JSON.stringify({
    buildCommand: 'npm run build',
    testCommand: 'npm test',
    regressionTestCommand: 'node tests/run.js',
    hiddenTestCommand: 'node tests/hidden.test.js',
    previewCommand: 'npm run dev',
    startCommand: 'npm run dev',
    installPolicy: 'locked',
    allowedCommands: ['npm', 'node', 'npx', 'git', 'ls', 'cat', 'pwd'],
    hiddenTests: [],
  }, null, 2),
};

const lines = (value: string) => value.split('\n').map((s) => s.trim()).filter(Boolean);

function parseJsonField(value: string, label: string): any {
  try { return JSON.parse(value || 'null'); } catch { throw new Error(`${label} is not valid JSON`); }
}

export function AdminFeatureDeploymentPage() {
  const [tab, setTab] = useState<'assessments' | 'templates' | 'attempts' | 'analytics'>('assessments');
  const [assessments, setAssessments] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [attemptsData, setAttemptsData] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState<any>(EMPTY_ASSESSMENT);
  const [editingId, setEditingId] = useState<string>('');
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

  const flash = (text: string) => { setMessage(text); setError(''); setTimeout(() => setMessage(''), 5000); };
  const fail = (e: any) => { setError(e?.message || 'Request failed'); setMessage(''); };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [a, t] = await Promise.all([
        featureDeploymentAdminApi.listAssessments(),
        featureDeploymentAdminApi.listTemplates(),
      ]);
      setAssessments(Array.isArray(a) ? a : []);
      setTemplates(Array.isArray(t) ? t : []);
    } catch (e) { fail(e); } finally { setLoading(false); }
  };

  useEffect(() => { loadAll(); }, []);

  const loadAnalytics = async () => {
    try { setAnalytics(await featureDeploymentAdminApi.analytics()); } catch (e) { fail(e); }
  };

  const loadAttempts = async () => {
    try { setAttemptsData(await featureDeploymentAdminApi.listAttempts({ limit: 50 })); } catch (e) { fail(e); }
  };

  const selectTab = (next: typeof tab) => {
    setTab(next);
    if (next === 'analytics') loadAnalytics();
    if (next === 'attempts') loadAttempts();
  };

  const updateField = (key: string, value: any) => setForm((prev: any) => ({ ...prev, [key]: value }));

  const assessmentPayload = () => {
    const criteria = parseJsonField(form.criteriaJson, 'Criteria');
    if (!Array.isArray(criteria)) throw new Error('Criteria must be a JSON array');
    const testConfig = parseJsonField(form.testConfigJson, 'Test configuration') || {};
    const requirements = parseJsonField(form.requirementsJson || '[]', 'Requirements');
    if (!Array.isArray(requirements)) throw new Error('Requirements must be a JSON array');
    return {
      title: form.title,
      description: form.description,
      problemStatement: form.problemStatement,
      existingFunctionality: lines(form.existingFunctionality),
      requiredFeature: form.requiredFeature,
      functionalRequirements: lines(form.functionalRequirements),
      nonFunctionalRequirements: lines(form.nonFunctionalRequirements),
      acceptanceCriteria: lines(form.acceptanceCriteria),
      restrictions: lines(form.restrictions),
      technologyStack: form.technologyStack.split(',').map((s: string) => s.trim()).filter(Boolean),
      difficulty: form.difficulty,
      estimatedMinutes: Number(form.estimatedMinutes) || 120,
      durationMinutes: Number(form.durationMinutes) || 180,
      maxMarks: Number(form.maxMarks) || 100,
      maxAttempts: Number(form.maxAttempts) || 5,
      templateId: form.templateId,
      templateVersion: Number(form.templateVersion) || 1,
      status: editingId ? form.status : 'DRAFT',
      requirements,
      evaluationConfig: {
        criteria,
        maxMarks: Number(form.maxMarks) || 100,
        aiFeedbackEnabled: form.aiFeedbackEnabled !== false,
        passingPercentage: Number(form.passingPercentage) || 40,
      },
      testConfig,
    };
  };

  const startNew = () => {
    setEditingId('');
    setForm({ ...EMPTY_ASSESSMENT, templateId: templates[0]?._id || '' });
    setShowForm(true);
    setPreview(null);
  };

  const startEdit = (a: any) => {
    setEditingId(a._id);
    setForm({
      title: a.title || '',
      description: a.description || '',
      problemStatement: a.problemStatement || '',
      existingFunctionality: (a.existingFunctionality || []).join('\n'),
      requiredFeature: a.requiredFeature || '',
      functionalRequirements: (a.functionalRequirements || []).join('\n'),
      nonFunctionalRequirements: (a.nonFunctionalRequirements || []).join('\n'),
      acceptanceCriteria: (a.acceptanceCriteria || []).join('\n'),
      restrictions: (a.restrictions || []).join('\n'),
      technologyStack: (a.technologyStack || []).join(', '),
      difficulty: a.difficulty || 'Intermediate',
      estimatedMinutes: a.estimatedMinutes || 120,
      durationMinutes: a.durationMinutes || 180,
      maxMarks: a.maxMarks || 100,
      maxAttempts: a.maxAttempts || 5,
      templateId: typeof a.templateId === 'string' ? a.templateId : String(a.templateId || ''),
      templateVersion: a.templateVersion || 1,
      requirementsJson: JSON.stringify(a.requirements || [], null, 2),
      criteriaJson: JSON.stringify(a.evaluationConfig?.criteria || DEFAULT_CRITERIA, null, 2),
      testConfigJson: JSON.stringify(a.testConfig || {}, null, 2),
      status: a.status,
      aiFeedbackEnabled: a.evaluationConfig?.aiFeedbackEnabled !== false,
      passingPercentage: a.evaluationConfig?.passingPercentage || 40,
    });
    setShowForm(true);
    setPreview(null);
  };

  const saveAssessment = async () => {
    try {
      const payload = assessmentPayload();
      if (!payload.templateId) throw new Error('Select a project template');
      if (editingId) {
        await featureDeploymentAdminApi.updateAssessment(editingId, payload);
        flash('Assessment updated.');
      } else {
        await featureDeploymentAdminApi.createAssessment(payload);
        flash('Assessment created.');
      }
      setShowForm(false);
      await loadAll();
    } catch (e) { fail(e); }
  };

  const runAction = async (label: string, action: () => Promise<any>) => {
    try { await action(); flash(label); await loadAll(); } catch (e) { fail(e); }
  };

  const removeAssessment = async (id: string) => {
    if (!window.confirm('Delete this assessment?')) return;
    await runAction('Assessment deleted.', () => featureDeploymentAdminApi.deleteAssessment(id));
  };

  const showPreview = async (id: string) => {
    try { setPreview(await featureDeploymentAdminApi.previewAssessment(id)); } catch (e) { fail(e); }
  };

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
      const created = await featureDeploymentAdminApi.uploadTemplate(fd);
      flash(`Template uploaded: ${created.name}. Validate it before publishing.`);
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
      const created = await featureDeploymentAdminApi.importGitTemplate({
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
      const t = await featureDeploymentAdminApi.getTemplate(id);
      setTemplateBrowser(t);
      setSelectedTemplateFile(t.files?.[0]?.path || '');
    } catch (e) { fail(e); }
  };

  const editTemplate = async (t: any) => {
    const name = window.prompt('Template name', t.name || '');
    if (name === null) return;
    const description = window.prompt('Description', t.description || '');
    if (description === null) return;
    const buildCommand = window.prompt('Build command', t.buildCommand || 'npm run build');
    if (buildCommand === null) return;
    const testCommand = window.prompt('Test command', t.testCommand || 'npm test');
    if (testCommand === null) return;
    await runAction('Template updated.', () => featureDeploymentAdminApi.updateTemplate(t._id, {
      name, description,
      buildCommand,
      testCommand,
      previewCommand: t.previewCommand || 'npm run dev',
      startCommand: t.startCommand || 'npm run dev',
      technologyStack: t.technologyStack || [],
      allowedCommands: t.allowedCommands || ['npm', 'node', 'npx', 'git', 'ls', 'cat', 'pwd'],
    }));
  };

  const inspectAttempt = async (id: string) => {
    try { setAttemptDetail(await featureDeploymentAdminApi.getAttempt(id)); } catch (e) { fail(e); }
  };

  const selectedTemplateFileData = useMemo(() => {
    return templateBrowser?.files?.find((f: any) => f.path === selectedTemplateFile);
  }, [templateBrowser, selectedTemplateFile]);

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Admin · Feature Deployment</h1>
          <p className="text-sm text-muted-foreground">Manage templates, assessments, hidden tests, attempts, and analytics.</p>
        </div>
        <button
          className="rounded-md border px-3 py-2 text-sm hover:bg-muted"
          onClick={async () => {
            if (!window.confirm('Seed or refresh the eight sample projects and validate their starter tests?')) return;
            try {
              setLoading(true);
              const res = await featureDeploymentAdminApi.seed();
              flash(`Seed complete: ${res.templates?.length || 0} templates, ${res.assessments?.length || 0} assessments, ${res.failures?.length || 0} failures.`);
              await loadAll();
            } catch (e) { fail(e); } finally { setLoading(false); }
          }}
        >Seed sample assessments</button>
      </div>

      {message && <div className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
      {error && <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <div className="flex gap-1 border-b">
        {([['assessments', 'Assessments'], ['templates', 'Project Templates'], ['attempts', 'Attempts'], ['analytics', 'Analytics']] as Array<[typeof tab, string]>).map(([key, label]) => (
          <button key={key} onClick={() => selectTab(key)} className={`border-b-2 px-4 py-2 text-sm ${tab === key ? 'border-primary font-medium' : 'border-transparent text-muted-foreground'}`}>{label}</button>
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
                <label className="text-sm">Title<input className="mt-1 w-full rounded border bg-background px-2 py-1.5" value={form.title} onChange={(e) => updateField('title', e.target.value)} /></label>
                <label className="text-sm">Template<select className="mt-1 w-full rounded border bg-background px-2 py-1.5" value={form.templateId} onChange={(e) => updateField('templateId', e.target.value)}>
                  <option value="">Select template</option>
                  {templates.map((t) => <option key={t._id} value={t._id}>{t.name} ({t.status})</option>)}
                </select></label>
                <label className="text-sm md:col-span-2">Description<textarea rows={2} className="mt-1 w-full rounded border bg-background px-2 py-1.5" value={form.description} onChange={(e) => updateField('description', e.target.value)} /></label>
                <label className="text-sm md:col-span-2">Problem statement<textarea rows={3} className="mt-1 w-full rounded border bg-background px-2 py-1.5" value={form.problemStatement} onChange={(e) => updateField('problemStatement', e.target.value)} /></label>
                <label className="text-sm md:col-span-2">Required feature<textarea rows={2} className="mt-1 w-full rounded border bg-background px-2 py-1.5" value={form.requiredFeature} onChange={(e) => updateField('requiredFeature', e.target.value)} /></label>
                {[
                  ['existingFunctionality', 'Existing functionality (one per line)'],
                  ['functionalRequirements', 'Functional requirements (one per line)'],
                  ['nonFunctionalRequirements', 'Non-functional requirements (one per line)'],
                  ['acceptanceCriteria', 'Acceptance criteria (one per line)'],
                  ['restrictions', 'Restrictions and submission rules (one per line)'],
                ].map(([key, label]) => (
                  <label key={key} className="text-sm md:col-span-2">{label}<textarea rows={3} className="mt-1 w-full rounded border bg-background px-2 py-1.5" value={form[key]} onChange={(e) => updateField(key, e.target.value)} /></label>
                ))}
                <label className="text-sm">Technology stack (comma separated)<input className="mt-1 w-full rounded border bg-background px-2 py-1.5" value={form.technologyStack} onChange={(e) => updateField('technologyStack', e.target.value)} /></label>
                <label className="text-sm">Difficulty<select className="mt-1 w-full rounded border bg-background px-2 py-1.5" value={form.difficulty} onChange={(e) => updateField('difficulty', e.target.value)}>
                  {['Beginner', 'Intermediate', 'Advanced', 'Expert'].map((d) => <option key={d}>{d}</option>)}
                </select></label>
                <label className="text-sm">Estimated minutes<input type="number" className="mt-1 w-full rounded border bg-background px-2 py-1.5" value={form.estimatedMinutes} onChange={(e) => updateField('estimatedMinutes', e.target.value)} /></label>
                <label className="text-sm">Duration minutes<input type="number" className="mt-1 w-full rounded border bg-background px-2 py-1.5" value={form.durationMinutes} onChange={(e) => updateField('durationMinutes', e.target.value)} /></label>
                <label className="text-sm">Maximum marks<input type="number" className="mt-1 w-full rounded border bg-background px-2 py-1.5" value={form.maxMarks} onChange={(e) => updateField('maxMarks', e.target.value)} /></label>
                <label className="text-sm">Maximum attempts<input type="number" className="mt-1 w-full rounded border bg-background px-2 py-1.5" value={form.maxAttempts} onChange={(e) => updateField('maxAttempts', e.target.value)} /></label>
                <label className="text-sm">Passing percentage<input type="number" className="mt-1 w-full rounded border bg-background px-2 py-1.5" value={form.passingPercentage ?? 40} onChange={(e) => updateField('passingPercentage', e.target.value)} /></label>
                <label className="text-sm">AI feedback<select className="mt-1 w-full rounded border bg-background px-2 py-1.5" value={form.aiFeedbackEnabled === false ? 'off' : 'on'} onChange={(e) => updateField('aiFeedbackEnabled', e.target.value === 'on')}>
                  <option value="on">Enabled</option><option value="off">Disabled</option>
                </select></label>
                <label className="text-sm md:col-span-2">Requirements JSON
                  <textarea rows={5} className="mt-1 w-full rounded border bg-background px-2 py-1.5 font-mono text-xs" value={form.requirementsJson} onChange={(e) => updateField('requirementsJson', e.target.value)} />
                </label>
                <label className="text-sm md:col-span-2">Evaluation criteria JSON (total must equal maximum marks)
                  <textarea rows={5} className="mt-1 w-full rounded border bg-background px-2 py-1.5 font-mono text-xs" value={form.criteriaJson} onChange={(e) => updateField('criteriaJson', e.target.value)} />
                </label>
                <label className="text-sm md:col-span-2">Test configuration JSON (includes hiddenTests; hidden from candidates)
                  <textarea rows={7} className="mt-1 w-full rounded border bg-background px-2 py-1.5 font-mono text-xs" value={form.testConfigJson} onChange={(e) => updateField('testConfigJson', e.target.value)} />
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
                    <div className="text-xs text-muted-foreground">{a.difficulty} · {a.maxMarks} marks · {a.durationMinutes} min · v{a.version} · {a.status}</div>
                    <div className="mt-1 text-xs text-muted-foreground">Requirements: {a.requirements?.length || 0} · Hidden tests: {a.testConfig?.hiddenTests?.length || 0}</div>
                  </div>
                  <div className="flex flex-wrap gap-1 text-xs">
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => startEdit(a)}>Edit</button>
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => showPreview(a._id)}>Preview</button>
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => runAction('Assessment published.', () => featureDeploymentAdminApi.publishAssessment(a._id))}>Publish</button>
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => runAction('Assessment unpublished.', () => featureDeploymentAdminApi.unpublishAssessment(a._id))}>Unpublish</button>
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => runAction('Assessment archived.', () => featureDeploymentAdminApi.archiveAssessment(a._id))}>Archive</button>
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => runAction('Assessment duplicated.', () => featureDeploymentAdminApi.duplicateAssessment(a._id))}>Duplicate</button>
                    <button className="rounded border px-2 py-1 text-red-600 hover:bg-muted" onClick={() => removeAssessment(a._id)}>Delete</button>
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
              <p className="mb-2 text-xs text-muted-foreground">Only HTTPS URLs from approved hosts are allowed (default: github.com). Set FD_GIT_ALLOWED_HOSTS to change this.</p>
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
                    <div className="text-xs text-muted-foreground">{t.technologyStack?.join(', ')} · {t.files?.length || 0} files · v{t.version} · {t.status}</div>
                    <div className="text-xs text-muted-foreground">Build: {t.buildCommand} · Test: {t.testCommand}</div>
                    <div className="text-xs text-muted-foreground">Baseline checks: {t.baselineTestResults?.valid ? `passed (${t.baselineTestResults.checkedAt || 'validated'})` : 'not passed'}</div>
                  </div>
                  <div className="flex flex-wrap gap-1 text-xs">
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => openTemplateBrowser(t._id)}>View files</button>
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => editTemplate(t)}>Edit metadata</button>
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => runAction('Template validated.', () => featureDeploymentAdminApi.validateTemplate(t._id))}>Validate</button>
                    <button className="rounded border px-2 py-1 hover:bg-muted" onClick={() => runAction('Template published.', () => featureDeploymentAdminApi.publishTemplate(t._id))}>Publish</button>
                    <button className="rounded border px-2 py-1 text-red-600 hover:bg-muted" onClick={async () => { if (window.confirm(`Delete template ${t.name}?`)) await runAction('Template deleted.', () => featureDeploymentAdminApi.deleteTemplate(t._id)); }}>Delete</button>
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
              <thead className="bg-muted/60"><tr><th className="p-2">Attempt</th><th className="p-2">User</th><th className="p-2">Assessment</th><th className="p-2">Status</th><th className="p-2">Score</th><th className="p-2">Submitted</th><th className="p-2" /></tr></thead>
              <tbody>
                {(attemptsData?.attempts || []).map((a: any) => (
                  <tr key={a._id} className="border-t">
                    <td className="p-2 font-mono text-xs">{String(a._id).slice(-8)}</td>
                    <td className="p-2 font-mono text-xs">{a.userId}</td>
                    <td className="p-2">{a.snapshot?.assessment?.title || a.assessmentId}</td>
                    <td className="p-2">{a.status}</td>
                    <td className="p-2">{a.score ?? '—'}</td>
                    <td className="p-2 text-xs">{a.submittedAt ? new Date(a.submittedAt).toLocaleString() : '—'}</td>
                    <td className="p-2"><button className="rounded border px-2 py-1 text-xs hover:bg-muted" onClick={() => inspectAttempt(a._id)}>Inspect</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {attemptsData && (attemptsData.attempts || []).length === 0 && <div className="text-sm text-muted-foreground">No attempts yet.</div>}
          {attemptDetail && (
            <div className="rounded-xl border bg-card p-4">
              <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Attempt inspection</h2><button className="rounded border px-2 py-1 text-xs" onClick={() => setAttemptDetail(null)}>Close</button></div>
              <div className="mb-2 text-sm">Score: {attemptDetail.attempt?.score ?? '—'} · Status: {attemptDetail.attempt?.status}</div>
              {attemptDetail.evaluation && (
                <div className="mb-2 grid gap-2 md:grid-cols-2 text-xs">
                  {(attemptDetail.evaluation.criterionScores || []).map((c: any) => <div key={c.key} className="rounded border p-2">{c.label}: {c.earned}/{c.maxMarks} — {c.detail}</div>)}
                </div>
              )}
              <pre className="max-h-96 overflow-auto rounded bg-muted p-3 text-xs">{JSON.stringify({ hiddenResult: attemptDetail.evaluation?.hiddenResult, acceptanceResults: attemptDetail.evaluation?.acceptanceResults, changes: attemptDetail.attempt?.changeSummary, files: attemptDetail.attempt?.files?.map((f: any) => f.path) }, null, 2)}</pre>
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
                  ['Assessments', `${analytics.totals?.publishedAssessments ?? 0} published / ${analytics.totals?.totalAssessments ?? 0}`],
                  ['Attempts', `${analytics.totals?.completedAttempts ?? 0} completed / ${analytics.totals?.totalAttempts ?? 0}`],
                  ['Completion rate', analytics.totals?.completionRate == null ? '—' : `${Math.round(analytics.totals.completionRate * 100)}%`],
                  ['Average score', analytics.totals?.averagePercentage == null ? '—' : `${Math.round(analytics.totals.averagePercentage)}%`],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl border bg-card p-4"><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 text-xl font-bold">{value}</div></div>
                ))}
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border bg-card p-4">
                  <h2 className="mb-2 font-semibold">Most failed requirements</h2>
                  {(analytics.mostFailedRequirements || []).length === 0 ? <div className="text-sm text-muted-foreground">No failed requirements yet.</div> : (
                    <ul className="space-y-1 text-sm">{analytics.mostFailedRequirements.map((r: any) => <li key={r.requirementId} className="flex justify-between gap-2"><span>{r.title}</span><span className="text-muted-foreground">{r.failed} failures</span></li>)}</ul>
                  )}
                </div>
                <div className="rounded-xl border bg-card p-4">
                  <h2 className="mb-2 font-semibold">Regression failures</h2>
                  <div className="text-3xl font-bold">{analytics.regressionFailureCount ?? 0}</div>
                  <p className="mt-1 text-xs text-muted-foreground">Evaluations where baseline regression tests failed.</p>
                </div>
                <div className="rounded-xl border bg-card p-4">
                  <h2 className="mb-2 font-semibold">Technology performance</h2>
                  {(analytics.technologyPerformance || []).length === 0 ? <div className="text-sm text-muted-foreground">No data.</div> : (
                    <ul className="space-y-1 text-sm">{analytics.technologyPerformance.map((t: any) => <li key={t.technology} className="flex justify-between gap-2"><span>{t.technology}</span><span>{t.attempts} attempts · avg {t.averagePercentage == null ? '—' : `${Math.round(t.averagePercentage)}%`}</span></li>)}</ul>
                  )}
                </div>
                <div className="rounded-xl border bg-card p-4">
                  <h2 className="mb-2 font-semibold">User performance</h2>
                  {(analytics.userPerformance || []).length === 0 ? <div className="text-sm text-muted-foreground">No data.</div> : (
                    <div className="max-h-64 overflow-auto"><table className="w-full text-left text-xs"><thead><tr><th>User</th><th>Attempts</th><th>Completed</th><th>Best</th><th>Avg</th></tr></thead><tbody>{(analytics.userPerformance || []).map((u: any) => <tr key={u.userId}><td className="font-mono">{String(u.userId).slice(-8)}</td><td>{u.attempts}</td><td>{u.completed}</td><td>{u.bestScore ?? '—'}</td><td>{u.averagePercentage == null ? '—' : `${Math.round(u.averagePercentage)}%`}</td></tr>)}</tbody></table></div>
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
export default AdminFeatureDeploymentPage;
