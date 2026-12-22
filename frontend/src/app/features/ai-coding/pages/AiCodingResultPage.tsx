import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, XCircle, Clock, Sparkles, Bot, AlertTriangle, Layers } from 'lucide-react';
import { aiCodingApi } from '../services/aiCoding';
import { formatDuration } from '../utils';

function StatusBadge({ passed }: { passed: boolean }) {
  return passed
    ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800"><CheckCircle2 className="h-3.5 w-3.5" /> Passed</span>
    : <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800"><XCircle className="h-3.5 w-3.5" /> Failed</span>;
}

function CommandBlock({ title, result }: { title: string; result: any }) {
  if (!result) return null;
  const text = `${result.stdout || ''}${result.stderr ? `\n${result.stderr}` : ''}`.trim();
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{title}</span>
        <StatusBadge passed={result.exitCode === 0} />
      </div>
      <div className="text-xs text-muted-foreground">{result.command} · exit {result.exitCode ?? 'n/a'} · {result.durationMs ?? 0} ms{result.timedOut ? ' · timed out' : ''}</div>
      <pre className="mt-2 max-h-36 overflow-auto rounded bg-muted p-2 text-xs">{text || `Exit code ${result.exitCode}`}</pre>
    </div>
  );
}

export function AiCodingResultPage() {
  const { attemptId } = useParams();
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!attemptId) return;
    aiCodingApi.result(attemptId)
      .then((data) => setResult(data))
      .catch((e) => setError(e?.message || 'Failed to load result'))
      .finally(() => setLoading(false));
  }, [attemptId]);

  if (loading) return <div className="p-6">Loading result...</div>;
  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!result) return <div className="p-6">No result found.</div>;

  const stages: any[] = result.stages || [];
  const distinctions = result.distinctions || {};
  const aiFeedback = result.aiFeedback || {};

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">AI Coding Round Result</h1>
          <p className="text-sm text-muted-foreground">
            {result.assessmentTitle} · {result.status === 'EVALUATED' ? `Completed ${result.endTime ? new Date(result.endTime).toLocaleString() : ''}` : 'In progress'}
          </p>
        </div>
        <div className="flex gap-2">
          {result.status === 'IN_PROGRESS' && (
            <Link to={`/ai-coding/attempts/${attemptId}`} className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">Back to workspace</Link>
          )}
          <Link to="/ai-coding" className="rounded-md border px-3 py-2 text-sm hover:bg-muted">Back to assessments</Link>
        </div>
      </div>

      {result.status !== 'EVALUATED' && (
        <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>This assessment is not complete yet. Stage results shown below are preliminary until all stages are submitted and evaluated.</span>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-4">
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Total score</div>
          <div className="text-3xl font-bold">{result.score ?? '—'}<span className="text-base font-normal text-muted-foreground"> / {result.maxMarks}</span></div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Percentage</div>
          <div className={`text-3xl font-bold ${(result.percentage || 0) >= 40 ? 'text-emerald-600' : 'text-red-600'}`}>{result.percentage == null ? '—' : `${result.percentage}%`}</div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="h-3.5 w-3.5" /> Completion time</div>
          <div className="mt-1 text-2xl font-semibold">{formatDuration(result.timeTakenSeconds)}</div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">AI assistance</div>
          <div className="mt-1 text-sm font-medium">{result.aiUsage?.policyLabel || 'No AI assistance'}</div>
          <div className="text-xs text-muted-foreground">{result.aiUsage?.count ?? 0} requests used (limit {result.aiUsage?.limit ?? 0})</div>
        </div>
      </div>

      {stages.map((st: any) => {
        const ev = st.evaluation || null;
        if (!ev) {
          return (
            <section key={st.stage} className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">{st.title}</h2>
                <span className="rounded bg-muted px-2 py-0.5 text-xs">{st.status}</span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">This stage has not been evaluated yet.</p>
            </section>
          );
        }
        return (
          <section key={st.stage} className="space-y-4 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">{st.title}</h2>
                <div className="text-xs text-muted-foreground">Stage {st.stage} · {st.stageType === 'repair' ? 'Project Repair and Debugging' : 'Feature Implementation'}</div>
              </div>
              <div className="text-right">
                <div className="text-2xl font-bold">{st.score ?? 0}<span className="text-sm font-normal text-muted-foreground"> / {st.maxMarks}</span></div>
                <div className="text-xs text-muted-foreground">{st.percentage ?? 0}% · {ev.passed ? 'Passed' : 'Not passed'}</div>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <CommandBlock title="Build status" result={ev.buildResults} />
              <CommandBlock title="Visible tests" result={ev.visibleTestResults} />
              <div className="rounded-xl border bg-card p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">Hidden checks (summary)</span>
                  <StatusBadge passed={Boolean(ev.hiddenTestResults?.passed)} />
                </div>
                <div className="space-y-1 text-xs text-muted-foreground">
                  <div>Configured: {ev.hiddenTestResults?.configured ? 'Yes' : 'No'} · Passed: {ev.hiddenTestResults?.testsPassed ?? 0} · Failed: {ev.hiddenTestResults?.testsFailed ?? 0}</div>
                  <div>Hidden test implementations are not shown.</div>
                  {(ev.hiddenTestResults?.markers || []).length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {ev.hiddenTestResults.markers.map((m: any) => (
                        <span key={m.id} className={`rounded px-1.5 py-0.5 ${m.status === 'PASS' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>{m.id}: {m.status}</span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border p-3">
                <div className="mb-2 flex items-center justify-between text-sm font-semibold">
                  <span>Regression checks</span>
                  <StatusBadge passed={Boolean(ev.regressionResults?.passed)} />
                </div>
                <div className="text-xs text-muted-foreground">
                  {ev.regressionResults?.preservedStage1Defects === false ? 'Stage 1 repaired defects regressed during Stage 2.' : 'Existing functionality preservation check.'}
                </div>
                <pre className="mt-2 max-h-28 overflow-auto rounded bg-muted p-2 text-xs">{`${ev.regressionResults?.stdout || ''}${ev.regressionResults?.stderr ? `\n${ev.regressionResults.stderr}` : ''}`.trim() || `Exit ${ev.regressionResults?.exitCode}`}</pre>
              </div>
              <div className="rounded-lg border p-3">
                <div className="mb-2 text-sm font-semibold">Score breakdown</div>
                <div className="space-y-2">
                  {(ev.criterionScores || []).map((c: any) => (
                    <div key={c.key}>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium">{c.label}</span>
                        <span>{c.earned} / {c.maxMarks}</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded bg-muted">
                        <div className={`h-full ${c.earned >= c.maxMarks ? 'bg-emerald-500' : c.earned > 0 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${c.maxMarks ? Math.min(100, (c.earned / c.maxMarks) * 100) : 0}%` }} />
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">{c.detail}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {st.stageType === 'repair' && (
              <div>
                <h3 className="mb-2 text-sm font-semibold">Defect results</h3>
                <div className="space-y-2">
                  {(ev.defectResults || []).length === 0 && <div className="text-sm text-muted-foreground">No defects configured.</div>}
                  {(ev.defectResults || []).map((d: any) => (
                    <div key={d.defectId} className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-3 text-sm">
                      <div>
                        <div className="font-medium">{d.title} <span className="text-xs text-muted-foreground">({d.defectId} · {d.category} · {d.marks} marks)</span></div>
                        <div className="text-xs text-muted-foreground">{d.detail}</div>
                      </div>
                      <StatusBadge passed={Boolean(d.passed)} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {st.stageType === 'feature' && (
              <div>
                <h3 className="mb-2 text-sm font-semibold">Acceptance criteria results</h3>
                <div className="space-y-2">
                  {(ev.acceptanceResults || []).length === 0 && <div className="text-sm text-muted-foreground">No requirements configured.</div>}
                  {(ev.acceptanceResults || []).map((r: any) => (
                    <div key={r.requirementId} className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-3 text-sm">
                      <div>
                        <div className="font-medium">{r.title} <span className="text-xs text-muted-foreground">({r.requirementId} · {r.category})</span></div>
                        <div className="text-xs text-muted-foreground">{r.detail || r.validationCriteria}</div>
                      </div>
                      <StatusBadge passed={Boolean(r.passed)} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-lg border p-3 text-sm">
              <div className="mb-1 flex items-center gap-1 font-semibold"><Sparkles className="h-4 w-4" /> Stage feedback</div>
              <p className="text-xs text-muted-foreground">{ev.feedback?.summary}</p>
              <div className="mt-2 grid gap-2 md:grid-cols-3 text-xs">
                <div><strong>Strengths:</strong><ul className="list-disc pl-4">{(ev.feedback?.strengths || []).map((x: string) => <li key={x}>{x}</li>)}</ul></div>
                <div><strong>Weaknesses:</strong><ul className="list-disc pl-4">{(ev.feedback?.weaknesses || []).map((x: string) => <li key={x}>{x}</li>)}</ul></div>
                <div><strong>Suggestions:</strong><ul className="list-disc pl-4">{(ev.feedback?.improvementSuggestions || []).map((x: string) => <li key={x}>{x}</li>)}</ul></div>
              </div>
            </div>

            {st.stageType === 'feature' && ev.distinctions && (
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-lg border p-3 text-xs">
                  <div className="mb-1 text-sm font-semibold">Defect distinctions</div>
                  <div><strong>Unrepaired from Stage 1:</strong> {(ev.distinctions.unrepairedDefects || []).length ? ev.distinctions.unrepairedDefects.map((d: any) => d.title || d.defectId).join(', ') : 'None'}</div>
                  <div><strong>Regressed by Stage 2 changes:</strong> {(ev.distinctions.newlyIntroducedDefects || []).length ? ev.distinctions.newlyIntroducedDefects.map((d: any) => d.title || d.defectId).join(', ') : 'None'}</div>
                  <div><strong>Original template problems never addressed:</strong> {(ev.distinctions.originalTemplateProblems || []).length ? ev.distinctions.originalTemplateProblems.map((d: any) => d.title || d.defectId).join(', ') : 'None'}</div>
                  <div><strong>Stage 2 introduced build/regression errors:</strong> {(ev.distinctions.stage2IntroducedErrors || []).length ? ev.distinctions.stage2IntroducedErrors.map((e: any) => e.detail).join(' ') : 'None'}</div>
                </div>
                <div className="rounded-lg border p-3 text-xs">
                  <div className="mb-1 text-sm font-semibold">Changed files</div>
                  <div><strong>Stage 2 changes:</strong> {(ev.distinctions.stage2ChangedFiles || []).join(', ') || 'None'}</div>
                  {ev.fileChanges && (
                    <div className="mt-1"><strong>This stage:</strong> modified {ev.fileChanges.modified?.length || 0}, created {ev.fileChanges.created?.length || 0}, deleted {ev.fileChanges.deleted?.length || 0}</div>
                  )}
                </div>
              </div>
            )}
          </section>
        );
      })}

      {distinctions.unrepairedDefects && stages.length === 1 && (
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 font-semibold">Stage 1 defect summary</h2>
          <div className="text-sm text-muted-foreground">Unrepaired defects: {(distinctions.unrepairedDefects || []).map((d: any) => d.title || d.defectId).join(', ') || 'None'}</div>
        </section>
      )}

      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-2 flex items-center gap-2 font-semibold"><Bot className="h-4 w-4" /> AI feedback (advisory)</h2>
        {aiFeedback?.available ? (
          <div className="space-y-2 text-sm">
            <p>{aiFeedback.summary}</p>
            {aiFeedback.strengths?.length > 0 && <div><strong>Strengths:</strong><ul className="list-disc pl-5">{aiFeedback.strengths.map((x: string) => <li key={x}>{x}</li>)}</ul></div>}
            {aiFeedback.weaknesses?.length > 0 && <div><strong>Weaknesses:</strong><ul className="list-disc pl-5">{aiFeedback.weaknesses.map((x: string) => <li key={x}>{x}</li>)}</ul></div>}
            {aiFeedback.improvementSuggestions?.length > 0 && <div><strong>Improvement suggestions:</strong><ul className="list-disc pl-5">{aiFeedback.improvementSuggestions.map((x: string) => <li key={x}>{x}</li>)}</ul></div>}
            <p className="text-xs text-muted-foreground">AI feedback is separate from the objective test results. Tests and deterministic checks set the score.</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">AI feedback is not available for this submission ({aiFeedback?.reason || 'unavailable'}).</p>
        )}
      </section>

      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><Layers className="h-4 w-4" /> Submission history</h2>
        {(result.submissionHistory || []).length === 0 ? <div className="text-sm text-muted-foreground">No submissions recorded.</div> : (
          <div className="overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/60"><tr><th className="p-2">Stage</th><th className="p-2">Submitted</th><th className="p-2">Evaluation</th><th className="p-2">Score</th><th className="p-2">Changes</th></tr></thead>
              <tbody>
                {(result.submissionHistory || []).map((s: any) => (
                  <tr key={s.id} className="border-t">
                    <td className="p-2">{s.stageType === 'feature' ? 'Stage 2 · Feature' : 'Stage 1 · Repair'}</td>
                    <td className="p-2">{s.submittedAt ? new Date(s.submittedAt).toLocaleString() : '—'}</td>
                    <td className="p-2">{s.evaluationStatus}</td>
                    <td className="p-2">{s.score == null ? '—' : `${s.score}/${s.maxMarks}`} ({s.percentage == null ? '—' : `${s.percentage}%`})</td>
                    <td className="p-2 text-xs">M {s.fileChanges?.modified?.length || 0} · A {s.fileChanges?.created?.length || 0} · D {s.fileChanges?.deleted?.length || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default AiCodingResultPage;
