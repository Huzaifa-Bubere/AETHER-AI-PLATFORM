import { useEffect, useMemo, useState } from 'react';
import {
  Archive, BarChart3, Copy, Database, Eye, FileJson, PlayCircle, Plus, RefreshCw, Save,
  Send, Table2, Trash2, Upload,
} from 'lucide-react';
import { databaseAdminApi } from '../services/databaseRound';
import {
  DB_CATEGORIES, DB_DIFFICULTIES, DB_ENGINE_LABELS, DB_TYPES, addColumnToTable, addTableToVisual,
  buildVisualFromSchema, generateTableSql, normalizeVisualSchema, parseSqlSchema, removeColumnFromTable,
  removeTableFromVisual, updateColumnInVisual, updateTableInVisual,
} from '../utils';

const EMPTY_FORM: any = {
  title: '', description: '', category: 'SQL Query Writing', difficulty: 'Beginner', databaseEngine: 'sqlite', sqlDialect: 'sqlite',
  durationMinutes: 60, maxMarks: 100, maxAttempts: 5, availableFrom: '', availableUntil: '',
  problemStatement: '', businessScenario: '', instructions: '', inputRequirements: '', constraints: '',
  expectedOutputColumns: '[]', hints: '[]', exampleQueries: '[]', starterQuery: '', allowedOperations: 'SELECT',
  publicTests: '[]', hiddenTests: '[]',
  initialQuery: '', requiredIndexes: '', expectedBehavior: '', performanceWeight: 0.1,
  requiredEntities: '[]', optionalEntities: '[]', requiredRelationships: '[]', requiredConstraints: '[]',
  designRequiredIndexes: '[]', hiddenRules: '[]', normalizationLevel: '3NF',
  initialTables: '[]', functionalDependencies: '[]', normalizationRequiredTables: '[]',
  normalizationRequiredRelationships: '[]', normalizationRequiredConstraints: '[]', normalizationRequiredIndexes: '[]',
  normalizationHiddenRules: '[]', targetNormalForm: '3NF',
  criteria: [] as Array<{ key: string; label: string; maxMarks: number }>,
  passingPercentage: 40, aiFeedbackEnabled: true, comparisonOrdered: false, comparisonColumnNames: true, numericTolerance: 0,
  initialDataset: '{\n  "tables": {}\n}',
};

function jsonString(value: any, fallback: any = []): string {
  try {
    if (value === undefined || value === null) return JSON.stringify(fallback, null, 2);
    return JSON.stringify(value, null, 2);
  } catch {
    return JSON.stringify(fallback, null, 2);
  }
}

function lines(value: any): string {
  return Array.isArray(value) ? value.join('\n') : String(value || '');
}

function parseJson(value: string, label: string, fallback: any) {
  if (!String(value || '').trim()) return fallback;
  try { return JSON.parse(value); } catch { throw new Error(`${label} is not valid JSON`); }
}

function toLocalInput(value: any): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formFromAssessment(a: any): any {
  const schema = a.schema || a.databaseSchema || { name: 'assessment_db', tables: [] };
  const visual = buildVisualFromSchema(schema);
  return {
    ...EMPTY_FORM,
    title: a.title || '', description: a.description || '', category: a.category || 'SQL Query Writing', difficulty: a.difficulty || 'Beginner',
    databaseEngine: a.databaseEngine || 'sqlite', sqlDialect: a.sqlDialect || a.databaseEngine || 'sqlite',
    durationMinutes: a.durationMinutes || 60, maxMarks: a.maxMarks || 100, maxAttempts: a.maxAttempts || 5,
    availableFrom: toLocalInput(a.availableFrom), availableUntil: toLocalInput(a.availableUntil),
    problemStatement: a.problemStatement || '', businessScenario: a.businessScenario || '',
    instructions: lines(a.instructions), inputRequirements: lines(a.inputRequirements), constraints: lines(a.constraints),
    expectedOutputColumns: jsonString(a.expectedOutputColumns || []), hints: jsonString(a.hints || []), exampleQueries: jsonString(a.exampleQueries || []),
    starterQuery: a.starterQuery || '', allowedOperations: (a.allowedOperations || ['SELECT']).join(', '),
    publicTests: jsonString(a.testConfig?.publicTests || []), hiddenTests: jsonString(a.testConfig?.hiddenTests || []),
    initialQuery: a.optimizationConfig?.initialQuery || a.starterQuery || '',
    requiredIndexes: lines(a.optimizationConfig?.requiredIndexes || []),
    expectedBehavior: a.optimizationConfig?.expectedBehavior || '',
    performanceWeight: a.optimizationConfig?.performanceWeight ?? 0.1,
    requiredEntities: jsonString(a.designConfig?.requiredEntities || []), optionalEntities: jsonString(a.designConfig?.optionalEntities || []),
    requiredRelationships: jsonString(a.designConfig?.requiredRelationships || []), requiredConstraints: jsonString(a.designConfig?.requiredConstraints || []),
    designRequiredIndexes: jsonString(a.designConfig?.requiredIndexes || []), hiddenRules: jsonString(a.designConfig?.hiddenRules || []),
    normalizationLevel: a.designConfig?.normalizationLevel || '3NF',
    initialTables: jsonString(a.normalizationConfig?.initialTables || []), functionalDependencies: jsonString(a.normalizationConfig?.functionalDependencies || []),
    normalizationRequiredTables: jsonString(a.normalizationConfig?.requiredTables || []),
    normalizationRequiredRelationships: jsonString(a.normalizationConfig?.requiredRelationships || []),
    normalizationRequiredConstraints: jsonString(a.normalizationConfig?.requiredConstraints || []),
    normalizationRequiredIndexes: jsonString(a.normalizationConfig?.requiredIndexes || []),
    normalizationHiddenRules: jsonString(a.normalizationConfig?.hiddenValidationRules || []),
    targetNormalForm: a.normalizationConfig?.targetNormalForm || '3NF',
    criteria: (a.evaluationConfig?.criteria || []).map((c: any) => ({ key: c.key, label: c.label, maxMarks: c.maxMarks })),
    passingPercentage: a.evaluationConfig?.passingPercentage ?? 40,
    aiFeedbackEnabled: a.evaluationConfig?.aiFeedbackEnabled !== false,
    comparisonOrdered: Boolean(a.evaluationConfig?.comparison?.ordered),
    comparisonColumnNames: a.evaluationConfig?.comparison?.columnNames !== false,
    numericTolerance: Number(a.evaluationConfig?.comparison?.numericTolerance) || 0,
    initialDataset: jsonString(a.initialDataset || { tables: {} }, { tables: {} }),
    _visual: normalizeVisualSchema(visual),
    _status: a.status,
    _version: a.version,
  };
}

export function AdminDatabasePage() {
  const [tab, setTab] = useState<'assessments' | 'builder' | 'schemas' | 'datasets' | 'attempts' | 'analytics'>('assessments');
  const [builderTab, setBuilderTab] = useState<'basic' | 'problem' | 'schema' | 'tests' | 'config' | 'evaluation'>('basic');
  const [assessments, setAssessments] = useState<any[]>([]);
  const [schemaTemplates, setSchemaTemplates] = useState<any[]>([]);
  const [datasets, setDatasets] = useState<any[]>([]);
  const [attempts, setAttempts] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [selectedId, setSelectedId] = useState('');
  const [form, setForm] = useState<any>(EMPTY_FORM);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [attemptDetail, setAttemptDetail] = useState<any>(null);
  const [importSql, setImportSql] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [sqlImportText, setSqlImportText] = useState('');
  const [datasetForm, setDatasetForm] = useState({ name: '', visibility: 'public', tables: '{\n  "tables": {}\n}' });

  const selected = assessments.find((a) => String(a._id) === selectedId);
  const visual: any = form._visual || { name: 'assessment_db', tables: [], relationships: [] };

  const flash = (msg: string) => { setNotice(msg); setError(''); setTimeout(() => setNotice((c) => (c === msg ? '' : c)), 5000); };
  const fail = (e: any) => { setError(e?.message || String(e) || 'Request failed'); setNotice(''); };

  const loadList = async () => {
    setLoading(true);
    try {
      const [list, schemas, sets] = await Promise.all([
        databaseAdminApi.listAssessments({}),
        databaseAdminApi.listSchemas().catch(() => []),
        databaseAdminApi.listDatasets().catch(() => []),
      ]);
      setAssessments(Array.isArray(list) ? list : []);
      setSchemaTemplates(Array.isArray(schemas) ? schemas : []);
      setDatasets(Array.isArray(sets) ? sets : []);
    } catch (e: any) { fail(e); } finally { setLoading(false); }
  };

  useEffect(() => { void loadList(); }, []);

  const loadAttempts = async () => {
    try { const data = await databaseAdminApi.listAttempts({ limit: 50 }); setAttempts(data.attempts || []); } catch (e: any) { fail(e); }
  };
  const loadAnalytics = async () => {
    try { setAnalytics(await databaseAdminApi.analytics()); } catch (e: any) { fail(e); }
  };

  const switchTab = (next: typeof tab) => {
    setTab(next);
    if (next === 'attempts') void loadAttempts();
    if (next === 'analytics') void loadAnalytics();
  };

  const openEditor = async (id: string) => {
    setBusy('Loading assessment...');
    setError('');
    try {
      const a = await databaseAdminApi.getAssessment(id);
      setSelectedId(String(a._id));
      setForm(formFromAssessment(a));
      setBuilderTab('basic');
      setTab('builder');
    } catch (e: any) { fail(e); } finally { setBusy(''); }
  };

  const newAssessment = async () => {
    const title = window.prompt('New assessment title:');
    if (!title) return;
    const category = window.prompt(`Category (one of: ${DB_CATEGORIES.join(', ')})`, 'SQL Query Writing') || 'SQL Query Writing';
    setBusy('Creating draft...');
    try {
      const created = await databaseAdminApi.createAssessment({ title, category, difficulty: 'Beginner', databaseEngine: 'sqlite', sqlDialect: 'sqlite', description: '', problemStatement: '' });
      await loadList();
      setSelectedId(String(created._id));
      setForm(formFromAssessment(created));
      setTab('builder');
      setBuilderTab('basic');
      flash('Draft assessment created.');
    } catch (e: any) { fail(e); } finally { setBusy(''); }
  };

  const buildPayload = (): any => {
    const criteria = (form.criteria || []).map((c: any) => ({ key: String(c.key || '').trim(), label: String(c.label || '').trim() || String(c.key || '').trim(), maxMarks: Number(c.maxMarks) }));
    if (!criteria.length) throw new Error('Add at least one evaluation criterion.');
    const criteriaTotal = criteria.reduce((s: number, c: any) => s + (Number.isFinite(c.maxMarks) ? c.maxMarks : 0), 0);
    if (Math.abs(criteriaTotal - Number(form.maxMarks)) > 0.001) throw new Error(`Criteria total (${criteriaTotal}) must equal maximum marks (${form.maxMarks}).`);
    const schema = { name: visual.name || 'assessment_db', tables: (visual.tables || []).map((t: any) => ({ name: t.name, columns: (t.columns || []).filter((c: any) => String(c.name || '').trim()).map((c: any) => ({
      name: c.name, type: c.type, primaryKey: Boolean(c.primaryKey), notNull: Boolean(c.notNull), unique: Boolean(c.unique),
      defaultValue: c.defaultValue, autoIncrement: Boolean(c.autoIncrement), references: c.references?.table ? c.references : undefined,
    })), indexes: t.indexes || [], constraints: t.constraints || [] })) };
    return {
      title: form.title, description: form.description, category: form.category, difficulty: form.difficulty,
      databaseEngine: form.databaseEngine, sqlDialect: form.sqlDialect, durationMinutes: Number(form.durationMinutes),
      maxMarks: Number(form.maxMarks), maxAttempts: Number(form.maxAttempts),
      availableFrom: form.availableFrom ? new Date(form.availableFrom).toISOString() : null,
      availableUntil: form.availableUntil ? new Date(form.availableUntil).toISOString() : null,
      problemStatement: form.problemStatement, businessScenario: form.businessScenario,
      instructions: String(form.instructions || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
      inputRequirements: String(form.inputRequirements || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
      constraints: String(form.constraints || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
      expectedOutputColumns: parseJson(form.expectedOutputColumns, 'Expected output columns', []),
      hints: parseJson(form.hints, 'Hints', []),
      exampleQueries: parseJson(form.exampleQueries, 'Example queries', []),
      starterQuery: form.starterQuery,
      allowedOperations: String(form.allowedOperations || 'SELECT').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean),
      schema,
      initialDataset: parseJson(form.initialDataset, 'Initial dataset', { tables: {} }),
      testConfig: {
        publicTests: parseJson(form.publicTests, 'Public tests', []),
        hiddenTests: parseJson(form.hiddenTests, 'Hidden tests', []),
      },
      optimizationConfig: {
        initialQuery: form.initialQuery || form.starterQuery,
        requiredIndexes: String(form.requiredIndexes || '').split(/[\n,]/).map((s) => s.trim()).filter(Boolean),
        expectedBehavior: form.expectedBehavior,
        performanceWeight: Number(form.performanceWeight) || 0.1,
      },
      designConfig: {
        requiredEntities: parseJson(form.requiredEntities, 'Required entities', []),
        optionalEntities: parseJson(form.optionalEntities, 'Optional entities', []),
        requiredRelationships: parseJson(form.requiredRelationships, 'Required relationships', []),
        requiredConstraints: parseJson(form.requiredConstraints, 'Required constraints', []),
        requiredIndexes: parseJson(form.designRequiredIndexes, 'Required indexes', []),
        hiddenRules: parseJson(form.hiddenRules, 'Hidden structural rules', []),
        normalizationLevel: form.normalizationLevel,
      },
      normalizationConfig: {
        initialTables: parseJson(form.initialTables, 'Initial normalization tables', []),
        functionalDependencies: parseJson(form.functionalDependencies, 'Functional dependencies', []),
        requiredTables: parseJson(form.normalizationRequiredTables, 'Required decomposed tables', []),
        requiredRelationships: parseJson(form.normalizationRequiredRelationships, 'Normalization relationships', []),
        requiredConstraints: parseJson(form.normalizationRequiredConstraints, 'Normalization constraints', []),
        requiredIndexes: parseJson(form.normalizationRequiredIndexes, 'Normalization required indexes', []),
        hiddenValidationRules: parseJson(form.normalizationHiddenRules, 'Normalization hidden rules', []),
        targetNormalForm: form.targetNormalForm,
      },
      evaluationConfig: {
        criteria,
        passingPercentage: Number(form.passingPercentage),
        aiFeedbackEnabled: Boolean(form.aiFeedbackEnabled),
        comparison: {
          ordered: Boolean(form.comparisonOrdered),
          columnNames: Boolean(form.comparisonColumnNames),
          numericTolerance: Number(form.numericTolerance) || 0,
          nullsEqual: true,
          caseSensitive: true,
        },
      },
    };
  };

  const save = async () => {
    if (!selectedId) return;
    setBusy('Saving assessment...');
    setError('');
    try {
      const payload = buildPayload();
      const updated = await databaseAdminApi.updateAssessment(selectedId, payload);
      setForm(formFromAssessment(updated));
      await loadList();
      flash(`Saved version ${updated.version}.`);
    } catch (e: any) { fail(e); } finally { setBusy(''); }
  };

  const action = async (label: string, fn: () => Promise<any>) => {
    setBusy(label);
    setError('');
    try {
      const res = await fn();
      await loadList();
      if (selectedId) {
        const fresh = await databaseAdminApi.getAssessment(selectedId).catch(() => null);
        if (fresh) setForm(formFromAssessment(fresh));
      }
      flash(res?.message || `${label} complete.`);
      return res;
    } catch (e: any) { fail(e); } finally { setBusy(''); }
  };

  const showPreview = async () => {
    if (!selectedId) return;
    setBusy('Loading preview...');
    try { setPreview(await databaseAdminApi.previewAssessment(selectedId)); } catch (e: any) { fail(e); } finally { setBusy(''); }
  };

  const updateVisual = (next: any) => setForm((prev: any) => ({ ...prev, _visual: normalizeVisualSchema(next) }));

  const applySqlImport = () => {
    try {
      const imported = parseSqlSchema(sqlImportText);
      if (!imported.tables.length) throw new Error('No CREATE TABLE statements found.');
      updateVisual({ ...imported, name: visual.name || imported.name });
      setShowImport(false);
      setSqlImportText('');
      flash(`Imported ${imported.tables.length} table(s) from SQL.`);
    } catch (e: any) { fail(e); }
  };

  const addPublicTemplate = () => {
    try {
      const arr = parseJson(form.publicTests, 'Public tests', []);
      arr.push({ id: `public-${arr.length + 1}`, name: `Public test ${arr.length + 1}`, visibility: 'public', marks: 1, expected: { columns: [], rows: [] } });
      setForm((p: any) => ({ ...p, publicTests: jsonString(arr) }));
    } catch (e: any) { fail(e); }
  };
  const addHiddenTemplate = () => {
    try {
      const arr = parseJson(form.hiddenTests, 'Hidden tests', []);
      arr.push({ id: `hidden-${arr.length + 1}`, name: `Hidden test ${arr.length + 1}`, marks: 2, dataset: { tables: {} }, expected: { columns: [], rows: [] } });
      setForm((p: any) => ({ ...p, hiddenTests: jsonString(arr) }));
    } catch (e: any) { fail(e); }
  };

  const criteriaTotal = useMemo(() => (form.criteria || []).reduce((s: number, c: any) => s + Number(c.maxMarks || 0), 0), [form.criteria]);

  const saveSchemaTemplate = async () => {
    const name = window.prompt('Schema template name:', visual.name || 'New schema template');
    if (!name) return;
    setBusy('Saving schema template...');
    try {
      const schema = { name: visual.name, tables: visual.tables.map((t: any) => ({ name: t.name, columns: t.columns, indexes: t.indexes, constraints: t.constraints })) };
      await databaseAdminApi.createSchema({ name, description: `Saved from ${form.title}`, databaseEngine: form.databaseEngine, sqlDialect: form.sqlDialect, schema });
      await loadList();
      flash('Schema template saved.');
    } catch (e: any) { fail(e); } finally { setBusy(''); }
  };

  const createDataset = async () => {
    try {
      const parsed = parseJson(datasetForm.tables, 'Dataset tables', {});
      const tables = parsed.tables && typeof parsed.tables === 'object' ? parsed.tables : parsed;
      await databaseAdminApi.createDataset({ name: datasetForm.name, visibility: datasetForm.visibility, tables, databaseEngine: 'sqlite' });
      setDatasetForm({ name: '', visibility: 'public', tables: '{\n  "tables": {}\n}' });
      await loadList();
      flash('Dataset created.');
    } catch (e: any) { fail(e); }
  };

  const createSchemaTemplate = async () => {
    setBusy('Creating schema template...');
    try {
      const schema = parseJson(importSql, 'Schema JSON', { tables: [] });
      const name = window.prompt('Schema template name:', schema.name || 'Schema template');
      if (!name) { setBusy(''); return; }
      await databaseAdminApi.createSchema({ name, schema, databaseEngine: 'sqlite', sqlDialect: 'sqlite' });
      setImportSql('');
      await loadList();
      flash('Schema template created.');
    } catch (e: any) { fail(e); } finally { setBusy(''); }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Database Round Admin</h1>
          <p className="mt-1 text-muted-foreground">Manage SQL assessments, schemas, datasets, hidden tests, evaluation rules, and analytics.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => void action('Seeding sample assessments', () => databaseAdminApi.seed().then((r) => ({ ...r, message: `Seeded ${r.assessments?.length || 0} assessments${r.failures?.length ? `, ${r.failures.length} failed` : ''}` })))} disabled={!!busy} className="flex items-center gap-1 rounded-md border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50"><RefreshCw className="h-4 w-4" /> Seed 15 samples</button>
          <button onClick={newAssessment} disabled={!!busy} className="flex items-center gap-1 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-50"><Plus className="h-4 w-4" /> New assessment</button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 border-b">
        {([
          ['assessments', 'Assessments'], ['builder', 'Assessment Editor'], ['schemas', 'Schema Templates'], ['datasets', 'Datasets'], ['attempts', 'Attempts'], ['analytics', 'Analytics'],
        ] as Array<[typeof tab, string]>).map(([key, label]) => (
          <button key={key} onClick={() => switchTab(key)} className={`border-b-2 px-3 py-2 text-sm ${tab === key ? 'border-primary font-semibold text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{label}</button>
        ))}
      </div>

      {notice && <div className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
      {error && <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {busy && <div className="rounded-md border bg-muted p-2 text-xs text-muted-foreground">{busy}</div>}

      {tab === 'assessments' && (
        <div className="space-y-3">
          {loading && <div className="text-muted-foreground">Loading assessments...</div>}
          <div className="overflow-auto rounded-lg border bg-card">
            <table className="min-w-full text-sm">
              <thead className="bg-muted text-left text-xs">
                <tr><th className="p-2">Title</th><th className="p-2">Category</th><th className="p-2">Difficulty</th><th className="p-2">Engine</th><th className="p-2">Status</th><th className="p-2">Ver</th><th className="p-2">Tests (pub/hid)</th><th className="p-2">Actions</th></tr>
              </thead>
              <tbody>
                {assessments.map((a) => (
                  <tr key={a._id} className="border-t">
                    <td className="p-2 font-medium">{a.title}</td>
                    <td className="p-2 text-xs">{a.category}</td>
                    <td className="p-2 text-xs">{a.difficulty}</td>
                    <td className="p-2 text-xs">{DB_ENGINE_LABELS[a.databaseEngine] || a.databaseEngine}</td>
                    <td className="p-2"><span className={`rounded px-2 py-0.5 text-xs ${a.status === 'PUBLISHED' ? 'bg-emerald-100 text-emerald-800' : a.status === 'ARCHIVED' ? 'bg-slate-200 text-slate-700' : 'bg-amber-100 text-amber-800'}`}>{a.status}</span></td>
                    <td className="p-2 text-xs">v{a.version}</td>
                    <td className="p-2 text-xs">{a.publicTestCount ?? 0} / {a.hiddenTestCount ?? 0}</td>
                    <td className="p-2">
                      <div className="flex flex-wrap gap-1">
                        <button onClick={() => openEditor(String(a._id))} className="rounded border px-2 py-1 text-xs hover:bg-muted">Edit</button>
                        {a.status !== 'PUBLISHED' ? <button onClick={() => void action('Publishing', () => databaseAdminApi.publishAssessment(String(a._id)))} className="rounded border px-2 py-1 text-xs text-emerald-700 hover:bg-muted">Publish</button> : <button onClick={() => void action('Unpublishing', () => databaseAdminApi.unpublishAssessment(String(a._id)))} className="rounded border px-2 py-1 text-xs hover:bg-muted">Unpublish</button>}
                        <button onClick={() => void action('Duplicating', () => databaseAdminApi.duplicateAssessment(String(a._id)))} className="rounded p-1 hover:bg-muted" title="Duplicate"><Copy className="h-3.5 w-3.5" /></button>
                        <button onClick={() => { if (window.confirm(`Delete ${a.title}?`)) void action('Deleting', () => databaseAdminApi.deleteAssessment(String(a._id))); }} className="rounded p-1 text-red-600 hover:bg-red-50" title="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!loading && assessments.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">No assessments. Click "Seed 15 samples" or create a new assessment.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'builder' && (
        <div className="space-y-4">
          {!selectedId ? <div className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">Select an assessment from the Assessments tab to edit it.</div> : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3">
                <div>
                  <div className="font-semibold">{form.title || 'Untitled'}</div>
                  <div className="text-xs text-muted-foreground">Status: {form._status} · Version: {form._version} · Criteria total: {criteriaTotal} / {form.maxMarks}</div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button onClick={save} disabled={!!busy} className="flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground disabled:opacity-50"><Save className="h-3.5 w-3.5" /> Save</button>
                  <button onClick={showPreview} disabled={!!busy} className="flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted"><Eye className="h-3.5 w-3.5" /> Candidate preview</button>
                  <button onClick={() => void action('Publishing', () => databaseAdminApi.publishAssessment(selectedId))} disabled={!!busy} className="flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted"><Send className="h-3.5 w-3.5" /> Publish</button>
                  <button onClick={() => void action('Unpublishing', () => databaseAdminApi.unpublishAssessment(selectedId))} disabled={!!busy} className="rounded-md border px-2 py-1.5 text-xs hover:bg-muted">Unpublish</button>
                  <button onClick={() => void action('Archiving', () => databaseAdminApi.archiveAssessment(selectedId))} disabled={!!busy} className="flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted"><Archive className="h-3.5 w-3.5" /> Archive</button>
                  <button onClick={() => void action('Duplicating', () => databaseAdminApi.duplicateAssessment(selectedId))} disabled={!!busy} className="rounded-md border px-2 py-1.5 text-xs hover:bg-muted">Duplicate</button>
                  <button onClick={() => { if (window.confirm('Delete this assessment?')) void action('Deleting', async () => { await databaseAdminApi.deleteAssessment(selectedId); setSelectedId(''); setForm(EMPTY_FORM); setTab('assessments'); return { message: 'Assessment deleted.' }; }); }} disabled={!!busy} className="rounded-md border px-2 py-1.5 text-xs text-red-600 hover:bg-red-50">Delete</button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1 border-b">
                {([
                  ['basic', 'Basic'], ['problem', 'Problem'], ['schema', 'Schema & Dataset'], ['tests', 'Test Cases'], ['config', 'Scoring Config'], ['evaluation', 'Evaluation'],
                ] as Array<[typeof builderTab, string]>).map(([key, label]) => (
                  <button key={key} onClick={() => setBuilderTab(key)} className={`border-b-2 px-3 py-2 text-sm ${builderTab === key ? 'border-primary font-semibold text-primary' : 'border-transparent text-muted-foreground'}`}>{label}</button>
                ))}
              </div>

              {builderTab === 'basic' && (
                <div className="grid gap-3 rounded-lg border bg-card p-4 md:grid-cols-2">
                  <label className="text-sm">Title<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded border bg-background p-2" /></label>
                  <label className="text-sm">Category<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1 w-full rounded border bg-background p-2">{DB_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
                  <label className="text-sm">Difficulty<select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value })} className="mt-1 w-full rounded border bg-background p-2">{DB_DIFFICULTIES.map((d) => <option key={d}>{d}</option>)}</select></label>
                  <label className="text-sm">Database engine<select value={form.databaseEngine} onChange={(e) => setForm({ ...form, databaseEngine: e.target.value, sqlDialect: e.target.value })} className="mt-1 w-full rounded border bg-background p-2">{Object.entries(DB_ENGINE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><span className="text-[11px] text-muted-foreground">Local execution currently supports SQLite. PostgreSQL/MySQL are metadata-only until an external provider is configured.</span></label>
                  <label className="text-sm">SQL dialect<select value={form.sqlDialect} onChange={(e) => setForm({ ...form, sqlDialect: e.target.value })} className="mt-1 w-full rounded border bg-background p-2">{Object.entries(DB_ENGINE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                  <label className="text-sm">Duration (minutes)<input type="number" min={1} max={480} value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })} className="mt-1 w-full rounded border bg-background p-2" /></label>
                  <label className="text-sm">Maximum marks<input type="number" min={1} max={1000} value={form.maxMarks} onChange={(e) => setForm({ ...form, maxMarks: e.target.value })} className="mt-1 w-full rounded border bg-background p-2" /></label>
                  <label className="text-sm">Attempt limit<input type="number" min={1} max={20} value={form.maxAttempts} onChange={(e) => setForm({ ...form, maxAttempts: e.target.value })} className="mt-1 w-full rounded border bg-background p-2" /></label>
                  <label className="text-sm">Available from<input type="datetime-local" value={form.availableFrom} onChange={(e) => setForm({ ...form, availableFrom: e.target.value })} className="mt-1 w-full rounded border bg-background p-2" /></label>
                  <label className="text-sm">Available until<input type="datetime-local" value={form.availableUntil} onChange={(e) => setForm({ ...form, availableUntil: e.target.value })} className="mt-1 w-full rounded border bg-background p-2" /></label>
                  <label className="text-sm md:col-span-2">Short description<textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1 h-20 w-full rounded border bg-background p-2" /></label>
                  <label className="text-sm">Starter SQL query<textarea value={form.starterQuery} onChange={(e) => setForm({ ...form, starterQuery: e.target.value })} className="mt-1 h-32 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                  <label className="text-sm">Allowed SQL operations (comma separated)<input value={form.allowedOperations} onChange={(e) => setForm({ ...form, allowedOperations: e.target.value })} className="mt-1 w-full rounded border bg-background p-2 font-mono text-xs" placeholder="SELECT, CREATE, ALTER, INDEX, TRANSACTION" /><span className="text-[11px] text-muted-foreground">Writing/optimization types are always forced to read-only by the backend. Design/normalization can allow DDL.</span></label>
                </div>
              )}

              {builderTab === 'problem' && (
                <div className="grid gap-3 rounded-lg border bg-card p-4">
                  <label className="text-sm">Problem statement<textarea value={form.problemStatement} onChange={(e) => setForm({ ...form, problemStatement: e.target.value })} className="mt-1 h-32 w-full rounded border bg-background p-2" /></label>
                  <label className="text-sm">Business scenario<textarea value={form.businessScenario} onChange={(e) => setForm({ ...form, businessScenario: e.target.value })} className="mt-1 h-20 w-full rounded border bg-background p-2" /></label>
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="text-sm">Instructions (one per line)<textarea value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} className="mt-1 h-28 w-full rounded border bg-background p-2 text-xs" /></label>
                    <label className="text-sm">Input requirements (one per line)<textarea value={form.inputRequirements} onChange={(e) => setForm({ ...form, inputRequirements: e.target.value })} className="mt-1 h-28 w-full rounded border bg-background p-2 text-xs" /></label>
                    <label className="text-sm">Constraints (one per line)<textarea value={form.constraints} onChange={(e) => setForm({ ...form, constraints: e.target.value })} className="mt-1 h-28 w-full rounded border bg-background p-2 text-xs" /></label>
                    <label className="text-sm">Expected output columns (JSON array)<textarea value={form.expectedOutputColumns} onChange={(e) => setForm({ ...form, expectedOutputColumns: e.target.value })} className="mt-1 h-28 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                    <label className="text-sm">Hint configuration (JSON array of id/text/penalty)<textarea value={form.hints} onChange={(e) => setForm({ ...form, hints: e.target.value })} className="mt-1 h-32 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                    <label className="text-sm">Visible example queries (JSON array)<textarea value={form.exampleQueries} onChange={(e) => setForm({ ...form, exampleQueries: e.target.value })} className="mt-1 h-32 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                  </div>
                </div>
              )}

              {builderTab === 'schema' && (
                <div className="space-y-4 rounded-lg border bg-card p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">Visual schema builder</h3>
                    <span className="text-xs text-muted-foreground">Database: {visual.name || 'assessment_db'}</span>
                    <div className="ml-auto flex flex-wrap gap-1.5">
                      <button onClick={() => updateVisual(addTableToVisual(visual))} className="rounded border px-2 py-1 text-xs hover:bg-muted">+ Add table</button>
                      <button onClick={() => setShowImport(true)} className="flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted"><Upload className="h-3.5 w-3.5" /> Import SQL schema</button>
                      <button onClick={saveSchemaTemplate} className="rounded border px-2 py-1 text-xs hover:bg-muted">Save as schema template</button>
                    </div>
                  </div>
                  <div className="grid gap-3 lg:grid-cols-2">
                    {(visual.tables || []).map((t: any) => (
                      <div key={t.id} className="rounded-md border p-3">
                        <div className="mb-2 flex items-center gap-2">
                          <Table2 className="h-4 w-4 text-muted-foreground" />
                          <input value={t.name} onChange={(e) => updateVisual(updateTableInVisual(visual, t.id, { name: e.target.value }))} className="flex-1 rounded border bg-background px-2 py-1 font-mono text-xs" placeholder="table_name" />
                          <button onClick={() => updateVisual(addColumnToTable(visual, t.id))} className="rounded border px-2 py-1 text-xs hover:bg-muted">+ Column</button>
                          <button onClick={() => updateVisual(removeTableFromVisual(visual, t.id))} className="rounded p-1 text-red-600 hover:bg-red-50"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                        <div className="space-y-1">
                          {(t.columns || []).map((c: any) => (
                            <div key={c.id} className="grid grid-cols-[1fr_105px_auto_auto_auto_150px_auto] items-center gap-1 text-[11px]">
                              <input value={c.name} onChange={(e) => updateVisual(updateColumnInVisual(visual, t.id, c.id, { name: e.target.value }))} className="min-w-0 rounded border px-1.5 py-1 font-mono" placeholder="column" />
                              <select value={c.type} onChange={(e) => updateVisual(updateColumnInVisual(visual, t.id, c.id, { type: e.target.value }))} className="rounded border px-1 py-1">{[...new Set([c.type, ...DB_TYPES.map((x) => x.value)])].map((x) => <option key={x} value={x}>{x}</option>)}</select>
                              <label className="flex items-center gap-0.5" title="Primary key"><input type="checkbox" checked={Boolean(c.primaryKey)} onChange={(e) => updateVisual(updateColumnInVisual(visual, t.id, c.id, { primaryKey: e.target.checked }))} />PK</label>
                              <label className="flex items-center gap-0.5" title="Not null"><input type="checkbox" checked={Boolean(c.notNull)} onChange={(e) => updateVisual(updateColumnInVisual(visual, t.id, c.id, { notNull: e.target.checked }))} />NN</label>
                              <label className="flex items-center gap-0.5" title="Unique"><input type="checkbox" checked={Boolean(c.unique)} onChange={(e) => updateVisual(updateColumnInVisual(visual, t.id, c.id, { unique: e.target.checked }))} />UQ</label>
                              <select value={c.references?.table || ''} onChange={(e) => updateVisual(updateColumnInVisual(visual, t.id, c.id, { references: e.target.value ? { table: e.target.value, column: (visual.tables.find((x: any) => x.name === e.target.value)?.columns.find((x: any) => x.primaryKey)?.name) || 'id' } : null }))} className="rounded border px-1 py-1"><option value="">No FK</option>{visual.tables.filter((x: any) => x.id !== t.id).map((x: any) => <option key={x.id} value={x.name}>→ {x.name}</option>)}</select>
                              <button onClick={() => updateVisual(removeColumnFromTable(visual, t.id, c.id))} className="text-red-600"><Trash2 className="h-3 w-3" /></button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                    {(visual.tables || []).length === 0 && <div className="rounded border border-dashed p-4 text-xs text-muted-foreground">No tables yet. Add a table or import CREATE TABLE SQL.</div>}
                  </div>
                  <details>
                    <summary className="cursor-pointer text-xs text-muted-foreground">Preview generated CREATE TABLE SQL</summary>
                    <pre className="mt-2 max-h-64 overflow-auto rounded bg-muted p-2 font-mono text-[11px]">{visual.tables.map((t: any) => generateTableSql(t, form.sqlDialect)).join(';\n')}</pre>
                  </details>
                  <label className="block text-sm">Initial / sample dataset (JSON: {"{ tables: { table_name: [rows...] } }"})<textarea value={form.initialDataset} onChange={(e) => setForm({ ...form, initialDataset: e.target.value })} className="mt-1 h-56 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={async () => { try { const schema = { name: visual.name, tables: visual.tables.map((t: any) => ({ name: t.name, columns: t.columns, indexes: t.indexes })) }; const r = await databaseAdminApi.validateSchema(schema); flash(r.valid ? 'Schema is valid.' : `Schema errors: ${r.errors.join('; ')}`); } catch (e: any) { fail(e); } }} className="rounded border px-3 py-1.5 text-xs hover:bg-muted">Validate schema</button>
                    <button onClick={() => { try { const ds = parseJson(form.initialDataset, 'Initial dataset', { tables: {} }); setDatasetForm({ name: `${form.title} sample dataset`, visibility: 'public', tables: jsonString(ds.tables || ds) }); switchTab('datasets'); flash('Dataset loaded into the Datasets tab. Review and save it there.'); } catch (e: any) { fail(e); } }} className="rounded border px-3 py-1.5 text-xs hover:bg-muted">Copy dataset to Datasets tab</button>
                  </div>
                </div>
              )}

              {builderTab === 'tests' && (
                <div className="space-y-4 rounded-lg border bg-card p-4">
                  <div className="rounded-md border bg-muted/40 p-3 text-xs">
                    Each test supports id, name, marks, visibility (public/hidden), expected <code>{'{ columns, rows }'}</code> or expectedSql, optional dataset <code>{'{ tables: {...} }'}</code> (overrides the initial dataset for that test), optional setupSql, timeoutMs, edgeCase, and comparison <code>{'{ ordered, columnNames, numericTolerance, nullsEqual, caseSensitive }'}</code>. Hidden tests, expected results, and hidden datasets are never sent to candidates.
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between"><h3 className="font-semibold">Public test cases</h3><button onClick={addPublicTemplate} className="rounded border px-2 py-1 text-xs hover:bg-muted">+ Add public test template</button></div>
                    <textarea value={form.publicTests} onChange={(e) => setForm({ ...form, publicTests: e.target.value })} className="h-64 w-full rounded border bg-background p-2 font-mono text-xs" />
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between"><h3 className="font-semibold">Hidden test cases (never shown to candidates)</h3><button onClick={addHiddenTemplate} className="rounded border px-2 py-1 text-xs hover:bg-muted">+ Add hidden test template</button></div>
                    <textarea value={form.hiddenTests} onChange={(e) => setForm({ ...form, hiddenTests: e.target.value })} className="h-80 w-full rounded border bg-background p-2 font-mono text-xs" />
                  </div>
                </div>
              )}

              {builderTab === 'config' && (
                <div className="space-y-4 rounded-lg border bg-card p-4">
                  <section className="space-y-3">
                    <h3 className="font-semibold">Query optimization configuration</h3>
                    <label className="block text-sm">Initial (original / slow / incorrect) query<textarea value={form.initialQuery} onChange={(e) => setForm({ ...form, initialQuery: e.target.value })} className="mt-1 h-32 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                    <div className="grid gap-3 md:grid-cols-3">
                      <label className="text-sm">Required indexes (one per line or comma separated)<textarea value={form.requiredIndexes} onChange={(e) => setForm({ ...form, requiredIndexes: e.target.value })} className="mt-1 h-20 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                      <label className="text-sm md:col-span-2">Expected result behavior / objective<textarea value={form.expectedBehavior} onChange={(e) => setForm({ ...form, expectedBehavior: e.target.value })} className="mt-1 h-20 w-full rounded border bg-background p-2 text-xs" /></label>
                    </div>
                    <label className="block text-sm">Performance score weight<input type="number" step="0.01" min="0" max="1" value={form.performanceWeight} onChange={(e) => setForm({ ...form, performanceWeight: e.target.value })} className="mt-1 w-32 rounded border bg-background p-2" /></label>
                  </section>
                  <section className="space-y-3 border-t pt-4">
                    <h3 className="font-semibold">Database design configuration</h3>
                    <div className="grid gap-3 md:grid-cols-2">
                      <label className="text-sm">Required entities (JSON array: name, aliases, requiredColumns)<textarea value={form.requiredEntities} onChange={(e) => setForm({ ...form, requiredEntities: e.target.value })} className="mt-1 h-32 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                      <label className="text-sm">Optional entities (JSON)<textarea value={form.optionalEntities} onChange={(e) => setForm({ ...form, optionalEntities: e.target.value })} className="mt-1 h-32 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                      <label className="text-sm">Required relationships (JSON: fromTable, fromColumn, toTable, toColumn, type)<textarea value={form.requiredRelationships} onChange={(e) => setForm({ ...form, requiredRelationships: e.target.value })} className="mt-1 h-32 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                      <label className="text-sm">Required constraints (JSON: table, type, column)<textarea value={form.requiredConstraints} onChange={(e) => setForm({ ...form, requiredConstraints: e.target.value })} className="mt-1 h-32 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                      <label className="text-sm">Required indexes (JSON: table, column(s))<textarea value={form.designRequiredIndexes} onChange={(e) => setForm({ ...form, designRequiredIndexes: e.target.value })} className="mt-1 h-24 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                      <label className="text-sm">Hidden structural rules (JSON, server-only)<textarea value={form.hiddenRules} onChange={(e) => setForm({ ...form, hiddenRules: e.target.value })} className="mt-1 h-24 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                    </div>
                    <label className="block text-sm">Normalization requirement<select value={form.normalizationLevel} onChange={(e) => setForm({ ...form, normalizationLevel: e.target.value })} className="mt-1 rounded border bg-background p-2">{['1NF', '2NF', '3NF', 'BCNF'].map((x) => <option key={x}>{x}</option>)}</select></label>
                  </section>
                  <section className="space-y-3 border-t pt-4">
                    <h3 className="font-semibold">Normalization configuration</h3>
                    <div className="grid gap-3 md:grid-cols-2">
                      <label className="text-sm">Initial unnormalized tables (JSON)<textarea value={form.initialTables} onChange={(e) => setForm({ ...form, initialTables: e.target.value })} className="mt-1 h-28 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                      <label className="text-sm">Functional dependencies (JSON: determinant[], dependent[])<textarea value={form.functionalDependencies} onChange={(e) => setForm({ ...form, functionalDependencies: e.target.value })} className="mt-1 h-28 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                      <label className="text-sm">Required decomposed tables (JSON)<textarea value={form.normalizationRequiredTables} onChange={(e) => setForm({ ...form, normalizationRequiredTables: e.target.value })} className="mt-1 h-28 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                      <label className="text-sm">Required relationships (JSON)<textarea value={form.normalizationRequiredRelationships} onChange={(e) => setForm({ ...form, normalizationRequiredRelationships: e.target.value })} className="mt-1 h-28 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                      <label className="text-sm">Required constraints (JSON)<textarea value={form.normalizationRequiredConstraints} onChange={(e) => setForm({ ...form, normalizationRequiredConstraints: e.target.value })} className="mt-1 h-24 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                      <label className="text-sm">Required indexes (JSON)<textarea value={form.normalizationRequiredIndexes} onChange={(e) => setForm({ ...form, normalizationRequiredIndexes: e.target.value })} className="mt-1 h-24 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                      <label className="text-sm">Hidden validation rules (JSON, server-only)<textarea value={form.normalizationHiddenRules} onChange={(e) => setForm({ ...form, normalizationHiddenRules: e.target.value })} className="mt-1 h-24 w-full rounded border bg-background p-2 font-mono text-xs" /></label>
                      <label className="text-sm">Target normal form<select value={form.targetNormalForm} onChange={(e) => setForm({ ...form, targetNormalForm: e.target.value })} className="mt-1 rounded border bg-background p-2">{['1NF', '2NF', '3NF', 'BCNF'].map((x) => <option key={x}>{x}</option>)}</select></label>
                    </div>
                  </section>
                </div>
              )}

              {builderTab === 'evaluation' && (
                <div className="space-y-4 rounded-lg border bg-card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">Criterion-wise marks</h3>
                    <span className={`text-xs ${criteriaTotal === Number(form.maxMarks) ? 'text-emerald-700' : 'text-red-600'}`}>Total: {criteriaTotal} / {form.maxMarks}</span>
                  </div>
                  <div className="space-y-2">
                    {(form.criteria || []).map((c: any, i: number) => (
                      <div key={i} className="grid grid-cols-[1fr_1fr_100px_auto] gap-2">
                        <input value={c.key} onChange={(e) => { const next = [...form.criteria]; next[i] = { ...c, key: e.target.value }; setForm({ ...form, criteria: next }); }} placeholder="key" className="rounded border bg-background px-2 py-1.5 font-mono text-xs" />
                        <input value={c.label} onChange={(e) => { const next = [...form.criteria]; next[i] = { ...c, label: e.target.value }; setForm({ ...form, criteria: next }); }} placeholder="label" className="rounded border bg-background px-2 py-1.5 text-xs" />
                        <input type="number" value={c.maxMarks} onChange={(e) => { const next = [...form.criteria]; next[i] = { ...c, maxMarks: Number(e.target.value) }; setForm({ ...form, criteria: next }); }} className="rounded border bg-background px-2 py-1.5 text-xs" />
                        <button onClick={() => setForm({ ...form, criteria: form.criteria.filter((_: any, j: number) => j !== i) })} className="rounded p-1 text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    ))}
                  </div>
                  <button onClick={() => setForm({ ...form, criteria: [...(form.criteria || []), { key: `criterion_${(form.criteria || []).length + 1}`, label: 'New criterion', maxMarks: 5 }] })} className="rounded border px-2 py-1 text-xs hover:bg-muted">+ Add criterion</button>
                  <div className="grid gap-3 border-t pt-4 md:grid-cols-3">
                    <label className="text-sm">Passing percentage<input type="number" min={0} max={100} value={form.passingPercentage} onChange={(e) => setForm({ ...form, passingPercentage: e.target.value })} className="mt-1 w-full rounded border bg-background p-2" /></label>
                    <label className="text-sm">Numeric tolerance<input type="number" step="0.001" min={0} value={form.numericTolerance} onChange={(e) => setForm({ ...form, numericTolerance: e.target.value })} className="mt-1 w-full rounded border bg-background p-2" /></label>
                    <div className="space-y-2 pt-5 text-sm">
                      <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(form.aiFeedbackEnabled)} onChange={(e) => setForm({ ...form, aiFeedbackEnabled: e.target.checked })} /> AI feedback enabled (advisory only)</label>
                      <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(form.comparisonOrdered)} onChange={(e) => setForm({ ...form, comparisonOrdered: e.target.checked })} /> Require ordered rows by default</label>
                      <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(form.comparisonColumnNames)} onChange={(e) => setForm({ ...form, comparisonColumnNames: e.target.checked })} /> Compare output column names</label>
                    </div>
                  </div>
                  <div className="rounded border bg-muted/40 p-2 text-xs text-muted-foreground">Known criterion keys for automatic scoring: query writing uses queryCorrectness, edgeCases, outputShape, queryQuality. Optimization uses resultEquivalence, executionPlan, indexUsage, performance, queryQuality. Design uses entities, attributes, primaryKeys, relationships, normalization, indexes. Normalization uses tables, primaryKeys, functionalDependencies, referentialIntegrity, redundancy.</div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'schemas' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border bg-card p-4">
            <h3 className="mb-2 font-semibold">Create schema template from JSON</h3>
            <textarea value={importSql} onChange={(e) => setImportSql(e.target.value)} placeholder={'{\n  "name": "shop",\n  "tables": [ ... ]\n}'} className="h-64 w-full rounded border bg-background p-2 font-mono text-xs" />
            <button onClick={createSchemaTemplate} disabled={!!busy} className="mt-2 rounded bg-primary px-3 py-1.5 text-xs text-primary-foreground disabled:opacity-50">Create template</button>
          </div>
          <div className="space-y-2">
            {schemaTemplates.map((s: any) => (
              <div key={s._id} className="flex items-center justify-between rounded-lg border bg-card p-3">
                <div><div className="font-medium">{s.name}</div><div className="text-xs text-muted-foreground">{(s.schema?.tables || []).length} tables · v{s.version} · {s.databaseEngine}</div></div>
                <button onClick={() => { if (window.confirm(`Delete schema ${s.name}?`)) void databaseAdminApi.deleteSchema(String(s._id)).then(loadList).catch(fail); }} className="rounded p-1 text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            {schemaTemplates.length === 0 && <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No schema templates yet.</div>}
          </div>
        </div>
      )}

      {tab === 'datasets' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border bg-card p-4">
            <h3 className="mb-2 font-semibold">Create controlled dataset</h3>
            <input value={datasetForm.name} onChange={(e) => setDatasetForm({ ...datasetForm, name: e.target.value })} placeholder="Dataset name" className="mb-2 w-full rounded border bg-background p-2 text-sm" />
            <select value={datasetForm.visibility} onChange={(e) => setDatasetForm({ ...datasetForm, visibility: e.target.value })} className="mb-2 rounded border bg-background p-2 text-sm"><option value="public">Public sample dataset</option><option value="hidden">Hidden dataset</option></select>
            <textarea value={datasetForm.tables} onChange={(e) => setDatasetForm({ ...datasetForm, tables: e.target.value })} className="h-64 w-full rounded border bg-background p-2 font-mono text-xs" />
            <button onClick={createDataset} className="mt-2 rounded bg-primary px-3 py-1.5 text-xs text-primary-foreground">Create dataset</button>
          </div>
          <div className="space-y-2">
            {datasets.map((d: any) => (
              <div key={d._id} className="flex items-center justify-between rounded-lg border bg-card p-3">
                <div><div className="font-medium">{d.name}</div><div className="text-xs text-muted-foreground">{d.rowCount} rows · {d.visibility} · v{d.version}</div></div>
                <button onClick={() => { if (window.confirm(`Delete dataset ${d.name}?`)) void databaseAdminApi.deleteDataset(String(d._id)).then(loadList).catch(fail); }} className="rounded p-1 text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            {datasets.length === 0 && <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No datasets yet. Create one here or copy a sample dataset from an assessment.</div>}
          </div>
        </div>
      )}

      {tab === 'attempts' && (
        <div className="space-y-3">
          <button onClick={loadAttempts} className="rounded border px-3 py-1.5 text-xs hover:bg-muted">Refresh attempts</button>
          <div className="overflow-auto rounded-lg border bg-card">
            <table className="min-w-full text-sm">
              <thead className="bg-muted text-left text-xs"><tr><th className="p-2">User</th><th className="p-2">Assessment</th><th className="p-2">Status</th><th className="p-2">Score</th><th className="p-2">Run count</th><th className="p-2">Submitted</th><th className="p-2"></th></tr></thead>
              <tbody>
                {attempts.map((a: any) => (
                  <tr key={a._id} className="border-t">
                    <td className="p-2 font-mono text-xs">{a.userId}</td>
                    <td className="p-2">{a.title} <span className="text-xs text-muted-foreground">v{a.assessmentVersion}</span></td>
                    <td className="p-2 text-xs">{a.status}</td>
                    <td className="p-2 text-xs">{a.score ?? '—'} / {a.maxMarks} ({a.percentage ?? '—'}%)</td>
                    <td className="p-2 text-xs">{a.runCount}</td>
                    <td className="p-2 text-xs">{a.submittedAt ? new Date(a.submittedAt).toLocaleString() : '—'}</td>
                    <td className="p-2"><button onClick={() => void databaseAdminApi.getAttempt(String(a._id)).then(setAttemptDetail).catch(fail)} className="rounded border px-2 py-1 text-xs hover:bg-muted">Inspect</button></td>
                  </tr>
                ))}
                {attempts.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No attempts yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'analytics' && (
        <div className="space-y-4">
          {!analytics && <div className="text-muted-foreground">Loading analytics...</div>}
          {analytics && (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ['Total assessments', analytics.totals.totalAssessments], ['Published', analytics.totals.publishedAssessments],
                  ['Total attempts', analytics.totals.totalAttempts], ['Completion rate', analytics.totals.completionRate !== null ? `${Math.round(analytics.totals.completionRate * 100)}%` : '—'],
                  ['Average score', analytics.totals.averageScore !== null ? analytics.totals.averageScore.toFixed(1) : '—'], ['Average percentage', analytics.totals.averagePercentage !== null ? `${analytics.totals.averagePercentage.toFixed(1)}%` : '—'],
                  ['Average query time', analytics.totals.averageQueryExecutionMs !== null ? `${Math.round(analytics.totals.averageQueryExecutionMs)} ms` : '—'], ['Average time', analytics.totals.averageTimeSeconds !== null ? `${Math.round(analytics.totals.averageTimeSeconds)} s` : '—'],
                ].map(([label, value]) => <div key={String(label)} className="rounded-xl border bg-card p-4"><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 text-2xl font-bold">{String(value)}</div></div>)}
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border bg-card p-4">
                  <h3 className="mb-2 font-semibold">Category performance</h3>
                  <table className="w-full text-xs"><thead><tr><th className="text-left">Category</th><th>Attempts</th><th>Avg %</th></tr></thead><tbody>{(analytics.categoryPerformance || []).map((c: any) => <tr key={c.key} className="border-t"><td className="py-1">{c.key}</td><td className="text-center">{c.attempts}</td><td className="text-center">{c.averagePercentage !== null ? `${c.averagePercentage.toFixed(1)}%` : '—'}</td></tr>)}</tbody></table>
                </div>
                <div className="rounded-xl border bg-card p-4">
                  <h3 className="mb-2 font-semibold">SQL dialect performance</h3>
                  <table className="w-full text-xs"><thead><tr><th className="text-left">Dialect</th><th>Attempts</th><th>Avg %</th></tr></thead><tbody>{(analytics.dialectPerformance || []).map((c: any) => <tr key={c.key} className="border-t"><td className="py-1">{c.key}</td><td className="text-center">{c.attempts}</td><td className="text-center">{c.averagePercentage !== null ? `${c.averagePercentage.toFixed(1)}%` : '—'}</td></tr>)}</tbody></table>
                </div>
                <div className="rounded-xl border bg-card p-4">
                  <h3 className="mb-2 font-semibold">Most failed questions/tests</h3>
                  {(analytics.mostFailedQuestions || []).length === 0 ? <div className="text-xs text-muted-foreground">No failed tests recorded.</div> : <ul className="space-y-1 text-xs">{(analytics.mostFailedQuestions || []).map((q: any) => <li key={q.testId} className="flex justify-between gap-2 border-b pb-1"><span>{q.name}</span><span>{q.failed}/{q.total} failed</span></li>)}</ul>}
                </div>
                <div className="rounded-xl border bg-card p-4">
                  <h3 className="mb-2 font-semibold">Most common SQL mistakes</h3>
                  {(analytics.mostCommonSqlMistakes || []).length === 0 ? <div className="text-xs text-muted-foreground">No mistake patterns recorded.</div> : <ul className="space-y-1 text-xs">{(analytics.mostCommonSqlMistakes || []).map((m: any, i: number) => <li key={i} className="flex justify-between gap-2 border-b pb-1"><span>{m.mistake}</span><span>{m.count}</span></li>)}</ul>}
                </div>
                <div className="rounded-xl border bg-card p-4">
                  <h3 className="mb-2 font-semibold">Design & normalization performance</h3>
                  {(analytics.designPerformance || []).length === 0 ? <div className="text-xs text-muted-foreground">No design attempts yet.</div> : (analytics.designPerformance || []).map((d: any) => <div key={d.assessmentType} className="text-xs">{d.assessmentType}: {d.completed} completed / {d.attempts} attempts · avg {d.averagePercentage !== null ? `${d.averagePercentage.toFixed(1)}%` : '—'}</div>)}
                </div>
                <div className="rounded-xl border bg-card p-4">
                  <h3 className="mb-2 font-semibold">Query optimization performance</h3>
                  {(analytics.optimizationPerformance || []).length === 0 ? <div className="text-xs text-muted-foreground">No optimization attempts yet.</div> : (analytics.optimizationPerformance || []).map((d: any) => <div key={d.assessmentType} className="text-xs">{d.assessmentType}: {d.completed} completed / {d.attempts} attempts · avg {d.averagePercentage !== null ? `${d.averagePercentage.toFixed(1)}%` : '—'}</div>)}
                </div>
              </div>
              <div className="rounded-xl border bg-card p-4">
                <h3 className="mb-2 font-semibold">User-wise performance</h3>
                <div className="overflow-auto"><table className="min-w-full text-xs"><thead><tr><th className="text-left">User ID</th><th>Attempts</th><th>Completed</th><th>Best %</th><th>Average %</th></tr></thead><tbody>{(analytics.userPerformance || []).map((u: any) => <tr key={u.userId} className="border-t"><td className="py-1 font-mono">{u.userId}</td><td className="text-center">{u.attempts}</td><td className="text-center">{u.completed}</td><td className="text-center">{u.bestPercentage !== null ? `${u.bestPercentage.toFixed(1)}%` : '—'}</td><td className="text-center">{u.averagePercentage !== null ? `${u.averagePercentage.toFixed(1)}%` : '—'}</td></tr>)}</tbody></table></div>
              </div>
            </>
          )}
        </div>
      )}

      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowImport(false)}>
          <div className="w-full max-w-2xl rounded-xl bg-background p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-2 font-semibold">Import SQL schema</h3>
            <p className="mb-2 text-xs text-muted-foreground">Paste CREATE TABLE statements. The basic importer reads column names, types, primary keys, NOT NULL, UNIQUE, DEFAULT, and REFERENCES. This replaces the current builder schema after import.</p>
            <textarea value={sqlImportText} onChange={(e) => setSqlImportText(e.target.value)} className="h-64 w-full rounded border bg-background p-2 font-mono text-xs" placeholder={'CREATE TABLE users (\n  id INTEGER PRIMARY KEY,\n  email TEXT UNIQUE NOT NULL\n);'} />
            <div className="mt-3 flex justify-end gap-2"><button onClick={() => setShowImport(false)} className="rounded border px-3 py-1.5 text-sm">Cancel</button><button onClick={applySqlImport} className="rounded bg-primary px-3 py-1.5 text-sm text-primary-foreground">Import schema</button></div>
          </div>
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setPreview(null)}>
          <div className="max-h-[85vh] w-full max-w-3xl overflow-auto rounded-xl bg-background p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between"><h3 className="flex items-center gap-2 font-semibold"><FileJson className="h-4 w-4" /> Candidate preview (sanitized)</h3><button onClick={() => setPreview(null)} className="rounded border px-2 py-1 text-xs">Close</button></div>
            <p className="mb-2 text-xs text-muted-foreground">This is what a candidate receives. Hidden tests, hidden expected outputs, and hidden structural rules must not appear here.</p>
            <pre className="max-h-[60vh] overflow-auto rounded bg-muted p-3 font-mono text-[11px]">{JSON.stringify(preview.candidateView, null, 2)}</pre>
          </div>
        </div>
      )}

      {attemptDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setAttemptDetail(null)}>
          <div className="max-h-[85vh] w-full max-w-4xl overflow-auto rounded-xl bg-background p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between"><h3 className="font-semibold">Attempt detail</h3><button onClick={() => setAttemptDetail(null)} className="rounded border px-2 py-1 text-xs">Close</button></div>
            <div className="space-y-3 text-xs">
              <div className="grid gap-2 sm:grid-cols-3">
                <div className="rounded border p-2"><strong>User:</strong> <span className="font-mono">{attemptDetail.attempt.userId}</span></div>
                <div className="rounded border p-2"><strong>Status:</strong> {attemptDetail.attempt.status}</div>
                <div className="rounded border p-2"><strong>Score:</strong> {attemptDetail.attempt.score ?? '—'} / {attemptDetail.attempt.assessment?.maxMarks} ({attemptDetail.attempt.percentage ?? '—'}%)</div>
                <div className="rounded border p-2"><strong>Runs:</strong> {attemptDetail.attempt.runCount}</div>
                <div className="rounded border p-2"><strong>Time:</strong> {attemptDetail.attempt.timeSpentSeconds}s</div>
                <div className="rounded border p-2"><strong>Version:</strong> v{attemptDetail.attempt.assessmentVersion}</div>
              </div>
              {attemptDetail.attempt.query && <div><div className="mb-1 font-semibold">Submitted SQL</div><pre className="max-h-48 overflow-auto rounded bg-muted p-2 font-mono">{attemptDetail.attempt.query}</pre></div>}
              {attemptDetail.attempt.generatedDDL && <div><div className="mb-1 font-semibold">Generated DDL</div><pre className="max-h-48 overflow-auto rounded bg-muted p-2 font-mono">{attemptDetail.attempt.generatedDDL}</pre></div>}
              {attemptDetail.evaluation && (
                <div>
                  <div className="mb-1 font-semibold">Evaluation</div>
                  <pre className="max-h-72 overflow-auto rounded bg-muted p-2 font-mono">{JSON.stringify({ testResults: attemptDetail.evaluation.testResults, criterionScores: attemptDetail.evaluation.criterionScores, suggestions: attemptDetail.evaluation.suggestions, optimizationResult: attemptDetail.evaluation.optimizationResult, designResult: attemptDetail.evaluation.designResult }, null, 2)}</pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminDatabasePage;
