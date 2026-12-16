import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Filter,
  History,
  Loader2,
  PlayCircle,
  RefreshCw,
  Search,
  Target,
} from 'lucide-react';
import { systemDesignApi } from '../features/system-design/services/systemDesign';
import type { AssessmentListing, HistoryAttempt, SdDifficulty } from '../features/system-design/types';

const DIFFICULTY_STYLES: Record<string, string> = {
  BEGINNER: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  INTERMEDIATE: 'bg-sky-50 text-sky-700 border-sky-200',
  ADVANCED: 'bg-amber-50 text-amber-800 border-amber-200',
  EXPERT: 'bg-rose-50 text-rose-700 border-rose-200',
};

const DIFFICULTIES: Array<{ value: '' | SdDifficulty; label: string }> = [
  { value: '', label: 'All levels' },
  { value: 'BEGINNER', label: 'Beginner' },
  { value: 'INTERMEDIATE', label: 'Intermediate' },
  { value: 'ADVANCED', label: 'Advanced' },
  { value: 'EXPERT', label: 'Expert' },
];

const CATEGORIES = [
  { value: '', label: 'All categories' },
  { value: 'HLD', label: 'High-Level Design (HLD)' },
  { value: 'LLD', label: 'Low-Level Design (LLD)' },
  { value: 'DISTRIBUTED_SYSTEMS', label: 'Distributed Systems' },
  { value: 'DATABASE_ARCHITECTURE', label: 'Database Architecture' },
  { value: 'MICROSERVICES', label: 'Microservices' },
  { value: 'CLOUD_ARCHITECTURE', label: 'Cloud Architecture' },
  { value: 'SCALABILITY_PERFORMANCE', label: 'Scalability and Performance' },
  { value: 'RELIABILITY_FAULT_TOLERANCE', label: 'Reliability and Fault Tolerance' },
  { value: 'REAL_WORLD_SYSTEM_DESIGN', label: 'Real-World System Design' },
];

function fmtDate(value: string | null) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function StatCard({ label, value, sub, icon: Icon }: { label: string; value: string; sub?: string; icon: any }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
        <Icon className="h-4 w-4 text-primary" />
      </div>
      <p className="mt-1 text-2xl font-black text-foreground">{value}</p>
      {sub && <p className="mt-1 text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function SystemDesignDashboardPage() {
  const navigate = useNavigate();
  const [assessments, setAssessments] = useState<AssessmentListing[]>([]);
  const [statistics, setStatistics] = useState<{
    totalAssessments: number;
    totalAttempts: number;
    completedAssessments: number;
    averageScorePercentage: number | null;
    bestScorePercentage: number | null;
  } | null>(null);
  const [history, setHistory] = useState<HistoryAttempt[]>([]);
  const [difficulty, setDifficulty] = useState<'' | SdDifficulty>('');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startingId, setStartingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = {};
      if (difficulty) params.difficulty = difficulty;
      if (category) params.category = category;
      if (search.trim()) params.search = search.trim();
      const [list, hist] = await Promise.all([
        systemDesignApi.listAssessments(params),
        systemDesignApi.history().catch(() => ({ attempts: [], statistics: { totalAttempts: 0, completedAttempts: 0, averagePercentage: null, bestPercentage: null } })),
      ]);
      setAssessments(list.assessments ?? []);
      setStatistics(list.statistics ?? null);
      setHistory(hist.attempts ?? []);
    } catch (e: any) {
      setError(e?.message || 'Unable to load system design assessments.');
    } finally {
      setLoading(false);
    }
  }, [difficulty, category, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const recentAttempts = useMemo(() => history.slice(0, 6), [history]);

  const startOrResume = async (item: AssessmentListing) => {
    if (item.progress.inProgressAttemptId) {
      navigate(`/system-design/attempts/${item.progress.inProgressAttemptId}`);
      return;
    }
    setStartingId(item.id);
    try {
      const { attempt } = await systemDesignApi.startAssessment(item.id);
      navigate(`/system-design/attempts/${attempt.id}`);
    } catch (e: any) {
      // Fall back to the instructions page so the candidate sees requirements & errors.
      navigate(`/system-design/${item.id}`);
    } finally {
      setStartingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 pb-16">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-primary">Assessment Round</p>
          <h1 className="text-3xl font-extrabold tracking-tight">System Design</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Solve real architecture problems on an interactive canvas. Drag components, connect them, configure properties,
            validate your design and submit it for rule-based and AI-assisted feedback.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </header>

      {statistics && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Assessments" value={String(statistics.totalAssessments)} sub="Available to you" icon={Target} />
          <StatCard label="Completed" value={String(statistics.completedAssessments)} sub={`${statistics.totalAttempts} total attempt(s)`} icon={CheckCircle2} />
          <StatCard
            label="Average score"
            value={statistics.averageScorePercentage != null ? `${statistics.averageScorePercentage}%` : '—'}
            sub="Across your evaluated attempts"
            icon={BarChart3}
          />
          <StatCard
            label="Best score"
            value={statistics.bestScorePercentage != null ? `${statistics.bestScorePercentage}%` : '—'}
            sub="Your personal best"
            icon={History}
          />
        </div>
      )}

      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
            <Filter className="h-3.5 w-3.5" /> Filters
          </div>
          <div className="flex flex-wrap gap-1.5">
            {DIFFICULTIES.map(d => (
              <button
                key={d.value || 'all'}
                type="button"
                onClick={() => setDifficulty(d.value)}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                  difficulty === d.value ? 'border-primary bg-primary text-white' : 'border-border text-slate-600 hover:bg-slate-50'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
          <select
            value={category}
            onChange={e => setCategory(e.target.value)}
            aria-label="Filter by category"
            className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary"
          >
            {CATEGORIES.map(c => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
          <div className="relative ml-auto min-w-[200px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search assessments..."
              className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-2 text-xs outline-none focus:border-primary"
            />
          </div>
        </div>
      </section>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading system design assessments…
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-rose-500" />
          <p className="mt-2 text-sm font-semibold text-rose-800">Could not load assessments</p>
          <p className="mt-1 text-xs text-rose-700">{error}</p>
          <button type="button" onClick={() => void load()} className="mt-3 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-rose-700 shadow-sm hover:bg-rose-100">
            Retry
          </button>
        </div>
      ) : assessments.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center">
          <Target className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-slate-700">No system design assessments found</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Try clearing the filters. New assessments appear here as soon as an admin publishes them.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {assessments.map(item => (
            <article key={item.id} className="flex flex-col rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold leading-snug text-foreground">{item.title}</h2>
                  <p className="mt-0.5 text-[11px] font-semibold text-primary">{item.categoryLabel}</p>
                </div>
                <span className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${DIFFICULTY_STYLES[item.difficulty] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                  {item.difficultyLabel}
                </span>
              </div>
              <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{item.description}</p>

              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5">
                  <Clock className="h-3 w-3" /> {item.durationMinutes} min
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5">{item.maxMarks} marks</span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5">{item.starterModeLabel}</span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5">{item.progress.attemptsCount} attempt(s)</span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
                <div>
                  <p className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">Best</p>
                  <p className="text-sm font-bold text-slate-800">{item.progress.bestScore ? `${Math.round(item.progress.bestScore.percentage)}%` : '—'}</p>
                </div>
                <div>
                  <p className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">Average</p>
                  <p className="text-sm font-bold text-slate-800">{item.progress.averagePercentage != null ? `${item.progress.averagePercentage}%` : '—'}</p>
                </div>
                <div>
                  <p className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">Status</p>
                  <p className="text-sm font-bold text-slate-800">
                    {item.progress.progressStatus === 'COMPLETED' ? 'Completed' : item.progress.progressStatus === 'IN_PROGRESS' ? 'In progress' : 'Not started'}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Link
                  to={`/system-design/${item.id}`}
                  className="inline-flex items-center justify-center rounded-lg border border-border px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  View instructions
                </Link>
                <button
                  type="button"
                  onClick={() => void startOrResume(item)}
                  disabled={startingId === item.id}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-white hover:bg-primary/90 disabled:opacity-60"
                >
                  {startingId === item.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlayCircle className="h-3.5 w-3.5" />}
                  {item.progress.inProgressAttemptId ? 'Resume attempt' : item.progress.bestScore ? 'Try again' : 'Start assessment'}
                </button>
                {item.progress.bestScore && !item.progress.inProgressAttemptId && (
                  <Link
                    to={`/system-design/attempts/${item.progress.bestScore.attemptId}/result`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  >
                    View best result <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {recentAttempts.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <History className="h-4 w-4 text-primary" /> Previous attempts
          </h2>
          <div className="mt-3 space-y-1.5">
            {recentAttempts.map(a => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs">
                <div>
                  <p className="font-semibold text-slate-800">{a.assessmentTitle}</p>
                  <p className="text-[10.5px] text-slate-500">
                    Attempt #{a.attemptNumber} · {a.status.replace('_', ' ').toLowerCase()} · {fmtDate(a.submittedAt ?? a.startedAt)}
                    {a.percentage != null && a.maxMarks != null ? ` · ${a.totalScore}/${a.maxMarks} (${Math.round(a.percentage)}%)` : ''}
                  </p>
                </div>
                {a.canReview && (
                  <Link to={`/system-design/attempts/${a.id}/result`} className="text-[11px] font-bold text-primary hover:underline">
                    View result
                  </Link>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default SystemDesignDashboardPage;
