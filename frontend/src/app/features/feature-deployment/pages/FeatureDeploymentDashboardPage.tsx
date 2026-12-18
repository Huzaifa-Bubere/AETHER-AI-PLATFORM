import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Clock, FileCode2, Filter, Layers, Search, Trophy } from 'lucide-react';
import { featureDeploymentApi } from '../services/featureDeployment';
import { computeBestScores } from '../utils';
import type { FdAssessmentCard, FdAssessmentDetail } from '../types';

const DIFFICULTIES = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];
const TECHNOLOGIES = ['React', 'Node.js', 'Express', 'TypeScript', 'JavaScript', 'Python', 'FastAPI', 'MongoDB', 'PostgreSQL', 'Full-stack'];

export function FeatureDeploymentDashboardPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<FdAssessmentCard[]>([]);
  const [history, setHistory] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [technology, setTechnology] = useState('');
  const [selected, setSelected] = useState<FdAssessmentDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [starting, setStarting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [assessments, hist] = await Promise.all([
        featureDeploymentApi.listAssessments({ difficulty, technology, search }),
        featureDeploymentApi.history().catch(() => null),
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
  }, [difficulty, technology, search]);

  const bestByAssessment = useMemo(() => computeBestScores(history), [history]);

  const openInstructions = async (id: string) => {
    setDetailLoading(true);
    try {
      const detail = await featureDeploymentApi.getAssessment(id);
      setSelected(detail);
    } catch (e: any) {
      setError(e?.message || 'Failed to load instructions');
    } finally {
      setDetailLoading(false);
    }
  };

  const start = async (id: string) => {
    setStarting(true);
    try {
      const result = await featureDeploymentApi.start(id);
      navigate(`/feature-deployment/attempts/${result.attempt.id}`);
    } catch (e: any) {
      setError(e?.message || 'Could not start assessment');
      setStarting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Feature Deployment Round</h1>
          <p className="mt-1 text-muted-foreground">Extend existing projects without breaking them.</p>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Trophy className="h-4 w-4" /> {history?.statistics?.completedAttempts ?? 0} completed attempts
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search assessments"
            className="w-full rounded-md border bg-background py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <div className="flex items-center gap-1 text-sm text-muted-foreground"><Filter className="h-4 w-4" /> Filters</div>
        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm">
          <option value="">All difficulties</option>
          {DIFFICULTIES.map((d) => <option key={d}>{d}</option>)}
        </select>
        <select value={technology} onChange={(e) => setTechnology(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm">
          <option value="">All technologies</option>
          {TECHNOLOGIES.map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>

      {error && <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {loading && <div className="p-6 text-muted-foreground">Loading assessments...</div>}

      {!loading && items.length === 0 && (
        <div className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">No assessments match your filters.</div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => {
          const stats = bestByAssessment[item._id];
          const fileCount = (item as any).templateFileCount;
          return (
            <div key={item._id} className="flex flex-col rounded-xl border bg-card p-5 shadow-sm">
              <div className="mb-2 flex items-start justify-between gap-2">
                <h2 className="font-semibold leading-tight">{item.title}</h2>
                <span className="rounded-full border px-2 py-0.5 text-xs">{item.difficulty}</span>
              </div>
              <p className="mb-3 line-clamp-2 text-sm text-muted-foreground">{item.description}</p>
              <div className="mb-3 rounded-md bg-muted/60 p-2 text-sm">
                <span className="font-medium">New feature: </span>{item.requiredFeature}
              </div>
              <div className="mb-3 flex flex-wrap gap-1">
                {(item.technologyStack || []).map((t) => (
                  <span key={t} className="rounded bg-secondary px-2 py-0.5 text-xs">{t}</span>
                ))}
              </div>
              <div className="mt-auto grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {item.estimatedMinutes || item.durationMinutes} min</span>
                <span className="flex items-center gap-1"><Layers className="h-3.5 w-3.5" /> {item.maxMarks} marks</span>
                <span className="flex items-center gap-1"><FileCode2 className="h-3.5 w-3.5" /> {fileCount ? `${fileCount} files` : 'Multi-file project'}</span>
                <span className="flex items-center gap-1"><Trophy className="h-3.5 w-3.5" /> Best: {stats?.best ? `${stats.best}%` : '—'}</span>
              </div>
              <div className="mt-3 text-xs text-muted-foreground">Attempts: {stats?.attempts || 0} · Completed: {stats?.completed || 0}</div>
              <div className="mt-4 flex gap-2">
                <button onClick={() => openInstructions(item._id)} className="flex-1 rounded-md border px-3 py-2 text-sm hover:bg-muted">Instructions</button>
                <button onClick={() => start(item._id)} className="flex flex-1 items-center justify-center gap-1 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground hover:opacity-90">
                  Start <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {(selected || detailLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => { if (!starting) setSelected(null); }}>
          <div className="max-h-[90vh] w-full max-w-3xl overflow-auto rounded-xl bg-background p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            {detailLoading || !selected ? (
              <div>Loading instructions...</div>
            ) : (
              <>
                <div className="mb-4 flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold">{selected.assessment.title}</h2>
                    <p className="text-sm text-muted-foreground">{selected.template?.name}</p>
                  </div>
                  <button className="rounded-md border px-3 py-1 text-sm" onClick={() => setSelected(null)}>Close</button>
                </div>
                <div className="space-y-4 text-sm">
                  <section>
                    <h3 className="mb-1 font-semibold">Project overview</h3>
                    <p className="whitespace-pre-wrap text-muted-foreground">{selected.assessment.problemStatement || selected.assessment.description}</p>
                  </section>
                  <section>
                    <h3 className="mb-1 font-semibold">Existing functionality</h3>
                    <ul className="list-disc pl-5 text-muted-foreground">{(selected.assessment.existingFunctionality || []).map((x: string) => <li key={x}>{x}</li>)}</ul>
                  </section>
                  <section>
                    <h3 className="mb-1 font-semibold">Required new feature</h3>
                    <p className="text-muted-foreground">{selected.assessment.requiredFeature}</p>
                    <ul className="mt-1 list-disc pl-5 text-muted-foreground">{(selected.assessment.functionalRequirements || []).map((x: string) => <li key={x}>{x}</li>)}</ul>
                  </section>
                  <section>
                    <h3 className="mb-1 font-semibold">Acceptance criteria</h3>
                    <ul className="list-disc pl-5 text-muted-foreground">{(selected.assessment.acceptanceCriteria || []).map((x: string) => <li key={x}>{x}</li>)}</ul>
                  </section>
                  <section>
                    <h3 className="mb-1 font-semibold">Restrictions</h3>
                    <ul className="list-disc pl-5 text-muted-foreground">{(selected.assessment.restrictions || []).map((x: string) => <li key={x}>{x}</li>)}</ul>
                  </section>
                  <section className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
                    <div><strong>Technology:</strong> {(selected.assessment.technologyStack || []).join(', ')}</div>
                    <div><strong>Difficulty:</strong> {selected.assessment.difficulty}</div>
                    <div><strong>Time limit:</strong> {selected.assessment.durationMinutes} minutes</div>
                    <div><strong>Maximum marks:</strong> {selected.assessment.maxMarks}</div>
                    <div><strong>Build command:</strong> {selected.template?.buildCommand}</div>
                    <div><strong>Test command:</strong> {selected.template?.testCommand}</div>
                    <div><strong>Preview command:</strong> {selected.template?.previewCommand}</div>
                    <div><strong>Submission:</strong> One final submission after tests. Files are saved automatically.</div>
                  </section>
                  <section>
                    <h3 className="mb-1 font-semibold">Configuration</h3>
                    <div className="flex flex-wrap gap-2">
                      {Object.keys(selected.assessment.testConfig || {}).filter((k) => k !== 'hiddenTests' && k !== 'hiddenTestCommand').map((k) => (
                        <span key={k} className="rounded border px-2 py-0.5 text-xs">{k}: {String((selected.assessment.testConfig as any)[k])}</span>
                      ))}
                    </div>
                  </section>
                </div>
                <div className="mt-5 flex justify-end gap-2">
                  <button className="rounded-md border px-4 py-2 text-sm" onClick={() => setSelected(null)}>Cancel</button>
                  <button disabled={starting} onClick={() => start(selected.assessment._id)} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-60">
                    {starting ? 'Starting...' : 'Start Assessment'}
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
export default FeatureDeploymentDashboardPage;
