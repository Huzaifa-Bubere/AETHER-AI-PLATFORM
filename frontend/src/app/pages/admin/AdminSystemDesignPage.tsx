import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { type Connection, type Edge, type Node } from '@xyflow/react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  BookOpen,
  Boxes,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  FilePlus2,
  History,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Card } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { systemDesignAdminApi } from '../../features/system-design/services/systemDesign';
import type {
  AdminAnalytics,
  AdminAssessment,
  AdminAttemptDetail,
  AdminAttemptSummary,
  SdComponentDef,
  SdCriterionConfig,
  SdDiagram,
} from '../../features/system-design/types';
import { DesignCanvas } from '../../features/system-design/components/DesignCanvas';
import { ComponentPalette } from '../../features/system-design/components/ComponentPalette';
import { PropertiesPanel } from '../../features/system-design/components/PropertiesPanel';
import {
  defsToMap,
  fallbackComponentDef,
  fromFlow,
  makeFlowEdge,
  makeFlowNode,
  newId,
  toFlowEdges,
  toFlowNodes,
  toFlowDiagram,
} from '../../features/system-design/components/diagramUtils';
import { CONNECTION_TYPES, connectionError, defaultConnectionType } from '../../features/system-design/connectionTypes';

const CATEGORY_OPTIONS = [
  ['HLD', 'High-Level Design (HLD)'],
  ['LLD', 'Low-Level Design (LLD)'],
  ['DISTRIBUTED_SYSTEMS', 'Distributed Systems'],
  ['DATABASE_ARCHITECTURE', 'Database Architecture'],
  ['MICROSERVICES', 'Microservices'],
  ['CLOUD_ARCHITECTURE', 'Cloud Architecture'],
  ['SCALABILITY_PERFORMANCE', 'Scalability and Performance'],
  ['RELIABILITY_FAULT_TOLERANCE', 'Reliability and Fault Tolerance'],
  ['REAL_WORLD_SYSTEM_DESIGN', 'Real-World System Design'],
];
const DIFFICULTY_OPTIONS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'];
const STARTER_MODES: Array<[string, string]> = [
  ['BLANK', 'Blank Canvas'],
  ['PARTIAL', 'Partial Architecture'],
  ['DEFECTIVE', 'Existing Architecture with Defects'],
  ['IMPROVEMENT', 'Architecture Improvement'],
  ['EXTENSION', 'Architecture Extension'],
];
const STANDARD_CRITERIA = [
  { key: 'componentSelection', label: 'Correct component selection', maxMarks: 20 },
  { key: 'connections', label: 'Correct architecture connections', maxMarks: 20 },
  { key: 'scalability', label: 'Scalability', maxMarks: 20 },
  { key: 'reliability', label: 'Reliability and fault tolerance', maxMarks: 15 },
  { key: 'databaseDesign', label: 'Database design', maxMarks: 15 },
  { key: 'security', label: 'Security', maxMarks: 10 },
];
const CHECK_TYPE_OPTIONS = [
  'hasComponent', 'hasAnyComponent', 'noComponent', 'componentCountAtLeast', 'componentCountAtMost',
  'hasConnection', 'noConnection', 'hasConnectionType', 'hasProperty', 'noUnconnectedComponents',
  'hasDataPath', 'noSinglePointOfFailure', 'hasMinComponents', 'maxTotalComponents',
];
const CATEGORY_KEYS = [
  ['client', 'Client and Entry Points'],
  ['networking', 'Networking'],
  ['application', 'Application Layer'],
  ['database', 'Database'],
  ['messaging', 'Messaging'],
  ['storage', 'Storage'],
  ['monitoring', 'Monitoring and Reliability'],
  ['infrastructure', 'Infrastructure'],
];

const inputClass = 'w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs outline-none focus:border-primary';
const labelClass = 'block text-[11px] font-semibold text-muted-foreground mb-1';

function fmtDate(value: string | null | undefined) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
}

function linesToArray(value: string) {
  return value.split('\n').map(s => s.trim()).filter(Boolean);
}

function emptyDraft(): any {
  return {
    slug: '',
    title: '',
    description: '',
    problemStatement: '',
    functionalRequirements: [],
    nonFunctionalRequirements: [],
    constraints: [],
    instructions: [],
    expectedTraffic: '',
    expectedUsers: '',
    dataStorageRequirements: '',
    performanceConstraints: '',
    availabilityRequirements: '',
    designConstraints: '',
    category: 'HLD',
    difficulty: 'BEGINNER',
    tags: [],
    durationMinutes: 30,
    maxMarks: 100,
    starter: { mode: 'BLANK', label: '', diagram: { nodes: [], edges: [] }, lockedNodeIds: [], lockedEdgeIds: [] },
    allowedComponentKeys: [],
    evaluationConfig: {
      criteria: STANDARD_CRITERIA.map(c => ({ ...c, checks: [] })),
      requiredComponents: [],
      optionalComponents: [],
      forbiddenComponents: [],
      requiredConnections: [],
      forbiddenConnections: [],
      requiredProperties: [],
      minComponents: 0,
      maxComponents: 0,
    },
    hints: [],
    visibility: 'PUBLIC',
    availableFrom: null,
    availableUntil: null,
    allowResubmission: true,
    reviewPreviousAttempts: true,
    hintsEnabled: true,
    aiFeedbackEnabled: true,
  };
}

function assessmentToDraft(a: AdminAssessment): any {
  return {
    ...emptyDraft(),
    ...JSON.parse(JSON.stringify(a)),
    evaluationConfig: {
      ...emptyDraft().evaluationConfig,
      ...(a.evaluationConfig ?? {}),
      criteria: a.evaluationConfig?.criteria?.length
        ? a.evaluationConfig.criteria.map(c => ({ ...c, checks: Array.isArray(c.checks) ? c.checks : [] }))
        : STANDARD_CRITERIA.map(c => ({ ...c, checks: [] })),
    },
    starter: {
      mode: a.starter?.mode ?? 'BLANK',
      label: a.starter?.label ?? '',
      diagram: a.starter?.diagram ?? { nodes: [], edges: [] },
      lockedNodeIds: a.starter?.lockedNodeIds ?? [],
      lockedEdgeIds: a.starter?.lockedEdgeIds ?? [],
    },
    allowedComponentKeys: a.allowedComponentKeys ?? [],
    hints: a.hints ?? [],
  };
}

function toLocalInput(value: string | null | undefined) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(value: string) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function ListTextarea({ label, value, onChange, rows = 3, placeholder }: { label: string; value: string[]; onChange: (items: string[]) => void; rows?: number; placeholder?: string }) {
  return (
    <label className="block">
      <span className={labelClass}>{label} <span className="font-normal text-slate-400">(one per line)</span></span>
      <textarea
        className={`${inputClass} font-mono`}
        rows={rows}
        placeholder={placeholder}
        value={(value ?? []).join('\n')}
        onChange={e => onChange(linesToArray(e.target.value))}
      />
    </label>
  );
}

function KeyPicker({ label, components, selected, onChange }: { label: string; components: SdComponentDef[]; selected: string[]; onChange: (keys: string[]) => void }) {
  const grouped = useMemo(() => {
    const map = new Map<string, { label: string; items: SdComponentDef[] }>();
    for (const c of components) {
      if (c.isArchived) continue;
      const key = c.category || 'other';
      const group = map.get(key) ?? { label: c.categoryLabel || c.category || 'Other', items: [] };
      group.items.push(c);
      map.set(key, group);
    }
    return [...map.entries()].sort((a, b) => a[1].label.localeCompare(b[1].label));
  }, [components]);

  const toggle = (key: string) => {
    onChange(selected.includes(key) ? selected.filter(k => k !== key) : [...selected, key]);
  };

  return (
    <details className="rounded-lg border border-border p-2">
      <summary className="cursor-pointer text-xs font-semibold text-slate-700">
        {label} <span className="ml-1 text-[10px] font-normal text-slate-400">({selected.length} selected)</span>
      </summary>
      <div className="mt-2 max-h-44 space-y-2 overflow-y-auto">
        {grouped.map(([cat, group]) => (
          <div key={cat}>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{group.label}</p>
            <div className="mt-0.5 flex flex-wrap gap-1">
              {group.items.map(c => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => toggle(c.key)}
                  className={`rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium ${selected.includes(c.key) ? 'border-primary bg-primary/10 text-primary' : 'border-border text-slate-600 hover:bg-slate-50'}`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}

// ── Starter diagram editor ───────────────────────────────────────────────────

function StarterEditor({
  starter,
  components,
  onSave,
  onClose,
}: {
  starter: AdminAssessment['starter'];
  components: SdComponentDef[];
  onSave: (next: AdminAssessment['starter']) => void;
  onClose: () => void;
}) {
  const defs = useMemo(() => defsToMap(components), [components]);
  const [nodes, setNodes] = useState<Node[]>(() => toFlowNodes(starter?.diagram, defs, starter?.lockedNodeIds ?? []));
  const [edges, setEdges] = useState<Edge[]>(() => toFlowEdges(starter?.diagram, starter?.lockedEdgeIds ?? []));
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const selectedNode = nodes.find(n => n.id === selectedNodeId) ?? null;
  const selectedEdge = edges.find(e => e.id === selectedEdgeId) ?? null;

  const addComponent = (componentKey: string, position: { x: number; y: number }) => {
    const def = defs.get(componentKey);
    if (!def) return;
    const id = newId('n');
    const flowNode = makeFlowNode(
      { id, componentKey, label: def.name, position: { x: position.x - 90, y: position.y - 24 }, config: { ...(def.defaultConfig ?? {}) } },
      defs,
    );
    setNodes(nds => [...nds, flowNode]);
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
  };

  const handleNodesChange = (changes: any) => {
    const removals: any[] = typeof changes.getByType === 'function' ? changes.getByType('remove') : [];
    for (const change of removals) {
      if ((nodes.find(n => n.id === change.id)?.data as any)?.locked && typeof changes.removeForElement === 'function') {
        changes.removeForElement(change.id);
      }
    }
    const next = typeof changes.applyTo === 'function' ? changes.applyTo(nodes) : nodes;
    setNodes(next as Node[]);
  };
  const handleEdgesChange = (changes: any) => {
    const removals: any[] = typeof changes.getByType === 'function' ? changes.getByType('remove') : [];
    for (const change of removals) {
      if ((edges.find(e => e.id === change.id)?.data as any)?.locked && typeof changes.removeForElement === 'function') {
        changes.removeForElement(change.id);
      }
    }
    const next = typeof changes.applyTo === 'function' ? changes.applyTo(edges) : edges;
    setEdges(next as Edge[]);
  };

  const handleConnect = (connection: Connection) => {
    const source = nodes.find(n => n.id === connection.source);
    const target = nodes.find(n => n.id === connection.target);
    if (!source || !target || source.id === target.id) return;
    if (edges.some(e => e.source === source.id && e.target === target.id)) {
      toast.error('These components are already connected');
      return;
    }
    const sourceDef = (source.data as any).definition as SdComponentDef;
    const targetDef = (target.data as any).definition as SdComponentDef;
    const type = defaultConnectionType(sourceDef, targetDef);
    if (!type) {
      toast.error(connectionError('HTTP_API', sourceDef, targetDef) || `${sourceDef.name} cannot connect to ${targetDef.name}`);
      return;
    }
    const id = newId('e');
    const edge = makeFlowEdge({ id, source: source.id, target: target.id, connectionType: type, sourceHandle: connection.sourceHandle ?? undefined, targetHandle: connection.targetHandle ?? undefined });
    setEdges(eds => [...eds, edge]);
    setSelectedEdgeId(id);
    setSelectedNodeId(null);
  };

  const updateNode = (id: string, patch: { label?: string; config?: Record<string, unknown> }) => {
    setNodes(nds =>
      nds.map(n => {
        if (n.id !== id) return n;
        const data: any = n.data ?? {};
        return {
          ...n,
          data: {
            ...data,
            ...(patch.label !== undefined ? { label: patch.label } : {}),
            ...(patch.config !== undefined ? { config: patch.config } : {}),
          },
        };
      }),
    );
  };

  const toggleNodeLock = (id: string) => {
    setNodes(nds =>
      nds.map(n => {
        if (n.id !== id) return n;
        const data: any = n.data ?? {};
        const locked = !data.locked;
        return { ...n, draggable: !locked, deletable: !locked, data: { ...data, locked } };
      }),
    );
  };

  const toggleEdgeLock = (id: string) => {
    setEdges(eds =>
      eds.map(e => {
        if (e.id !== id) return e;
        const data: any = e.data ?? {};
        const locked = !data.locked;
        return { ...e, deletable: !locked, data: { ...data, locked } };
      }),
    );
  };

  const save = () => {
    const diagram: SdDiagram = fromFlow(nodes, edges);
    const lockedNodeIds = diagram.nodes.filter(n => n.locked).map(n => n.id);
    const lockedEdgeIds = diagram.edges.filter(e => e.locked).map(e => e.id);
    onSave({ ...starter, diagram, lockedNodeIds, lockedEdgeIds });
  };

  const selectedNodeInfo = selectedNode
    ? {
        id: selectedNode.id,
        label: String((selectedNode.data as any).label ?? ''),
        componentKey: String((selectedNode.data as any).componentKey ?? ''),
        config: ((selectedNode.data as any).config ?? {}) as Record<string, unknown>,
        locked: Boolean((selectedNode.data as any).locked),
        definition: ((selectedNode.data as any).definition ?? fallbackComponentDef('')) as SdComponentDef,
      }
    : null;
  const selectedEdgeInfo = selectedEdge
    ? (() => {
        const sourceNode = nodes.find(n => n.id === selectedEdge.source);
        const targetNode = nodes.find(n => n.id === selectedEdge.target);
        const data: any = selectedEdge.data ?? {};
        const sourceDef = (sourceNode?.data as any)?.definition as SdComponentDef | undefined;
        const targetDef = (targetNode?.data as any)?.definition as SdComponentDef | undefined;
        return {
          edge: {
            id: selectedEdge.id,
            source: selectedEdge.source,
            target: selectedEdge.target,
            connectionType: String(data.connectionType ?? 'HTTP_API'),
            label: String(data.label ?? ''),
            locked: Boolean(data.locked),
          },
          sourceName: String((sourceNode?.data as any)?.label ?? sourceDef?.name ?? 'Component'),
          targetName: String((targetNode?.data as any)?.label ?? targetDef?.name ?? 'Component'),
          sourceCategory: sourceDef?.category ?? 'application',
          targetCategory: targetDef?.category ?? 'application',
        };
      })()
    : null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-100">
      <div className="flex items-center gap-3 border-b border-border bg-white px-4 py-2">
        <h2 className="text-sm font-bold text-slate-900">Starter diagram editor</h2>
        <p className="text-[11px] text-muted-foreground">Build the starting architecture. Lock components or connections to prevent candidates from removing them.</p>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" onClick={onClose}><X className="mr-1 h-3.5 w-3.5" /> Cancel</Button>
          <Button size="sm" onClick={save}><Save className="mr-1 h-3.5 w-3.5" /> Apply to assessment</Button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1">
        <aside className="w-64 shrink-0 border-r border-border bg-white">
          <ComponentPalette components={components} onAdd={(key) => addComponent(key, { x: 320, y: 200 })} />
        </aside>
        <section className="min-w-0 flex-1">
          <DesignCanvas
            nodes={nodes}
            edges={edges}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={handleConnect}
            onNodeClick={id => { setSelectedNodeId(id); setSelectedEdgeId(null); }}
            onEdgeClick={id => { setSelectedEdgeId(id); setSelectedNodeId(null); }}
            onPaneClick={() => { setSelectedNodeId(null); setSelectedEdgeId(null); }}
            onDropComponent={addComponent}
            emptyHint="Drag components onto the canvas to build the starter architecture."
          />
        </section>
        <aside className="w-80 shrink-0 overflow-y-auto border-l border-border bg-white">
          <PropertiesPanel
            selectedNode={selectedNodeInfo}
            selectedEdge={selectedEdgeInfo}
            onUpdateNode={updateNode}
            onDeleteNode={id => { setNodes(nds => nds.filter(n => n.id !== id)); setEdges(eds => eds.filter(e => e.source !== id && e.target !== id)); setSelectedNodeId(null); }}
            onDeleteEdge={id => { setEdges(eds => eds.filter(e => e.id !== id)); setSelectedEdgeId(null); }}
            onToggleLockNode={toggleNodeLock}
            onToggleLockEdge={toggleEdgeLock}
            allowLockToggle
          />
        </aside>
      </div>
    </div>
  );
}

// ── Assessment editor ────────────────────────────────────────────────────────

function AssessmentEditor({
  draft,
  setDraft,
  components,
  saving,
  onSave,
  onCancel,
  onEditStarter,
  isNew,
}: {
  draft: any;
  setDraft: (updater: (prev: any) => any) => void;
  components: SdComponentDef[];
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
  onEditStarter: () => void;
  isNew: boolean;
}) {
  const patch = (partial: Record<string, any>) => setDraft(prev => ({ ...prev, ...partial }));
  const patchCfg = (partial: Record<string, any>) => setDraft(prev => ({ ...prev, evaluationConfig: { ...prev.evaluationConfig, ...partial } }));
  const criteria: SdCriterionConfig[] = draft.evaluationConfig?.criteria ?? [];
  const criteriaTotal = criteria.reduce((s, c) => s + Number(c.maxMarks || 0), 0);

  const patchCriterion = (index: number, partial: Partial<SdCriterionConfig>) => {
    const next = criteria.map((c, i) => (i === index ? { ...c, ...partial } : c));
    patchCfg({ criteria: next });
  };
  const addCriterion = () => patchCfg({ criteria: [...criteria, { key: `criterion${criteria.length + 1}`, label: 'New criterion', maxMarks: 0, checks: [] }] });
  const removeCriterion = (index: number) => patchCfg({ criteria: criteria.filter((_, i) => i !== index) });

  const patchCheck = (criterionIndex: number, checkIndex: number, partial: Record<string, any>) => {
    const next = criteria.map((c, i) => {
      if (i !== criterionIndex) return c;
      return { ...c, checks: c.checks.map((chk, j) => (j === checkIndex ? { ...chk, ...partial } : chk)) };
    });
    patchCfg({ criteria: next });
  };
  const addCheck = (criterionIndex: number) => {
    const next = criteria.map((c, i) => {
      if (i !== criterionIndex) return c;
      return { ...c, checks: [...c.checks, { id: `chk-${Date.now().toString(36)}`, type: 'hasComponent', label: '', weight: 1, hidden: false }] };
    });
    patchCfg({ criteria: next });
  };
  const removeCheck = (criterionIndex: number, checkIndex: number) => {
    const next = criteria.map((c, i) => (i === criterionIndex ? { ...c, checks: c.checks.filter((_, j) => j !== checkIndex) } : c));
    patchCfg({ criteria: next });
  };

  const hints = draft.hints ?? [];
  const patchHint = (index: number, partial: Record<string, any>) =>
    patch({ hints: hints.map((h: any, i: number) => (i === index ? { ...h, ...partial } : h)) });

  const reqConnections = draft.evaluationConfig?.requiredConnections ?? [];
  const forbConnections = draft.evaluationConfig?.forbiddenConnections ?? [];
  const patchConnection = (kind: 'requiredConnections' | 'forbiddenConnections', index: number, partial: Record<string, any>) => {
    const list = kind === 'requiredConnections' ? reqConnections : forbConnections;
    patchCfg({ [kind]: list.map((c: any, i: number) => (i === index ? { ...c, ...partial } : c)) });
  };

  const allComponents = components.filter(c => !c.isArchived);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{isNew ? 'New system design assessment' : `Edit: ${draft.title}`}</h2>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={onCancel}>Cancel</Button>
          <Button size="sm" onClick={onSave} disabled={saving}>
            {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />} Save assessment
          </Button>
        </div>
      </div>

      <Card className="space-y-4 rounded-2xl p-5">
        <h3 className="text-sm font-bold">Basic information</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className={labelClass}>Title *</span><input className={inputClass} value={draft.title} onChange={e => patch({ title: e.target.value })} /></label>
          <label><span className={labelClass}>Slug <span className="font-normal text-slate-400">(optional)</span></span><input className={inputClass} value={draft.slug ?? ''} onChange={e => patch({ slug: e.target.value })} /></label>
          <label className="sm:col-span-2"><span className={labelClass}>Short description</span><textarea className={inputClass} rows={2} value={draft.description} onChange={e => patch({ description: e.target.value })} /></label>
          <label><span className={labelClass}>Category</span>
            <select className={inputClass} value={draft.category} onChange={e => patch({ category: e.target.value })}>
              {CATEGORY_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label><span className={labelClass}>Difficulty</span>
            <select className={inputClass} value={draft.difficulty} onChange={e => patch({ difficulty: e.target.value })}>
              {DIFFICULTY_OPTIONS.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          </label>
          <label><span className={labelClass}>Duration (minutes) *</span><input type="number" min={5} max={480} className={inputClass} value={draft.durationMinutes} onChange={e => patch({ durationMinutes: Number(e.target.value) })} /></label>
          <label><span className={labelClass}>Maximum marks *</span><input type="number" min={1} max={1000} className={inputClass} value={draft.maxMarks} onChange={e => patch({ maxMarks: Number(e.target.value) })} /></label>
          <label><span className={labelClass}>Tags <span className="font-normal text-slate-400">(comma separated)</span></span><input className={inputClass} value={(draft.tags ?? []).join(', ')} onChange={e => patch({ tags: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} /></label>
          <label><span className={labelClass}>Visibility</span>
            <select className={inputClass} value={draft.visibility} onChange={e => patch({ visibility: e.target.value })}>
              <option value="PUBLIC">Public</option>
              <option value="HIDDEN">Hidden</option>
            </select>
          </label>
          <label><span className={labelClass}>Available from</span><input type="datetime-local" className={inputClass} value={toLocalInput(draft.availableFrom)} onChange={e => patch({ availableFrom: fromLocalInput(e.target.value) })} /></label>
          <label><span className={labelClass}>Available until</span><input type="datetime-local" className={inputClass} value={toLocalInput(draft.availableUntil)} onChange={e => patch({ availableUntil: fromLocalInput(e.target.value) })} /></label>
        </div>
        <div className="flex flex-wrap gap-4 text-xs">
          {[
            ['allowResubmission', 'Allow resubmission'],
            ['reviewPreviousAttempts', 'Allow review of previous attempts'],
            ['hintsEnabled', 'Hints enabled'],
            ['aiFeedbackEnabled', 'AI-assisted feedback'],
          ].map(([key, label]) => (
            <label key={key} className="flex items-center gap-1.5">
              <input type="checkbox" checked={Boolean(draft[key])} onChange={e => patch({ [key]: e.target.checked })} /> {label}
            </label>
          ))}
        </div>
      </Card>

      <Card className="space-y-3 rounded-2xl p-5">
        <h3 className="text-sm font-bold">Problem & requirements</h3>
        <label className="block"><span className={labelClass}>Problem statement *</span><textarea className={inputClass} rows={4} value={draft.problemStatement} onChange={e => patch({ problemStatement: e.target.value })} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <ListTextarea label="Functional requirements" value={draft.functionalRequirements} onChange={v => patch({ functionalRequirements: v })} />
          <ListTextarea label="Non-functional requirements" value={draft.nonFunctionalRequirements} onChange={v => patch({ nonFunctionalRequirements: v })} />
          <ListTextarea label="Constraints" value={draft.constraints} onChange={v => patch({ constraints: v })} />
          <ListTextarea label="Instructions" value={draft.instructions} onChange={v => patch({ instructions: v })} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className={labelClass}>Expected traffic</span><input className={inputClass} value={draft.expectedTraffic} onChange={e => patch({ expectedTraffic: e.target.value })} /></label>
          <label><span className={labelClass}>Expected users</span><input className={inputClass} value={draft.expectedUsers} onChange={e => patch({ expectedUsers: e.target.value })} /></label>
          <label><span className={labelClass}>Data storage requirements</span><input className={inputClass} value={draft.dataStorageRequirements} onChange={e => patch({ dataStorageRequirements: e.target.value })} /></label>
          <label><span className={labelClass}>Performance constraints</span><input className={inputClass} value={draft.performanceConstraints} onChange={e => patch({ performanceConstraints: e.target.value })} /></label>
          <label><span className={labelClass}>Availability requirements</span><input className={inputClass} value={draft.availabilityRequirements} onChange={e => patch({ availabilityRequirements: e.target.value })} /></label>
          <label><span className={labelClass}>Design constraints</span><input className={inputClass} value={draft.designConstraints} onChange={e => patch({ designConstraints: e.target.value })} /></label>
        </div>
      </Card>

      <Card className="space-y-3 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Starter architecture</h3>
          <Button size="sm" variant="outline" onClick={onEditStarter}><Layers className="mr-1.5 h-3.5 w-3.5" /> Open starter diagram editor</Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className={labelClass}>Starter mode</span>
            <select className={inputClass} value={draft.starter.mode} onChange={e => setDraft(prev => ({ ...prev, starter: { ...prev.starter, mode: e.target.value } }))}>
              {STARTER_MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label><span className={labelClass}>Starter description / label</span>
            <input className={inputClass} value={draft.starter.label ?? ''} onChange={e => setDraft(prev => ({ ...prev, starter: { ...prev.starter, label: e.target.value } }))} />
          </label>
        </div>
        <p className="text-[11px] text-muted-foreground">
          {draft.starter.diagram?.nodes?.length ?? 0} starter component(s), {draft.starter.diagram?.edges?.length ?? 0} connection(s), {draft.starter.lockedNodeIds?.length ?? 0} locked component(s), {draft.starter.lockedEdgeIds?.length ?? 0} locked connection(s).
        </p>
      </Card>

      <Card className="space-y-3 rounded-2xl p-5">
        <h3 className="text-sm font-bold">Allowed components</h3>
        <p className="text-[11px] text-muted-foreground">Leave all unselected to allow every active component. Otherwise only the selected components appear in the editor palette.</p>
        <KeyPicker label="Allowed components" components={allComponents} selected={draft.allowedComponentKeys ?? []} onChange={keys => patch({ allowedComponentKeys: keys })} />
      </Card>

      <Card className="space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Evaluation rules</h3>
          <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${Math.abs(criteriaTotal - Number(draft.maxMarks)) < 0.01 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
            Criteria total {criteriaTotal} / max marks {draft.maxMarks}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <KeyPicker label="Required components" components={allComponents} selected={draft.evaluationConfig.requiredComponents ?? []} onChange={keys => patchCfg({ requiredComponents: keys })} />
          <KeyPicker label="Optional components" components={allComponents} selected={draft.evaluationConfig.optionalComponents ?? []} onChange={keys => patchCfg({ optionalComponents: keys })} />
          <KeyPicker label="Forbidden components" components={allComponents} selected={draft.evaluationConfig.forbiddenComponents ?? []} onChange={keys => patchCfg({ forbiddenComponents: keys })} />
          <div className="grid grid-cols-2 gap-2">
            <label><span className={labelClass}>Min components</span><input type="number" min={0} className={inputClass} value={draft.evaluationConfig.minComponents ?? 0} onChange={e => patchCfg({ minComponents: Number(e.target.value) })} /></label>
            <label><span className={labelClass}>Max components</span><input type="number" min={0} className={inputClass} value={draft.evaluationConfig.maxComponents ?? 0} onChange={e => patchCfg({ maxComponents: Number(e.target.value) })} /></label>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-700">Required connections</p>
            <button type="button" onClick={() => patchCfg({ requiredConnections: [...reqConnections, { from: '', to: '', type: '' }] })} className="text-[11px] font-semibold text-primary hover:underline">+ Add connection</button>
          </div>
          {reqConnections.map((rc: any, i: number) => (
            <div key={i} className="flex flex-wrap items-end gap-2 rounded-lg border border-border p-2">
              <label className="w-40"><span className={labelClass}>From</span>
                <select className={inputClass} value={rc.from} onChange={e => patchConnection('requiredConnections', i, { from: e.target.value })}>
                  <option value="">Select…</option>
                  {allComponents.map(c => <option key={c.key} value={c.key}>{c.name}</option>)}
                </select>
              </label>
              <label className="w-40"><span className={labelClass}>To</span>
                <select className={inputClass} value={rc.to} onChange={e => patchConnection('requiredConnections', i, { to: e.target.value })}>
                  <option value="">Select…</option>
                  {allComponents.map(c => <option key={c.key} value={c.key}>{c.name}</option>)}
                </select>
              </label>
              <label className="w-44"><span className={labelClass}>Type (optional)</span>
                <select className={inputClass} value={rc.type ?? ''} onChange={e => patchConnection('requiredConnections', i, { type: e.target.value || undefined })}>
                  <option value="">Any</option>
                  {CONNECTION_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
                </select>
              </label>
              <button type="button" onClick={() => patchCfg({ requiredConnections: reqConnections.filter((_: any, j: number) => j !== i) })} className="rounded p-1.5 text-rose-500 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-700">Forbidden connections</p>
            <button type="button" onClick={() => patchCfg({ forbiddenConnections: [...forbConnections, { from: '', to: '', type: '' }] })} className="text-[11px] font-semibold text-primary hover:underline">+ Add connection</button>
          </div>
          {forbConnections.map((fc: any, i: number) => (
            <div key={i} className="flex flex-wrap items-end gap-2 rounded-lg border border-border p-2">
              <label className="w-40"><span className={labelClass}>From</span>
                <select className={inputClass} value={fc.from} onChange={e => patchConnection('forbiddenConnections', i, { from: e.target.value })}>
                  <option value="">Select…</option>
                  {allComponents.map(c => <option key={c.key} value={c.key}>{c.name}</option>)}
                </select>
              </label>
              <label className="w-40"><span className={labelClass}>To</span>
                <select className={inputClass} value={fc.to} onChange={e => patchConnection('forbiddenConnections', i, { to: e.target.value })}>
                  <option value="">Select…</option>
                  {allComponents.map(c => <option key={c.key} value={c.key}>{c.name}</option>)}
                </select>
              </label>
              <label className="w-44"><span className={labelClass}>Type (optional)</span>
                <select className={inputClass} value={fc.type ?? ''} onChange={e => patchConnection('forbiddenConnections', i, { type: e.target.value || undefined })}>
                  <option value="">Any</option>
                  {CONNECTION_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
                </select>
              </label>
              <button type="button" onClick={() => patchCfg({ forbiddenConnections: forbConnections.filter((_: any, j: number) => j !== i) })} className="rounded p-1.5 text-rose-500 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-700">Scoring criteria & checks</p>
            <button type="button" onClick={addCriterion} className="text-[11px] font-semibold text-primary hover:underline">+ Add criterion</button>
          </div>
          {criteria.map((criterion, ci) => (
            <div key={criterion.key + ci} className="rounded-xl border border-border p-3">
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-[150px] flex-1"><span className={labelClass}>Criterion label</span>
                  <input className={inputClass} value={criterion.label} onChange={e => patchCriterion(ci, { label: e.target.value })} />
                </label>
                <label className="w-24"><span className={labelClass}>Key</span>
                  <input className={inputClass} value={criterion.key} onChange={e => patchCriterion(ci, { key: e.target.value })} />
                </label>
                <label className="w-24"><span className={labelClass}>Marks</span>
                  <input type="number" min={0} className={inputClass} value={criterion.maxMarks} onChange={e => patchCriterion(ci, { maxMarks: Number(e.target.value) })} />
                </label>
                <button type="button" onClick={() => removeCriterion(ci)} className="rounded p-1.5 text-rose-500 hover:bg-rose-50" title="Remove criterion"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
              {(criterion.key === 'componentSelection' || criterion.key === 'connections') && criterion.checks.length === 0 && (
                <p className="mt-2 text-[10.5px] text-slate-500">
                  {criterion.key === 'componentSelection'
                    ? 'Checks are generated automatically from required/forbidden components and min/max counts above.'
                    : 'Checks are generated automatically from required/forbidden connections above.'}
                </p>
              )}
              <div className="mt-2 space-y-1.5">
                {criterion.checks.map((chk, ki) => (
                  <div key={chk.id + ki} className="flex flex-wrap items-end gap-1.5 rounded-lg bg-slate-50 p-2">
                    <label className="w-40"><span className={labelClass}>Check type</span>
                      <select className={inputClass} value={chk.type} onChange={e => patchCheck(ci, ki, { type: e.target.value })}>
                        {CHECK_TYPE_OPTIONS.map(t => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </label>
                    <label className="min-w-[140px] flex-1"><span className={labelClass}>Label</span>
                      <input className={inputClass} value={chk.label ?? ''} onChange={e => patchCheck(ci, ki, { label: e.target.value })} />
                    </label>
                    {['hasComponent', 'noComponent', 'componentCountAtLeast', 'componentCountAtMost', 'hasProperty'].includes(chk.type) && (
                      <label className="w-36"><span className={labelClass}>Component</span>
                        <select className={inputClass} value={chk.componentKey ?? ''} onChange={e => patchCheck(ci, ki, { componentKey: e.target.value })}>
                          <option value="">Select…</option>
                          {allComponents.map(c => <option key={c.key} value={c.key}>{c.name}</option>)}
                        </select>
                      </label>
                    )}
                    {['hasAnyComponent'].includes(chk.type) && (
                      <label className="w-44"><span className={labelClass}>Component keys (comma)</span>
                        <input className={inputClass} value={(chk.componentKeys ?? []).join(', ')} onChange={e => patchCheck(ci, ki, { componentKeys: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} />
                      </label>
                    )}
                    {['hasConnection', 'noConnection', 'hasDataPath'].includes(chk.type) && (
                      <>
                        <label className="w-32"><span className={labelClass}>From</span>
                          <select className={inputClass} value={chk.fromKey ?? ''} onChange={e => patchCheck(ci, ki, { fromKey: e.target.value })}>
                            <option value="">Any</option>
                            {allComponents.map(c => <option key={c.key} value={c.key}>{c.name}</option>)}
                          </select>
                        </label>
                        <label className="w-32"><span className={labelClass}>To</span>
                          <select className={inputClass} value={chk.toKey ?? ''} onChange={e => patchCheck(ci, ki, { toKey: e.target.value })}>
                            <option value="">Any</option>
                            {allComponents.map(c => <option key={c.key} value={c.key}>{c.name}</option>)}
                          </select>
                        </label>
                      </>
                    )}
                    {['hasConnection', 'noConnection', 'hasConnectionType'].includes(chk.type) && (
                      <label className="w-36"><span className={labelClass}>Connection type</span>
                        <select className={inputClass} value={chk.connectionType ?? ''} onChange={e => patchCheck(ci, ki, { connectionType: e.target.value || undefined })}>
                          <option value="">Any</option>
                          {CONNECTION_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
                        </select>
                      </label>
                    )}
                    {chk.type === 'hasProperty' && (
                      <>
                        <label className="w-32"><span className={labelClass}>Property</span>
                          <input className={inputClass} value={chk.property ?? ''} onChange={e => patchCheck(ci, ki, { property: e.target.value })} />
                        </label>
                        <label className="w-28"><span className={labelClass}>Operator</span>
                          <select className={inputClass} value={chk.operator ?? 'truthy'} onChange={e => patchCheck(ci, ki, { operator: e.target.value })}>
                            {['truthy', 'falsy', 'equals', 'notEquals', 'gte', 'lte', 'includes'].map(o => <option key={o} value={o}>{o}</option>)}
                          </select>
                        </label>
                        <label className="w-24"><span className={labelClass}>Value</span>
                          <input className={inputClass} value={String(chk.value ?? '')} onChange={e => patchCheck(ci, ki, { value: e.target.value })} />
                        </label>
                      </>
                    )}
                    {['componentCountAtLeast', 'componentCountAtMost', 'hasMinComponents', 'maxTotalComponents', 'hasConnectionType'].includes(chk.type) && (
                      <label className="w-20"><span className={labelClass}>Value</span>
                        <input type="number" className={inputClass} value={Number(chk.value ?? 1)} onChange={e => patchCheck(ci, ki, { value: Number(e.target.value) })} />
                      </label>
                    )}
                    <label className="w-16"><span className={labelClass}>Weight</span>
                      <input type="number" min={0} step="0.5" className={inputClass} value={Number(chk.weight ?? 1)} onChange={e => patchCheck(ci, ki, { weight: Number(e.target.value) })} />
                    </label>
                    <label className="flex items-center gap-1 pb-1.5 text-[10.5px] font-semibold text-slate-600">
                      <input type="checkbox" checked={Boolean(chk.hidden)} onChange={e => patchCheck(ci, ki, { hidden: e.target.checked })} /> Hidden
                    </label>
                    <button type="button" onClick={() => removeCheck(ci, ki)} className="rounded p-1.5 text-rose-500 hover:bg-rose-50" title="Remove check"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                ))}
                <button type="button" onClick={() => addCheck(ci)} className="text-[11px] font-semibold text-primary hover:underline">+ Add check</button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="space-y-3 rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold">Hints</h3>
          <button type="button" onClick={() => patch({ hints: [...hints, { id: `hint-${Date.now().toString(36)}`, text: '', availableAfterMinutes: 5, penaltyMarks: 5 }] })} className="text-[11px] font-semibold text-primary hover:underline">+ Add hint</button>
        </div>
        {hints.length === 0 && <p className="text-[11px] text-muted-foreground">No hints configured.</p>}
        {hints.map((hint: any, i: number) => (
          <div key={i} className="flex flex-wrap items-end gap-2 rounded-lg border border-border p-2">
            <label className="min-w-[200px] flex-1"><span className={labelClass}>Hint text</span>
              <input className={inputClass} value={hint.text} onChange={e => patchHint(i, { text: e.target.value })} />
            </label>
            <label className="w-32"><span className={labelClass}>Available after (min)</span>
              <input type="number" min={0} className={inputClass} value={hint.availableAfterMinutes} onChange={e => patchHint(i, { availableAfterMinutes: Number(e.target.value) })} />
            </label>
            <label className="w-28"><span className={labelClass}>Penalty marks</span>
              <input type="number" min={0} className={inputClass} value={hint.penaltyMarks} onChange={e => patchHint(i, { penaltyMarks: Number(e.target.value) })} />
            </label>
            <button type="button" onClick={() => patch({ hints: hints.filter((_: any, j: number) => j !== i) })} className="rounded p-1.5 text-rose-500 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
      </Card>

      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onCancel}>Cancel</Button>
        <Button size="sm" onClick={onSave} disabled={saving}>
          {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />} Save assessment
        </Button>
      </div>
    </div>
  );
}

// ── Component definition editor ──────────────────────────────────────────────

function ComponentEditor({
  draft,
  setDraft,
  saving,
  isNew,
  onSave,
  onCancel,
}: {
  draft: any;
  setDraft: (updater: (prev: any) => any) => void;
  saving: boolean;
  isNew: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const patch = (partial: Record<string, any>) => setDraft(prev => ({ ...prev, ...partial }));
  const props: any[] = draft.propertySchema ?? [];
  const patchProp = (i: number, partial: Record<string, any>) => patch({ propertySchema: props.map((p, idx) => (idx === i ? { ...p, ...partial } : p)) });

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
      <div className="my-6 w-full max-w-3xl rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">{isNew ? 'New component definition' : `Edit component: ${draft.name}`}</h2>
          <button type="button" onClick={onCancel} className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label><span className={labelClass}>Key * <span className="font-normal text-slate-400">(lowercase, hyphenated)</span></span>
            <input className={inputClass} value={draft.key} disabled={!isNew} onChange={e => patch({ key: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} />
          </label>
          <label><span className={labelClass}>Display name *</span><input className={inputClass} value={draft.name} onChange={e => patch({ name: e.target.value })} /></label>
          <label className="sm:col-span-2"><span className={labelClass}>Description</span><textarea rows={2} className={inputClass} value={draft.description} onChange={e => patch({ description: e.target.value })} /></label>
          <label><span className={labelClass}>Category *</span>
            <input className={inputClass} list="sd-category-keys" value={draft.category} onChange={e => patch({ category: e.target.value.toLowerCase().replace(/\s+/g, '-') })} />
            <datalist id="sd-category-keys">{CATEGORY_KEYS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</datalist>
          </label>
          <label><span className={labelClass}>Category label</span><input className={inputClass} value={draft.categoryLabel} onChange={e => patch({ categoryLabel: e.target.value })} /></label>
          <label><span className={labelClass}>Icon name <span className="font-normal text-slate-400">(lucide)</span></span><input className={inputClass} value={draft.icon} onChange={e => patch({ icon: e.target.value })} /></label>
          <label className="flex items-center gap-2 pt-5 text-xs font-semibold"><input type="checkbox" checked={Boolean(draft.isActive)} onChange={e => patch({ isActive: e.target.checked })} /> Active (available to assessments)</label>
          <label><span className={labelClass}>Input handles <span className="font-normal text-slate-400">(comma ids)</span></span><input className={inputClass} value={(draft.inputHandleIds ?? []).join(', ')} onChange={e => patch({ inputHandleIds: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} /></label>
          <label><span className={labelClass}>Output handles <span className="font-normal text-slate-400">(comma ids)</span></span><input className={inputClass} value={(draft.outputHandleIds ?? []).join(', ')} onChange={e => patch({ outputHandleIds: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} /></label>
        </div>

        <div className="mt-4">
          <p className={labelClass}>Supported connection types</p>
          <div className="flex flex-wrap gap-3">
            {CONNECTION_TYPES.map(t => (
              <label key={t.key} className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={(draft.supportedConnections ?? []).includes(t.key)}
                  onChange={e => {
                    const current: string[] = draft.supportedConnections ?? [];
                    patch({ supportedConnections: e.target.checked ? [...current, t.key] : current.filter(k => k !== t.key) });
                  }}
                />
                {t.label}
              </label>
            ))}
          </div>
        </div>

        <div className="mt-4">
          <label className="block"><span className={labelClass}>Default configuration (JSON object)</span>
            <textarea rows={3} className={`${inputClass} font-mono`} value={draft.defaultConfigText} onChange={e => patch({ defaultConfigText: e.target.value })} />
          </label>
        </div>

        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-slate-700">Configurable properties</p>
            <button type="button" onClick={() => patch({ propertySchema: [...props, { key: '', label: '', type: 'string', options: [], required: false, defaultText: '', min: '', max: '' }] })} className="text-[11px] font-semibold text-primary hover:underline">+ Add property</button>
          </div>
          {props.length === 0 && <p className="text-[11px] text-muted-foreground">No configurable properties.</p>}
          {props.map((prop, i) => (
            <div key={i} className="grid gap-1.5 rounded-lg border border-border p-2 sm:grid-cols-12">
              <input placeholder="key" className={`${inputClass} sm:col-span-2`} value={prop.key} onChange={e => patchProp(i, { key: e.target.value })} />
              <input placeholder="label" className={`${inputClass} sm:col-span-3`} value={prop.label} onChange={e => patchProp(i, { label: e.target.value })} />
              <select className={`${inputClass} sm:col-span-2`} value={prop.type} onChange={e => patchProp(i, { type: e.target.value })}>
                {['string', 'number', 'boolean', 'select', 'multiselect', 'textarea'].map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <input placeholder="options (comma)" className={`${inputClass} sm:col-span-2`} value={(prop.options ?? []).join(', ')} onChange={e => patchProp(i, { options: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} />
              <input placeholder="default" className={`${inputClass} sm:col-span-2`} value={prop.defaultText ?? ''} onChange={e => patchProp(i, { defaultText: e.target.value })} />
              <div className="flex items-center gap-1 sm:col-span-1">
                <label className="flex items-center gap-1 text-[10px]"><input type="checkbox" checked={Boolean(prop.required)} onChange={e => patchProp(i, { required: e.target.checked })} /> req</label>
                <button type="button" onClick={() => patch({ propertySchema: props.filter((_, idx) => idx !== i) })} className="rounded p-1 text-rose-500 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
              {prop.type === 'number' && (
                <>
                  <input placeholder="min" type="number" className={`${inputClass} sm:col-span-2`} value={prop.min ?? ''} onChange={e => patchProp(i, { min: e.target.value === '' ? undefined : Number(e.target.value) })} />
                  <input placeholder="max" type="number" className={`${inputClass} sm:col-span-2`} value={prop.max ?? ''} onChange={e => patchProp(i, { max: e.target.value === '' ? undefined : Number(e.target.value) })} />
                </>
              )}
            </div>
          ))}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onCancel}>Cancel</Button>
          <Button size="sm" onClick={onSave} disabled={saving}>
            {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />} Save component
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── Main admin page ──────────────────────────────────────────────────────────

export default function AdminSystemDesignPage() {
  const [tab, setTab] = useState<'assessments' | 'components' | 'attempts' | 'analytics'>('assessments');
  const [components, setComponents] = useState<SdComponentDef[]>([]);
  const [assessments, setAssessments] = useState<AdminAssessment[]>([]);
  const [attempts, setAttempts] = useState<AdminAttemptSummary[]>([]);
  const [attemptFilter, setAttemptFilter] = useState('');
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [draft, setDraft] = useState<any | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingAssessment, setSavingAssessment] = useState(false);
  const [starterEditorOpen, setStarterEditorOpen] = useState(false);
  const [preview, setPreview] = useState<AdminAssessment | null>(null);

  const [componentDraft, setComponentDraft] = useState<any | null>(null);
  const [savingComponent, setSavingComponent] = useState(false);

  const [attemptDetail, setAttemptDetail] = useState<AdminAttemptDetail | null>(null);
  const [loadingAttempt, setLoadingAttempt] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [comps, list, an] = await Promise.all([
        systemDesignAdminApi.listComponents(),
        systemDesignAdminApi.listAssessments(),
        systemDesignAdminApi.analytics().catch(() => null),
      ]);
      setComponents(comps ?? []);
      setAssessments(list ?? []);
      if (an) setAnalytics(an);
    } catch (e: any) {
      setError(e?.message || 'Unable to load system design admin data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const loadAttempts = useCallback(async () => {
    try {
      const res = await systemDesignAdminApi.listAttempts({ status: attemptFilter || undefined, limit: 50 });
      setAttempts(res.attempts ?? []);
    } catch (e: any) {
      toast.error(e?.message || 'Unable to load attempts');
    }
  }, [attemptFilter]);

  useEffect(() => {
    if (tab === 'attempts') void loadAttempts();
  }, [tab, loadAttempts]);

  const openPreview = async (a: AdminAssessment) => {
    try {
      const full = await systemDesignAdminApi.getAssessment(a._id);
      setPreview(full);
    } catch (e: any) {
      toast.error(e?.message || 'Unable to load preview');
    }
  };

  const startNew = () => {
    setEditingId(null);
    setDraft(emptyDraft());
  };

  const startEdit = async (a: AdminAssessment) => {
    try {
      const full = await systemDesignAdminApi.getAssessment(a._id);
      setEditingId(a._id);
      setDraft(assessmentToDraft(full));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e: any) {
      toast.error(e?.message || 'Unable to load assessment');
    }
  };

  const saveAssessment = async () => {
    if (!draft) return;
    setSavingAssessment(true);
    try {
      const payload = { ...draft };
      delete payload._id;
      delete payload.__v;
      delete payload.createdAt;
      delete payload.updatedAt;
      delete payload.createdBy;
      delete payload.updatedBy;
      delete payload.publishedAt;
      delete payload.archivedAt;
      delete payload.status;
      if (editingId) {
        await systemDesignAdminApi.updateAssessment(editingId, payload);
        toast.success('Assessment updated');
      } else {
        await systemDesignAdminApi.createAssessment(payload);
        toast.success('Assessment created as draft');
      }
      setDraft(null);
      setEditingId(null);
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || 'Could not save assessment');
    } finally {
      setSavingAssessment(false);
    }
  };

  const assessmentAction = async (id: string, action: 'publish' | 'unpublish' | 'archive' | 'duplicate' | 'delete') => {
    setBusyId(id);
    try {
      if (action === 'publish') { await systemDesignAdminApi.publishAssessment(id); toast.success('Assessment published'); }
      else if (action === 'unpublish') { await systemDesignAdminApi.unpublishAssessment(id); toast.success('Assessment unpublished'); }
      else if (action === 'archive') { await systemDesignAdminApi.archiveAssessment(id); toast.success('Assessment archived'); }
      else if (action === 'duplicate') { await systemDesignAdminApi.duplicateAssessment(id); toast.success('Assessment duplicated'); }
      else if (action === 'delete') {
        const res = await systemDesignAdminApi.deleteAssessment(id);
        toast.success(res.message || 'Assessment removed');
      }
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  const openNewComponent = () => {
    setComponentDraft({
      id: null,
      key: '',
      name: '',
      description: '',
      category: 'application',
      categoryLabel: 'Application Layer',
      icon: 'Box',
      isActive: true,
      supportedConnections: [],
      inputHandleIds: ['in'],
      outputHandleIds: ['out'],
      defaultConfigText: '{}',
      propertySchema: [],
    });
  };

  const openEditComponent = (c: SdComponentDef) => {
    setComponentDraft({
      id: (c as any)._id ?? (c as any).id ?? c.key,
      key: c.key,
      name: c.name,
      description: c.description ?? '',
      category: c.category,
      categoryLabel: c.categoryLabel ?? '',
      icon: c.icon ?? 'Box',
      isActive: c.isActive !== false,
      supportedConnections: c.supportedConnections ?? [],
      inputHandleIds: (c.inputHandles ?? []).map(h => h.id),
      outputHandleIds: (c.outputHandles ?? []).map(h => h.id),
      defaultConfigText: JSON.stringify(c.defaultConfig ?? {}, null, 2),
      propertySchema: (c.propertySchema ?? []).map(p => ({
        ...p,
        options: p.options ?? [],
        defaultText: p.default === undefined ? '' : String(p.default),
        min: p.min,
        max: p.max,
      })),
    });
  };

  const saveComponent = async () => {
    if (!componentDraft) return;
    let defaultConfig: Record<string, unknown>;
    try {
      defaultConfig = JSON.parse(componentDraft.defaultConfigText || '{}');
      if (!defaultConfig || typeof defaultConfig !== 'object' || Array.isArray(defaultConfig)) throw new Error('Default configuration must be a JSON object');
    } catch (e: any) {
      toast.error(e?.message || 'Invalid default configuration JSON');
      return;
    }
    const propertySchema = (componentDraft.propertySchema ?? [])
      .filter((p: any) => p.key && p.label)
      .map((p: any) => {
        const out: any = { key: p.key, label: p.label, type: p.type, options: p.options ?? [], required: Boolean(p.required) };
        if (p.defaultText !== '' && p.defaultText !== undefined && p.defaultText !== null) {
          if (p.type === 'number') out.default = Number(p.defaultText);
          else if (p.type === 'boolean') out.default = p.defaultText === 'true';
          else if (p.type === 'multiselect') out.default = String(p.defaultText).split(',').map((s: string) => s.trim()).filter(Boolean);
          else out.default = String(p.defaultText);
        }
        if (p.type === 'number') {
          if (p.min !== undefined && p.min !== '') out.min = Number(p.min);
          if (p.max !== undefined && p.max !== '') out.max = Number(p.max);
        }
        return out;
      });
    const payload = {
      key: componentDraft.key,
      name: componentDraft.name,
      description: componentDraft.description,
      category: componentDraft.category,
      categoryLabel: componentDraft.categoryLabel,
      icon: componentDraft.icon,
      isActive: Boolean(componentDraft.isActive),
      supportedConnections: componentDraft.supportedConnections ?? [],
      defaultConfig,
      propertySchema,
      inputHandles: (componentDraft.inputHandleIds?.length ? componentDraft.inputHandleIds : ['in']).map((id: string) => ({ id, label: id })),
      outputHandles: (componentDraft.outputHandleIds?.length ? componentDraft.outputHandleIds : ['out']).map((id: string) => ({ id, label: id })),
    };
    setSavingComponent(true);
    try {
      if (componentDraft.id) await systemDesignAdminApi.updateComponent(String(componentDraft.id), payload);
      else await systemDesignAdminApi.createComponent(payload);
      toast.success(componentDraft.id ? 'Component updated' : 'Component created');
      setComponentDraft(null);
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || 'Could not save component');
    } finally {
      setSavingComponent(false);
    }
  };

  const deleteComponent = async (c: SdComponentDef) => {
    if (!window.confirm(`Remove component "${c.name}"? Components used by assessments are archived instead of deleted.`)) return;
    try {
      const res = await systemDesignAdminApi.deleteComponent(String((c as any)._id ?? (c as any).id ?? c.key));
      toast.success(res.message || 'Component removed');
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || 'Could not remove component');
    }
  };

  const openAttempt = async (id: string) => {
    setLoadingAttempt(true);
    try {
      const detail = await systemDesignAdminApi.getAttempt(id);
      setAttemptDetail(detail);
    } catch (e: any) {
      toast.error(e?.message || 'Unable to load attempt');
    } finally {
      setLoadingAttempt(false);
    }
  };

  const previewDiagram = useMemo(() => {
    if (!preview) return { nodes: [], edges: [] };
    return toFlowDiagram(preview.starter?.diagram, defsToMap(components), [], []);
  }, [preview, components]);

  const attemptDiagram = useMemo(() => {
    if (!attemptDetail) return { nodes: [], edges: [] };
    return toFlowDiagram(attemptDetail.architecture, defsToMap(components), [], []);
  }, [attemptDetail, components]);

  const categoriesForSelect = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ key: string; label: string; components: SdComponentDef[] }> = [];
    for (const c of components) {
      if (!seen.has(c.category)) {
        seen.add(c.category);
        list.push({ key: c.category, label: c.categoryLabel || c.category, components: [] });
      }
    }
    for (const c of components) {
      const group = list.find(g => g.key === c.category);
      if (group) group.components.push(c);
    }
    return list;
  }, [components]);

  if (loading) {
    return (
      <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading System Design admin…
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
        <h1 className="mt-3 text-lg font-bold">Unable to load System Design admin</h1>
        <p className="mt-1 text-sm text-muted-foreground">{error}</p>
        <Button className="mt-4" onClick={() => void loadAll()}>Retry</Button>
      </div>
    );
  }

  if (draft) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 pb-16">
        <AssessmentEditor
          draft={draft}
          setDraft={setDraft as any}
          components={components}
          saving={savingAssessment}
          isNew={!editingId}
          onSave={() => void saveAssessment()}
          onCancel={() => { setDraft(null); setEditingId(null); }}
          onEditStarter={() => setStarterEditorOpen(true)}
        />
        {starterEditorOpen && (
          <StarterEditor
            starter={draft.starter}
            components={components}
            onClose={() => setStarterEditorOpen(false)}
            onSave={next => {
              setDraft((prev: any) => ({ ...prev, starter: next }));
              setStarterEditorOpen(false);
              toast.success('Starter diagram updated in the form (save the assessment to persist).');
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background px-4 pb-16 pt-6 text-foreground sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Link to="/admin" className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-3.5 w-3.5" /> Admin
            </Link>
            <h1 className="text-3xl font-extrabold tracking-tight">System Design Management</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage architecture assessments, the dynamic component library, starter diagrams, evaluation rules, and candidate attempts.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                try {
                  const res = await systemDesignAdminApi.seed();
                  toast.success(`Seed complete: ${res.components?.created ?? 0} components, ${res.assessments?.created ?? 0} assessments added`);
                  await loadAll();
                } catch (e: any) {
                  toast.error(e?.message || 'Seed failed');
                }
              }}
            >
              Seed defaults
            </Button>
            <Button variant="outline" size="sm" onClick={() => void loadAll()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh</Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {([
            ['assessments', `Assessments (${assessments.length})`, BookOpen],
            ['components', `Component library (${components.length})`, Boxes],
            ['attempts', 'Attempts', History],
            ['analytics', 'Analytics', BarChart3],
          ] as const).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition-colors ${tab === key ? 'border-primary bg-primary text-white' : 'border-border bg-card text-slate-600 hover:bg-slate-50'}`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>

        {tab === 'assessments' && (
          <>
            <div className="flex justify-end">
              <Button size="sm" onClick={startNew}><FilePlus2 className="mr-1.5 h-3.5 w-3.5" /> New assessment</Button>
            </div>
            <Card className="overflow-x-auto rounded-2xl p-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-[10.5px] uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-2.5">Assessment</th>
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-4 py-2.5">Difficulty</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Marks / Time</th>
                    <th className="px-4 py-2.5">Attempts</th>
                    <th className="px-4 py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {assessments.length === 0 && (
                    <tr><td colSpan={7} className="px-4 py-10 text-center text-xs text-muted-foreground">No assessments yet. Create one, or click “Seed defaults”.</td></tr>
                  )}
                  {assessments.map(a => (
                    <tr key={a._id} className="border-b border-border/60 align-top">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-foreground">{a.title}</p>
                        <p className="text-[10.5px] text-muted-foreground">v{a.version} · {a.slug}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{CATEGORY_OPTIONS.find(([v]) => v === a.category)?.[1] ?? a.category}</td>
                      <td className="px-4 py-3 text-xs">{a.difficulty}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${a.status === 'PUBLISHED' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : a.status === 'ARCHIVED' ? 'border-slate-200 bg-slate-100 text-slate-600' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                          {a.status}
                        </span>
                        {a.visibility === 'HIDDEN' && <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-500">HIDDEN</span>}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{a.maxMarks} marks · {a.durationMinutes} min</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{a.attemptsCount ?? 0} ({a.evaluatedCount ?? 0} evaluated)</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          <button type="button" onClick={() => void openPreview(a)} className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-1 text-[10.5px] font-semibold text-slate-600 hover:bg-slate-50"><Eye className="h-3 w-3" /> Preview</button>
                          <button type="button" onClick={() => void startEdit(a)} className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-1 text-[10.5px] font-semibold text-slate-600 hover:bg-slate-50"><Edit3 className="h-3 w-3" /> Edit</button>
                          {a.status !== 'PUBLISHED' ? (
                            <button type="button" disabled={busyId === a._id} onClick={() => void assessmentAction(a._id, 'publish')} className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-1 text-[10.5px] font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50">Publish</button>
                          ) : (
                            <button type="button" disabled={busyId === a._id} onClick={() => void assessmentAction(a._id, 'unpublish')} className="rounded border border-amber-200 bg-amber-50 px-1.5 py-1 text-[10.5px] font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50">Unpublish</button>
                          )}
                          <button type="button" disabled={busyId === a._id} onClick={() => void assessmentAction(a._id, 'duplicate')} className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-1 text-[10.5px] font-semibold text-slate-600 hover:bg-slate-50"><Copy className="h-3 w-3" /> Duplicate</button>
                          {a.status !== 'ARCHIVED' && (
                            <button type="button" disabled={busyId === a._id} onClick={() => void assessmentAction(a._id, 'archive')} className="rounded border border-border px-1.5 py-1 text-[10.5px] font-semibold text-slate-600 hover:bg-slate-50">Archive</button>
                          )}
                          <button type="button" disabled={busyId === a._id} onClick={() => { if (window.confirm(`Delete "${a.title}"? Assessments with attempts are archived instead.`)) void assessmentAction(a._id, 'delete'); }} className="inline-flex items-center gap-1 rounded border border-rose-200 px-1.5 py-1 text-[10.5px] font-semibold text-rose-600 hover:bg-rose-50"><Trash2 className="h-3 w-3" /> Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </>
        )}

        {tab === 'components' && (
          <>
            <div className="flex justify-end">
              <Button size="sm" onClick={openNewComponent}><Plus className="mr-1.5 h-3.5 w-3.5" /> New component</Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Components are data. A new active component appears automatically in eligible assessment editors — no frontend code changes are needed.
            </p>
            {categoriesForSelect.map(group => (
              <Card key={group.key} className="rounded-2xl p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">{group.label} ({group.components.length})</h3>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {group.components.map(c => (
                    <div key={c.key} className="flex items-start justify-between gap-2 rounded-xl border border-border p-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-800">
                          {c.name}
                          {c.isArchived && <span className="ml-1.5 rounded bg-rose-100 px-1 text-[9px] font-bold text-rose-700">ARCHIVED</span>}
                          {!c.isArchived && c.isActive === false && <span className="ml-1.5 rounded bg-slate-100 px-1 text-[9px] font-bold text-slate-500">DISABLED</span>}
                        </p>
                        <p className="truncate text-[10px] text-slate-500">{c.key} · v{c.version ?? 1} · {c.propertySchema?.length ?? 0} properties</p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button type="button" onClick={() => openEditComponent(c)} className="rounded border border-border p-1 text-slate-600 hover:bg-slate-50" title="Edit component"><Edit3 className="h-3 w-3" /></button>
                        <button type="button" onClick={() => void deleteComponent(c)} className="rounded border border-rose-200 p-1 text-rose-600 hover:bg-rose-50" title="Delete or archive component"><Trash2 className="h-3 w-3" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </>
        )}

        {tab === 'attempts' && (
          <>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <label className="w-48">
                <span className={labelClass}>Status filter</span>
                <select className={inputClass} value={attemptFilter} onChange={e => setAttemptFilter(e.target.value)}>
                  <option value="">All statuses</option>
                  <option value="IN_PROGRESS">In progress</option>
                  <option value="SUBMITTED">Submitted</option>
                  <option value="EVALUATED">Evaluated</option>
                  <option value="ABANDONED">Abandoned</option>
                </select>
              </label>
              <Button variant="outline" size="sm" onClick={() => void loadAttempts()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh</Button>
            </div>
            <Card className="overflow-x-auto rounded-2xl p-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-[10.5px] uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-2.5">Candidate</th>
                    <th className="px-4 py-2.5">Assessment</th>
                    <th className="px-4 py-2.5">Attempt</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Score</th>
                    <th className="px-4 py-2.5">Started</th>
                    <th className="px-4 py-2.5"></th>
                  </tr>
                </thead>
                <tbody>
                  {attempts.length === 0 && (
                    <tr><td colSpan={7} className="px-4 py-10 text-center text-xs text-muted-foreground">No attempts found.</td></tr>
                  )}
                  {attempts.map(a => (
                    <tr key={a.id} className="border-b border-border/60">
                      <td className="px-4 py-2.5 text-xs">
                        <p className="font-semibold text-slate-800">{a.user?.name ?? 'Unknown'}</p>
                        <p className="text-[10px] text-slate-500">{a.user?.email}</p>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-700">{a.assessment?.title ?? '—'}</td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">#{a.attemptNumber}</td>
                      <td className="px-4 py-2.5 text-xs">{a.status}</td>
                      <td className="px-4 py-2.5 text-xs font-semibold text-slate-700">{a.totalScore != null ? `${a.totalScore}/${a.maxMarks} (${Math.round(a.percentage ?? 0)}%)` : '—'}</td>
                      <td className="px-4 py-2.5 text-[10.5px] text-slate-500">{fmtDate(a.startedAt)}</td>
                      <td className="px-4 py-2.5">
                        <button type="button" onClick={() => void openAttempt(a.id)} disabled={loadingAttempt} className="rounded border border-border px-2 py-1 text-[10.5px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">Inspect</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </>
        )}

        {tab === 'analytics' && analytics && (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Card className="rounded-2xl p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Assessments</p><p className="text-2xl font-black">{analytics.assessments.total}</p><p className="text-[11px] text-muted-foreground">{analytics.assessments.published} published · {analytics.assessments.draft} draft · {analytics.assessments.archived} archived</p></Card>
              <Card className="rounded-2xl p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Attempts</p><p className="text-2xl font-black">{analytics.attempts.total}</p><p className="text-[11px] text-muted-foreground">{analytics.attempts.evaluated} evaluated · {analytics.attempts.inProgress} in progress</p></Card>
              <Card className="rounded-2xl p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Average score</p><p className="text-2xl font-black">{analytics.attempts.averagePercentage != null ? `${analytics.attempts.averagePercentage}%` : '—'}</p><p className="text-[11px] text-muted-foreground">Across evaluated attempts</p></Card>
              <Card className="rounded-2xl p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Average time</p><p className="text-2xl font-black">{analytics.attempts.averageTimeSpentSeconds != null ? `${Math.round(analytics.attempts.averageTimeSpentSeconds / 60)} min` : '—'}</p><p className="text-[11px] text-muted-foreground">Time spent per evaluated attempt</p></Card>
            </div>
            <Card className="overflow-x-auto rounded-2xl p-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-[10.5px] uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-2.5">Assessment</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Attempts</th>
                    <th className="px-4 py-2.5">Evaluated</th>
                    <th className="px-4 py-2.5">Average</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.byAssessment.length === 0 && (
                    <tr><td colSpan={5} className="px-4 py-8 text-center text-xs text-muted-foreground">No attempt data yet.</td></tr>
                  )}
                  {analytics.byAssessment.map(row => (
                    <tr key={row.id} className="border-b border-border/60 text-xs">
                      <td className="px-4 py-2.5 font-semibold text-slate-800">{row.title}</td>
                      <td className="px-4 py-2.5 text-slate-500">{row.status}</td>
                      <td className="px-4 py-2.5">{row.attempts}</td>
                      <td className="px-4 py-2.5">{row.evaluated}</td>
                      <td className="px-4 py-2.5 font-semibold">{row.averagePercentage != null ? `${row.averagePercentage}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </>
        )}
      </div>

      {/* Component editor modal */}
      {componentDraft && (
        <ComponentEditor
          draft={componentDraft}
          setDraft={setComponentDraft as any}
          saving={savingComponent}
          isNew={!componentDraft.id}
          onSave={() => void saveComponent()}
          onCancel={() => setComponentDraft(null)}
        />
      )}

      {/* Preview assessment as a user (admin view) */}
      {preview && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Assessment preview">
          <div className="my-6 w-full max-w-4xl rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-primary">User preview · {preview.status}</p>
                <h2 className="text-xl font-bold text-slate-900">{preview.title}</h2>
                <p className="text-xs text-slate-500">{CATEGORY_OPTIONS.find(([v]) => v === preview.category)?.[1]} · {preview.difficulty} · {preview.durationMinutes} min · {preview.maxMarks} marks</p>
              </div>
              <button type="button" onClick={() => setPreview(null)} className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <div className="mt-4 max-h-[70vh] space-y-4 overflow-y-auto pr-1 text-xs">
              <div>
                <p className="font-bold text-slate-700">Problem statement</p>
                <p className="mt-1 whitespace-pre-line text-slate-600">{preview.problemStatement}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><p className="font-bold text-slate-700">Functional requirements</p><ul className="mt-1 list-disc pl-4 text-slate-600">{preview.functionalRequirements?.map((r, i) => <li key={i}>{r}</li>)}</ul></div>
                <div><p className="font-bold text-slate-700">Non-functional requirements</p><ul className="mt-1 list-disc pl-4 text-slate-600">{preview.nonFunctionalRequirements?.map((r, i) => <li key={i}>{r}</li>)}</ul></div>
              </div>
              <div>
                <p className="font-bold text-slate-700">Starter architecture ({preview.starter?.mode})</p>
                <div className="mt-2 h-[300px] overflow-hidden rounded-xl border border-border">
                  {previewDiagram.nodes.length > 0 ? (
                    <DesignCanvas nodes={previewDiagram.nodes} edges={previewDiagram.edges} readOnly showToolbar={false} showMiniMap={false} fitView />
                  ) : (
                    <div className="flex h-full items-center justify-center text-slate-400">Blank canvas</div>
                  )}
                </div>
              </div>
              <div>
                <p className="font-bold text-slate-700">Evaluation criteria</p>
                <ul className="mt-1 space-y-1 text-slate-600">
                  {preview.evaluationConfig?.criteria?.map(c => <li key={c.key}>• {c.label}: {c.maxMarks} marks ({c.checks?.length ?? 0} configured checks)</li>)}
                </ul>
              </div>
              <div>
                <p className="font-bold text-slate-700">Hints ({preview.hints?.length ?? 0})</p>
                <ul className="mt-1 space-y-1 text-slate-600">
                  {preview.hints?.map(h => <li key={h.id}>• after {h.availableAfterMinutes} min (−{h.penaltyMarks} marks): {h.text}</li>)}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Attempt inspection modal */}
      {attemptDetail && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Attempt detail">
          <div className="my-6 w-full max-w-5xl rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-primary">Attempt inspection</p>
                <h2 className="text-xl font-bold text-slate-900">{attemptDetail.assessment?.title ?? 'Assessment'}</h2>
                <p className="text-xs text-slate-500">
                  {attemptDetail.user?.name} ({attemptDetail.user?.email}) · attempt #{attemptDetail.attemptNumber} · {attemptDetail.status}
                </p>
              </div>
              <button type="button" onClick={() => setAttemptDetail(null)} className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>

            <div className="mt-3 grid gap-2 text-xs sm:grid-cols-4">
              <div className="rounded-lg bg-slate-50 p-2.5"><p className="text-[10px] uppercase text-slate-400">Score</p><p className="font-bold">{attemptDetail.totalScore != null ? `${attemptDetail.totalScore}/${attemptDetail.maxMarks}` : '—'}</p></div>
              <div className="rounded-lg bg-slate-50 p-2.5"><p className="text-[10px] uppercase text-slate-400">Percentage</p><p className="font-bold">{attemptDetail.percentage != null ? `${Math.round(attemptDetail.percentage)}%` : '—'}</p></div>
              <div className="rounded-lg bg-slate-50 p-2.5"><p className="text-[10px] uppercase text-slate-400">Time spent</p><p className="font-bold">{attemptDetail.timeSpentSeconds ? `${Math.round(attemptDetail.timeSpentSeconds / 60)} min` : '—'}</p></div>
              <div className="rounded-lg bg-slate-50 p-2.5"><p className="text-[10px] uppercase text-slate-400">Submitted</p><p className="font-bold">{fmtDate(attemptDetail.submittedAt)}</p></div>
            </div>

            <div className="mt-4">
              <p className="text-xs font-bold text-slate-700">Submitted architecture</p>
              <div className="mt-2 h-[360px] overflow-hidden rounded-xl border border-border">
                {attemptDiagram.nodes.length > 0 ? (
                  <DesignCanvas nodes={attemptDiagram.nodes} edges={attemptDiagram.edges} readOnly showToolbar={false} fitView />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-slate-400">No architecture saved.</div>
                )}
              </div>
            </div>

            {attemptDetail.evaluation ? (
              <div className="mt-4 space-y-3 text-xs">
                <div>
                  <p className="font-bold text-slate-700">Criteria breakdown</p>
                  <ul className="mt-1 space-y-1">
                    {attemptDetail.evaluation.criteria.map(c => (
                      <li key={c.key} className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5">
                        <span>{c.label}</span>
                        <span className="font-bold">{c.awardedMarks} / {c.maxMarks}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                {attemptDetail.evaluation.warnings.length > 0 && (
                  <div>
                    <p className="font-bold text-slate-700">Warnings</p>
                    <ul className="mt-1 list-disc pl-4 text-amber-800">{attemptDetail.evaluation.warnings.map((w, i) => <li key={i}>{w.message}</li>)}</ul>
                  </div>
                )}
                {attemptDetail.evaluation.aiFeedback?.available && (
                  <div>
                    <p className="font-bold text-slate-700">AI feedback</p>
                    <p className="mt-1 rounded-lg bg-slate-50 p-2.5 text-slate-600">{attemptDetail.evaluation.aiFeedback.summary}</p>
                    {attemptDetail.evaluation.aiFeedback.suggestions?.length > 0 && (
                      <ul className="mt-1 list-disc pl-4 text-slate-600">
                        {attemptDetail.evaluation.aiFeedback.suggestions.map((s, i) => <li key={i}>{s}</li>)}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-500">This attempt has not been evaluated yet.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
