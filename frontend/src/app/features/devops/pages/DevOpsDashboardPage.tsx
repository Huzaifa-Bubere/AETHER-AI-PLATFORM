import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Bot, Clock, Filter, Layers, Search, Terminal, Trophy } from 'lucide-react';
import { devopsApi } from '../services/devops';
import type { DoAssessmentCard } from '../types';
import { DO_CATEGORIES, DO_DIFFICULTIES, DO_TECHNOLOGIES, categoryLabel } from '../utils';

const STATUS_FILTERS: Array<[string, string]> = [['', 'Any status'], ['AVAILABLE', 'Available'], ['NOT_STARTED', 'Not started'], ['IN_PROGRESS', 'In progress'], ['COMPLETED', 'Completed']];
const DURATION_FILTERS: Array<[string, string]> = [['', 'Any duration'], ['short', 'Up to 30 minutes'], ['medium', '31 to 90 minutes'], ['long', 'More than 90 minutes']];

export function DevOpsDashboardPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<DoAssessmentCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [category, setCategory] = useState('');
  const [technology, setTechnology] = useState('');
  const [status, setStatus] = useState('');
  const [duration, setDuration] = useState('');
  const [selected, setSelected] = useState<{ assessment: any } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [starting, setStarting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await devopsApi.listAssessments({ difficulty, category, technology, status, duration, search });
      setItems(Array.isArray(data) ? data : []);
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
  }, [difficulty, category, technology, status, duration, search]);

  const openOverview = async (id: string) => {
    setDetailLoading(true);
    setAccepted(false);
    setError('');
    try {
      setSelected(await devopsApi.getAssessment(id));
    } catch (e: any) {
      setError(e?.message || 'Failed to load assessment instructions');
    } finally {
      setDetailLoading(false);
    }
  };

  const start = async (assessmentId: string) => {
    if (!accepted) { setError('You must read and accept the instructions before starting.'); return; }
    setStarting(true);
    try {
      const result = await devopsApi.start(assessmentId, true);
      navigate(`/devops/attempts/${result.attempt.id}`);
    } catch (e: any) {
      setError(e?.message || 'Could not start assessment');
      setStarting(false);
    }
  };

  const assessment = selected?.assessment;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-bold"><Terminal className="h-7 w-7" /> DevOps Round</h1>
          <p className="mt-1 text-muted-foreground">Solve practical Linux, Git, Docker, CI/CD, Kubernetes, networking, scripting, and deployment tasks in an isolated virtual terminal.</p>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Trophy className="h-4 w-4" /> State-based evaluation on the backend
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search assessments" className="w-full rounded-md border bg-background py-2 pl-9 pr-3 text-sm" />
        </div>
        <div className="flex items-center gap-1 text-sm text-muted-foreground"><Filter className="h-4 w-4" /> Filters</div>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" aria-label="DevOps category">
          <option value="">All categories</option>
          {DO_CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" aria-label="Difficulty">
          <option value="">All difficulties</option>
          {DO_DIFFICULTIES.map((d) => <option key={d}>{d}</option>)}
        </select>
        <select value={technology} onChange={(e) => setTechnology(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" aria-label="Technology">
          <option value="">All technologies</option>
          {DO_TECHNOLOGIES.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" aria-label="Status">
          {STATUS_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select value={duration} onChange={(e) => setDuration(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" aria-label="Duration">
          {DURATION_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>

      {error && <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {loading && <div className="p-6 text-muted-foreground">Loading assessments...</div>}
      {!loading && items.length === 0 && (
        <div className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">No DevOps assessments match your filters.</div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => {
          const canStart = item.availability.available && item.attemptsRemaining > 0;
          return (
            <div key={item._id} className="flex flex-col rounded-xl border bg-card p-5 shadow-sm">
              <div className="mb-2 flex items-start justify-between gap-2">
                <h2 className="font-semibold leading-tight">{item.title}</h2>
                <span className="shrink-0 rounded-full border px-2 py-0.5 text-xs">{item.difficulty}</span>
              </div>
              <p className="mb-3 line-clamp-2 text-sm text-muted-foreground">{item.description}</p>
              <div className="mb-3 flex flex-wrap gap-1">
                <span className="rounded bg-secondary px-2 py-0.5 text-xs">{item.categoryLabel || categoryLabel(item.category)}</span>
                {(item.technologies || []).map((t) => <span key={t} className="rounded bg-muted px-2 py-0.5 text-xs">{t}</span>)}
              </div>
              {(item.requiredSkills || []).length > 0 && (
                <p className="mb-2 text-xs text-muted-foreground"><strong>Skills:</strong> {item.requiredSkills.join(', ')}</p>
              )}
              <div className="mb-2 flex flex-wrap gap-2 text-xs">
                <span className="rounded bg-muted px-2 py-0.5">{item.taskCount} task{item.taskCount === 1 ? '' : 's'}</span>
                <span className={`rounded px-2 py-0.5 ${item.completionStatus === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : item.completionStatus === 'IN_PROGRESS' ? 'bg-amber-100 text-amber-800' : 'bg-muted'}`}>
                  {item.completionStatus.replace('_', ' ')}
                </span>
                {!item.availability.available && <span className="rounded bg-red-100 px-2 py-0.5 text-red-700">{item.availability.reason || 'Unavailable'}</span>}
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {item.durationMinutes} min</span>
                <span className="flex items-center gap-1"><Layers className="h-3.5 w-3.5" /> {item.totalMarks} marks</span>
                <span className="flex items-center gap-1"><Trophy className="h-3.5 w-3.5" /> Best: {item.bestScore == null ? '—' : `${item.bestScore}%`}</span>
                <span className="flex items-center gap-1"><Bot className="h-3.5 w-3.5" /> {item.aiAssistancePolicy?.label || 'No AI assistance'}</span>
              </div>
              <div className="mt-2 text-xs text-muted-foreground">Previous attempts: {item.attemptsUsed} / {item.attemptLimit} · Tests: {item.testCount}</div>
              <div className="mt-4 flex gap-2">
                <button onClick={() => openOverview(item._id)} className="flex-1 rounded-md border px-3 py-2 text-sm hover:bg-muted">Instructions</button>
                {item.completionStatus === 'IN_PROGRESS' && item.activeAttemptId ? (
                  <button onClick={() => navigate(`/devops/attempts/${item.activeAttemptId}`)} className="flex flex-1 items-center justify-center gap-1 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground hover:opacity-90">
                    Continue <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button disabled={!canStart} onClick={() => openOverview(item._id)} className="flex flex-1 items-center justify-center gap-1 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-50">
                    {item.attemptsRemaining <= 0 ? 'Limit reached' : 'Start'} <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {(selected || detailLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => { if (!starting) setSelected(null); }}>
          <div className="max-h-[90vh] w-full max-w-4xl overflow-auto rounded-xl bg-background p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            {detailLoading || !selected || !assessment ? (
              <div>Loading instructions...</div>
            ) : (
              <>
                <div className="mb-4 flex items-start justify-between gap-4">
                  <div>
                    <h2 className="flex items-center gap-2 text-xl font-bold"><Terminal className="h-5 w-5" /> {assessment.title}</h2>
                    <p className="text-sm text-muted-foreground">{assessment.categoryLabel} · {assessment.difficulty} · {(assessment.technologies || []).join(', ')}</p>
                  </div>
                  <button className="rounded-md border px-3 py-1 text-sm" onClick={() => setSelected(null)}>Close</button>
                </div>
                <div className="space-y-4 text-sm">
                  <section>
                    <h3 className="mb-1 font-semibold">Scenario</h3>
                    <p className="whitespace-pre-wrap text-muted-foreground">{assessment.scenario || assessment.description}</p>
                  </section>
                  {assessment.requiredSkills?.length > 0 && (
                    <section>
                      <h3 className="mb-1 font-semibold">Required skills</h3>
                      <div className="flex flex-wrap gap-1">
                        {assessment.requiredSkills.map((s: string) => <span key={s} className="rounded border px-2 py-0.5 text-xs">{s}</span>)}
                      </div>
                    </section>
                  )}
                  <section>
                    <h3 className="mb-1 font-semibold">Tasks ({assessment.tasks?.length || 0})</h3>
                    <div className="space-y-3">
                      {(assessment.tasks || []).map((t: any) => (
                        <div key={t.taskId} className="rounded-md border p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium">Task {t.order}: {t.title}</span>
                            <span className="text-xs text-muted-foreground">{t.marks} marks · {t.durationMinutes} min · {t.difficulty}</span>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1 text-xs">
                            <span className="rounded bg-muted px-2 py-0.5">{t.categoryLabel || categoryLabel(t.category)}</span>
                            <span className="rounded bg-muted px-2 py-0.5">{t.taskType}</span>
                            {(t.requiredTools || []).map((tool: string) => <span key={tool} className="rounded bg-muted px-2 py-0.5">{tool}</span>)}
                          </div>
                          <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{t.instructions}</p>
                          {t.expectedFinalState && <p className="mt-1 text-xs text-muted-foreground"><strong>Expected final state:</strong> {t.expectedFinalState}</p>}
                          {(t.objectives || []).length > 0 && (
                            <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">
                              {t.objectives.map((o: string, i: number) => <li key={i}>{o}</li>)}
                            </ul>
                          )}
                          <div className="mt-1 text-xs text-muted-foreground">
                            <strong>Checks:</strong> {t.visibleTests?.length || 0} visible · {t.hiddenTestCount || 0} hidden
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                  <section className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
                    <div><strong>Duration:</strong> {assessment.durationMinutes} minutes</div>
                    <div><strong>Total marks:</strong> {assessment.totalMarks}</div>
                    <div><strong>Attempt limit:</strong> {assessment.attemptLimit} (used {assessment.attemptsUsed})</div>
                    <div><strong>Best score:</strong> {assessment.bestScore == null ? '—' : `${assessment.bestScore}%`}</div>
                    <div><strong>AI assistance policy:</strong> {assessment.aiAssistancePolicy?.label} ({assessment.aiAssistancePolicy?.maxRequests} requests max)</div>
                    <div><strong>Passing percentage:</strong> {assessment.passingPercentage ?? 40}%</div>
                    <div className="sm:col-span-2"><strong>Previous attempts:</strong> {(assessment.previousAttempts || []).length === 0 ? 'None' : assessment.previousAttempts.map((a: any) => `#${a.attemptNumber}: ${a.percentage ?? '—'}%`).join(' · ')}</div>
                  </section>
                  <section>
                    <h3 className="mb-1 font-semibold">Submission rules</h3>
                    <ul className="list-disc pl-5 text-muted-foreground">
                      {(assessment.submissionRules || []).map((x: string) => <li key={x}>{x}</li>)}
                    </ul>
                  </section>
                  <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
                    <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5" />
                    <span>I have read the instructions and understand the AI assistance policy, the isolated environment rules, and that commands run only inside my assessment workspace.</span>
                  </label>
                </div>
                <div className="mt-5 flex justify-end gap-2">
                  <button className="rounded-md border px-4 py-2 text-sm" onClick={() => setSelected(null)}>Cancel</button>
                  <button disabled={starting || !accepted || assessment.attemptsUsed >= assessment.attemptLimit} onClick={() => start(assessment._id)} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-60">
                    {starting ? 'Starting...' : 'Accept and Start Assessment'}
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

export default DevOpsDashboardPage;
