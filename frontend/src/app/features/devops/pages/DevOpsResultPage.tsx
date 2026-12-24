import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock, Layers, Terminal, Trophy, XCircle } from 'lucide-react';
import { devopsApi } from '../services/devops';
import { formatDuration } from '../utils';

export function DevOpsResultPage() {
  const { attemptId = '' } = useParams();
  const navigate = useNavigate();
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        setResult(await devopsApi.result(attemptId));
      } catch (e: any) {
        setError(e?.message || 'Failed to load result');
      } finally {
        setLoading(false);
      }
    })();
  }, [attemptId]);

  if (loading) return <div className="p-8 text-muted-foreground">Loading result...</div>;
  if (error) return <div className="p-8"><div className="rounded-md border border-red-300 bg-red-50 p-4 text-sm text-red-700">{error}</div></div>;
  if (!result) return <div className="p-8 text-muted-foreground">No result available.</div>;

  const s = result.summary || {};

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><Terminal className="h-6 w-6" /> {result.assessmentTitle || 'DevOps Round Result'}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{result.categoryLabel || result.category} · Submitted {result.submittedAt ? new Date(result.submittedAt).toLocaleString() : '—'}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => navigate('/devops')} className="flex items-center gap-1 rounded-md border px-3 py-2 text-sm hover:bg-muted"><ArrowLeft className="h-4 w-4" /> DevOps Round</button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Overall score</div>
          <div className="mt-1 flex items-center gap-2 text-2xl font-bold"><Trophy className="h-5 w-5" /> {result.score ?? '—'}/{result.maxMarks ?? '—'}</div>
          <div className={`mt-1 text-sm ${result.passed ? 'text-emerald-700' : 'text-red-600'}`}>{result.percentage ?? '—'}% {result.passed ? '· Passed' : '· Not passed'}</div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Tasks</div>
          <div className="mt-1 text-2xl font-bold">{s.completedTasks ?? 0} passed / {s.failedTasks ?? 0} failed</div>
          <div className="mt-1 text-xs text-muted-foreground">Total tasks: {s.totalTasks ?? 0}</div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Checks</div>
          <div className="mt-1 text-sm">Visible: {s.visibleTestsPassed ?? 0}/{s.visibleTestsTotal ?? 0}</div>
          <div className="text-sm">Hidden: {s.hiddenTestsPassed ?? 0}/{s.hiddenTestsTotal ?? 0}</div>
          <div className="mt-1 text-xs text-muted-foreground">Hidden details are summarised only.</div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Completion time</div>
          <div className="mt-1 flex items-center gap-2 text-xl font-bold"><Clock className="h-5 w-5" /> {formatDuration(result.timeTakenSeconds || 0)}</div>
          <div className="mt-1 text-xs text-muted-foreground">Commands: {s.commandsExecuted ?? 0} · Check runs: {s.checkRuns ?? 0}</div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 flex items-center gap-2 font-semibold"><Layers className="h-4 w-4" /> Category-wise score</h2>
          {(result.categoryScores || []).length === 0 ? <p className="text-sm text-muted-foreground">No category scores.</p> : (
            <div className="space-y-2">
              {result.categoryScores.map((c: any) => (
                <div key={c.category}>
                  <div className="mb-1 flex justify-between text-sm"><span>{c.label}</span><span>{c.score}/{c.maxMarks} ({c.percentage}%)</span></div>
                  <div className="h-2 rounded bg-muted"><div className="h-2 rounded bg-primary" style={{ width: `${Math.max(0, Math.min(100, c.percentage))}%` }} /></div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 font-semibold">Environment and AI usage</h2>
          <div className="space-y-1 text-sm">
            <div>Environment template: <strong>{result.environment?.templateName || '—'}</strong> ({result.environment?.environmentType || '—'})</div>
            <div>Environment status: <strong>{result.environment?.status || '—'}</strong></div>
            <div>Simulated commands: {(result.environment?.simulatedCommands || []).join(', ') || 'none'}</div>
            <div>AI assistance: {result.aiUsage?.policyLabel || 'No AI assistance'} · used {result.aiUsage?.count || 0}/{result.aiUsage?.limit ?? 0}</div>
            <div>Execution logs: {s.executionLogs ?? 0}</div>
          </div>
        </section>
      </div>

      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-3 font-semibold">Task-wise results</h2>
        <div className="space-y-3">
          {(result.tasks || []).map((t: any) => {
            const ev = t.evaluation;
            return (
              <div key={t.taskId} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-medium">
                    {t.passed ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <XCircle className="h-4 w-4 text-red-600" />}
                    Task {t.taskOrder}: {t.title}
                  </div>
                  <div className="text-sm">{ev ? `${ev.totalScore}/${ev.maxMarks} (${ev.percentage}%)` : 'Not evaluated'} <span className="ml-2 rounded bg-muted px-2 py-0.5 text-xs">{t.status}</span></div>
                </div>
                <div className="mt-1 text-xs text-muted-foreground">{t.categoryLabel} · {t.status === 'BLOCKED' ? 'Blocked by a prerequisite task.' : ''}</div>
                {ev?.feedback?.summary && <p className="mt-1 text-sm">{ev.feedback.summary}</p>}
                {ev?.visibleResults?.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs">
                    {ev.visibleResults.map((v: any) => (
                      <li key={v.id} className={v.passed ? 'text-emerald-700' : 'text-red-700'}>{v.passed ? 'PASS' : 'FAIL'} · {v.id} ({(v.testCategory)}, {v.marks} marks){v.passed ? '' : ` — ${v.detail}`}</li>
                    ))}
                  </ul>
                )}
                {ev?.hiddenTestSummary?.total > 0 && (
                  <div className="mt-2 text-xs text-muted-foreground">
                    Hidden checks: {ev.hiddenTestSummary.passed}/{ev.hiddenTestSummary.total} passed.
                    {ev.hiddenTestSummary.results?.length > 0 && (
                      <span> {ev.hiddenTestSummary.results.map((h: any) => `${h.passed ? 'PASS' : 'FAIL'} ${h.testName}`).join(' · ')}</span>
                    )}
                  </div>
                )}
                {ev?.feedback?.weaknesses?.length > 0 && (
                  <div className="mt-2 text-xs"><strong>Weaknesses:</strong> {ev.feedback.weaknesses.join(' ')}</div>
                )}
                {ev?.feedback?.improvementSuggestions?.length > 0 && (
                  <div className="mt-1 text-xs"><strong>Improve:</strong> {ev.feedback.improvementSuggestions.join(' ')}</div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 font-semibold">Strengths</h2>
          {(result.feedback?.strengths || []).length === 0 ? <p className="text-sm text-muted-foreground">None recorded.</p> : (
            <ul className="list-disc space-y-1 pl-5 text-sm">{result.feedback.strengths.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>
          )}
          <h2 className="mb-2 mt-4 font-semibold">Weaknesses</h2>
          {(result.feedback?.weaknesses || []).length === 0 ? <p className="text-sm text-muted-foreground">None recorded.</p> : (
            <ul className="list-disc space-y-1 pl-5 text-sm">{result.feedback.weaknesses.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>
          )}
        </section>
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 font-semibold">Recommended learning topics</h2>
          <div className="flex flex-wrap gap-1">
            {(result.feedback?.recommendedTopics || []).length === 0 ? <span className="text-sm text-muted-foreground">None.</span> :
              result.feedback.recommendedTopics.map((t: string, i: number) => <span key={i} className="rounded border px-2 py-0.5 text-xs">{t}</span>)}
          </div>
          {result.aiFeedback?.available && (
            <div className="mt-4 rounded-md bg-muted p-3 text-sm">
              <div className="mb-1 font-medium">AI feedback (advisory)</div>
              {result.aiFeedback.summary && <p>{result.aiFeedback.summary}</p>}
              {result.aiFeedback.recommendedTopics?.length > 0 && <p className="mt-1 text-xs">Topics: {result.aiFeedback.recommendedTopics.join(', ')}</p>}
              {result.aiFeedback.disclaimer && <p className="mt-1 text-xs text-muted-foreground">{result.aiFeedback.disclaimer}</p>}
            </div>
          )}
          {(result.submissionHistory || []).length > 0 && (
            <div className="mt-4 text-xs text-muted-foreground">
              Submission recorded at {new Date(result.submissionHistory[0].submittedAt).toLocaleString()} · {result.submissionHistory[0].evaluationStatus}
              {result.submissionHistory[0].files?.length ? ` · ${result.submissionHistory[0].files.length} file(s) in snapshot` : ''}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default DevOpsResultPage;
