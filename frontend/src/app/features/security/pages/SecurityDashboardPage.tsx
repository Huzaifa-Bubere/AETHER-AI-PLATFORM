import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Bot, Clock, Filter, Layers, Search, Shield, ShieldAlert, Trophy } from 'lucide-react';
import { securityApi } from '../services/security';
import type { SecAssessmentCard } from '../types';
import { SEC_CATEGORIES, SEC_DIFFICULTIES, SEC_LANGUAGES, SEC_TYPES, categoryLabel } from '../utils';

const STATUS_FILTERS: Array<[string, string]> = [['', 'Any status'], ['AVAILABLE', 'Available'], ['NOT_STARTED', 'Not started'], ['IN_PROGRESS', 'In progress'], ['COMPLETED', 'Completed']];
const DURATION_FILTERS: Array<[string, string]> = [['', 'Any duration'], ['short', 'Up to 30 minutes'], ['medium', '31 to 90 minutes'], ['long', 'More than 90 minutes']];

export function SecurityDashboardPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<SecAssessmentCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [category, setCategory] = useState('');
  const [language, setLanguage] = useState('');
  const [assessmentType, setAssessmentType] = useState('');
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
      const data = await securityApi.listAssessments({ difficulty, category, language, assessmentType, status, duration, search });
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
  }, [difficulty, category, language, assessmentType, status, duration, search]);

  const openOverview = async (id: string) => {
    setDetailLoading(true);
    setAccepted(false);
    setError('');
    try {
      setSelected(await securityApi.getAssessment(id));
    } catch (e: any) {
      setError(e?.message || 'Failed to load assessment instructions');
    } finally {
      setDetailLoading(false);
    }
  };

  const start = async (assessmentId: string) => {
    if (!accepted) {
      setError('You must read and accept the instructions before starting.');
      return;
    }
    setStarting(true);
    try {
      const result = await securityApi.start(assessmentId, true);
      navigate(`/security/attempts/${result.attempt.id}`);
    } catch (e: any) {
      setError(e?.message || 'Could not start assessment');
      setStarting(false);
    }
  };

  const assessment = selected?.assessment;
  const firstTask = (assessment?.tasks || [])[0];

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-bold"><ShieldAlert className="h-7 w-7" /> Security Round</h1>
          <p className="mt-1 text-muted-foreground">Identify vulnerabilities, explain their impact, and repair insecure code in a safe assessment workspace.</p>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Trophy className="h-4 w-4" /> Practical application-security assessments
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search assessments" className="w-full rounded-md border bg-background py-2 pl-9 pr-3 text-sm" />
        </div>
        <div className="flex items-center gap-1 text-sm text-muted-foreground"><Filter className="h-4 w-4" /> Filters</div>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" aria-label="Security category">
          <option value="">All security categories</option>
          {SEC_CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" aria-label="Difficulty">
          <option value="">All difficulties</option>
          {SEC_DIFFICULTIES.map((d) => <option key={d}>{d}</option>)}
        </select>
        <select value={language} onChange={(e) => setLanguage(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" aria-label="Programming language">
          <option value="">All languages</option>
          {SEC_LANGUAGES.map((l) => <option key={l}>{l}</option>)}
        </select>
        <select value={assessmentType} onChange={(e) => setAssessmentType(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" aria-label="Assessment type">
          <option value="">All assessment types</option>
          {SEC_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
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
        <div className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">No security assessments match your filters.</div>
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
                <span className="rounded bg-muted px-2 py-0.5 text-xs">{item.assessmentTypeLabel}</span>
                {(item.supportedLanguages || []).map((l) => <span key={l} className="rounded bg-muted px-2 py-0.5 text-xs">{l}</span>)}
              </div>
              <div className="mb-2 flex flex-wrap gap-2 text-xs">
                <span className="rounded bg-muted px-2 py-0.5">{item.taskCount} task{item.taskCount === 1 ? '' : 's'}</span>
                <span className={`rounded px-2 py-0.5 ${item.completionStatus === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : item.completionStatus === 'IN_PROGRESS' ? 'bg-amber-100 text-amber-800' : 'bg-muted'}`}>
                  {item.completionStatus.replace('_', ' ')}
                </span>
                {item.findingsRequired && <span className="rounded bg-indigo-100 px-2 py-0.5 text-indigo-800">Findings required</span>}
                {!item.availability.available && <span className="rounded bg-red-100 px-2 py-0.5 text-red-700">{item.availability.reason || 'Unavailable'}</span>}
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {item.durationMinutes} min</span>
                <span className="flex items-center gap-1"><Layers className="h-3.5 w-3.5" /> {item.totalMarks} marks</span>
                <span className="flex items-center gap-1"><Trophy className="h-3.5 w-3.5" /> Best: {item.bestScore == null ? '—' : `${item.bestScore}%`}</span>
                <span className="flex items-center gap-1"><Bot className="h-3.5 w-3.5" /> {item.aiAssistancePolicy?.label || 'No AI assistance'}</span>
              </div>
              <div className="mt-2 text-xs text-muted-foreground">Attempts used: {item.attemptsUsed} / {item.attemptLimit} · Tests: {item.testCount}</div>
              <div className="mt-4 flex gap-2">
                <button onClick={() => openOverview(item._id)} className="flex-1 rounded-md border px-3 py-2 text-sm hover:bg-muted">Instructions</button>
                {item.completionStatus === 'IN_PROGRESS' && item.activeAttemptId ? (
                  <button onClick={() => navigate(`/security/attempts/${item.activeAttemptId}`)} className="flex flex-1 items-center justify-center gap-1 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground hover:opacity-90">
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
                    <h2 className="flex items-center gap-2 text-xl font-bold"><Shield className="h-5 w-5" /> {assessment.title}</h2>
                    <p className="text-sm text-muted-foreground">{assessment.categoryLabel} · {assessment.difficulty} · {assessment.assessmentTypeLabel} · {assessment.supportedLanguages?.join(', ')}</p>
                  </div>
                  <button className="rounded-md border px-3 py-1 text-sm" onClick={() => setSelected(null)}>Close</button>
                </div>
                <div className="space-y-4 text-sm">
                  <section>
                    <h3 className="mb-1 font-semibold">Scenario</h3>
                    <p className="whitespace-pre-wrap text-muted-foreground">{assessment.scenario || assessment.description}</p>
                  </section>
                  {assessment.securityObjective && (
                    <section>
                      <h3 className="mb-1 font-semibold">Security objective</h3>
                      <p className="whitespace-pre-wrap text-muted-foreground">{assessment.securityObjective}</p>
                    </section>
                  )}
                  <section>
                    <h3 className="mb-1 font-semibold">Tasks ({assessment.tasks?.length || 0})</h3>
                    <div className="space-y-3">
                      {(assessment.tasks || []).map((t: any) => (
                        <div key={t.taskId} className="rounded-md border p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium">Task {t.order}: {t.title}</span>
                            <span className="text-xs text-muted-foreground">{t.marks} marks · {t.timeAllocationMinutes} min · {t.difficulty}</span>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1 text-xs">
                            <span className="rounded bg-muted px-2 py-0.5">{t.vulnerabilityType || categoryLabel(t.vulnerabilityCategory)}</span>
                            {t.riskLevel && <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-900">Risk: {t.riskLevel}</span>}
                            <span className="rounded bg-muted px-2 py-0.5">{t.programmingLanguage}</span>
                            {t.findingsRequired && <span className="rounded bg-indigo-100 px-2 py-0.5 text-indigo-800">Findings required</span>}
                          </div>
                          <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{t.instructions}</p>
                          {t.expectedBehavior && <p className="mt-1 text-xs text-muted-foreground"><strong>Expected behavior:</strong> {t.expectedBehavior}</p>}
                          {(t.visibleTests || []).length > 0 && (
                            <div className="mt-1 text-xs text-muted-foreground">
                              <strong>Visible checks:</strong> {t.visibleTests.map((v: any) => v.path).join(', ')} · Hidden security checks: {t.hiddenTestCount}
                            </div>
                          )}
                          <div className="mt-1 text-xs text-muted-foreground"><strong>Commands:</strong> run <code>{t.commands?.buildCommand}</code> · test <code>{t.commands?.testCommand}</code> · security check <code>{t.commands?.securityCheckCommand}</code></div>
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
                    <div className="sm:col-span-2"><strong>Allowed tools:</strong> {(firstTask?.allowedTools || []).join(', ') || 'node'}</div>
                  </section>
                  <section>
                    <h3 className="mb-1 font-semibold">Evaluation criteria</h3>
                    <div className="flex flex-wrap gap-1">
                      {(assessment.evaluationCriteria || []).map((c: any) => (
                        <span key={c.key} className="rounded border px-2 py-0.5 text-xs">{c.label} ({c.maxMarks})</span>
                      ))}
                    </div>
                  </section>
                  <section>
                    <h3 className="mb-1 font-semibold">Submission rules</h3>
                    <ul className="list-disc pl-5 text-muted-foreground">
                      {(assessment.submissionRules || []).map((x: string) => <li key={x}>{x}</li>)}
                    </ul>
                  </section>
                  <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
                    <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5" />
                    <span>I have read the instructions and understand the AI assistance policy, submission rules, and that only the local assessment project may be tested.</span>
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

export default SecurityDashboardPage;
