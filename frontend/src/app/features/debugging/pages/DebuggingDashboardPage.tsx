import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bug,
  CheckCircle2,
  Clock,
  Code2,
  Filter,
  History,
  Loader2,
  PlayCircle,
  RefreshCw,
  Search,
  Target,
  Trophy,
} from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { debuggingApi } from '../services/debugging';
import type {
  DebuggingListingResponse,
  DebuggingProblemCard,
  HistoryAttempt,
} from '../types';
import { difficultyClass, formatDuration, languageNameFromKey } from '../debuggingUtils';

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

function ProgressBadge({ problem }: { problem: DebuggingProblemCard }) {
  const p = problem.progress;
  if (p.inProgressAttemptId) {
    return <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">In progress</span>;
  }
  if (p.completedCount > 0) {
    return <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">Completed</span>;
  }
  if (p.attemptsCount > 0) {
    return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">Attempted</span>;
  }
  return <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">Not started</span>;
}

export function DebuggingDashboardPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<DebuggingListingResponse | null>(null);
  const [history, setHistory] = useState<HistoryAttempt[]>([]);
  const [difficulty, setDifficulty] = useState('');
  const [topic, setTopic] = useState('');
  const [language, setLanguage] = useState('');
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
      if (topic) params.topic = topic;
      if (language) params.language = language;
      if (search.trim()) params.search = search.trim();
      const [listing, hist] = await Promise.all([
        debuggingApi.listProblems(params),
        debuggingApi.history().catch(() => ({ attempts: [], statistics: { totalAttempts: 0, completedAttempts: 0, averagePercentage: null, bestPercentage: null } })),
      ]);
      setData(listing);
      setHistory(hist.attempts ?? []);
    } catch (e: any) {
      setError(e?.message || 'Unable to load debugging problems.');
    } finally {
      setLoading(false);
    }
  }, [difficulty, topic, language, search]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [difficulty, topic, language]);

  const openProblem = async (problem: DebuggingProblemCard) => {
    if (problem.progress.inProgressAttemptId) {
      navigate(`/debugging/attempts/${problem.progress.inProgressAttemptId}`);
      return;
    }
    setStartingId(problem.id);
    try {
      const res = await debuggingApi.startProblem(problem.id);
      navigate(`/debugging/attempts/${res.attempt.id}`);
    } catch (e: any) {
      setError(e?.message || 'Unable to start this problem.');
      setStartingId(null);
    }
  };

  const problems = data?.problems ?? [];
  const filters = data?.filters;
  const stats = data?.statistics;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary">Assess · Debugging Round</p>
          <h1 className="mt-1 text-2xl font-black text-foreground md:text-3xl">Debugging Round</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Find the bug, fix the code, run the visible tests and submit. Hidden tests score your fix on the server.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="Problems" value={String(stats?.totalProblems ?? 0)} icon={Bug} />
        <StatCard label="Attempted" value={String(stats?.attemptedProblems ?? 0)} icon={Target} />
        <StatCard label="Completed" value={String(stats?.completedProblems ?? 0)} icon={CheckCircle2} />
        <StatCard label="Avg score" value={stats?.averagePercentage != null ? `${stats.averagePercentage}%` : '—'} icon={Code2} />
        <StatCard label="Best score" value={stats?.bestPercentage != null ? `${stats.bestPercentage}%` : '—'} icon={Trophy} />
      </div>

      <div className="rounded-2xl border border-border bg-card p-4">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
          <Filter className="h-4 w-4" /> Filters
        </div>
        <div className="grid gap-3 md:grid-cols-4">
          <select
            value={difficulty}
            onChange={e => setDifficulty(e.target.value)}
            aria-label="Filter by difficulty"
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
          >
            <option value="">All difficulties</option>
            {(filters?.difficulties ?? ['Easy', 'Medium', 'Hard', 'Expert']).map(d => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <select
            value={topic}
            onChange={e => setTopic(e.target.value)}
            aria-label="Filter by topic"
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
          >
            <option value="">All topics</option>
            {(filters?.topics ?? []).map(t => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <select
            value={language}
            onChange={e => setLanguage(e.target.value)}
            aria-label="Filter by language"
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
          >
            <option value="">All languages</option>
            {(filters?.languages ?? []).map(l => (
              <option key={l.key} value={l.key}>{l.label}</option>
            ))}
          </select>
          <div className="flex gap-2">
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') void load(); }}
              placeholder="Search problems"
              aria-label="Search problems"
              className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm"
            />
            <Button size="sm" onClick={() => void load()}>
              <Search className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex-1">{error}</div>
          <Button size="sm" variant="outline" onClick={() => void load()}>Retry</Button>
        </div>
      )}

      {loading && problems.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-card p-12 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading debugging problems…
        </div>
      ) : problems.length === 0 && !loading ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center">
          <Bug className="mx-auto h-8 w-8 text-muted-foreground" />
          <h2 className="mt-2 font-semibold text-foreground">No debugging problems found</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Try clearing the filters, or ask an admin to publish a debugging problem.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {problems.map(problem => {
            const p = problem.progress;
            const canRetry = p.attemptsCount < problem.maxAttempts;
            return (
              <div key={problem.id} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${difficultyClass(problem.difficulty)}`}>
                        {problem.difficulty}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">{problem.topic}</span>
                      <ProgressBadge problem={problem} />
                    </div>
                    <h2 className="mt-2 truncate text-base font-bold text-foreground" title={problem.title}>{problem.title}</h2>
                  </div>
                  {p.bestScore && (
                    <div className="shrink-0 rounded-xl bg-emerald-50 px-2.5 py-1.5 text-center">
                      <p className="text-sm font-black text-emerald-700">{p.bestScore.percentage}%</p>
                      <p className="text-[9px] font-semibold uppercase text-emerald-600">Best</p>
                    </div>
                  )}
                </div>

                <p className="line-clamp-2 text-sm text-muted-foreground">{problem.shortDescription}</p>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{problem.estimatedMinutes} min</span>
                  <span className="inline-flex items-center gap-1"><Trophy className="h-3.5 w-3.5" />{problem.maxMarks} marks</span>
                  {problem.bugCount != null && (
                    <span className="inline-flex items-center gap-1"><Bug className="h-3.5 w-3.5" />{problem.bugCount} bug{problem.bugCount === 1 ? '' : 's'}</span>
                  )}
                  <span>{p.attemptsCount}/{problem.maxAttempts} attempts</span>
                </div>

                <div className="flex flex-wrap gap-1">
                  {problem.languages.map(lang => (
                    <span key={lang} className="rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {languageNameFromKey(lang)}
                    </span>
                  ))}
                  {problem.bugCategories.map(cat => (
                    <span key={cat} className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">{cat}</span>
                  ))}
                </div>

                <div className="mt-auto flex items-center gap-2 pt-2">
                  {p.inProgressAttemptId ? (
                    <Button size="sm" className="flex-1" onClick={() => void openProblem(problem)}>
                      <PlayCircle className="h-4 w-4" /> Resume
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      className="flex-1"
                      disabled={startingId === problem.id || !canRetry}
                      onClick={() => void openProblem(problem)}
                    >
                      {startingId === problem.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlayCircle className="h-4 w-4" />}
                      {p.completedCount > 0 ? (canRetry ? 'Try again' : 'Completed') : canRetry ? 'Start debugging' : 'Limit reached'}
                    </Button>
                  )}
                  {p.bestScore && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => navigate(`/debugging/attempts/${p.bestScore!.attemptId}/result`)}
                    >
                      Result <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {history.length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
            <History className="h-4 w-4 text-primary" /> Recent attempts
          </div>
          <div className="divide-y divide-border">
            {history.slice(0, 6).map(item => (
              <div key={item.attemptId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{item.title}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {languageNameFromKey(item.language)} · attempt {item.attemptNumber} · {formatDuration(item.timeSpentSeconds)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {item.status === 'EVALUATED' && item.percentage != null ? (
                    <span className="font-semibold text-foreground">{item.percentage}%</span>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">{item.status.replace('_', ' ').toLowerCase()}</span>
                  )}
                  {item.status === 'EVALUATED' ? (
                    <Button size="sm" variant="outline" onClick={() => navigate(`/debugging/attempts/${item.attemptId}/result`)}>
                      View
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => navigate(`/debugging/attempts/${item.attemptId}`)}>
                      Open
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
