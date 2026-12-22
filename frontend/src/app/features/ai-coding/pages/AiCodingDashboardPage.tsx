import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Bot, Clock, Filter, Layers, Search, Trophy } from 'lucide-react';
import { aiCodingApi } from '../services/aiCoding';
import type { AcAssessmentCard } from '../types';

const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];
const TECHNOLOGIES = ['MERN', 'React', 'Node.js', 'Express', 'TypeScript', 'JavaScript', 'Python', 'Java', 'FastAPI', 'MongoDB', 'PostgreSQL', 'Full-stack'];
const CATEGORIES = ['Web Development', 'Full-stack', 'Backend', 'Frontend', 'Python', 'Java', 'Data Processing', 'Authentication', 'API Development'];
const STATUS_FILTERS: Array<[string, string]> = [['', 'Any status'], ['AVAILABLE', 'Available'], ['NOT_STARTED', 'Not started'], ['IN_PROGRESS', 'In progress'], ['COMPLETED', 'Completed']];
const DURATION_FILTERS: Array<[string, string]> = [['', 'Any duration'], ['short', 'Up to 90 minutes'], ['medium', '91 to 180 minutes'], ['long', 'More than 180 minutes']];

export function AiCodingDashboardPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<AcAssessmentCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [technology, setTechnology] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [duration, setDuration] = useState('');
  const [selected, setSelected] = useState<{ assessment: any; template: any } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [starting, setStarting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await aiCodingApi.listAssessments({ difficulty, technology, category, status, duration, search });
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
  }, [difficulty, technology, category, status, duration, search]);

  const openOverview = async (id: string) => {
    setDetailLoading(true);
    setAccepted(false);
    setError('');
    try {
      const detail = await aiCodingApi.getAssessment(id);
      setSelected(detail);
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
      const result = await aiCodingApi.start(assessmentId, true);
      navigate(`/ai-coding/attempts/${result.attempt.id}`);
    } catch (e: any) {
      setError(e?.message || 'Could not start assessment');
      setStarting(false);
    }
  };

  const assessment = selected?.assessment;
  const stage1 = (assessment?.stages || []).find((s: any) => s.stageType === 'repair');
  const stage2 = (assessment?.stages || []).find((s: any) => s.stageType === 'feature');

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">AI Coding Round</h1>
          <p className="mt-1 text-muted-foreground">Repair an existing project, then implement a new feature in the same repaired codebase.</p>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Trophy className="h-4 w-4" /> Two-stage project assessments
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search assessments" className="w-full rounded-md border bg-background py-2 pl-9 pr-3 text-sm" />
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
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm">
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm">
          {STATUS_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select value={duration} onChange={(e) => setDuration(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm">
          {DURATION_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>

      {error && <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {loading && <div className="p-6 text-muted-foreground">Loading assessments...</div>}
      {!loading && items.length === 0 && (
        <div className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">No assessments match your filters.</div>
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
                {(item.technologyStack || []).map((t) => <span key={t} className="rounded bg-secondary px-2 py-0.5 text-xs">{t}</span>)}
                <span className="rounded bg-muted px-2 py-0.5 text-xs">{item.category}</span>
              </div>
              <div className="mb-2 flex flex-wrap gap-2 text-xs">
                <span className="rounded bg-muted px-2 py-0.5">{item.stageCount} stage{item.stageCount === 1 ? '' : 's'}</span>
                <span className={`rounded px-2 py-0.5 ${item.completionStatus === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : item.completionStatus === 'IN_PROGRESS' ? 'bg-amber-100 text-amber-800' : 'bg-muted'}`}>
                  {item.completionStatus.replace('_', ' ')}
                </span>
                {!item.availability.available && <span className="rounded bg-red-100 px-2 py-0.5 text-red-700">{item.availability.reason || 'Unavailable'}</span>}
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {item.totalDuration} min</span>
                <span className="flex items-center gap-1"><Layers className="h-3.5 w-3.5" /> {item.totalMarks} marks</span>
                <span className="flex items-center gap-1"><Trophy className="h-3.5 w-3.5" /> Best: {item.bestScore == null ? '—' : `${item.bestScore}%`}</span>
                <span className="flex items-center gap-1"><Bot className="h-3.5 w-3.5" /> {item.aiAssistancePolicy?.label || 'No AI assistance'}</span>
              </div>
              <div className="mt-2 text-xs text-muted-foreground">Attempts used: {item.attemptsUsed} / {item.attemptLimit} · Stage marks: {item.stage1Marks} + {item.stage2Marks}</div>
              <div className="mt-4 flex gap-2">
                <button onClick={() => openOverview(item._id)} className="flex-1 rounded-md border px-3 py-2 text-sm hover:bg-muted">Instructions</button>
                {item.completionStatus === 'IN_PROGRESS' && item.activeAttemptId ? (
                  <button onClick={() => navigate(`/ai-coding/attempts/${item.activeAttemptId}`)} className="flex flex-1 items-center justify-center gap-1 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground hover:opacity-90">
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
                    <h2 className="text-xl font-bold">{assessment.title}</h2>
                    <p className="text-sm text-muted-foreground">{selected.template?.name} · {assessment.difficulty} · {assessment.technologyStack?.join(', ')}</p>
                  </div>
                  <button className="rounded-md border px-3 py-1 text-sm" onClick={() => setSelected(null)}>Close</button>
                </div>
                <div className="space-y-4 text-sm">
                  <section>
                    <h3 className="mb-1 font-semibold">Project description</h3>
                    <p className="whitespace-pre-wrap text-muted-foreground">{assessment.projectDescription || assessment.description}</p>
                  </section>
                  <section>
                    <h3 className="mb-1 font-semibold">Existing project functionality</h3>
                    <ul className="list-disc pl-5 text-muted-foreground">
                      {(assessment.existingFunctionality || []).map((x: string) => <li key={x}>{x}</li>)}
                    </ul>
                  </section>
                  <section className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-md border p-3">
                      <h3 className="mb-1 font-semibold">Stage 1 objectives — Project Repair</h3>
                      <p className="mb-1 text-xs text-muted-foreground">Duration: {stage1?.durationMinutes} minutes · Marks: {assessment.stage1Marks}</p>
                      <p className="mb-1 whitespace-pre-wrap text-muted-foreground">{stage1?.instructions}</p>
                      <ul className="list-disc pl-5 text-muted-foreground">
                        {(stage1?.objectives || []).map((x: string) => <li key={x}>{x}</li>)}
                      </ul>
                      {(stage1?.visibleClues || []).length > 0 && (
                        <div className="mt-2 text-xs text-muted-foreground"><strong>Clues:</strong> {(stage1?.visibleClues || []).join(' ')}</div>
                      )}
                    </div>
                    {assessment.stage2Enabled && stage2 && (
                      <div className="rounded-md border p-3">
                        <h3 className="mb-1 font-semibold">Stage 2 objectives — Feature Implementation</h3>
                        <p className="mb-1 text-xs text-muted-foreground">Duration: {stage2.durationMinutes} minutes · Marks: {assessment.stage2Marks}</p>
                        <p className="mb-1 whitespace-pre-wrap text-muted-foreground">{stage2.instructions}</p>
                        <ul className="list-disc pl-5 text-muted-foreground">
                          {(stage2.requirements || []).map((r: any) => <li key={r.requirementId}>{r.title} — {r.description}</li>)}
                        </ul>
                      </div>
                    )}
                  </section>
                  <section className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
                    <div><strong>Total duration:</strong> {assessment.totalDuration} minutes</div>
                    <div><strong>Marks distribution:</strong> Stage 1: {assessment.stage1Marks} · Stage 2: {assessment.stage2Marks} · Total: {assessment.totalMarks}</div>
                    <div><strong>Attempt limit:</strong> {assessment.attemptLimit} (used {assessment.attemptsUsed})</div>
                    <div><strong>Best score:</strong> {assessment.bestScore == null ? '—' : `${assessment.bestScore}%`}</div>
                    <div><strong>AI assistance policy:</strong> {assessment.aiAssistancePolicy?.label} ({assessment.aiAssistancePolicy?.maxRequests} requests max)</div>
                    <div><strong>Stage 2 unlock:</strong> {assessment.stages?.[0]?.stageType === 'repair' ? (selected.assessment as any).transitionMode || 'Configured by administrator' : 'After Stage 1'}</div>
                    <div><strong>Technology stack:</strong> {(assessment.technologyStack || []).join(', ')}</div>
                    <div><strong>Project files:</strong> {selected.template?.fileCount ?? 0} · <strong>Commands:</strong> {selected.template?.buildCommand} / {selected.template?.testCommand}</div>
                    <div className="sm:col-span-2"><strong>Available tools:</strong> {(selected.template?.allowedCommands || []).join(', ')} · Live preview supported</div>
                  </section>
                  <section>
                    <h3 className="mb-1 font-semibold">Evaluation criteria</h3>
                    <div className="flex flex-wrap gap-1">
                      {(assessment.evaluationCriteria || []).map((c: any, i: number) => (
                        <span key={`${c.stage}-${c.label}-${i}`} className="rounded border px-2 py-0.5 text-xs">Stage {c.stage}: {c.label} ({c.maxMarks})</span>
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
                    <span>I have read the instructions and understand the AI assistance policy, submission rules, and evaluation criteria.</span>
                  </label>
                </div>
                <div className="mt-5 flex justify-end gap-2">
                  <button className="rounded-md border px-4 py-2 text-sm" onClick={() => setSelected(null)}>Cancel</button>
                  <button disabled={starting || !accepted || assessment.attemptsRemaining <= 0 || !assessment.stage1Enabled} onClick={() => start(assessment._id)} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-60">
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

export default AiCodingDashboardPage;
