import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Bot, CheckCircle2, Clock, Lightbulb, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { securityApi } from '../services/security';
import { categoryLabel } from '../utils';

export function SecurityResultPage() {
  const { attemptId } = useParams();
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        setResult(await securityApi.result(attemptId as string));
      } catch (e: any) {
        setError(e?.message || 'Failed to load result');
      } finally {
        setLoading(false);
      }
    })();
  }, [attemptId]);

  if (loading) return <div className="p-6">Loading result...</div>;
  if (error || !result) return <div className="p-6 text-red-600">{error || 'Result not found'}</div>;
  if (result.status !== 'EVALUATED') {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-6">
        <h1 className="text-2xl font-bold">Assessment not completed yet</h1>
        <p className="text-muted-foreground">Your attempt is still in progress. Finish all tasks to see your final result.</p>
        <Link to={`/security/attempts/${attemptId}`} className="inline-block rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Return to workspace</Link>
      </div>
    );
  }

  const pct = result.percentage == null ? 0 : Number(result.percentage);
  const aiFeedback = (result.tasks || []).map((t: any) => ({ task: t.taskOrder, title: t.title, ai: t.evaluation?.aiFeedback })).filter((x: any) => x.ai && (x.ai.summary || x.ai.answer || x.ai.feedback));

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/security" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ArrowLeft className="h-4 w-4" /> Back to Security Round</Link>
          <h1 className="text-3xl font-bold">{result.assessmentTitle}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{categoryLabel(result.category)} · {result.assessmentTypeLabel} · Submitted {result.submittedAt ? new Date(result.submittedAt).toLocaleString() : '—'}</p>
        </div>
        <div className={`rounded-xl border p-5 text-center ${result.passed ? 'border-emerald-300 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}>
          <div className="text-xs uppercase text-muted-foreground">Overall score</div>
          <div className="text-4xl font-bold">{pct}%</div>
          <div className="text-sm text-muted-foreground">{result.score ?? 0} / {result.maxMarks ?? 0} marks</div>
          <div className={`mt-1 inline-flex items-center gap-1 text-sm font-medium ${result.passed ? 'text-emerald-700' : 'text-amber-800'}`}>
            {result.passed ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />} {result.passed ? 'Passed' : 'Not passed'}
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard label="Time taken" value={formatTime(result.timeTakenSeconds)} icon={<Clock className="h-4 w-4" />} />
        <SummaryCard label="Vulnerabilities identified" value={`${result.summary?.vulnerabilitiesIdentified ?? 0} / ${(result.tasks || []).length}`} icon={<ShieldAlert className="h-4 w-4" />} />
        <SummaryCard label="Vulnerabilities remediated" value={`${result.summary?.vulnerabilitiesRemediated ?? 0} / ${(result.tasks || []).length}`} icon={<ShieldCheck className="h-4 w-4" />} />
        <SummaryCard label="Security checks passed" value={`${result.summary?.securityChecksPassed ?? 0} / ${result.summary?.securityChecksTotal ?? 0}`} icon={<CheckCircle2 className="h-4 w-4" />} />
        <SummaryCard label="Tasks completed" value={`${(result.tasks || []).filter((t: any) => t.evaluation).length} / ${(result.tasks || []).length}`} icon={<CheckCircle2 className="h-4 w-4" />} />
        <SummaryCard label="AI assistance" value={`${result.aiUsage?.count ?? 0} / ${result.aiUsage?.limit ?? 0} (${result.aiUsage?.policyLabel || 'None'})`} icon={<Bot className="h-4 w-4" />} />
        <SummaryCard label="Attempt number" value={`#${result.attemptNumber ?? 1}`} icon={<ShieldCheck className="h-4 w-4" />} />
        <SummaryCard label="Completion status" value={result.passed ? 'Passed' : 'Needs improvement'} icon={<CheckCircle2 className="h-4 w-4" />} />
      </div>

      {(result.tasks || []).map((task: any) => {
        const ev = task.evaluation;
        return (
          <section key={task.taskOrder} className="rounded-xl border bg-card p-5 shadow-sm">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">Task {task.taskOrder}: {task.title}</h2>
                <p className="text-xs text-muted-foreground">{categoryLabel(task.vulnerabilityCategory)} · {task.findingsRequired ? 'Findings required' : 'Findings optional'}</p>
              </div>
              {ev ? (
                <div className="text-right">
                  <div className="text-xl font-bold">{ev.totalScore} / {ev.maxMarks}</div>
                  <div className={`text-xs font-medium ${ev.passed ? 'text-emerald-700' : 'text-amber-800'}`}>{ev.percentage}% · {ev.passed ? 'Passed' : 'Not passed'}</div>
                </div>
              ) : <span className="text-sm text-muted-foreground">{task.status}</span>}
            </div>
            {!ev ? <div className="text-sm text-muted-foreground">This task was not submitted.</div> : (
              <div className="space-y-4 text-sm">
                <div className="grid gap-2 sm:grid-cols-4">
                  <StatusBox label="Build" ok={ev.buildResults?.passed} text={ev.buildResults?.passed ? 'Passed' : `Exit ${ev.buildResults?.exitCode ?? '—'}`} />
                  <StatusBox label="Functional tests" ok={ev.functionalResults?.passed} text={ev.functionalResults?.configured === false ? 'Not configured' : ev.functionalResults?.passed ? 'Passed' : 'Failed'} />
                  <StatusBox label="Regression tests" ok={ev.regressionResults?.passed} text={ev.regressionResults?.configured === false ? 'Not configured' : ev.regressionResults?.passed ? 'Passed' : 'Failed'} />
                  <StatusBox label="Hidden security checks" ok={ev.hiddenTestSummary?.passed} text={`${ev.hiddenTestSummary?.passedCount ?? 0}/${ev.hiddenTestSummary?.total ?? 0} passed`} />
                </div>

                {(ev.criterionScores || []).length > 0 && (
                  <div>
                    <h3 className="mb-1 font-semibold">Criterion breakdown</h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead><tr className="border-b text-muted-foreground"><th className="p-1.5">Criterion</th><th className="p-1.5">Earned</th><th className="p-1.5">Max</th><th className="p-1.5">Details</th></tr></thead>
                        <tbody>
                          {(ev.criterionScores || []).map((c: any) => (
                            <tr key={c.key} className="border-b">
                              <td className="p-1.5 font-medium">{c.label}</td>
                              <td className="p-1.5">{Number(c.earned || 0).toFixed(1)}</td>
                              <td className="p-1.5">{c.maxMarks}</td>
                              <td className="p-1.5 text-muted-foreground">{c.details || c.detail || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {(ev.securityCheckResults || []).length > 0 && (
                  <div>
                    <h3 className="mb-1 font-semibold">Security check results</h3>
                    <div className="space-y-1">
                      {(ev.securityCheckResults || []).map((c: any) => (
                        <div key={c.id} className="flex items-center justify-between gap-2 rounded border px-2 py-1 text-xs">
                          <span>{c.title || c.id}</span>
                          <span className={`inline-flex items-center gap-1 ${c.passed ? 'text-emerald-700' : 'text-red-700'}`}>
                            {c.passed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />} {c.passed ? 'Passed' : 'Failed'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {ev.findingsResult && (
                  <div className="rounded border p-3 text-xs">
                    <h3 className="mb-1 font-semibold text-sm">Your findings evaluation</h3>
                    <div className="flex flex-wrap gap-2">
                      <Tag ok={ev.findingsResult.categoryMatched} label="Category" />
                      <Tag ok={ev.findingsResult.fileMatched} label="Affected file" />
                      <Tag ok={ev.findingsResult.identificationRatio > 0.25} label={`Root cause ${Math.round((ev.findingsResult.identificationRatio || 0) * 100)}%`} />
                      <Tag ok={(ev.findingsResult.remediationKeywordRatio || 0) > 0.25} label={`Remediation ${Math.round((ev.findingsResult.remediationKeywordRatio || 0) * 100)}%`} />
                    </div>
                    {(ev.findingsResult.findings || []).length > 0 && (
                      <ul className="mt-2 space-y-1 text-muted-foreground">
                        {(ev.findingsResult.findings || []).map((f: any, i: number) => (
                          <li key={i}>Finding {i + 1}: {f.category || 'no category'} · file {f.affectedFile || '—'} · {f.categoryMatched ? 'category matched' : 'category not matched'} · {f.remediationMatched ? 'remediation matched' : 'remediation incomplete'}</li>
                        ))}
                      </ul>
                    )}
                    {ev.findingsResult.hasFindings === false && <div className="mt-1 text-muted-foreground">No findings were submitted for this task.</div>}
                  </div>
                )}

                {ev.codeQuality && (
                  <div className="text-xs text-muted-foreground">Code quality score: {Math.round(ev.codeQuality.scorePercent ?? 0)}%{ev.codeQuality.filesChanged != null ? ` · ${ev.codeQuality.filesChanged} file(s) changed` : ''}</div>
                )}

                {ev.feedback && (
                  <div className="rounded border bg-muted/30 p-3">
                    <h3 className="mb-1 font-semibold">Deterministic feedback <span className="text-xs font-normal text-muted-foreground">(official evaluation output)</span></h3>
                    <FeedbackList title="Strengths" items={ev.feedback.strengths} />
                    <FeedbackList title="Weaknesses" items={ev.feedback.weaknesses} />
                    <FeedbackList title="Improvement suggestions" items={ev.feedback.improvementSuggestions} />
                    <FeedbackList title="Recommended learning topics" items={ev.feedback.recommendedTopics} />
                  </div>
                )}

                {ev.educationalExplanation?.explanation && (
                  <div className="rounded border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-900">
                    <h3 className="mb-1 flex items-center gap-1 font-semibold"><Lightbulb className="h-3.5 w-3.5" /> Educational explanation</h3>
                    <p className="whitespace-pre-wrap">{ev.educationalExplanation.explanation}</p>
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })}

      {aiFeedback.length > 0 && (
        <section className="rounded-xl border border-dashed bg-card p-5">
          <h2 className="mb-1 flex items-center gap-1 text-lg font-semibold"><Bot className="h-5 w-5" /> AI Advisory Feedback</h2>
          <p className="mb-3 text-xs text-muted-foreground">AI feedback is advisory only and is never the sole scorer. Scores above come from deterministic evaluation.</p>
          {aiFeedback.map((x: any) => (
            <div key={x.task} className="mb-2 rounded border p-3 text-sm">
              <div className="mb-1 text-xs font-semibold">Task {x.task}: {x.title}</div>
              <pre className="whitespace-pre-wrap font-sans text-xs text-muted-foreground">{typeof x.ai === 'string' ? x.ai : (x.ai.summary || x.ai.answer || x.ai.feedback || JSON.stringify(x.ai))}</pre>
            </div>
          ))}
        </section>
      )}

      {(result.submissions || []).length > 0 && (
        <section className="rounded-xl border bg-card p-5">
          <h2 className="mb-2 text-lg font-semibold">Submission history</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b text-muted-foreground"><th className="p-1.5">Task</th><th className="p-1.5">Submitted</th><th className="p-1.5">Status</th><th className="p-1.5">Score</th></tr></thead>
              <tbody>
                {(result.submissions || []).map((s: any) => (
                  <tr key={String(s._id)} className="border-b">
                    <td className="p-1.5">Task {s.taskOrder}</td>
                    <td className="p-1.5">{s.submittedAt ? new Date(s.submittedAt).toLocaleString() : '—'}</td>
                    <td className="p-1.5">{s.evaluationStatus}</td>
                    <td className="p-1.5">{s.evaluationResult ? `${s.evaluationResult.totalScore}/${s.evaluationResult.maxMarks}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="flex gap-2">
        <Link to="/security" className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Back to Security Round</Link>
      </div>
    </div>
  );
}

function SummaryCard({ label, value, icon }: { label: string; value: string; icon: any }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center gap-1 text-xs text-muted-foreground">{icon} {label}</div>
      <div className="mt-1 text-lg font-semibold">{value}</div>
    </div>
  );
}

function StatusBox({ label, ok, text }: { label: string; ok: boolean; text: string }) {
  return (
    <div className={`rounded-lg border p-2 ${ok ? 'border-emerald-200 bg-emerald-50' : 'border-red-200 bg-red-50'}`}>
      <div className="text-[11px] uppercase text-muted-foreground">{label}</div>
      <div className={`mt-0.5 flex items-center gap-1 text-xs font-medium ${ok ? 'text-emerald-800' : 'text-red-800'}`}>
        {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />} {text}
      </div>
    </div>
  );
}

function Tag({ ok, label }: { ok: boolean; label: string }) {
  return <span className={`rounded-full px-2 py-0.5 ${ok ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}>{label}</span>;
}

function FeedbackList({ title, items }: { title: string; items?: string[] }) {
  if (!items || items.length === 0) return null;
  return (
    <div className="mt-2">
      <div className="text-xs font-semibold">{title}</div>
      <ul className="list-disc pl-5 text-xs text-muted-foreground">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
    </div>
  );
}

function formatTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}

export default SecurityResultPage;
