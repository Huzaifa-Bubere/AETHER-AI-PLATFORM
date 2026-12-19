import { useEffect, useMemo, useRef, useState } from 'react';
import { Link2, Plus, Redo2, RefreshCw, Save, Table2, Trash2, Undo2, Wand2 } from 'lucide-react';
import { databaseRoundApi } from '../services/databaseRound';
import type { DatabaseAttempt, VisualSchema } from '../types';
import {
  DB_TYPES, addColumnToTable, addTableToVisual, normalizeVisualSchema, removeColumnFromTable,
  removeRelationshipFromVisual, removeTableFromVisual, updateColumnInVisual, updateTableInVisual,
  visualSchemaToSql,
} from '../utils';
import { ErDiagram } from './ErDiagram';

interface Props {
  attempt: DatabaseAttempt;
  onPatch: (patch: Partial<DatabaseAttempt>) => void;
  persist: () => Promise<boolean>;
  pushError: (message: string) => void;
}

type BottomTab = 'ddl' | 'validation' | 'execution' | 'history';

export function DesignWorkspace({ attempt, onPatch, persist, pushError }: Props) {
  const assessment = attempt.assessment || {};
  const dialect = assessment.sqlDialect || assessment.databaseEngine || 'sqlite';
  const visual = useMemo(() => normalizeVisualSchema(attempt.visualSchema), [attempt.visualSchema]);
  const [selectedTableId, setSelectedTableId] = useState<string | undefined>();
  const [selectedRelId, setSelectedRelId] = useState<string | undefined>();
  const [bottomTab, setBottomTab] = useState<BottomTab>('ddl');
  const [validation, setValidation] = useState<any>(null);
  const [execution, setExecution] = useState<any>(null);
  const [busy, setBusy] = useState('');
  const [history, setHistory] = useState<VisualSchema[]>([attempt.visualSchema]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [revealedHints, setRevealedHints] = useState<Record<string, string>>({});
  const skipHistoryRef = useRef(false);

  useEffect(() => {
    if (!attempt.visualSchema?.tables?.length) return;
    if (!attempt.generatedDDL) {
      onPatch({ generatedDDL: visualSchemaToSql(attempt.visualSchema, dialect) });
    }
    // Initialize undo history once from the saved attempt.
    if (history.length === 1 && !history[0]?.tables?.length) {
      setHistory([attempt.visualSchema]);
      setHistoryIndex(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedTable = visual.tables.find((t) => t.id === selectedTableId);
  const selectedRel = visual.relationships.find((r) => r.id === selectedRelId);

  const applyVisual = (next: VisualSchema, record = true) => {
    const normalized = normalizeVisualSchema(next);
    if (record && !skipHistoryRef.current) {
      const trimmed = history.slice(0, historyIndex + 1);
      const nextHistory = [...trimmed, normalized].slice(-50);
      setHistory(nextHistory);
      setHistoryIndex(nextHistory.length - 1);
    }
    const nextDdl = attempt.ddlEdited ? attempt.generatedDDL : visualSchemaToSql(normalized, dialect);
    onPatch({ visualSchema: normalized, generatedDDL: nextDdl });
  };

  const undo = () => {
    if (historyIndex <= 0) return;
    const nextIndex = historyIndex - 1;
    const snap = normalizeVisualSchema(history[nextIndex]);
    setHistoryIndex(nextIndex);
    applyVisual(snap, false);
  };
  const redo = () => {
    if (historyIndex >= history.length - 1) return;
    const nextIndex = historyIndex + 1;
    const snap = normalizeVisualSchema(history[nextIndex]);
    setHistoryIndex(nextIndex);
    applyVisual(snap, false);
  };

  const validate = async () => {
    setBusy('Validating schema...');
    setBottomTab('validation');
    try {
      await persist();
      const result = await databaseRoundApi.validateSchema(attempt.id, visual, attempt.generatedDDL);
      setValidation(result);
      if (!result.valid) pushError('Schema validation found errors.');
    } catch (e: any) {
      setValidation({ valid: false, errors: [e?.message || 'Validation failed'], warnings: [] });
      pushError(e?.message || 'Schema validation failed');
    } finally {
      setBusy('');
    }
  };

  const executeDdl = async () => {
    setBusy('Executing DDL in isolated database...');
    setBottomTab('execution');
    try {
      await persist();
      const result = await databaseRoundApi.executeSchema(attempt.id, attempt.generatedDDL);
      setExecution(result);
      if (!result.success) pushError(result.error || 'DDL execution failed');
    } catch (e: any) {
      setExecution({ success: false, error: e?.message || 'DDL execution failed', schema: [], durationMs: 0 });
      pushError(e?.message || 'DDL execution failed');
    } finally {
      setBusy('');
    }
  };

  const revealHint = async (hintId: string) => {
    try {
      const res = await databaseRoundApi.revealHint(attempt.id, hintId);
      setRevealedHints((prev) => ({ ...prev, [hintId]: res.hint?.text || '' }));
    } catch (e: any) {
      pushError(e?.message || 'Could not reveal hint');
    }
  };

  const addIndex = (tableId: string) => {
    const table = visual.tables.find((t) => t.id === tableId);
    if (!table) return;
    const raw = window.prompt('Index column name(s), comma separated (for example customer_id):');
    if (!raw) return;
    const columns = raw.split(',').map((s) => s.trim()).filter(Boolean);
    if (!columns.length) return;
    const unique = window.confirm('Should this be a UNIQUE index? Click OK for unique, Cancel for a normal index.');
    const indexes = [...(table.indexes || []), { name: `idx_${table.name}_${columns.join('_')}`, columns, unique }];
    applyVisual(updateTableInVisual(visual, tableId, { indexes }));
  };

  const updateRef = (tableId: string, columnId: string, targetTable: string, targetColumn: string) => {
    const refs = targetTable ? { table: targetTable, column: targetColumn || 'id' } : null;
    applyVisual(updateColumnInVisual(visual, tableId, columnId, { references: refs }));
  };

  const hints = Array.isArray(assessment.hints) ? assessment.hints : [];
  const initialTables = assessment.normalizationConfig?.initialTables || [];

  return (
    <div className="flex min-h-0 flex-1">
      {/* Problem sidebar */}
      <aside className="hidden w-72 shrink-0 flex-col overflow-auto border-r bg-card p-4 text-sm lg:flex">
        <h2 className="mb-2 font-semibold">Problem statement</h2>
        <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{assessment.problemStatement || assessment.description}</p>
        {assessment.businessScenario && (
          <section className="mt-4">
            <h3 className="mb-1 font-semibold">Business scenario</h3>
            <p className="text-xs text-muted-foreground">{assessment.businessScenario}</p>
          </section>
        )}
        {assessment.instructions?.length > 0 && (
          <section className="mt-4">
            <h3 className="mb-1 font-semibold">Requirements</h3>
            <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">{assessment.instructions.map((x: string) => <li key={x}>{x}</li>)}</ul>
          </section>
        )}
        {assessment.designConfig?.normalizationLevel && (
          <div className="mt-4 rounded-md border bg-muted/40 p-2 text-xs"><strong>Target normal form:</strong> {assessment.designConfig.normalizationLevel}</div>
        )}
        {initialTables.length > 0 && (
          <section className="mt-4">
            <h3 className="mb-1 font-semibold">Source table (unnormalized)</h3>
            {initialTables.map((t: any) => (
              <div key={t.name} className="rounded-md border p-2">
                <div className="font-mono text-xs font-semibold">{t.name}</div>
                <div className="mt-1 flex flex-wrap gap-1">{(t.columns || []).map((c: any) => <span key={c.name || c} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">{typeof c === 'string' ? c : c.name}</span>)}</div>
              </div>
            ))}
          </section>
        )}
        {assessment.normalizationConfig?.functionalDependencies?.length > 0 && (
          <section className="mt-4">
            <h3 className="mb-1 font-semibold">Functional dependencies</h3>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {assessment.normalizationConfig.functionalDependencies.map((fd: any, i: number) => (
                <li key={i} className="font-mono">{(fd.determinant || []).join(', ')} → {(fd.dependent || []).join(', ')}</li>
              ))}
            </ul>
          </section>
        )}
        <section className="mt-4">
          <h3 className="mb-1 font-semibold">Hints</h3>
          {hints.length === 0 && <div className="text-xs text-muted-foreground">No hints configured.</div>}
          <div className="space-y-2">
            {hints.map((h: any) => {
              const shown = revealedHints[h.id] || attempt.hintReveals?.some((r: any) => r.hintId === h.id);
              return (
                <div key={h.id} className="rounded-md border p-2 text-xs">
                  {shown ? <p>{shown === true ? h.text : revealedHints[h.id] || h.text}</p> : (
                    <button onClick={() => revealHint(h.id)} className="text-primary hover:underline">Reveal hint {h.penalty ? `(-${h.penalty} marks)` : ''}</button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
        <section className="mt-4">
          <h3 className="mb-1 font-semibold">Design explanation</h3>
          <textarea
            value={attempt.explanation || ''}
            onChange={(e) => onPatch({ explanation: e.target.value })}
            placeholder="Explain your entities, keys, relationships, and normalization choices."
            className="h-24 w-full rounded-md border bg-background p-2 text-xs"
          />
        </section>
      </aside>

      {/* Center canvas + bottom panel */}
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-1.5 border-b bg-muted/30 px-3 py-2">
          <button onClick={() => applyVisual(addTableToVisual(visual))} className="flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs hover:bg-muted"><Plus className="h-3.5 w-3.5" /> Add table</button>
          <button onClick={() => selectedTableId && applyVisual(addColumnToTable(visual, selectedTableId))} disabled={!selectedTableId} className="flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs hover:bg-muted disabled:opacity-40"><Table2 className="h-3.5 w-3.5" /> Add column</button>
          <button onClick={undo} disabled={historyIndex <= 0} className="flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs hover:bg-muted disabled:opacity-40"><Undo2 className="h-3.5 w-3.5" /> Undo</button>
          <button onClick={redo} disabled={historyIndex >= history.length - 1} className="flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs hover:bg-muted disabled:opacity-40"><Redo2 className="h-3.5 w-3.5" /> Redo</button>
          <button onClick={validate} disabled={!!busy} className="flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs hover:bg-muted disabled:opacity-50"><Wand2 className="h-3.5 w-3.5" /> Validate schema</button>
          <button onClick={executeDdl} disabled={!!busy} className="flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs hover:bg-muted disabled:opacity-50"><Save className="h-3.5 w-3.5" /> Execute DDL</button>
          {busy && <span className="ml-auto text-xs text-muted-foreground">{busy}</span>}
        </div>
        <div className="min-h-0 flex-1">
          <ErDiagram
            visual={visual}
            selectedTableId={selectedTableId}
            selectedRelationshipId={selectedRelId}
            onChange={(next) => applyVisual(next)}
            onSelectTable={setSelectedTableId}
            onSelectRelationship={setSelectedRelId}
          />
        </div>

        <section className="flex h-64 flex-col border-t bg-card">
          <div className="flex items-center gap-1 overflow-x-auto border-b px-2">
            {([
              ['ddl', 'Generated SQL DDL'],
              ['validation', 'Validation'],
              ['execution', 'Execution Results'],
              ['history', 'Design History'],
            ] as Array<[BottomTab, string]>).map(([key, label]) => (
              <button key={key} onClick={() => setBottomTab(key)} className={`whitespace-nowrap border-b-2 px-2 py-1.5 text-xs ${bottomTab === key ? 'border-primary font-medium' : 'border-transparent text-muted-foreground'}`}>{label}</button>
            ))}
            <button
              onClick={() => { onPatch({ generatedDDL: visualSchemaToSql(visual, dialect), ddlEdited: false }); setBottomTab('ddl'); }}
              className="ml-auto flex items-center gap-1 whitespace-nowrap px-2 py-1 text-xs text-primary hover:underline"
              title="Regenerate DDL from the visual schema"
            >
              <RefreshCw className="h-3 w-3" /> Regenerate
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-2">
            {bottomTab === 'ddl' && (
              <div className="flex h-full flex-col">
                {attempt.ddlEdited && (
                  <div className="mb-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-800">
                    SQL DDL was edited manually, so it may differ from the diagram. Click Regenerate to sync it again.
                  </div>
                )}
                <textarea
                  value={attempt.generatedDDL || ''}
                  onChange={(e) => onPatch({ generatedDDL: e.target.value, ddlEdited: true })}
                  spellCheck={false}
                  className="min-h-0 flex-1 resize-none rounded-md border bg-background p-2 font-mono text-xs"
                  placeholder="Generated CREATE TABLE statements appear here. You can edit this SQL when allowed."
                />
              </div>
            )}
            {bottomTab === 'validation' && (
              <div className="space-y-2 text-xs">
                {!validation && <div className="text-muted-foreground">Run Validate schema to check entity definitions, keys, and DDL execution.</div>}
                {validation && (
                  <>
                    <div className={`rounded-md border p-2 ${validation.valid ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-red-300 bg-red-50 text-red-800'}`}>
                      {validation.valid ? 'Schema is structurally valid and the DDL executed cleanly.' : `${validation.errors?.length || 0} validation error(s).`}
                    </div>
                    {validation.errors?.map((e: string, i: number) => <div key={i} className="rounded border border-red-200 bg-red-50 p-2 text-red-700">{e}</div>)}
                    {validation.warnings?.map((w: string, i: number) => <div key={i} className="rounded border border-amber-200 bg-amber-50 p-2 text-amber-800">{w}</div>)}
                    {validation.ddlExecution && <pre className="rounded bg-muted p-2">{JSON.stringify(validation.ddlExecution, null, 2)}</pre>}
                  </>
                )}
              </div>
            )}
            {bottomTab === 'execution' && (
              <div className="space-y-2 font-mono text-xs">
                {!execution && <div className="font-sans text-muted-foreground">Run Execute DDL to test your schema inside the isolated assessment database.</div>}
                {execution && (
                  <>
                    <div className={execution.success ? 'text-emerald-700' : 'text-red-700'}>{execution.success ? 'DDL executed successfully.' : `DDL failed: ${execution.error || 'unknown error'}`} ({execution.durationMs} ms)</div>
                    {execution.schema?.length > 0 && (
                      <div className="space-y-1">
                        {execution.schema.map((s: any) => <div key={`${s.type}-${s.name}`} className="rounded bg-muted p-2"><span className="font-semibold">{s.type} {s.name}</span>{s.sql ? <pre className="mt-1 whitespace-pre-wrap">{s.sql}</pre> : null}</div>)}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
            {bottomTab === 'history' && (
              <div className="space-y-1 font-mono text-xs">
                {(!attempt.executionHistory || attempt.executionHistory.length === 0) ? <div className="font-sans text-muted-foreground">No executions recorded yet.</div> : [...attempt.executionHistory].reverse().map((h: any) => (
                  <div key={h.id || `${h.executedAt}-${h.status}`} className="rounded border p-2">
                    <span className={h.status === 'SUCCESS' ? 'text-emerald-700' : 'text-red-700'}>{h.status}</span> · {h.durationMs} ms · {new Date(h.executedAt).toLocaleTimeString()}
                    <pre className="mt-1 whitespace-pre-wrap text-[11px] text-muted-foreground">{h.sql}</pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Property panel */}
      <aside className="hidden w-80 shrink-0 flex-col overflow-auto border-l bg-card p-3 text-xs xl:flex">
        {selectedRel ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between"><h2 className="flex items-center gap-1 text-sm font-semibold"><Link2 className="h-4 w-4" /> Relationship</h2><button onClick={() => { applyVisual(removeRelationshipFromVisual(visual, selectedRel.id || '')); setSelectedRelId(undefined); }} className="rounded border px-2 py-1 text-red-600 hover:bg-red-50">Delete</button></div>
            <label className="block">From table<select value={selectedRel.fromTable} onChange={(e) => applyVisual({ ...visual, relationships: visual.relationships.map((r) => r.id === selectedRel.id ? { ...r, fromTable: e.target.value } : r) })} className="mt-1 w-full rounded border bg-background p-1.5">{visual.tables.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}</select></label>
            <label className="block">From column<select value={selectedRel.fromColumn} onChange={(e) => { const next = { ...visual, relationships: visual.relationships.map((r) => r.id === selectedRel.id ? { ...r, fromColumn: e.target.value } : r) }; applyVisual(next); }} className="mt-1 w-full rounded border bg-background p-1.5">{(visual.tables.find((t) => t.name === selectedRel.fromTable)?.columns || []).map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}</select></label>
            <label className="block">To table<select value={selectedRel.toTable} onChange={(e) => applyVisual({ ...visual, relationships: visual.relationships.map((r) => r.id === selectedRel.id ? { ...r, toTable: e.target.value } : r) })} className="mt-1 w-full rounded border bg-background p-1.5">{visual.tables.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}</select></label>
            <label className="block">To column<select value={selectedRel.toColumn || 'id'} onChange={(e) => applyVisual({ ...visual, relationships: visual.relationships.map((r) => r.id === selectedRel.id ? { ...r, toColumn: e.target.value } : r) })} className="mt-1 w-full rounded border bg-background p-1.5">{(visual.tables.find((t) => t.name === selectedRel.toTable)?.columns || []).map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}</select></label>
            <label className="block">Relationship type<select value={selectedRel.type || 'many-to-one'} onChange={(e) => applyVisual({ ...visual, relationships: visual.relationships.map((r) => r.id === selectedRel.id ? { ...r, type: e.target.value } : r) })} className="mt-1 w-full rounded border bg-background p-1.5"><option value="many-to-one">Many-to-one</option><option value="one-to-one">One-to-one</option><option value="one-to-many">One-to-many</option><option value="many-to-many">Many-to-many</option></select></label>
          </div>
        ) : selectedTable ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between"><h2 className="flex items-center gap-1 text-sm font-semibold"><Table2 className="h-4 w-4" /> Table properties</h2><button onClick={() => { applyVisual(removeTableFromVisual(visual, selectedTable.id || '')); setSelectedTableId(undefined); }} className="rounded border px-2 py-1 text-red-600 hover:bg-red-50">Delete table</button></div>
            <label className="block">Table name<input value={selectedTable.name} onChange={(e) => applyVisual(updateTableInVisual(visual, selectedTable.id || '', { name: e.target.value }))} className="mt-1 w-full rounded border bg-background p-1.5 font-mono" /></label>
            <div className="flex items-center justify-between"><span className="font-semibold">Columns</span><button onClick={() => applyVisual(addColumnToTable(visual, selectedTable.id || ''))} className="rounded border px-2 py-1 hover:bg-muted">+ Add column</button></div>
            <div className="space-y-2">
              {selectedTable.columns.map((col, idx) => (
                <div key={col.id || idx} className="rounded-md border bg-background p-2">
                  <div className="flex items-center gap-1">
                    <input value={col.name} onChange={(e) => applyVisual(updateColumnInVisual(visual, selectedTable.id || '', col.id || '', { name: e.target.value }))} className="min-w-0 flex-1 rounded border px-1.5 py-1 font-mono" placeholder="column" />
                    <button title="Remove column" onClick={() => applyVisual(removeColumnFromTable(visual, selectedTable.id || '', col.id || ''))} className="rounded p-1 text-red-600 hover:bg-red-50"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <select value={col.type} onChange={(e) => applyVisual(updateColumnInVisual(visual, selectedTable.id || '', col.id || '', { type: e.target.value }))} className="rounded border px-1.5 py-1">
                      {[...new Set([col.type, ...DB_TYPES.map((t) => t.value)])].map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <label className="flex items-center gap-1 rounded border px-1.5 py-0.5"><input type="checkbox" checked={Boolean(col.primaryKey)} onChange={(e) => applyVisual(updateColumnInVisual(visual, selectedTable.id || '', col.id || '', { primaryKey: e.target.checked, notNull: e.target.checked || Boolean(col.notNull) }))} /> PK</label>
                    <label className="flex items-center gap-1 rounded border px-1.5 py-0.5"><input type="checkbox" checked={Boolean(col.notNull)} onChange={(e) => applyVisual(updateColumnInVisual(visual, selectedTable.id || '', col.id || '', { notNull: e.target.checked }))} /> NN</label>
                    <label className="flex items-center gap-1 rounded border px-1.5 py-0.5"><input type="checkbox" checked={Boolean(col.unique)} onChange={(e) => applyVisual(updateColumnInVisual(visual, selectedTable.id || '', col.id || '', { unique: e.target.checked }))} /> Unique</label>
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <span className="text-[10px] text-muted-foreground">Default</span>
                    <input value={col.defaultValue ?? ''} onChange={(e) => applyVisual(updateColumnInVisual(visual, selectedTable.id || '', col.id || '', { defaultValue: e.target.value === '' ? undefined : e.target.value }))} className="min-w-0 flex-1 rounded border px-1.5 py-1 font-mono text-[11px]" placeholder="none" />
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <span className="text-[10px] text-muted-foreground">FK →</span>
                    <select value={col.references?.table || ''} onChange={(e) => updateRef(selectedTable.id || '', col.id || '', e.target.value, e.target.value ? (visual.tables.find((t) => t.name === e.target.value)?.columns.find((c) => c.primaryKey)?.name || 'id') : '')} className="min-w-0 flex-1 rounded border px-1.5 py-1 text-[11px]">
                      <option value="">None</option>
                      {visual.tables.filter((t) => t.id !== selectedTable.id).map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
                    </select>
                    {col.references?.table && (
                      <select value={col.references.column || 'id'} onChange={(e) => updateRef(selectedTable.id || '', col.id || '', col.references?.table || '', e.target.value)} className="rounded border px-1.5 py-1 text-[11px]">
                        {(visual.tables.find((t) => t.name === col.references?.table)?.columns || []).map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                      </select>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between"><span className="font-semibold">Indexes</span><button onClick={() => addIndex(selectedTable.id || '')} className="rounded border px-2 py-1 hover:bg-muted">+ Add index</button></div>
              {(selectedTable.indexes || []).length === 0 && <div className="text-muted-foreground">No extra indexes.</div>}
              {(selectedTable.indexes || []).map((idx: any, i: number) => (
                <div key={`${idx.name}-${i}`} className="mb-1 flex items-center justify-between rounded border bg-background px-2 py-1">
                  <span className="truncate font-mono text-[11px]">{idx.unique ? 'UNIQUE ' : ''}({(idx.columns || []).join(', ')})</span>
                  <button onClick={() => { const indexes = (selectedTable.indexes || []).filter((_: any, j: number) => j !== i); applyVisual(updateTableInVisual(visual, selectedTable.id || '', { indexes })); }} className="text-red-600"><Trash2 className="h-3 w-3" /></button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold">Schema explorer</h2>
            <p className="text-muted-foreground">Click a table or relationship on the canvas to edit it. Drag from a table's right connector to another table's left connector to add a foreign-key relationship.</p>
            <label className="block">Schema name<input value={visual.name || ''} onChange={(e) => applyVisual({ ...visual, name: e.target.value })} className="mt-1 w-full rounded border bg-background p-1.5 font-mono" /></label>
            <div className="rounded-md border p-2">
              <div><strong>{visual.tables.length}</strong> table(s)</div>
              <div><strong>{visual.tables.reduce((s, t) => s + t.columns.length, 0)}</strong> column(s)</div>
              <div><strong>{visual.relationships.length}</strong> relationship(s)</div>
            </div>
            <div className="space-y-1">
              {visual.tables.map((t) => (
                <button key={t.id} onClick={() => setSelectedTableId(t.id)} className="flex w-full items-center justify-between rounded border px-2 py-1 text-left hover:bg-muted">
                  <span className="font-mono">{t.name}</span><span className="text-muted-foreground">{t.columns.length} cols</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

export default DesignWorkspace;
