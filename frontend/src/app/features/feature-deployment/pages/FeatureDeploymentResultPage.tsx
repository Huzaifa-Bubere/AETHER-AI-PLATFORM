import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, XCircle, Clock, FileDiff, Sparkles } from 'lucide-react';
import { featureDeploymentApi } from '../services/featureDeployment';

function statusBadge(passed: boolean) {
  return passed
    ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800"><CheckCircle2 className="h-3.5 w-3.5" /> Passed</span>
    : <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800"><XCircle className="h-3.5 w-3.5" /> Failed</span>;
}

function formatDuration(total: number) {
  const s = Math.max(0, Number(total) || 0);
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
}

export function FeatureDeploymentResultPage() {
  const { attemptId } = useParams();
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedFile, setSelectedFile] = useState('');
  const [showAllChanges, setShowAllChanges] = useState(false);

  useEffect(() => {
    if (!attemptId) return;
    featureDeploymentApi.result(attemptId)
      .then((data) => {
        setResult(data);
        const first = data?.changeSummary?.modified?.[0] || data?.changeSummary?.created?.[0] || '';
        setSelectedFile(first);
      })
      .catch((e) => setError(e?.message || 'Failed to load result'))
      .finally(() => setLoading(false));
  }, [attemptId]);

  const templateMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const f of result?.templateFiles || []) map[f.path] = f.content;
    return map;
  }, [result]);

  const submittedMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const f of result?.files || []) map[f.path] = f.content;
    return map;
  }, [result]);

  if (loading) return <div className="p-6">Loading result...</div>;
  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!result) return <div className="p-6">No result found.</div>;

  const evaluation = result.evaluation || {};
  const summary = result.changeSummary || {};
  const submissionFiles = result.files || [];
  const changedOriginal = templateMap[selectedFile] ?? '';
  const changedSubmitted = submittedMap[selectedFile] ?? '';
  const originalLines = changedOriginal.split(/\r?\n/);
  const submittedLines = changedSubmitted.split(/\r?\n/);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Submission Result</h1>
          <p className="text-sm text-muted-foreground">Submitted {result.submittedAt ? new Date(result.submittedAt).toLocaleString() : '—'}</p>
        </div>
        <Link to="/feature-deployment" className="rounded-md border px-3 py-2 text-sm hover:bg-muted">Back to assessments</Link>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Total score</div>
          <div className="text-3xl font-bold">{result.score ?? 0}<span className="text-base font-normal text-muted-foreground"> / {result.maxMarks}</span></div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Percentage</div>
          <div className={`text-3xl font-bold ${(result.percentage || 0) >= 40 ? 'text-emerald-600' : 'text-red-600'}`}>{result.percentage ?? 0}%</div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="h-3.5 w-3.5" /> Time taken</div>
          <div className="mt-1 text-2xl font-semibold">{formatDuration(result.timeTakenSeconds)}</div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Status</div>
          <div className="mt-2">{statusBadge(Boolean(evaluation.passed))}</div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border bg-card p-4">
          <div className="mb-2 text-sm font-semibold">Build</div>
          {statusBadge(evaluation.buildResult?.exitCode === 0)}
          <pre className="mt-2 max-h-28 overflow-auto rounded bg-muted p-2 text-xs">{(evaluation.buildResult?.stdout || '') + (evaluation.buildResult?.stderr ? `\n${evaluation.buildResult.stderr}` : '') || `Exit ${evaluation.buildResult?.exitCode}`}</pre>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="mb-2 text-sm font-semibold">Visible tests</div>
          {statusBadge(evaluation.testResult?.exitCode === 0)}
          <pre className="mt-2 max-h-28 overflow-auto rounded bg-muted p-2 text-xs">{(evaluation.testResult?.stdout || '') + (evaluation.testResult?.stderr ? `\n${evaluation.testResult.stderr}` : '') || `Exit ${evaluation.testResult?.exitCode}`}</pre>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="mb-2 text-sm font-semibold">Regression tests</div>
          {statusBadge(evaluation.regressionResult?.exitCode === 0)}
          <pre className="mt-2 max-h-28 overflow-auto rounded bg-muted p-2 text-xs">{(evaluation.regressionResult?.stdout || '') + (evaluation.regressionResult?.stderr ? `\n${evaluation.regressionResult.stderr}` : '') || `Exit ${evaluation.regressionResult?.exitCode}`}</pre>
        </div>
      </div>

      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-3 font-semibold">Score breakdown</h2>
        <div className="space-y-2">
          {(evaluation.criterionScores || []).map((c: any) => (
            <div key={c.key} className="rounded-md border p-3">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="font-medium">{c.label}</span>
                <span>{c.earned} / {c.maxMarks}</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded bg-muted">
                <div className={`h-full ${c.earned >= c.maxMarks ? 'bg-emerald-500' : c.earned > 0 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${c.maxMarks ? Math.min(100, (c.earned / c.maxMarks) * 100) : 0}%` }} />
              </div>
              <div className="mt-1 text-xs text-muted-foreground">{c.detail}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-3 font-semibold">Acceptance criteria</h2>
        <div className="space-y-2">
          {(evaluation.acceptanceResults || []).length === 0 && <div className="text-sm text-muted-foreground">No requirements configured.</div>}
          {(evaluation.acceptanceResults || []).map((r: any) => (
            <div key={r.requirementId} className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-3 text-sm">
              <div>
                <div className="font-medium">{r.title} <span className="text-xs text-muted-foreground">({r.requirementId}{r.mandatory ? ', mandatory' : ', optional'} · {r.category})</span></div>
                <div className="text-xs text-muted-foreground">{r.detail || r.validationCriteria}</div>
              </div>
              {statusBadge(Boolean(r.passed))}
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 font-semibold">Code quality</h2>
          <div className="text-2xl font-bold">{evaluation.codeQuality?.scorePercent ?? 0}%</div>
          <ul className="mt-2 list-disc pl-5 text-sm text-muted-foreground">
            {(evaluation.codeQuality?.notes || []).map((n: string) => <li key={n}>{n}</li>)}
            {(evaluation.codeQuality?.errorHandling?.notes || []).map((n: string) => <li key={n}>{n}</li>)}
          </ul>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 font-semibold">Performance</h2>
          <div className="space-y-1 text-sm">
            <div>Build time: {evaluation.performance?.buildDurationMs ?? 0} ms</div>
            <div>Visible test time: {evaluation.performance?.testDurationMs ?? 0} ms</div>
            <div>Regression test time: {evaluation.performance?.regressionDurationMs ?? 0} ms</div>
            <div>All commands within time limits: {evaluation.performance?.timingsWithinLimits ? 'Yes' : 'No'}</div>
          </div>
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-2 flex items-center gap-2 font-semibold"><Sparkles className="h-4 w-4" /> AI review suggestions</h2>
        {evaluation.aiFeedback?.available ? (
          <div className="space-y-2 text-sm">
            <p>{evaluation.aiFeedback.summary}</p>
            {evaluation.aiFeedback.remainingIssues?.length > 0 && (
              <div><strong>Remaining issues:</strong><ul className="list-disc pl-5">{evaluation.aiFeedback.remainingIssues.map((x: string) => <li key={x}>{x}</li>)}</ul></div>
            )}
            {evaluation.aiFeedback.improvementSuggestions?.length > 0 && (
              <div><strong>Improvement suggestions:</strong><ul className="list-disc pl-5">{evaluation.aiFeedback.improvementSuggestions.map((x: string) => <li key={x}>{x}</li>)}</ul></div>
            )}
            <p className="text-xs text-muted-foreground">AI feedback is advisory. Tests and deterministic checks set the score.</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">AI feedback is not available for this submission ({evaluation.aiFeedback?.reason || 'unavailable'}).</p>
        )}
      </section>

      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><FileDiff className="h-4 w-4" /> Submitted code changes</h2>
        <div className="mb-3 flex flex-wrap gap-2 text-xs">
          <span className="rounded bg-muted px-2 py-1">Modified: {summary.modified?.length || 0}</span>
          <span className="rounded bg-muted px-2 py-1">Created: {summary.created?.length || 0}</span>
          <span className="rounded bg-muted px-2 py-1">Deleted: {summary.deleted?.length || 0}</span>
        </div>
        <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
          <div className="space-y-1">
            {[...(summary.modified || []), ...(summary.created || []), ...(summary.deleted || [])].map((p: string) => (
              <button key={p} onClick={() => setSelectedFile(p)} className={`block w-full truncate rounded px-2 py-1 text-left text-sm ${selectedFile === p ? 'bg-muted font-medium' : 'hover:bg-muted/60'}`}>
                {summary.created?.includes(p) ? 'A ' : summary.deleted?.includes(p) ? 'D ' : 'M '}{p}
              </button>
            ))}
            {(!summary.modified?.length && !summary.created?.length && !summary.deleted?.length) && (
              <div className="text-sm text-muted-foreground">No changes were submitted.</div>
            )}
          </div>
          <div className="min-w-0">
            {selectedFile ? (
              <>
                <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
                  <span>{selectedFile}</span>
                  <button className="underline" onClick={() => setShowAllChanges((v) => !v)}>{showAllChanges ? 'Show side-by-side' : 'Show full files'}</button>
                </div>
                {showAllChanges ? (
                  <pre className="max-h-96 overflow-auto rounded bg-muted p-3 text-xs">{changedSubmitted}</pre>
                ) : (
                  <div className="grid max-h-96 gap-2 overflow-auto md:grid-cols-2">
                    <div>
                      <div className="mb-1 text-xs font-medium">Starter</div>
                      <pre className="rounded bg-muted p-2 text-xs">{originalLines.map((line, i) => <div key={i} className={line !== submittedLines[i] ? 'bg-red-100' : ''}>{line || ' '}</div>)}</pre>
                    </div>
                    <div>
                      <div className="mb-1 text-xs font-medium">Submitted</div>
                      <pre className="rounded bg-muted p-2 text-xs">{submittedLines.map((line, i) => <div key={i} className={line !== originalLines[i] ? 'bg-emerald-100' : ''}>{line || ' '}</div>)}</pre>
                    </div>
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-medium">View submitted project files ({submissionFiles.length})</summary>
          <div className="mt-2 grid gap-2 md:grid-cols-2">
            {submissionFiles.map((f: any) => (
              <div key={f.path} className="rounded border">
                <div className="border-b px-2 py-1 text-xs font-medium">{f.path}</div>
                <pre className="max-h-48 overflow-auto p-2 text-xs">{f.content}</pre>
              </div>
            ))}
          </div>
        </details>
      </section>
    </div>
  );
}
export default FeatureDeploymentResultPage;
