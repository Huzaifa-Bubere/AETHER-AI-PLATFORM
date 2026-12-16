import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Bug,
  CheckCircle2,
  Clock,
  Code2,
  Cpu,
  Lightbulb,
  Loader2,
  RefreshCw,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { debuggingApi } from '../services/debugging';
import type { ResultData } from '../types';
import { difficultyClass, formatDuration, groupLabel, statusLabel } from '../debuggingUtils';

function Section({ title, icon: Icon, children }: { title: string; icon?: any; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h2 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-foreground">
        {Icon && <Icon className="h-4 w-4 text-primary" />} {title}
      </h2>
      {children}
    </section>
  );
}

function FeedbackList({ title, items }: { title: string; items: string[] }) {
  if (!items || items.length === 0) return null;
  return (
    <div>
      <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">{title}</h3>
      <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
        {items.map((item, i) => <li key={i}>{item}</li>)}
      </ul>
    </div>
  );
}

export function DebuggingResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const navigate = useNavigate();
  const [result, setResult] = useState<ResultData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!attemptId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await debuggingApi.getResult(attemptId);
      setResult(data);
    } catch (e: any) {
      setError(e?.message || 'Unable to load this result.');
    } finally {
      setLoading(false);
    }
  }, [attemptId]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attemptId]);

  const hiddenPassed = useMemo(() => (result?.hiddenTestResults || []).filter(t => t.passed).length, [result]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading your result…
      </div>
    );
  }

  if (error || !result) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <div className="rounded-2xl border border-border bg-card p-6 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-rose-500" />
          <h1 className="mt-2 text-lg font-bold">Unable to load result</h1>
          <p className="mt-1 text-sm text-muted-foreground">{error || 'Result not found.'}</p>
          <div className="mt-4 flex justify-center gap-2">
            <Button variant="outline" onClick={() => navigate('/debugging')}>Back to dashboard</Button>
            <Button onClick={() => void load()}><RefreshCw className="h-4 w-4" /> Retry</Button>
          </div>
        </div>
      </div>
    );
  }

  const passed = result.passed;

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Button variant="ghost" size="sm" className="mb-1 -ml-2" onClick={() => navigate('/debugging')}>
            <ArrowLeft className="h-4 w-4" /> Debugging dashboard
          </Button>
          <h1 className="text-2xl font-black text-foreground">{result.title}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
            <span className={`rounded-full border px-2 py-0.5 font-semibold ${difficultyClass(result.difficulty)}`}>{result.difficulty}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600">{result.topic}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600">{result.languageLabel}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600">Attempt #{result.attemptNumber}</span>
            {result.autoSubmitted && <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-700">Auto-submitted at time limit</span>}
          </div>
        </div>
        <div className={`rounded-2xl border px-5 py-3 text-center ${passed ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
          <p className={`text-3xl font-black ${passed ? 'text-emerald-700' : 'text-amber-700'}`}>{result.percentage}%</p>
          <p className="text-xs font-semibold text-muted-foreground">{result.score} / {result.maxMarks} marks</p>
          <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{passed ? 'Passed' : 'Below pass mark'}</p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-3.5">
          <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground"><Trophy className="h-3.5 w-3.5" /> Score</p>
          <p className="mt-1 text-xl font-black text-foreground">{result.score}<span className="text-sm font-semibold text-muted-foreground">/{result.maxMarks}</span></p>
          {result.hintPenalty > 0 && <p className="text-[11px] text-amber-700">Includes {result.hintPenalty} mark hint penalty</p>}
        </div>
        <div className="rounded-2xl border border-border bg-card p-3.5">
          <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground"><CheckCircle2 className="h-3.5 w-3.5" /> Tests</p>
          <p className="mt-1 text-xl font-black text-foreground">{result.testSummary.passed}<span className="text-sm font-semibold text-muted-foreground">/{result.testSummary.total}</span></p>
          <p className="text-[11px] text-muted-foreground">
            Visible {result.testSummary.publicPassed}/{result.testSummary.publicTotal} · Hidden {result.testSummary.hiddenPassed}/{result.testSummary.hiddenTotal}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-3.5">
          <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground"><Clock className="h-3.5 w-3.5" /> Time taken</p>
          <p className="mt-1 text-xl font-black text-foreground">{formatDuration(result.timeTakenSeconds)}</p>
          <p className="text-[11px] text-muted-foreground">Limit {result.timeLimitMinutes} min</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-3.5">
          <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground"><Cpu className="h-3.5 w-3.5" /> Runtime</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              result.compilationStatus === 'FAILED' ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
            }`}>Compile: {result.compilationStatus}</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              result.runtimeStatus === 'OK' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
            }`}>Runtime: {result.runtimeStatus}</span>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Max {result.performance.maxRuntimeMs} ms · limit {result.performance.timeLimitMs} ms
            {result.performance.maxMemoryKb != null ? ` · ${result.performance.maxMemoryKb} KB` : ''}
          </p>
        </div>
      </div>

      <Section title="Evaluation breakdown" icon={Code2}>
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Criterion</th>
                <th className="px-3 py-2">Marks</th>
                <th className="px-3 py-2">Details</th>
              </tr>
            </thead>
            <tbody>
              {result.evaluationBreakdown.map(c => (
                <tr key={c.key} className="border-t">
                  <td className="px-3 py-2 font-medium text-foreground">{c.label}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-bold text-foreground">{c.earned} / {c.maxMarks}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{c.detail}</td>
                </tr>
              ))}
              {result.hintPenalty > 0 && (
                <tr className="border-t bg-amber-50/60">
                  <td className="px-3 py-2 font-medium text-amber-800">Hint penalty</td>
                  <td className="whitespace-nowrap px-3 py-2 font-bold text-amber-800">-{result.hintPenalty}</td>
                  <td className="px-3 py-2 text-xs text-amber-700">Applied after criteria are scored</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="AI feedback and code quality" icon={Sparkles}>
        {result.aiFeedback.available ? (
          <div className="space-y-4">
            <p className="rounded-xl bg-primary/5 p-3 text-sm text-slate-700">{result.aiFeedback.summary}</p>
            <div className="grid gap-4 md:grid-cols-2">
              <FeedbackList title="Original bugs" items={result.aiFeedback.originalBugs} />
              <FeedbackList title="What you fixed" items={result.aiFeedback.whatYouFixed} />
              <FeedbackList title="Remaining issues" items={result.aiFeedback.remainingIssues} />
              <FeedbackList title="Alternative fixes" items={result.aiFeedback.alternativeFixes} />
              <FeedbackList title="Code quality suggestions" items={result.aiFeedback.qualitySuggestions} />
              <FeedbackList title="Improvement recommendations" items={result.aiFeedback.improvementSuggestions} />
            </div>
          </div>
        ) : (
          <p className="rounded-xl border border-dashed p-3 text-sm text-muted-foreground">
            AI feedback is not available for this attempt{result.aiFeedback.reason ? `: ${result.aiFeedback.reason}` : '.'} Your score was computed from the test results and does not depend on AI feedback.
          </p>
        )}
        <div className="mt-4 border-t pt-3">
          <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Static code quality · {result.codeQuality.scorePercent}%</h3>
          {result.codeQuality.notes && result.codeQuality.notes.length > 0 ? (
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
              {result.codeQuality.notes.map((note, i) => <li key={i}>{note}</li>)}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No code quality issues were detected by the static checks.</p>
          )}
        </div>
      </Section>

      <Section title="Visible test results" icon={CheckCircle2}>
        {result.visibleTestResults.length === 0 ? (
          <p className="text-sm text-muted-foreground">No visible test results were recorded.</p>
        ) : (
          <div className="space-y-2">
            {result.visibleTestResults.map(t => (
              <div key={t.index} className={`rounded-xl border p-3 ${t.passed ? 'border-emerald-200 bg-emerald-50/40' : 'border-rose-200 bg-rose-50/40'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {t.passed ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <XCircle className="h-4 w-4 text-rose-600" />}
                    <span className="text-sm font-semibold text-foreground">{t.label}</span>
                    <span className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] text-muted-foreground">{groupLabel(t.group)}</span>
                  </div>
                  <span className="text-[11px] text-muted-foreground">{statusLabel(t.status)} · {t.runtimeMs} ms</span>
                </div>
                <div className="mt-2 grid gap-2 text-xs md:grid-cols-3">
                  <div>
                    <p className="mb-1 text-[10px] font-bold uppercase text-muted-foreground">Input</p>
                    <pre className="max-h-24 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-background p-2 font-mono text-[11px]">{t.input || '(empty)'}</pre>
                  </div>
                  <div>
                    <p className="mb-1 text-[10px] font-bold uppercase text-muted-foreground">Expected</p>
                    <pre className="max-h-24 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-background p-2 font-mono text-[11px]">{t.expectedOutput || '(empty)'}</pre>
                  </div>
                  <div>
                    <p className="mb-1 text-[10px] font-bold uppercase text-muted-foreground">Actual</p>
                    <pre className="max-h-24 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-background p-2 font-mono text-[11px]">{t.actualOutput || '(no output)'}</pre>
                  </div>
                </div>
                {t.error && <pre className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-rose-100/60 p-2 font-mono text-[11px] text-rose-800">{t.error}</pre>}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Hidden test summary" icon={Bug}>
        <p className="text-sm text-slate-700">
          {hiddenPassed === 0 && result.hiddenTestResults.length === 0
            ? `Hidden tests passed: ${result.testSummary.hiddenPassed}/${result.testSummary.hiddenTotal}.`
            : `${hiddenPassed} of ${result.hiddenTestResults.length} hidden tests passed (total hidden tests: ${result.testSummary.hiddenTotal}).`}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Hidden test inputs, expected outputs and actual outputs are never shown. Only the pass/fail status is available.
        </p>
        {result.hiddenTestResults.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {result.hiddenTestResults.map(t => (
              <span key={t.index} className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium ${
                t.passed ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
              }`} title={`${groupLabel(t.group)} · ${statusLabel(t.status)}`}>
                {t.passed ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                Hidden test {t.index + 1}
              </span>
            ))}
          </div>
        )}
      </Section>

      {result.bugs.length > 0 && (
        <Section title="Original bug explanations" icon={Bug}>
          <div className="space-y-2">
            {result.bugs.map(b => (
              <div key={b.bugId} className="rounded-xl border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-700">{b.severity}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">{b.category}</span>
                  {b.file && <span className="text-[11px] text-muted-foreground">{b.file}{b.lineStart ? `:${b.lineStart}${b.lineEnd && b.lineEnd !== b.lineStart ? `-${b.lineEnd}` : ''}` : ''}</span>}
                </div>
                <p className="mt-1.5 font-medium text-foreground">{b.description}</p>
                {b.expectedCorrection && <p className="mt-1 text-xs text-muted-foreground">Expected correction: {b.expectedCorrection}</p>}
              </div>
            ))}
          </div>
        </Section>
      )}

      {(result.originalBuggyCode != null || result.userCode != null) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {result.originalBuggyCode != null && (
            <Section title="Original buggy code" icon={Code2}>
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-slate-100">{result.originalBuggyCode || '(empty)'}</pre>
            </Section>
          )}
          {result.userCode != null && (
            <Section title="Your submitted code" icon={Code2}>
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-slate-100">{result.userCode || '(empty)'}</pre>
            </Section>
          )}
        </div>
      )}

      {result.referenceSolution && result.referenceSolution.code && (
        <Section title="Expected solution approach" icon={Trophy}>
          <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-slate-100">{result.referenceSolution.code}</pre>
        </Section>
      )}

      {result.hints.length > 0 && (
        <Section title="Hints" icon={Lightbulb}>
          <div className="space-y-2">
            {result.hints.map(h => (
              <p key={h.hintId} className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                <span className="font-semibold">Hint {h.order}{h.penaltyMarks > 0 ? ` (-${h.penaltyMarks})` : ''}:</span> {h.text}
              </p>
            ))}
          </div>
        </Section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pb-6 text-xs text-muted-foreground">
        <span>Evaluated by {result.evaluationEngineVersion} · Submitted {result.submittedAt ? new Date(result.submittedAt).toLocaleString() : '—'}</span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate('/debugging')}>Back to dashboard</Button>
          <Button size="sm" onClick={() => navigate(`/debugging?problem=${encodeURIComponent(result.problemId)}`)}>Practice more</Button>
        </div>
      </div>
    </div>
  );
}
