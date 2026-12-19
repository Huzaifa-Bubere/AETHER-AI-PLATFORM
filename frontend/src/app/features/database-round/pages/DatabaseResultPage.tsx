import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Clock, Sparkles, XCircle } from 'lucide-react';
import { databaseRoundApi } from '../services/databaseRound';
import { DB_ENGINE_LABELS, formatDuration, formatMs } from '../utils';
import { ErDiagram } from '../components/ErDiagram';

function PassBadge({ passed, label }: { passed: boolean; label?: string }) {
  return passed
    ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800"><CheckCircle2 className="h-3.5 w-3.5" /> {label || 'Passed'}</span>
    : <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800"><XCircle className="h-3.5 w-3.5" /> {label || 'Failed'}</span>;
}

export function DatabaseResultPage() {
  const { attemptId } = useParams();
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!attemptId) return;
    databaseRoundApi.result(attemptId)
      .then(setResult)
      .catch((e) => setError(e?.message || 'Failed to load result'))
      .finally(() => setLoading(false));
  }, [attemptId]);

  if (loading) return <div className="p-6">Loading result...</div>;
  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!result) return <div className="p-6">No result found.</div>;

  const ev = result.evaluation || {};
  const assessment = result.assessment || {};
  const isDesign = assessment.assessmentType === 'DESIGN' || assessment.assessmentType === 'NORMALIZATION';
  const isOptimization = assessment.assessmentType === 'OPTIMIZATION';
  const testResults: any[] = ev.testResults || ev.publicTestResults || [];
  const publicTests = testResults.filter((t) => t.visibility !== 'hidden');
  const hiddenTests = testResults.filter((t) => t.visibility === 'hidden');
  const stats = ev.queryStats || {};
  const design = ev.designResult;
  const norm = ev.normalizationResult;
  const opt = ev.optimizationResult;
  const ai = ev.aiFeedback;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{assessment.title || 'Submission Result'}</h1>
          <p className="text-sm text-muted-foreground">
            {assessment.category} · {DB_ENGINE_LABELS[assessment.databaseEngine] || assessment.databaseEngine} · {String(assessment.sqlDialect || '').toUpperCase()} dialect · Submitted {result.submittedAt ? new Date(result.submittedAt).toLocaleString() : '—'}
          </p>
        </div>
        <Link to="/database-round" className="rounded-md border px-3 py-2 text-sm hover:bg-muted">Back to assessments</Link>
      </div>

      <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-6">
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
          <div className="mt-1 text-xl font-semibold">{formatDuration(result.timeTakenSeconds)}</div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Queries executed</div>
          <div className="mt-1 text-xl font-semibold">{result.queriesExecuted ?? 0}</div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Tests passed / failed</div>
          <div className="mt-1 text-xl font-semibold">{stats.testsPassed ?? 0} / {stats.testsFailed ?? 0}</div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Attempt</div>
          <div className="mt-1 text-xl font-semibold">#{result.attemptNumber} <span className="text-xs font-normal text-muted-foreground">of {result.maxAttempts ?? '—'}</span></div>
        </div>
      </div>

      <section className="rounded-xl border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Criterion-wise score</h2>
          <PassBadge passed={Boolean(ev.passed)} label={ev.passed ? 'Passed' : 'Not passed'} />
        </div>
        <div className="space-y-2">
          {(ev.criterionScores || []).map((c: any) => (
            <div key={c.key || c.label} className="rounded-md border p-3">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="font-medium">{c.label}</span>
                <span>{c.score} / {c.maxMarks}</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded bg-muted">
                <div className={`h-full ${c.score >= c.maxMarks ? 'bg-emerald-500' : c.score > 0 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${c.maxMarks ? Math.min(100, (c.score / c.maxMarks) * 100) : 0}%` }} />
              </div>
              {c.details && <div className="mt-1 text-xs text-muted-foreground">{c.details}</div>}
            </div>
          ))}
          {(!ev.criterionScores || ev.criterionScores.length === 0) && <div className="text-sm text-muted-foreground">No criterion scores recorded.</div>}
        </div>
      </section>

      {!isDesign && (
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 font-semibold">Query tests</h2>
          {publicTests.length === 0 && hiddenTests.length === 0 && <div className="text-sm text-muted-foreground">No test results recorded.</div>}
          <div className="space-y-2">
            {publicTests.map((t: any) => (
              <div key={t.testId} className="rounded-md border p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{t.name}</span>
                  <div className="flex items-center gap-2 text-xs"><span>{t.marks}/{t.maxMarks} marks</span><PassBadge passed={Boolean(t.passed)} /></div>
                </div>
                <div className="mt-1 text-xs text-muted-foreground">{t.message} {t.durationMs !== undefined ? `· ${formatMs(t.durationMs)}` : ''}</div>
                {t.expected?.rows && t.actual?.rows && (
                  <details className="mt-2 text-xs">
                    <summary className="cursor-pointer text-primary">View expected and actual rows</summary>
                    <div className="mt-2 grid gap-2 md:grid-cols-2">
                      <div><div className="mb-1 font-semibold">Expected</div><pre className="overflow-auto rounded bg-muted p-2 text-[11px]">{JSON.stringify({ columns: t.expected.columns, rows: t.expected.rows }, null, 2)}</pre></div>
                      <div><div className="mb-1 font-semibold">Actual</div><pre className="overflow-auto rounded bg-muted p-2 text-[11px]">{JSON.stringify(t.actual, null, 2)}</pre></div>
                    </div>
                  </details>
                )}
              </div>
            ))}
            {hiddenTests.map((t: any) => (
              <div key={t.testId} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                <span className="font-medium">{t.name}</span>
                <div className="flex items-center gap-2 text-xs"><span>{t.marks}/{t.maxMarks} marks</span><PassBadge passed={Boolean(t.passed)} /></div>
              </div>
            ))}
          </div>
          <div className="mt-3 rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">
            Hidden test inputs and expected outputs are never shown. Hidden summary: {ev.hiddenSummary?.passed ?? hiddenTests.filter((t) => t.passed).length} passed, {ev.hiddenSummary?.failed ?? hiddenTests.filter((t) => !t.passed).length} failed.
          </div>
        </section>
      )}

      {isOptimization && opt && (
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-1 font-semibold">Before-and-after optimization comparison</h2>
          <p className="mb-3 text-xs text-muted-foreground">{opt.timingMethod}</p>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-md border p-3">
              <div className="mb-2 font-semibold">Before: original query</div>
              <div className="mb-2 flex flex-wrap gap-1 text-[11px]">
                <span className="rounded bg-muted px-2 py-0.5">Median: {formatMs(opt.before?.medianMs)}</span>
                <span className={`rounded px-2 py-0.5 ${opt.before?.analysis?.fullScans ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}>Full scans: {opt.before?.analysis?.fullScans ?? '—'}</span>
                <span className="rounded bg-muted px-2 py-0.5">Index searches: {opt.before?.analysis?.indexUses ?? '—'}</span>
              </div>
              <pre className="overflow-auto rounded bg-muted p-2 font-mono text-[11px]">{opt.before?.sql}</pre>
              <div className="mt-2 text-xs font-semibold">Plan</div>
              <pre className="mt-1 overflow-auto rounded bg-muted/50 p-2 font-mono text-[10px]">{(opt.before?.plan || []).map((p: any) => p.detail).join('\n') || '(no plan)'}</pre>
            </div>
            <div className="rounded-md border p-3">
              <div className="mb-2 flex items-center justify-between"><span className="font-semibold">After: your query</span><PassBadge passed={Boolean(opt.equivalent)} label={opt.equivalent ? 'Results equivalent' : 'Results changed'} /></div>
              <div className="mb-2 flex flex-wrap gap-1 text-[11px]">
                <span className="rounded bg-muted px-2 py-0.5">Median: {formatMs(opt.after?.medianMs)}</span>
                <span className={`rounded px-2 py-0.5 ${opt.after?.analysis?.fullScans ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}>Full scans: {opt.after?.analysis?.fullScans ?? '—'}</span>
                <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-800">Index searches: {opt.after?.analysis?.indexUses ?? '—'}</span>
              </div>
              <pre className="overflow-auto rounded bg-muted p-2 font-mono text-[11px]">{opt.after?.sql}</pre>
              <div className="mt-2 text-xs font-semibold">Plan</div>
              <pre className="mt-1 overflow-auto rounded bg-muted/50 p-2 font-mono text-[10px]">{(opt.after?.plan || []).map((p: any) => p.detail).join('\n') || '(no plan)'}</pre>
            </div>
          </div>
        </section>
      )}

      {isDesign && (
        <section className="space-y-4 rounded-xl border bg-card p-4">
          <div>
            <h2 className="mb-2 font-semibold">Database design evaluation</h2>
            {design && (
              <div className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded border p-2"><div className="text-muted-foreground">Tables</div><div className="text-lg font-semibold">{design.schema?.tables?.length ?? 0}</div></div>
                <div className="rounded border p-2"><div className="text-muted-foreground">Columns</div><div className="text-lg font-semibold">{design.schema?.tables?.reduce((s: number, t: any) => s + (t.columns?.length || 0), 0) ?? 0}</div></div>
                <div className="rounded border p-2"><div className="text-muted-foreground">Relationships</div><div className="text-lg font-semibold">{design.schema?.relationships?.length ?? design.relationshipsFound?.length ?? 0}</div></div>
                <div className="rounded border p-2"><div className="text-muted-foreground">DDL valid</div><div className="text-lg font-semibold">{design.ddlValid ? 'Yes' : 'No'}</div></div>
              </div>
            )}
            {norm && (
              <div className="mt-3 rounded-md border p-3 text-xs">
                <div><strong>Target normal form:</strong> {norm.targetNormalForm}</div>
                <div><strong>Functional dependencies checked:</strong> {norm.functionalDependencies?.length ?? 0}</div>
                <div><strong>Redundancy removal score:</strong> {Math.round((norm.redundancyScoreFraction || 0) * 100)}%</div>
              </div>
            )}
            {design && (
              <div className="mt-3 space-y-2 text-sm">
                {design.entitiesMissing?.length > 0 && <div className="rounded border border-red-200 bg-red-50 p-2 text-xs text-red-700"><strong>Missing required entities:</strong> {design.entitiesMissing.join(', ')}</div>}
                {design.attributesMissing?.length > 0 && <div className="rounded border border-red-200 bg-red-50 p-2 text-xs text-red-700"><strong>Missing required columns:</strong> {design.attributesMissing.join(', ')}</div>}
                {design.typeMismatches?.length > 0 && <div className="rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800"><strong>Type mismatches:</strong> {design.typeMismatches.join('; ')}</div>}
                {design.relationshipsMissing?.length > 0 && <div className="rounded border border-red-200 bg-red-50 p-2 text-xs text-red-700"><strong>Missing relationships:</strong> {design.relationshipsMissing.join(', ')}</div>}
                {design.constraints?.missing?.length > 0 && <div className="rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800"><strong>Missing constraints:</strong> {design.constraints.missing.join(', ')}</div>}
                {design.ddlError && <div className="rounded border border-red-200 bg-red-50 p-2 font-mono text-xs text-red-700">DDL error: {design.ddlError}</div>}
              </div>
            )}
          </div>
          <div>
            <h3 className="mb-2 font-semibold">Final ER diagram</h3>
            <div className="h-96 overflow-hidden rounded-md border">
              <ErDiagram visual={result.visualSchema} readOnly />
            </div>
          </div>
          <div>
            <h3 className="mb-2 font-semibold">Generated SQL DDL</h3>
            <pre className="max-h-80 overflow-auto rounded-md bg-muted p-3 font-mono text-xs">{result.generatedDDL || '(no DDL)'}</pre>
          </div>
          {result.explanation && <div><h3 className="mb-1 font-semibold">Design explanation</h3><p className="whitespace-pre-wrap text-sm text-muted-foreground">{result.explanation}</p></div>}
        </section>
      )}

      {!isDesign && result.query && (
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 font-semibold">Submitted SQL</h2>
          <pre className="max-h-80 overflow-auto rounded-md bg-muted p-3 font-mono text-xs">{result.query}</pre>
          {stats.averageExecutionMs !== undefined && <div className="mt-2 text-xs text-muted-foreground">Average isolated execution time across tests: {formatMs(stats.averageExecutionMs)}</div>}
        </section>
      )}

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 font-semibold">Improvement suggestions</h2>
          {(ev.suggestions || []).length === 0 ? <p className="text-sm text-muted-foreground">No suggestions. Review criterion details above.</p> : (
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{(ev.suggestions || []).map((s: string, i: number) => <li key={i}>{s}</li>)}</ul>
          )}
        </div>
        <div className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 flex items-center gap-2 font-semibold"><Sparkles className="h-4 w-4" /> AI feedback</h2>
          {ai ? (
            <div className="space-y-2 text-sm">
              {ai.summary && <p>{ai.summary}</p>}
              {ai.strengths?.length > 0 && <div><strong>Strengths:</strong><ul className="list-disc pl-5 text-muted-foreground">{ai.strengths.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></div>}
              {ai.improvements?.length > 0 && <div><strong>Improvements:</strong><ul className="list-disc pl-5 text-muted-foreground">{ai.improvements.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></div>}
              {ai.alternativeApproaches?.length > 0 && <div><strong>Alternative approaches:</strong><ul className="list-disc pl-5 text-muted-foreground">{ai.alternativeApproaches.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></div>}
              {ai.learningRecommendations?.length > 0 && <div><strong>Learning recommendations:</strong><ul className="list-disc pl-5 text-muted-foreground">{ai.learningRecommendations.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></div>}
              <p className="text-xs text-muted-foreground">AI feedback is advisory only. Deterministic test results and schema rules set the score.</p>
            </div>
          ) : <p className="text-sm text-muted-foreground">AI feedback is not available for this submission. Deterministic evaluation is complete.</p>}
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        <Link to="/database-round" className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Back to Database Round</Link>
        <Link to={`/database-round/attempts/${result.attemptId}/result`} onClick={(e) => e.preventDefault()} className="hidden rounded-md border px-4 py-2 text-sm">Result link</Link>
      </div>
    </div>
  );
}

export default DatabaseResultPage;
