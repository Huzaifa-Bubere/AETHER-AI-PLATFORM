import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import {
  AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Clock, Copy, Database, Download,
  Eraser, Lightbulb, Play, Plus, Search, ShieldCheck, Table2, X, XCircle,
} from 'lucide-react';
import { databaseRoundApi } from '../services/databaseRound';
import type { DatabaseAttempt, ExplainResult, QueryExecutionResult } from '../types';
import {
  buildSqlCompletions, formatMs, formatSql, paginateRows, rowsToCsv, sortResultRows,
} from '../utils';

interface Props {
  attempt: DatabaseAttempt;
  onPatch: (patch: Partial<DatabaseAttempt>) => void;
  persist: () => Promise<boolean>;
  pushError: (message: string) => void;
  pushMessage: (message: string) => void;
}

type BottomTab = 'results' | 'messages' | 'errors' | 'plan' | 'performance' | 'history';
type LeftTab = 'problem' | 'schema' | 'hints';

const PAGE_SIZE = 25;

export function SqlWorkspace({ attempt, onPatch, persist, pushError, pushMessage }: Props) {
  const assessment = attempt.assessment || {};
  const schema = assessment.schema || {};
  const tables: any[] = Array.isArray(schema.tables) ? schema.tables : [];
  const datasetTables = assessment.initialDataset?.tables || assessment.initialDataset || {};
  const isOptimization = assessment.assessmentType === 'OPTIMIZATION';

  const [leftTab, setLeftTab] = useState<LeftTab>('problem');
  const [panelTab, setPanelTab] = useState<BottomTab>('results');
  const [schemaSearch, setSchemaSearch] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [sampleTable, setSampleTable] = useState<string | null>(null);
  const [result, setResult] = useState<QueryExecutionResult | null>(null);
  const [explain, setExplain] = useState<ExplainResult | null>(null);
  const [validation, setValidation] = useState<any>(null);
  const [messages, setMessages] = useState<string[]>(['SQL workspace ready. Queries run against an isolated assessment database.']);
  const [errors, setErrors] = useState<string[]>([]);
  const [revealedHints, setRevealedHints] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [sort, setSort] = useState<{ column: number; direction: 'asc' | 'desc' } | null>(null);
  const [page, setPage] = useState(1);
  const editorRef = useRef<any>(null);
  const monacoRef = useRef<any>(null);
  const completionDisposableRef = useRef<any>(null);
  const runRef = useRef<() => void>(() => {});

  const tabs = attempt.queryTabs?.length ? attempt.queryTabs : [{ id: 'tab-1', name: 'Query 1', sql: attempt.query || '' }];
  const activeTabId = attempt.activeTabId || tabs[0].id;
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const sql = activeTab?.sql ?? attempt.query ?? '';

  const q = schemaSearch.trim().toLowerCase();
  const filteredTables = useMemo(() => tables.filter((t) => {
    if (!q) return true;
    return String(t.name).toLowerCase().includes(q) || (t.columns || []).some((c: any) => String(c.name).toLowerCase().includes(q));
  }), [tables, q]);

  const sortedRows = useMemo(() => {
    if (!result?.rows) return [];
    return sort ? sortResultRows(result.rows, sort.column, sort.direction) : result.rows;
  }, [result, sort]);
  const paged = useMemo(() => paginateRows(sortedRows, page, PAGE_SIZE), [sortedRows, page]);

  const updateSql = (value: string) => {
    const nextTabs = tabs.map((t) => (t.id === activeTab.id ? { ...t, sql: value } : t));
    onPatch({ queryTabs: nextTabs, activeTabId: activeTab.id, query: value });
  };

  const selectTab = (tabId: string) => {
    const tab = tabs.find((t) => t.id === tabId);
    if (!tab) return;
    onPatch({ activeTabId: tab.id, query: tab.sql });
  };

  const addTab = () => {
    if (tabs.length >= 12) { pushError('At most 12 query tabs are allowed.'); return; }
    const id = `tab-${Date.now().toString(36)}`;
    const next = [...tabs, { id, name: `Query ${tabs.length + 1}`, sql: '' }];
    onPatch({ queryTabs: next, activeTabId: id, query: '' });
  };

  const closeTab = (tabId: string) => {
    if (tabs.length <= 1) return;
    const next = tabs.filter((t) => t.id !== tabId);
    const nextActive = activeTab.id === tabId ? next[0] : activeTab;
    onPatch({ queryTabs: next, activeTabId: nextActive.id, query: nextActive.sql });
  };

  const pushErrorLine = (msg: string) => {
    setErrors((prev) => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev].slice(0, 100));
  };

  const runQuery = async () => {
    if (busy) return;
    if (!sql.trim()) { pushErrorLine('Write a SQL query before running it.'); setPanelTab('errors'); return; }
    setBusy('Running query...');
    setErrors([]);
    try {
      await persist();
      const res = await databaseRoundApi.executeQuery(attempt.id, sql);
      setResult(res);
      setSort(null);
      setPage(1);
      const msg = res.success
        ? `Query succeeded: ${res.rowCount} row(s)${res.truncated ? ' (truncated at the row limit)' : ''} in ${formatMs(res.durationMs)}.`
        : `Query failed: ${res.error || 'unknown error'}`;
      setMessages((prev) => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev].slice(0, 100));
      if (!res.success) {
        pushErrorLine(res.error || 'Query execution failed');
        setPanelTab('errors');
      } else {
        setPanelTab('results');
      }
      const entry = {
        id: res.id || `exec-${Date.now()}`,
        sql: sql.slice(0, 5000),
        status: res.success ? 'SUCCESS' : (res.timedOut ? 'TIMEOUT' : 'ERROR'),
        columns: res.columns || [],
        rowCount: res.rowCount || 0,
        truncated: Boolean(res.truncated),
        affectedRows: res.affectedRows || 0,
        durationMs: res.durationMs || 0,
        error: res.error || null,
        executedAt: new Date().toISOString(),
      };
      onPatch({
        executionHistory: [...(attempt.executionHistory || []), entry].slice(-50),
        queryHistory: [{ id: entry.id, sql: entry.sql, status: entry.status, executedAt: entry.executedAt, durationMs: entry.durationMs }, ...(attempt.queryHistory || [])].slice(0, 50),
        runCount: (attempt.runCount || 0) + 1,
      } as any);
    } catch (e: any) {
      const msg = e?.message || 'Query execution failed';
      pushErrorLine(msg);
      setMessages((prev) => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev].slice(0, 100));
      setPanelTab('errors');
    } finally {
      setBusy('');
    }
  };
  runRef.current = runQuery;

  const explainQuery = async () => {
    if (busy) return;
    if (!sql.trim()) { pushErrorLine('Write a SQL query before requesting an execution plan.'); setPanelTab('errors'); return; }
    setBusy('Analyzing execution plan...');
    setPanelTab('plan');
    try {
      await persist();
      const res = await databaseRoundApi.explainQuery(attempt.id, sql);
      setExplain(res);
      if (!res.success) pushErrorLine(res.error || 'EXPLAIN failed');
      else pushMessage('Execution plan generated without running the query.');
    } catch (e: any) {
      setExplain({ success: false, error: e?.message || 'EXPLAIN failed', plan: [] });
      pushErrorLine(e?.message || 'EXPLAIN failed');
    } finally {
      setBusy('');
    }
  };

  const validateQuery = async () => {
    if (busy) return;
    if (!sql.trim()) { pushErrorLine('Write a SQL query before validating it.'); setPanelTab('errors'); return; }
    setBusy('Running public validation tests...');
    try {
      await persist();
      const res = await databaseRoundApi.validateQuery(attempt.id, sql);
      setValidation(res);
      setPanelTab('performance');
      if (res.optimizationResult) {
        setExplain({ success: true, plan: res.optimizationResult.after?.plan || [], analysis: res.optimizationResult.after?.analysis });
      }
      pushMessage(`Public validation complete: ${res.publicTestResults?.filter((t: any) => t.passed).length || 0}/${res.publicTestResults?.length || 0} public test(s) passed. Hidden tests run at submission.`);
    } catch (e: any) {
      pushErrorLine(e?.message || 'Validation failed');
      setPanelTab('errors');
    } finally {
      setBusy('');
    }
  };

  const revealHint = async (hintId: string) => {
    try {
      const res = await databaseRoundApi.revealHint(attempt.id, hintId);
      setRevealedHints((prev) => ({ ...prev, [hintId]: res.hint?.text || '' }));
      pushMessage('Hint revealed.');
    } catch (e: any) {
      pushErrorLine(e?.message || 'Could not reveal hint');
    }
  };

  const copyResults = async () => {
    if (!result?.columns?.length) return;
    const tsv = [result.columns.join('\t'), ...(result.rows || []).map((r) => r.map((v) => (v === null || v === undefined ? '' : String(v))).join('\t'))].join('\n');
    try {
      await navigator.clipboard.writeText(tsv);
      pushMessage('Results copied to clipboard.');
    } catch {
      pushErrorLine('Clipboard access is not available in this browser.');
    }
  };

  const exportCsv = () => {
    if (!result?.columns?.length) return;
    const csv = rowsToCsv(result.columns, result.rows || []);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `query-results-${attempt.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushMessage('Results exported as CSV.');
  };

  const handleEditorMount = (editor: any, monaco: any) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => runRef.current());
    try { completionDisposableRef.current?.dispose?.(); } catch { /* ignore */ }
    completionDisposableRef.current = monaco.languages.registerCompletionItemProvider('sql', {
      triggerCharacters: ['.', ' '],
      provideCompletionItems: (model: any, position: any) => {
        const word = model.getWordUntilPosition(position);
        const range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn };
        const items = buildSqlCompletions(schema).map((c) => ({
          label: c.label,
          kind: c.detail === 'table' ? monaco.languages.CompletionItemKind.Struct : monaco.languages.CompletionItemKind.Field,
          detail: c.detail,
          insertText: c.insertText,
          range,
        }));
        return { suggestions: items };
      },
    });
  };

  useEffect(() => () => { try { completionDisposableRef.current?.dispose?.(); } catch { /* ignore */ } }, []);

  const hints = Array.isArray(assessment.hints) ? assessment.hints : [];
  const optimizationConfig = assessment.optimizationConfig || {};
  const publicTestResults = validation?.publicTestResults || [];
  const before = validation?.optimizationResult?.before;
  const after = validation?.optimizationResult?.after;

  return (
    <div className="flex min-h-0 flex-1">
      {/* Left sidebar */}
      <aside className="flex w-80 shrink-0 flex-col border-r bg-card">
        <div className="flex border-b">
          {([['problem', 'Problem'], ['schema', 'Schema'], ['hints', 'Hints']] as Array<[LeftTab, string]>).map(([key, label]) => (
            <button key={key} onClick={() => setLeftTab(key)} className={`flex-1 border-b-2 px-2 py-2 text-xs font-medium ${leftTab === key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'}`}>{label}</button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-3 text-sm">
          {leftTab === 'problem' && (
            <div className="space-y-4">
              <section>
                <h2 className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Problem statement</h2>
                <p className="whitespace-pre-wrap text-xs leading-relaxed">{assessment.problemStatement || assessment.description}</p>
              </section>
              {assessment.businessScenario && <section><h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Business scenario</h3><p className="text-xs text-muted-foreground">{assessment.businessScenario}</p></section>}
              {assessment.instructions?.length > 0 && <section><h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Instructions</h3><ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">{assessment.instructions.map((x: string) => <li key={x}>{x}</li>)}</ul></section>}
              {assessment.expectedOutputColumns?.length > 0 && <section><h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Expected output columns</h3><div className="flex flex-wrap gap-1">{assessment.expectedOutputColumns.map((x: any) => <span key={typeof x === 'string' ? x : JSON.stringify(x)} className="rounded border px-1.5 py-0.5 font-mono text-[11px]">{typeof x === 'string' ? x : x.name}</span>)}</div></section>}
              {assessment.constraints?.length > 0 && <section><h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Constraints</h3><ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">{assessment.constraints.map((x: string) => <li key={x}>{x}</li>)}</ul></section>}
              {isOptimization && optimizationConfig.initialQuery && (
                <section>
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Original query</h3>
                  <pre className="overflow-auto rounded-md border bg-muted/50 p-2 font-mono text-[11px]">{optimizationConfig.initialQuery}</pre>
                  {optimizationConfig.expectedBehavior && <p className="mt-1 text-[11px] text-muted-foreground">{optimizationConfig.expectedBehavior}</p>}
                </section>
              )}
              {assessment.exampleQueries?.length > 0 && (
                <section>
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Examples</h3>
                  {assessment.exampleQueries.map((ex: any, i: number) => <div key={i} className="mb-2 rounded border p-2"><div className="text-xs font-medium">{ex.title || `Example ${i + 1}`}</div><pre className="mt-1 whitespace-pre-wrap font-mono text-[11px] text-muted-foreground">{ex.sql}</pre></div>)}
                </section>
              )}
              {assessment.testConfig?.publicTests?.length > 0 && (
                <section>
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Visible sample check</h3>
                  {assessment.testConfig.publicTests.map((t: any) => (
                    <div key={t.id} className="mb-2 rounded border p-2 text-xs">
                      <div className="font-medium">{t.name}</div>
                      {t.expected && (
                        <div className="mt-1 overflow-auto"><table className="min-w-full text-[10px]"><thead><tr>{t.expected.columns?.map((c: string) => <th key={c} className="border px-1 py-0.5 text-left font-mono">{c}</th>)}</tr></thead><tbody>{(t.expected.rows || []).map((row: any[], i: number) => <tr key={i}>{row.map((v, j) => <td key={j} className="border px-1 py-0.5 font-mono">{v === null ? 'NULL' : String(v)}</td>)}</tr>)}</tbody></table></div>
                      )}
                    </div>
                  ))}
                </section>
              )}
            </div>
          )}

          {leftTab === 'schema' && (
            <div className="space-y-2">
              <div className="relative">
                <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
                <input value={schemaSearch} onChange={(e) => setSchemaSearch(e.target.value)} placeholder="Search tables and columns" className="w-full rounded border bg-background py-1.5 pl-7 pr-2 text-xs" />
              </div>
              <div className="text-[11px] text-muted-foreground"><Database className="mr-1 inline h-3 w-3" /> Database: <span className="font-mono">{schema.name || 'assessment_db'}</span></div>
              {filteredTables.map((t) => {
                const open = expanded[t.name] !== false;
                const rows = Array.isArray(datasetTables[t.name]) ? datasetTables[t.name] : [];
                return (
                  <div key={t.name} className="rounded-md border">
                    <button onClick={() => setExpanded((p) => ({ ...p, [t.name]: !open }))} className="flex w-full items-center gap-1 px-2 py-1.5 text-left text-xs font-semibold hover:bg-muted">
                      {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                      <Table2 className="h-3.5 w-3.5" /> <span className="font-mono">{t.name}</span>
                      <span className="ml-auto text-[10px] font-normal text-muted-foreground">{rows.length} rows</span>
                    </button>
                    {open && (
                      <div className="border-t px-2 py-1.5">
                        {(t.columns || []).map((c: any) => (
                          <div key={c.name} className="flex items-center gap-1 py-0.5 font-mono text-[11px]">
                            <span className="truncate">{c.name}</span>
                            <span className="ml-auto text-muted-foreground">{c.type}</span>
                            {c.primaryKey && <span className="rounded bg-amber-100 px-1 text-[9px] font-bold text-amber-700">PK</span>}
                            {c.unique && <span className="rounded bg-purple-100 px-1 text-[9px] font-bold text-purple-700">U</span>}
                            {c.notNull && <span className="rounded bg-red-100 px-1 text-[9px] font-bold text-red-700">NN</span>}
                            {c.references?.table && <span className="rounded bg-blue-100 px-1 text-[9px] font-bold text-blue-700">FK→{c.references.table}</span>}
                          </div>
                        ))}
                        {rows.length > 0 && (
                          <button onClick={() => setSampleTable(t.name)} className="mt-2 rounded border px-2 py-1 text-[11px] hover:bg-muted">Inspect sample rows</button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {filteredTables.length === 0 && <div className="text-xs text-muted-foreground">No tables match your search.</div>}
            </div>
          )}

          {leftTab === 'hints' && (
            <div className="space-y-2">
              {hints.length === 0 && <div className="text-xs text-muted-foreground">No hints are configured for this assessment.</div>}
              {hints.map((h: any) => {
                const shownText = revealedHints[h.id] || (attempt.hintReveals?.some((r: any) => r.hintId === h.id) ? h.text : null);
                return (
                  <div key={h.id} className="rounded-md border p-2 text-xs">
                    {shownText ? (
                      <div className="flex gap-2"><Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" /><span>{shownText}</span></div>
                    ) : (
                      <button onClick={() => revealHint(h.id)} className="text-primary hover:underline">Reveal hint {h.penalty ? `(-${h.penalty} marks)` : '(no penalty)'}</button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Center SQL editor + bottom panel */}
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center border-b bg-muted/30">
          <div className="flex min-w-0 flex-1 overflow-x-auto">
            {tabs.map((tab) => (
              <div key={tab.id} className={`flex items-center gap-1 border-r px-2 py-1.5 text-xs ${tab.id === activeTab.id ? 'bg-background font-medium' : ''}`}>
                <button onClick={() => selectTab(tab.id)} className="whitespace-nowrap">{tab.name}</button>
                {tabs.length > 1 && <button onClick={() => closeTab(tab.id)} className="rounded p-0.5 hover:bg-muted"><X className="h-3 w-3" /></button>}
              </div>
            ))}
            <button onClick={addTab} title="New query tab" className="px-2 py-1 text-muted-foreground hover:bg-muted"><Plus className="h-4 w-4" /></button>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1.5">
            <button
              onClick={() => { const formatted = formatSql(sql); updateSql(formatted); editorRef.current?.setValue?.(formatted); }}
              className="rounded-md border bg-background px-2 py-1.5 text-xs hover:bg-muted"
            >Format</button>
            <button onClick={explainQuery} disabled={!!busy} className="flex items-center gap-1 rounded-md border bg-background px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-50"><Table2 className="h-3.5 w-3.5" /> Explain</button>
            <button onClick={validateQuery} disabled={!!busy} className="flex items-center gap-1 rounded-md border bg-background px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-50"><ShieldCheck className="h-3.5 w-3.5" /> Validate</button>
            <button onClick={runQuery} disabled={!!busy} className="flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"><Play className="h-3.5 w-3.5" /> Run Query</button>
          </div>
        </div>
        {busy && <div className="border-b bg-muted px-3 py-1 text-xs text-muted-foreground">{busy}</div>}
        <div className="min-h-0 flex-1">
          <Editor
            height="100%"
            language="sql"
            theme="vs-dark"
            value={sql}
            onChange={(v) => updateSql(v ?? '')}
            onMount={handleEditorMount}
            options={{
              fontSize: 13,
              minimap: { enabled: false },
              automaticLayout: true,
              tabSize: 2,
              scrollBeyondLastLine: false,
              wordWrap: 'on',
              lineNumbers: 'on',
              find: { addExtraSpaceOnTop: false },
              formatOnPaste: true,
              suggestOnTriggerCharacters: true,
              quickSuggestions: true,
            }}
          />
        </div>

        <section className="flex h-72 flex-col border-t bg-card">
          <div className="flex items-center gap-1 overflow-x-auto border-b px-2">
            {([
              ['results', 'Results'], ['messages', 'Messages'], ['errors', `Errors (${errors.length})`],
              ['plan', 'Execution Plan'], ['performance', 'Performance'], ['history', 'Query History'],
            ] as Array<[BottomTab, string]>).map(([key, label]) => (
              <button key={key} onClick={() => setPanelTab(key)} className={`whitespace-nowrap border-b-2 px-2 py-1.5 text-xs ${panelTab === key ? 'border-primary font-medium' : 'border-transparent text-muted-foreground'}`}>{label}</button>
            ))}
            <button onClick={() => { setErrors([]); setMessages(['Local messages cleared.']); }} className="ml-auto flex items-center gap-1 whitespace-nowrap px-2 py-1 text-xs text-muted-foreground hover:underline"><Eraser className="h-3 w-3" /> Clear local output</button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-2 text-xs">
            {panelTab === 'results' && (
              <div className="flex h-full flex-col">
                {!result && publicTestResults.length === 0 && <div className="p-2 text-muted-foreground">Run a query to see results here. Result sets are capped by the server to avoid unlimited browser rendering.</div>}
                {result && (
                  <>
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] ${result.success ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                        {result.success ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}{result.status || (result.success ? 'SUCCESS' : 'ERROR')}
                      </span>
                      <span className="text-muted-foreground">{result.rowCount} row(s) · {formatMs(result.durationMs)} · {result.affectedRows} affected</span>
                      {result.truncated && <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-800">Showing first {result.maxRows ?? result.rows?.length} rows (truncated)</span>}
                      <div className="ml-auto flex gap-1">
                        <button onClick={copyResults} className="flex items-center gap-1 rounded border px-2 py-1 hover:bg-muted"><Copy className="h-3 w-3" /> Copy</button>
                        <button onClick={exportCsv} className="flex items-center gap-1 rounded border px-2 py-1 hover:bg-muted"><Download className="h-3 w-3" /> Export CSV</button>
                      </div>
                    </div>
                    {!result.success && <div className="rounded border border-red-200 bg-red-50 p-2 font-mono text-red-700">{result.error || 'Query failed'}</div>}
                    {result.success && result.columns?.length > 0 && (
                      <>
                        <div className="min-h-0 flex-1 overflow-auto rounded border">
                          <table className="min-w-full text-xs">
                            <thead className="sticky top-0 bg-muted">
                              <tr>
                                {result.columns.map((col, i) => (
                                  <th key={`${col}-${i}`} onClick={() => { setSort((prev) => prev?.column === i ? { column: i, direction: prev.direction === 'asc' ? 'desc' : 'asc' } : { column: i, direction: 'asc' }); setPage(1); }} className="cursor-pointer whitespace-nowrap border-b border-r px-2 py-1.5 text-left font-mono font-semibold hover:bg-muted/80">
                                    {col}{sort?.column === i ? (sort.direction === 'asc' ? ' ▲' : ' ▼') : ''}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {paged.rows.map((row, ri) => (
                                <tr key={paged.startIndex + ri} className="odd:bg-background even:bg-muted/20">
                                  {row.map((v, ci) => <td key={ci} className="max-w-[320px] truncate border-b border-r px-2 py-1 font-mono">{v === null || v === undefined ? <span className="italic text-muted-foreground">NULL</span> : String(v)}</td>)}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>Rows {paged.totalRows ? paged.startIndex + 1 : 0}–{Math.min(paged.startIndex + PAGE_SIZE, paged.totalRows)} of {paged.totalRows}</span>
                          <div className="flex items-center gap-1">
                            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={paged.page <= 1} className="rounded border px-2 py-0.5 disabled:opacity-40">Prev</button>
                            <span>Page {paged.page} / {paged.totalPages}</span>
                            <button onClick={() => setPage((p) => Math.min(paged.totalPages, p + 1))} disabled={paged.page >= paged.totalPages} className="rounded border px-2 py-0.5 disabled:opacity-40">Next</button>
                          </div>
                        </div>
                      </>
                    )}
                    {result.success && result.columns?.length === 0 && <div className="rounded border bg-muted/40 p-2">Statement executed successfully. {result.affectedRows} row(s) affected.</div>}
                  </>
                )}
                {publicTestResults.length > 0 && (
                  <div className="mt-2 space-y-1">
                    <div className="font-semibold">Public validation results</div>
                    {publicTestResults.map((t: any) => (
                      <div key={t.testId} className={`rounded border p-2 ${t.passed ? 'border-emerald-200 bg-emerald-50' : 'border-red-200 bg-red-50'}`}>
                        <div className="flex items-center justify-between"><span className="font-medium">{t.name}</span><span>{t.passed ? 'Passed' : 'Failed'} · {t.marks}/{t.maxMarks}</span></div>
                        <div className="text-[11px] text-muted-foreground">{t.message}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {panelTab === 'messages' && (
              <div className="space-y-1 font-mono">
                {messages.length === 0 ? <div className="font-sans text-muted-foreground">No messages.</div> : messages.map((m, i) => <div key={i}>{m}</div>)}
                {validation && (
                  <div className="mt-2 rounded border bg-muted/30 p-2 font-sans">
                    <div className="font-semibold">Public validation note</div>
                    <div className="text-muted-foreground">{validation.note}</div>
                  </div>
                )}
              </div>
            )}
            {panelTab === 'errors' && (
              <div className="space-y-1">
                {errors.length === 0 ? <div className="text-muted-foreground">No errors reported.</div> : errors.map((e, i) => <div key={i} className="flex gap-1 rounded border border-red-200 bg-red-50 p-2 font-mono text-red-700"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{e}</div>)}
              </div>
            )}
            {panelTab === 'plan' && (
              <div className="space-y-2">
                {!explain && <div className="text-muted-foreground">Run Explain to view the SQLite EXPLAIN QUERY PLAN for your query. EXPLAIN QUERY PLAN does not execute the query.</div>}
                {explain && !explain.success && <div className="rounded border border-red-200 bg-red-50 p-2 font-mono text-red-700">{explain.error || 'EXPLAIN failed'}</div>}
                {explain?.success && (
                  <>
                    <div className="font-semibold">SQLite query plan</div>
                    <div className="space-y-1">
                      {(explain.plan || []).map((p, i) => <div key={i} className="rounded border bg-muted/40 p-2 font-mono">{p.detail}</div>)}
                      {(explain.plan || []).length === 0 && <div className="text-muted-foreground">No plan rows returned for this statement.</div>}
                    </div>
                    {explain.analysis && (
                      <div className="flex flex-wrap gap-2 text-[11px]">
                        <span className={`rounded px-2 py-0.5 ${explain.analysis.fullScans ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}>Full scans: {explain.analysis.fullScans}</span>
                        <span className={`rounded px-2 py-0.5 ${explain.analysis.indexUses ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>Index SEARCH uses: {explain.analysis.indexUses}</span>
                        {explain.analysis.indexedScans ? <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-800">Indexed scans: {explain.analysis.indexedScans}</span> : null}
                        {explain.analysis.temporaryBTrees ? <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-800">Temp B-trees: {explain.analysis.temporaryBTrees}</span> : null}
                        {explain.analysis.note && <span className="text-muted-foreground">{explain.analysis.note}</span>}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
            {panelTab === 'performance' && (
              <div className="space-y-3">
                {result && (
                  <div className="grid gap-2 sm:grid-cols-4">
                    <div className="rounded border p-2"><div className="text-[11px] text-muted-foreground">Execution time</div><div className="font-semibold">{formatMs(result.durationMs)}</div></div>
                    <div className="rounded border p-2"><div className="text-[11px] text-muted-foreground">Returned rows</div><div className="font-semibold">{result.rowCount}</div></div>
                    <div className="rounded border p-2"><div className="text-[11px] text-muted-foreground">Rows affected</div><div className="font-semibold">{result.affectedRows}</div></div>
                    <div className="rounded border p-2"><div className="text-[11px] text-muted-foreground">Engine</div><div className="truncate font-mono text-[11px]">{result.engineVersion || 'sqlite-wasm-v1'}</div></div>
                  </div>
                )}
                {validation && (
                  <div className="rounded border p-2">
                    <div className="mb-1 font-semibold">Public validation</div>
                    <div>{validation.publicTestResults?.filter((t: any) => t.passed).length || 0} / {validation.publicTestResults?.length || 0} public test(s) passed. Hidden tests run on submission.</div>
                    {validation.suggestions?.map((s: string, i: number) => <div key={i} className="mt-1 text-[11px] text-muted-foreground">• {s}</div>)}
                  </div>
                )}
                {isOptimization && validation?.optimizationResult && (
                  <div className="grid gap-2 md:grid-cols-2">
                    <div className="rounded border p-2">
                      <div className="font-semibold">Before (original query)</div>
                      <div className="mt-1 text-[11px]">Median: {formatMs(before?.medianMs)} · Full scans: {before?.analysis?.fullScans ?? '—'} · Index searches: {before?.analysis?.indexUses ?? '—'}</div>
                      <pre className="mt-1 whitespace-pre-wrap font-mono text-[10px] text-muted-foreground">{before?.sql}</pre>
                    </div>
                    <div className="rounded border p-2">
                      <div className="font-semibold">After (your query)</div>
                      <div className="mt-1 text-[11px]">Median: {formatMs(after?.medianMs)} · Full scans: {after?.analysis?.fullScans ?? '—'} · Index searches: {after?.analysis?.indexUses ?? '—'}</div>
                      <pre className="mt-1 whitespace-pre-wrap font-mono text-[10px] text-muted-foreground">{after?.sql}</pre>
                    </div>
                    <div className="text-[11px] text-muted-foreground md:col-span-2">{validation.optimizationResult.timingMethod}</div>
                  </div>
                )}
                {!result && !validation && <div className="text-muted-foreground">Run a query or validate to see execution statistics.</div>}
              </div>
            )}
            {panelTab === 'history' && (
              <div className="space-y-1">
                {(!attempt.queryHistory || attempt.queryHistory.length === 0) ? <div className="text-muted-foreground">No queries run yet.</div> : attempt.queryHistory.map((h: any) => (
                  <div key={h.id || `${h.executedAt}-${h.sql}`} className="rounded border p-2">
                    <div className="flex items-center justify-between gap-2">
                      <button onClick={() => updateSql(h.sql)} className="truncate text-left font-mono text-[11px] text-primary hover:underline">{h.sql}</button>
                      <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${h.status === 'SUCCESS' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>{h.status}</span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-muted-foreground">{new Date(h.executedAt).toLocaleString()} · {formatMs(h.durationMs)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      {sampleTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setSampleTable(null)}>
          <div className="max-h-[85vh] w-full max-w-4xl overflow-auto rounded-xl bg-background p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-semibold">Sample rows: <span className="font-mono">{sampleTable}</span></h3>
              <button onClick={() => setSampleTable(null)} className="rounded border px-2 py-1 text-xs">Close</button>
            </div>
            {(() => {
              const rows = Array.isArray(datasetTables[sampleTable]) ? datasetTables[sampleTable] : [];
              const columns = rows.length ? Object.keys(rows[0]) : (tables.find((t) => t.name === sampleTable)?.columns || []).map((c: any) => c.name);
              return rows.length ? (
                <div className="overflow-auto rounded border">
                  <table className="min-w-full text-xs">
                    <thead className="bg-muted"><tr>{columns.map((c) => <th key={c} className="border px-2 py-1 text-left font-mono">{c}</th>)}</tr></thead>
                    <tbody>{rows.slice(0, 50).map((row: any, i: number) => <tr key={i}>{columns.map((c) => <td key={c} className="border px-2 py-1 font-mono">{row[c] === null || row[c] === undefined ? 'NULL' : String(row[c])}</td>)}</tr>)}</tbody>
                  </table>
                  {rows.length > 50 && <div className="p-2 text-[11px] text-muted-foreground">Showing first 50 of {rows.length} sample rows.</div>}
                </div>
              ) : <div className="text-sm text-muted-foreground">No sample rows for this table.</div>;
            })()}
          </div>
        </div>
      )}
    </div>
  );
}

export default SqlWorkspace;
