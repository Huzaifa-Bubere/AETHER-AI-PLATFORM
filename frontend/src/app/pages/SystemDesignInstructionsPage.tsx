import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, Clock, Lightbulb, ListChecks, Loader2, PlayCircle, Target } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { systemDesignApi } from '../features/system-design/services/systemDesign';
import type { SdComponentDef, UserAssessmentDetail } from '../features/system-design/types';
import { DesignCanvas } from '../features/system-design/components/DesignCanvas';
import { defsToMap, toFlowDiagram } from '../features/system-design/components/diagramUtils';

function Section({ title, items }: { title: string; items: string[] }) {
  if (!items || items.length === 0) return null;
  return (
    <section>
      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">{title}</h3>
      <ul className="mt-1.5 space-y-1">
        {items.map((item, i) => (
          <li key={i} className="flex items-start gap-2 text-xs leading-relaxed text-slate-700">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className="rounded-lg bg-slate-50 p-2.5">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
      <p className="mt-0.5 text-xs text-slate-700">{value}</p>
    </div>
  );
}

export function SystemDesignInstructionsPage() {
  const { assessmentId = '' } = useParams();
  const navigate = useNavigate();
  const [assessment, setAssessment] = useState<UserAssessmentDetail | null>(null);
  const [components, setComponents] = useState<SdComponentDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    systemDesignApi
      .getAssessment(assessmentId)
      .then(data => {
        if (cancelled) return;
        setAssessment(data.assessment);
        setComponents(data.components ?? []);
      })
      .catch((e: any) => !cancelled && setError(e?.message || 'Unable to load assessment'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [assessmentId]);

  const starterPreview = useMemo(() => {
    if (!assessment) return { nodes: [], edges: [] };
    const defs = defsToMap(components);
    return toFlowDiagram(assessment.starter?.diagram, defs, assessment.starter?.lockedNodeIds ?? [], assessment.starter?.lockedEdgeIds ?? []);
  }, [assessment, components]);

  const start = async () => {
    if (!assessment) return;
    setStarting(true);
    try {
      const { attempt } = await systemDesignApi.startAssessment(assessment.id);
      navigate(`/system-design/attempts/${attempt.id}`);
    } catch (e: any) {
      toast.error(e?.message || 'Unable to start the assessment');
      setStarting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading assessment…
      </div>
    );
  }
  if (error || !assessment) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
        <h1 className="mt-3 text-lg font-bold">Assessment unavailable</h1>
        <p className="mt-1 text-sm text-muted-foreground">{error || 'Assessment not found.'}</p>
        <Link to="/system-design" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to System Design
        </Link>
      </div>
    );
  }

  const hasInProgress = Boolean(assessment.progress.inProgressAttemptId);

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-8 pb-16">
      <Link to="/system-design" className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> System Design
      </Link>

      <header className="rounded-2xl border border-border bg-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-primary">{assessment.categoryLabel}</p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight">{assessment.title}</h1>
            <p className="mt-1.5 max-w-3xl text-sm text-muted-foreground">{assessment.description}</p>
          </div>
          <span className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-bold uppercase text-slate-600">
            {assessment.difficultyLabel}
          </span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-700">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5">
            <Clock className="h-3.5 w-3.5" /> {assessment.durationMinutes} minutes
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5">
            <Target className="h-3.5 w-3.5" /> {assessment.maxMarks} maximum marks
          </span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5">{assessment.starterModeLabel}</span>
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="space-y-5">
          <section className="rounded-2xl border border-border bg-card p-5">
            <h2 className="text-sm font-bold text-foreground">Problem statement</h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">{assessment.problemStatement}</p>
          </section>

          <section className="grid gap-4 rounded-2xl border border-border bg-card p-5 sm:grid-cols-2">
            <Section title="Functional requirements" items={assessment.functionalRequirements} />
            <Section title="Non-functional requirements" items={assessment.nonFunctionalRequirements} />
            <Section title="Design constraints" items={[...(assessment.constraints ?? []), ...(assessment.designConstraints ? [assessment.designConstraints] : [])]} />
            <Section title="Instructions" items={assessment.instructions} />
          </section>

          <section className="rounded-2xl border border-border bg-card p-5">
            <h2 className="text-sm font-bold text-foreground">System expectations</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <DetailRow label="Expected traffic" value={assessment.expectedTraffic} />
              <DetailRow label="Expected users" value={assessment.expectedUsers} />
              <DetailRow label="Data storage requirements" value={assessment.dataStorageRequirements} />
              <DetailRow label="Performance constraints" value={assessment.performanceConstraints} />
              <DetailRow label="Availability requirements" value={assessment.availabilityRequirements} />
              <DetailRow label="Design constraints" value={assessment.designConstraints} />
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-5">
            <h2 className="text-sm font-bold text-foreground">{assessment.starter.mode === 'BLANK' ? 'Blank canvas' : 'Starter architecture'}</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {assessment.starter.label || (assessment.starter.mode === 'BLANK' ? 'You will start from an empty canvas.' : 'The canvas opens with this diagram. Improve it by adding, editing or replacing components.')}
            </p>
            {starterPreview.nodes.length > 0 ? (
              <div className="mt-3 h-[320px] overflow-hidden rounded-xl border border-border">
                <DesignCanvas
                  nodes={starterPreview.nodes}
                  edges={starterPreview.edges}
                  readOnly
                  showToolbar={false}
                  showMiniMap={false}
                  fitView
                />
              </div>
            ) : (
              <div className="mt-3 rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                Blank canvas — build the architecture from scratch.
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-4">
          <section className="rounded-2xl border border-border bg-card p-5">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
              <ListChecks className="h-4 w-4 text-primary" /> Evaluation criteria
            </h2>
            <p className="mt-1 text-[11px] text-muted-foreground">High-level marking scheme. Your score is computed by the server.</p>
            <ul className="mt-3 space-y-1.5">
              {assessment.evaluationOverview.map(c => (
                <li key={c.key} className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
                  <span className="text-slate-700">{c.label}</span>
                  <span className="font-bold text-slate-800">{c.maxMarks}</span>
                </li>
              ))}
            </ul>
            {assessment.evaluationOverview.length > 0 && (
              <div className="mt-2 flex items-center justify-between border-t border-border pt-2 text-xs font-bold">
                <span>Total</span>
                <span>{assessment.evaluationOverview.reduce((s, c) => s + Number(c.maxMarks || 0), 0)}</span>
              </div>
            )}
          </section>

          {assessment.hintsEnabled && assessment.hints.length > 0 && (
            <section className="rounded-2xl border border-border bg-card p-5">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                <Lightbulb className="h-4 w-4 text-amber-500" /> Hints
              </h2>
              <p className="mt-1 text-[11px] text-muted-foreground">Hints unlock during the attempt and reduce your score by their penalty.</p>
              <ul className="mt-2 space-y-1 text-[11px] text-slate-600">
                {assessment.hints.map(h => (
                  <li key={h.id} className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-amber-800">
                    Available after {h.availableAfterMinutes} min · −{h.penaltyMarks} marks
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="rounded-2xl border border-border bg-card p-5">
            <button
              type="button"
              onClick={() => void start()}
              disabled={starting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-white hover:bg-primary/90 disabled:opacity-60"
            >
              {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlayCircle className="h-4 w-4" />}
              {hasInProgress ? 'Resume Assessment' : 'Start Assessment'}
            </button>
            <p className="mt-2 text-center text-[10.5px] text-muted-foreground">
              Starting creates a timed attempt and loads the {assessment.starter.mode === 'BLANK' ? 'blank canvas' : 'starter architecture'}.
            </p>
          </section>

          {assessment.previousAttempts.length > 0 && (
            <section className="rounded-2xl border border-border bg-card p-5">
              <h2 className="text-sm font-bold text-foreground">Your attempts</h2>
              <ul className="mt-2 space-y-1.5">
                {assessment.previousAttempts.map(a => (
                  <li key={a.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px]">
                    <span>
                      #{a.attemptNumber} · {a.status.replace('_', ' ').toLowerCase()}
                      {a.percentage != null ? ` · ${a.totalScore}/${a.maxMarks}` : ''}
                    </span>
                    {a.status === 'IN_PROGRESS' && (
                      <Link to={`/system-design/attempts/${a.id}`} className="font-bold text-primary hover:underline">
                        Resume
                      </Link>
                    )}
                    {a.status === 'EVALUATED' && assessment.reviewPreviousAttempts && (
                      <Link to={`/system-design/attempts/${a.id}/result`} className="font-bold text-primary hover:underline">
                        Result
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

export default SystemDesignInstructionsPage;
