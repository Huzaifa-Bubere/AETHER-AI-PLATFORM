import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Clock, Database, Filter, Layers, PlayCircle, Search, Trophy } from 'lucide-react';
import { databaseRoundApi } from '../services/databaseRound';
import { DB_CATEGORIES, DB_DIFFICULTIES, DB_ENGINE_LABELS } from '../utils';
import type { DatabaseAssessmentCard } from '../types';

const TYPE_LABELS: Record<string, string> = {
  QUERY: 'SQL Query Writing',
  OPTIMIZATION: 'Debugging & Optimization',
  DESIGN: 'Database Design',
  NORMALIZATION: 'Normalization',
};

export function DatabaseDashboardPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<DatabaseAssessmentCard[]>([]);
  const [history, setHistory] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [category, setCategory] = useState('');
  const [engine, setEngine] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [starting, setStarting] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [assessments, hist] = await Promise.all([
        databaseRoundApi.listAssessments({ difficulty, category, engine, search }),
        databaseRoundApi.history().catch(() => null),
      ]);
      setItems(Array.isArray(assessments) ? assessments : []);
      setHistory(hist);
    } catch (e: any) {
      setError(e?.message || 'Failed to load assessments');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [difficulty, category, engine, search]);

  const openInstructions = async (id: string) => {
    setDetailLoading(true);
    setSelected({ loading: true, id });
    try {
      const detail = await databaseRoundApi.getAssessment(id);
      setSelected({ ...detail, id });
    } catch (e: any) {
      setError(e?.message || 'Failed to load problem details');
      setSelected(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const start = async (id: string) => {
    setStarting(id);
    setError('');
    try {
      const result = await databaseRoundApi.start(id);
      navigate(`/database-round/attempts/${result.attempt.id}`);
    } catch (e: any) {
      setError(e?.message || 'Could not start assessment');
      setStarting('');
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Database Round</h1>
          <p className="mt-1 text-muted-foreground">SQL, query optimization, indexing, database design, and normalization.</p>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Trophy className="h-4 w-4" /> {history?.statistics?.completedAttempts ?? 0} completed attempts
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search assessments" className="w-full rounded-md border bg-background py-2 pl-9 pr-3 text-sm" />
        </div>
        <div className="flex items-center gap-1 text-sm text-muted-foreground"><Filter className="h-4 w-4" /> Filters</div>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm">
          <option value="">All categories</option>
          {DB_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm">
          <option value="">All difficulties</option>
          {DB_DIFFICULTIES.map((d) => <option key={d}>{d}</option>)}
        </select>
        <select value={engine} onChange={(e) => setEngine(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm">
          <option value="">All engines</option>
          {Object.entries(DB_ENGINE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>

      {error && <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {loading && <div className="p-6 text-muted-foreground">Loading assessments...</div>}

      {!loading && items.length === 0 && (
        <div className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">
          No Database Round assessments match your filters. An admin can seed the sample assessments from Admin → Database Round.
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => (
          <div key={item._id} className="flex flex-col rounded-xl border bg-card p-5 shadow-sm">
            <div className="mb-2 flex items-start justify-between gap-2">
              <h2 className="font-semibold leading-tight">{item.title}</h2>
              <span className="whitespace-nowrap rounded-full border px-2 py-0.5 text-xs">{item.difficulty}</span>
            </div>
            <p className="mb-3 line-clamp-2 text-sm text-muted-foreground">{item.description}</p>
            <div className="mb-3 flex flex-wrap gap-1">
              <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">{item.category}</span>
              <span className="rounded bg-secondary px-2 py-0.5 text-xs">{TYPE_LABELS[item.assessmentType] || item.assessmentType}</span>
            </div>
            <div className="mb-3 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-1"><Database className="h-3.5 w-3.5" /> {DB_ENGINE_LABELS[item.databaseEngine] || item.databaseEngine}</span>
              <span className="flex items-center gap-1"><Layers className="h-3.5 w-3.5" /> {String(item.sqlDialect || item.databaseEngine).toUpperCase()} dialect</span>
              <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {item.durationMinutes} min</span>
              <span className="flex items-center gap-1"><Trophy className="h-3.5 w-3.5" /> {item.maxMarks} marks</span>
            </div>
            <div className="mb-3 rounded-md bg-muted/60 p-2 text-xs">
              <div>Attempts: {item.previousAttempts} · Completed: {item.completedAttempts}</div>
              <div className="mt-0.5 font-medium">Best score: {item.bestPercentage !== null && item.bestPercentage !== undefined ? `${item.bestPercentage}%` : '—'} {item.completed ? '· Completed' : ''}</div>
            </div>
            <div className="mt-auto flex gap-2">
              <button onClick={() => openInstructions(item._id)} className="flex-1 rounded-md border px-3 py-2 text-sm hover:bg-muted">Instructions</button>
              <button disabled={starting === item._id} onClick={() => start(item._id)} className="flex flex-1 items-center justify-center gap-1 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-60">
                {starting === item._id ? 'Starting...' : item.inProgressAttemptId ? 'Resume' : 'Start'} <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border bg-card p-4">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">Recent attempts</h2>
          <span className="text-xs text-muted-foreground">{history?.statistics?.totalAttempts ?? 0} total</span>
        </div>
        {history?.attempts?.length ? (
          <div className="divide-y">
            {history.attempts.slice(0, 8).map((a: any) => (
              <div key={a.attemptId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div>
                  <span className="font-medium">{a.title}</span>
                  <span className="ml-2 text-xs text-muted-foreground">{a.category} · {new Date(a.startedAt).toLocaleString()}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`rounded px-2 py-0.5 text-xs ${a.status === 'EVALUATED' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{a.status.replace('_', ' ')}</span>
                  {typeof a.percentage === 'number' && <span className="text-xs font-semibold">{a.percentage}%</span>}
                  {a.status === 'IN_PROGRESS' && <Link to={`/database-round/attempts/${a.attemptId}`} className="flex items-center gap-1 text-xs text-primary hover:underline"><PlayCircle className="h-3.5 w-3.5" /> Resume</Link>}
                  {a.status === 'EVALUATED' && <Link to={`/database-round/attempts/${a.attemptId}/result`} className="text-xs text-primary hover:underline">View result</Link>}
                </div>
              </div>
            ))}
          </div>
        ) : <div className="text-sm text-muted-foreground">No attempts yet.</div>}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => { if (!starting) setSelected(null); }}>
          <div className="max-h-[90vh] w-full max-w-3xl overflow-auto rounded-xl bg-background p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            {detailLoading || selected.loading ? <div>Loading problem details...</div> : (
              <>
                <div className="mb-4 flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold">{selected.assessment.title}</h2>
                    <p className="text-sm text-muted-foreground">{selected.assessment.category} · {selected.assessment.difficulty} · {DB_ENGINE_LABELS[selected.assessment.databaseEngine] || selected.assessment.databaseEngine}</p>
                  </div>
                  <button className="rounded-md border px-3 py-1 text-sm" onClick={() => setSelected(null)}>Close</button>
                </div>
                <div className="space-y-4 text-sm">
                  <section><h3 className="mb-1 font-semibold">Problem statement</h3><p className="whitespace-pre-wrap text-muted-foreground">{selected.assessment.problemStatement || selected.assessment.description}</p></section>
                  {selected.assessment.businessScenario && <section><h3 className="mb-1 font-semibold">Business scenario</h3><p className="whitespace-pre-wrap text-muted-foreground">{selected.assessment.businessScenario}</p></section>}
                  {selected.assessment.instructions?.length > 0 && <section><h3 className="mb-1 font-semibold">Instructions</h3><ul className="list-disc pl-5 text-muted-foreground">{selected.assessment.instructions.map((x: string) => <li key={x}>{x}</li>)}</ul></section>}
                  {selected.assessment.expectedOutputColumns?.length > 0 && <section><h3 className="mb-1 font-semibold">Expected output columns</h3><div className="flex flex-wrap gap-1">{selected.assessment.expectedOutputColumns.map((x: any) => <span key={typeof x === 'string' ? x : JSON.stringify(x)} className="rounded border px-2 py-0.5 font-mono text-xs">{typeof x === 'string' ? x : x.name}</span>)}</div></section>}
                  {selected.assessment.constraints?.length > 0 && <section><h3 className="mb-1 font-semibold">Constraints</h3><ul className="list-disc pl-5 text-muted-foreground">{selected.assessment.constraints.map((x: string) => <li key={x}>{x}</li>)}</ul></section>}
                  {selected.assessment.schema?.tables?.length > 0 && <section>
                    <h3 className="mb-1 font-semibold">Database schema</h3>
                    <div className="space-y-2">
                      {selected.assessment.schema.tables.map((t: any) => (
                        <div key={t.name} className="rounded-md border p-2">
                          <div className="font-mono text-xs font-semibold">{t.name}</div>
                          <div className="mt-1 flex flex-wrap gap-1">{(t.columns || []).map((c: any) => <span key={c.name} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">{c.name} {c.type}{c.primaryKey ? ' PK' : ''}{c.references ? ` FK→${c.references.table}` : ''}</span>)}</div>
                        </div>
                      ))}
                    </div>
                  </section>}
                  <section className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
                    <div><strong>Database engine:</strong> {DB_ENGINE_LABELS[selected.assessment.databaseEngine] || selected.assessment.databaseEngine}</div>
                    <div><strong>SQL dialect:</strong> {selected.assessment.sqlDialect}</div>
                    <div><strong>Difficulty:</strong> {selected.assessment.difficulty}</div>
                    <div><strong>Time limit:</strong> {selected.assessment.durationMinutes} minutes</div>
                    <div><strong>Maximum marks:</strong> {selected.assessment.maxMarks}</div>
                    <div><strong>Attempts allowed:</strong> {selected.assessment.maxAttempts}</div>
                    <div><strong>Previous attempts:</strong> {selected.attemptStats?.attempts ?? 0}</div>
                    <div><strong>Best score:</strong> {selected.attemptStats?.bestPercentage !== null && selected.attemptStats?.bestPercentage !== undefined ? `${selected.attemptStats.bestPercentage}%` : '—'}</div>
                    <div><strong>Operation mode:</strong> {selected.assessment.readOnly ? 'Read-only queries' : 'DDL/design mode'}</div>
                    <div><strong>Hints available:</strong> {selected.assessment.hints?.length ?? 0}</div>
                  </section>
                  <p className="text-xs text-muted-foreground">Hidden test cases and hidden evaluation rules are not shown. Your SQL runs only inside an isolated assessment database.</p>
                </div>
                <div className="mt-5 flex justify-end gap-2">
                  <button className="rounded-md border px-4 py-2 text-sm" onClick={() => setSelected(null)}>Cancel</button>
                  <button disabled={starting === selected.id} onClick={() => start(selected.id)} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-60">
                    {starting === selected.id ? 'Starting...' : 'Start Assessment'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default DatabaseDashboardPage;
