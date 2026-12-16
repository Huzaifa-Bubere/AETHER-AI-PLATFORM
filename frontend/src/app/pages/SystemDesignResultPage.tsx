import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Clock,
  Eye,
  Lightbulb,
  Loader2,
  Network,
  ShieldCheck,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { systemDesignApi } from '../features/system-design/services/systemDesign';
import type { ResultData } from '../features/system-design/types';
import { DesignCanvas } from '../features/system-design/components/DesignCanvas';
import { defsToMap, toFlowDiagram } from '../features/system-design/components/diagramUtils';

function fmtDuration(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m ${sec}s`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}

function ListBlock({ title, items, tone, icon: Icon }: { title: string; items: string[]; tone: string; icon?: any }) {
  if (!items || items.length === 0) return null;
  return (
    <div className={`rounded-xl border p-3 ${tone}`}>
      <p className="flex items-center gap-1.5 text-xs font-bold">
        {Icon && <Icon className="h-3.5 w-3.5" />} {title}
      </p>
      <ul className="mt-1.5 space-y-1 text-[11px] leading-relaxed">
        {items.map((item, i) => (
          <li key={i}>• {item}</li>
        ))}
      </ul>
    </div>
  );
}

export function SystemDesignResultPage() {
  const { attemptId = '' } = useParams();
  const [data, setData] = useState<ResultData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showDiagram, setShowDiagram] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    systemDesignApi
      .getResult(attemptId)
      .then(res => !cancelled && setData(res))
      .catch((e: any) => !cancelled && setError(e?.message || 'Unable to load result'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [attemptId]);

  const diagram = useMemo(() => {
    if (!data) return { nodes: [], edges: [] };
    return toFlowDiagram(data.finalArchitecture, defsToMap(data.components), [], []);
  }, [data]);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading result…
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
        <h1 className="mt-3 text-lg font-bold">Result unavailable</h1>
        <p className="mt-1 text-sm text-muted-foreground">{error || 'Result not found.'}</p>
        <Link to="/system-design" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to System Design
        </Link>
      </div>
    );
  }

  const ev = data.evaluation;
  const ai = ev.aiFeedback;
  const criterionFor = (key: string) => ev.criteria.find(c => c.key === key);
  const analysisBlock = (key: string, title: string) => {
    const criterion = criterionFor(key);
    const failed = (criterion?.checks ?? []).filter(c => !c.matched).map(c => c.label);
    const passed = (criterion?.checks ?? []).filter(c => c.matched).map(c => c.label);
    if (!criterion && failed.length === 0) return null;
    return (
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-foreground">{title}</h3>
          {criterion && (
            <span className="text-xs font-bold text-slate-700">
              {criterion.awardedMarks}/{criterion.maxMarks}
            </span>
          )}
        </div>
        {failed.length > 0 ? (
          <ul className="mt-2 space-y-1 text-[11px] text-rose-700">
            {failed.slice(0, 6).map((f, i) => <li key={i}>✕ {f}</li>)}
          </ul>
        ) : (
          <p className="mt-2 flex items-center gap-1 text-[11px] text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> All configured checks passed.</p>
        )}
        {passed.length > 0 && failed.length > 0 && (
          <p className="mt-2 text-[11px] text-emerald-700">{passed.length} check(s) passed: {passed.slice(0, 4).join('; ')}</p>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-8 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/system-design" className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" /> System Design
        </Link>
        <Link to={`/system-design/${data.assessmentId}`} className="text-xs font-semibold text-primary hover:underline">
          View assessment details
        </Link>
      </div>

      <header className="rounded-2xl border border-border bg-card p-6">
        <p className="text-[10px] font-bold uppercase tracking-widest text-primary">System Design Result</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">{data.assessment?.title ?? 'System design assessment'}</h1>
        <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-600">
          <span className="rounded-md bg-slate-100 px-2 py-0.5">Attempt #{data.attemptNumber}</span>
          {data.assessment?.difficultyLabel && <span className="rounded-md bg-slate-100 px-2 py-0.5">{data.assessment.difficultyLabel}</span>}
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5">
            <Clock className="h-3 w-3" /> Time taken: {fmtDuration(data.timeSpentSeconds)}
          </span>
          {data.submittedAt && (
            <span className="rounded-md bg-slate-100 px-2 py-0.5">Submitted {new Date(data.submittedAt).toLocaleString()}</span>
          )}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-primary/5 p-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total score</p>
            <p className="text-4xl font-black text-primary">
              {ev.totalScore}
              <span className="text-lg font-bold text-slate-500">/{ev.maxMarks}</span>
            </p>
            {ev.hintPenalty > 0 && <p className="mt-1 text-[10.5px] text-amber-700">Includes −{ev.hintPenalty} hint penalty</p>}
          </div>
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Percentage</p>
            <p className="text-4xl font-black text-slate-800">{Math.round(ev.percentage)}%</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Engine</p>
            <p className="mt-1 text-xs font-semibold text-slate-700">{ev.engineVersion}</p>
            <p className="mt-0.5 text-[10px] text-slate-500">
              Rule-based score is authoritative. AI feedback is advisory only.
            </p>
          </div>
        </div>
      </header>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-sm font-bold text-foreground">Evaluation breakdown</h2>
        <div className="mt-3 space-y-3">
          {ev.criteria.map(c => {
            const pct = c.maxMarks > 0 ? Math.min(100, Math.round((c.awardedMarks / c.maxMarks) * 100)) : 0;
            return (
              <div key={c.key} className="rounded-xl border border-border p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">{c.label}</span>
                  <span className="font-bold text-slate-700">{c.awardedMarks} / {c.maxMarks}</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full rounded-full ${pct >= 70 ? 'bg-emerald-500' : pct >= 40 ? 'bg-amber-500' : 'bg-rose-500'}`} style={{ width: `${pct}%` }} />
                </div>
                {c.checks.length > 0 && (
                  <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                    {c.checks.map(chk => (
                      <li key={chk.id} className={`flex items-start gap-1.5 text-[11px] ${chk.matched ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {chk.matched ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                        <span>{chk.label}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-emerald-800"><CheckCircle2 className="h-4 w-4" /> Correct components</h3>
          {ev.correctComponents.length ? (
            <ul className="mt-1.5 space-y-0.5 text-[11px] text-emerald-800">
              {ev.correctComponents.map(c => <li key={c.key}>• {c.name}</li>)}
            </ul>
          ) : <p className="mt-1 text-[11px] text-emerald-700">None yet.</p>}
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-rose-800"><XCircle className="h-4 w-4" /> Missing components</h3>
          {ev.missingComponents.length ? (
            <ul className="mt-1.5 space-y-0.5 text-[11px] text-rose-800">
              {ev.missingComponents.map(c => <li key={c.key}>• {c.name}</li>)}
            </ul>
          ) : <p className="mt-1 text-[11px] text-rose-700">No required components missing.</p>}
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-amber-800"><AlertTriangle className="h-4 w-4" /> Incorrect connections</h3>
          {(() => {
            const items = [
              ...ev.invalidConnections.map(i => i.message),
              ...ev.requiredConnectionsMissing.map(c => `Missing: ${c.label}`),
              ...ev.forbiddenConnectionsPresent.map(c => c.label),
            ];
            return items.length ? (
              <ul className="mt-1.5 space-y-0.5 text-[11px] text-amber-800">
                {items.map((m, i) => <li key={i}>• {m}</li>)}
              </ul>
            ) : <p className="mt-1 text-[11px] text-amber-700">No connection problems detected.</p>;
          })()}
        </div>
      </div>

      {ev.forbiddenComponents.length > 0 && (
        <section className="rounded-xl border border-rose-200 bg-rose-50 p-4">
          <h3 className="text-xs font-bold text-rose-800">Disallowed components used</h3>
          <ul className="mt-1 text-[11px] text-rose-800">
            {ev.forbiddenComponents.map(c => <li key={c.key}>• {c.name}</li>)}
          </ul>
        </section>
      )}

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-sm font-bold text-foreground">Architecture analysis</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {analysisBlock('scalability', 'Scalability')}
          {analysisBlock('reliability', 'Reliability')}
          {analysisBlock('security', 'Security')}
        </div>
        {ev.warnings.length > 0 && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3">
            <p className="flex items-center gap-1.5 text-xs font-bold text-amber-800"><AlertTriangle className="h-3.5 w-3.5" /> Architecture warnings</p>
            <ul className="mt-1.5 space-y-0.5 text-[11px] text-amber-800">
              {ev.warnings.map((w, i) => <li key={i}>• {w.message}</li>)}
            </ul>
          </div>
        )}
        {ev.propertyIssues.length > 0 && (
          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs font-bold text-slate-700">Configuration issues</p>
            <ul className="mt-1.5 space-y-0.5 text-[11px] text-slate-600">
              {ev.propertyIssues.map((w, i) => <li key={i}>• {w.message}</li>)}
            </ul>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
          <Bot className="h-4 w-4 text-primary" /> AI-assisted feedback
        </h2>
        {!ai || !ai.available ? (
          <p className="mt-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            {ai?.summary || 'AI feedback is not available for this attempt. The rule-based evaluation above is complete.'}
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {ai.summary && <p className="rounded-xl bg-primary/5 p-3 text-xs leading-relaxed text-slate-700">{ai.summary}</p>}
            <div className="grid gap-3 md:grid-cols-2">
              <ListBlock title="Design strengths" items={ai.strengths} tone="border-emerald-200 bg-emerald-50 text-emerald-800" icon={CheckCircle2} />
              <ListBlock title="Design weaknesses" items={ai.weaknesses} tone="border-rose-200 bg-rose-50 text-rose-800" icon={XCircle} />
              <ListBlock title="Potential bottlenecks" items={ai.bottlenecks} tone="border-amber-200 bg-amber-50 text-amber-800" icon={TrendingUp} />
              <ListBlock title="Missing considerations" items={ai.missingConsiderations} tone="border-slate-200 bg-slate-50 text-slate-700" icon={AlertTriangle} />
              <ListBlock title="Improvement suggestions" items={ai.suggestions} tone="border-sky-200 bg-sky-50 text-sky-800" icon={Lightbulb} />
              <ListBlock title="Alternative architectures" items={ai.alternatives} tone="border-violet-200 bg-violet-50 text-violet-800" icon={ShieldCheck} />
            </div>
            <p className="text-[10px] text-slate-400">AI feedback explains and suggests; it never changes the rule-based score.</p>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-foreground"><Network className="h-4 w-4 text-primary" /> Final architecture diagram</h2>
          <button
            type="button"
            onClick={() => setShowDiagram(v => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
          >
            <Eye className="h-3.5 w-3.5" /> {showDiagram ? 'Hide diagram' : 'View submitted diagram'}
          </button>
        </div>
        {showDiagram && (
          <div className="mt-3 h-[440px] overflow-hidden rounded-xl border border-border">
            {diagram.nodes.length > 0 ? (
              <DesignCanvas nodes={diagram.nodes} edges={diagram.edges} readOnly showToolbar={false} fitView />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">No architecture was submitted.</div>
            )}
          </div>
        )}
      </section>

      <div className="flex flex-wrap gap-2">
        <Link to="/system-design" className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-white hover:bg-primary/90">
          Back to System Design
        </Link>
        {data.assessment?.allowResubmission && (
          <Link to={`/system-design/${data.assessmentId}`} className="rounded-lg border border-border px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
            Try another attempt
          </Link>
        )}
      </div>
    </div>
  );
}

export default SystemDesignResultPage;
