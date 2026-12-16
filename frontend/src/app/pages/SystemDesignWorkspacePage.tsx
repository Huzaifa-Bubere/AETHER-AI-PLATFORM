import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { type Connection, type Edge, type Node } from '@xyflow/react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Lightbulb,
  Loader2,
  Redo2,
  Save,
  Send,
  Undo2,
  X,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { systemDesignApi } from '../features/system-design/services/systemDesign';
import type {
  AttemptData,
  DiagramEdge,
  SdComponentDef,
  SdDiagram,
  ValidateResponse,
} from '../features/system-design/types';
import { DesignCanvas } from '../features/system-design/components/DesignCanvas';
import { ComponentPalette } from '../features/system-design/components/ComponentPalette';
import { PropertiesPanel } from '../features/system-design/components/PropertiesPanel';
import { ValidationPanel } from '../features/system-design/components/ValidationPanel';
import {
  defsToMap,
  describeStats,
  fallbackComponentDef,
  fromFlow,
  makeFlowEdge,
  makeFlowNode,
  newId,
  toFlowDiagram,
} from '../features/system-design/components/diagramUtils';
import { connectionError, CONNECTION_TYPE_MAP, defaultConnectionType } from '../features/system-design/connectionTypes';

type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'error';

function formatClock(totalSeconds: number) {
  const s = Math.max(0, totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

export default function SystemDesignWorkspacePage() {
  const { attemptId = '' } = useParams();
  const navigate = useNavigate();

  const [attempt, setAttempt] = useState<AttemptData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [timeUp, setTimeUp] = useState(false);

  const [validation, setValidation] = useState<ValidateResponse | null>(null);
  const [validating, setValidating] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showValidationPanel, setShowValidationPanel] = useState(true);

  const [showHints, setShowHints] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [revealingHintId, setRevealingHintId] = useState<string | null>(null);

  const [historyTick, setHistoryTick] = useState(0);

  const pastRef = useRef<SdDiagram[]>([]);
  const futureRef = useRef<SdDiagram[]>([]);
  const dragSnapshotRef = useRef<SdDiagram | null>(null);
  const lastHistoryKeyRef = useRef<string | null>(null);
  const lastHistoryTimeRef = useRef(0);

  const nodesRef = useRef<Node[]>([]);
  const edgesRef = useRef<Edge[]>([]);
  const attemptRef = useRef<AttemptData | null>(null);
  const timeUpRef = useRef(false);
  const defsMapRef = useRef<Map<string, SdComponentDef>>(new Map());
  const changeVersionRef = useRef(0);
  const savingRef = useRef(false);
  const offsetRef = useRef(0);

  nodesRef.current = nodes;
  edgesRef.current = edges;
  attemptRef.current = attempt;
  timeUpRef.current = timeUp;

  const editable = Boolean(attempt && attempt.status === 'IN_PROGRESS' && !timeUp);

  // ── Load attempt ──────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    systemDesignApi
      .getAttempt(attemptId)
      .then(({ attempt: loaded }) => {
        if (cancelled) return;
        const map = defsToMap(loaded.components);
        defsMapRef.current = map;
        const flow = toFlowDiagram(loaded.architecture, map, loaded.lockedNodeIds, loaded.lockedEdgeIds);
        offsetRef.current = new Date(loaded.serverTime).getTime() - Date.now();
        const rem = Math.max(0, Math.floor((new Date(loaded.expiresAt).getTime() - (Date.now() + offsetRef.current)) / 1000));
        setAttempt(loaded);
        setNodes(flow.nodes);
        setEdges(flow.edges);
        setLastSavedAt(loaded.lastSavedAt);
        setRemaining(rem);
        setTimeUp(loaded.status === 'IN_PROGRESS' && rem <= 0);
        pastRef.current = [];
        futureRef.current = [];
      })
      .catch((e: any) => !cancelled && setLoadError(e?.message || 'Unable to load attempt'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [attemptId]);

  // ── Countdown timer ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!attempt || attempt.status !== 'IN_PROGRESS') return;
    const tick = () => {
      const rem = Math.max(0, Math.floor((new Date(attempt.expiresAt).getTime() - (Date.now() + offsetRef.current)) / 1000));
      setRemaining(rem);
      if (rem <= 0) setTimeUp(true);
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [attempt]);

  const currentDiagram = useCallback((): SdDiagram => fromFlow(nodesRef.current, edgesRef.current), []);

  const markDirty = useCallback(() => {
    changeVersionRef.current += 1;
    setIsDirty(true);
    if (!savingRef.current) setSaveStatus('unsaved');
  }, []);

  const pushHistory = useCallback((diagram: SdDiagram, coalesceKey?: string) => {
    const now = Date.now();
    if (coalesceKey && lastHistoryKeyRef.current === coalesceKey && now - lastHistoryTimeRef.current < 1200) {
      lastHistoryTimeRef.current = now;
      return;
    }
    lastHistoryKeyRef.current = coalesceKey ?? null;
    lastHistoryTimeRef.current = now;
    pastRef.current = [...pastRef.current.slice(-59), diagram];
    futureRef.current = [];
    setHistoryTick(t => t + 1);
  }, []);

  const applyDiagram = useCallback((diagram: SdDiagram) => {
    const flow = toFlowDiagram(
      diagram,
      defsMapRef.current,
      attemptRef.current?.lockedNodeIds ?? [],
      attemptRef.current?.lockedEdgeIds ?? [],
    );
    setNodes(flow.nodes);
    setEdges(flow.edges);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
  }, []);

  const undo = useCallback(() => {
    if (!editable || pastRef.current.length === 0) return;
    const past = pastRef.current;
    const previous = past[past.length - 1];
    pastRef.current = past.slice(0, -1);
    futureRef.current = [currentDiagram(), ...futureRef.current].slice(0, 60);
    lastHistoryKeyRef.current = null;
    applyDiagram(previous);
    markDirty();
    setHistoryTick(t => t + 1);
  }, [editable, applyDiagram, currentDiagram, markDirty]);

  const redo = useCallback(() => {
    if (!editable || futureRef.current.length === 0) return;
    const future = futureRef.current;
    const next = future[0];
    futureRef.current = future.slice(1);
    pastRef.current = [...pastRef.current, currentDiagram()].slice(-60);
    lastHistoryKeyRef.current = null;
    applyDiagram(next);
    markDirty();
    setHistoryTick(t => t + 1);
  }, [editable, applyDiagram, currentDiagram, markDirty]);

  // ── Save ──────────────────────────────────────────────────────────────────
  const saveNow = useCallback(async () => {
    const current = attemptRef.current;
    if (!current || current.status !== 'IN_PROGRESS' || timeUpRef.current) return;
    if (savingRef.current) return;
    savingRef.current = true;
    const versionAtStart = changeVersionRef.current;
    setSaveStatus('saving');
    try {
      const res = await systemDesignApi.saveAttempt(attemptId, fromFlow(nodesRef.current, edgesRef.current));
      setLastSavedAt(res.savedAt);
      if (changeVersionRef.current === versionAtStart) {
        setIsDirty(false);
        setSaveStatus('saved');
      } else {
        setSaveStatus('unsaved');
      }
    } catch (e: any) {
      const message = e?.message || 'Autosave failed';
      if (/expired|no longer editable|already submitted/i.test(message)) {
        setTimeUp(true);
        setSaveStatus('error');
        toast.error(message);
      } else {
        setSaveStatus('error');
        toast.error(message);
      }
    } finally {
      savingRef.current = false;
    }
  }, [attemptId]);

  useEffect(() => {
    if (!isDirty || !attempt || attempt.status !== 'IN_PROGRESS' || timeUp) return;
    const timer = setTimeout(() => {
      void saveNow();
    }, 4000);
    return () => clearTimeout(timer);
  }, [isDirty, nodes, edges, timeUp, attempt, saveNow]);

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (!isDirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  // ── Canvas changes ────────────────────────────────────────────────────────
  const handleNodesChange = useCallback(
    (changes: any) => {
      const removals: any[] = typeof changes.getByType === 'function' ? changes.getByType('remove') : [];
      let allowedRemoval = false;
      for (const change of removals) {
        const node = nodesRef.current.find(n => n.id === change.id);
        if (!editable || (node?.data as any)?.locked) {
          if (typeof changes.removeForElement === 'function') changes.removeForElement(change.id);
        } else {
          allowedRemoval = true;
        }
      }
      if (allowedRemoval) {
        pushHistory(fromFlow(nodesRef.current, edgesRef.current), 'remove-node');
        markDirty();
      }
      const next = typeof changes.applyTo === 'function' ? changes.applyTo(nodesRef.current) : nodesRef.current;
      nodesRef.current = next as Node[];
      setNodes(next as Node[]);
    },
    [editable, pushHistory, markDirty],
  );

  const handleEdgesChange = useCallback(
    (changes: any) => {
      const removals: any[] = typeof changes.getByType === 'function' ? changes.getByType('remove') : [];
      let allowedRemoval = false;
      for (const change of removals) {
        const edge = edgesRef.current.find(e => e.id === change.id);
        if (!editable || (edge?.data as any)?.locked) {
          if (typeof changes.removeForElement === 'function') changes.removeForElement(change.id);
        } else {
          allowedRemoval = true;
        }
      }
      if (allowedRemoval) {
        pushHistory(fromFlow(nodesRef.current, edgesRef.current), 'remove-edge');
        markDirty();
      }
      const next = typeof changes.applyTo === 'function' ? changes.applyTo(edgesRef.current) : edgesRef.current;
      edgesRef.current = next as Edge[];
      setEdges(next as Edge[]);
    },
    [editable, pushHistory, markDirty],
  );

  const isValidConnection = useCallback((connection: Connection | Edge) => {
    if (!editable) return false;
    const source = nodesRef.current.find(n => n.id === connection.source);
    const target = nodesRef.current.find(n => n.id === connection.target);
    if (!source || !target || source.id === target.id) return false;
    if (edgesRef.current.some(e => e.source === source.id && e.target === target.id)) return false;
    const sourceDef = (source.data as any)?.definition as SdComponentDef | undefined;
    const targetDef = (target.data as any)?.definition as SdComponentDef | undefined;
    return defaultConnectionType(sourceDef, targetDef) !== null;
  }, [editable]);

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!editable) return;
      const nodesNow = nodesRef.current;
      const source = nodesNow.find(n => n.id === connection.source);
      const target = nodesNow.find(n => n.id === connection.target);
      if (!source || !target) return;
      if (source.id === target.id) {
        toast.error('A component cannot connect to itself');
        return;
      }
      const sourceDef = (source.data as any)?.definition as SdComponentDef;
      const targetDef = (target.data as any)?.definition as SdComponentDef;
      if (edgesRef.current.some(e => e.source === source.id && e.target === target.id)) {
        toast.error('These components are already connected');
        return;
      }
      const type = defaultConnectionType(sourceDef, targetDef);
      if (!type) {
        const attemptedTypes = sourceDef?.supportedConnections?.length ? sourceDef.supportedConnections : ['HTTP_API'];
        const reason = attemptedTypes.map(t => connectionError(t, sourceDef, targetDef)).find(Boolean);
        toast.error(reason || `${sourceDef?.name ?? 'Component'} cannot connect to ${targetDef?.name ?? 'component'}`);
        return;
      }
      pushHistory(fromFlow(nodesNow, edgesRef.current), 'connect');
      const newEdgeId = newId('e');
      const edgeObj: DiagramEdge = {
        id: newEdgeId,
        source: source.id,
        target: target.id,
        connectionType: type,
      };
      if (connection.sourceHandle) edgeObj.sourceHandle = connection.sourceHandle;
      if (connection.targetHandle) edgeObj.targetHandle = connection.targetHandle;
      const flowEdge = makeFlowEdge(edgeObj);
      setEdges(eds => [...eds, flowEdge]);
      setSelectedEdgeId(newEdgeId);
      setSelectedNodeId(null);
      markDirty();
    },
    [editable, pushHistory, markDirty],
  );

  const addComponent = useCallback(
    (componentKey: string, position: { x: number; y: number }) => {
      if (!editable) return;
      const def = defsMapRef.current.get(componentKey);
      if (!def) {
        toast.error('This component is not allowed in this assessment');
        return;
      }
      const config: Record<string, unknown> = { ...(def.defaultConfig ?? {}) };
      for (const prop of def.propertySchema ?? []) {
        if (config[prop.key] === undefined && prop.default !== undefined) config[prop.key] = prop.default;
      }
      pushHistory(fromFlow(nodesRef.current, edgesRef.current), 'add');
      const id = newId('n');
      const flowNode = makeFlowNode(
        { id, componentKey, label: def.name, position: { x: Math.round(position.x - 90), y: Math.round(position.y - 24) }, config },
        defsMapRef.current,
      );
      setNodes(nds => [...nds, flowNode]);
      setSelectedNodeId(id);
      setSelectedEdgeId(null);
      markDirty();
    },
    [editable, pushHistory, markDirty],
  );

  const addComponentAtDefault = useCallback(
    (componentKey: string) => {
      const count = nodesRef.current.length;
      addComponent(componentKey, { x: 180 + (count % 5) * 210, y: 140 + Math.floor(count / 5) * 140 });
    },
    [addComponent],
  );

  const handleNodeClick = useCallback((nodeId: string) => {
    setSelectedNodeId(nodeId);
    setSelectedEdgeId(null);
  }, []);

  const handleEdgeClick = useCallback((edgeId: string) => {
    setSelectedEdgeId(edgeId);
    setSelectedNodeId(null);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
  }, []);

  const updateNode = useCallback(
    (nodeId: string, patch: { label?: string; config?: Record<string, unknown> }) => {
      if (!editable) return;
      pushHistory(fromFlow(nodesRef.current, edgesRef.current), `node-${nodeId}-${Object.keys(patch).join('-')}`);
      setNodes(nds =>
        nds.map(n => {
          if (n.id !== nodeId) return n;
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
      markDirty();
    },
    [editable, pushHistory, markDirty],
  );

  const updateEdge = useCallback(
    (edgeId: string, patch: { label?: string }) => {
      if (!editable) return;
      const edge = edgesRef.current.find(e => e.id === edgeId);
      if (!edge || (edge.data as any)?.locked) return;
      pushHistory(fromFlow(nodesRef.current, edgesRef.current), `edge-${edgeId}`);
      setEdges(eds =>
        eds.map(e => {
          if (e.id !== edgeId) return e;
          const data: any = e.data ?? {};
          const info = CONNECTION_TYPE_MAP[data.connectionType];
          const labelValue = patch.label !== undefined ? patch.label : data.label;
          return {
            ...e,
            label: labelValue || info?.label || data.connectionType,
            data: { ...data, label: labelValue ?? '' },
          };
        }),
      );
      markDirty();
    },
    [editable, pushHistory, markDirty],
  );

  const deleteNodeById = useCallback(
    (nodeId: string) => {
      if (!editable) return;
      const node = nodesRef.current.find(n => n.id === nodeId);
      if (!node || (node.data as any)?.locked) return;
      pushHistory(fromFlow(nodesRef.current, edgesRef.current), 'delete-node');
      setNodes(nds => nds.filter(n => n.id !== nodeId));
      setEdges(eds => eds.filter(e => e.source !== nodeId && e.target !== nodeId));
      setSelectedNodeId(null);
      markDirty();
    },
    [editable, pushHistory, markDirty],
  );

  const duplicateNodeById = useCallback(
    (nodeId: string) => {
      if (!editable) return;
      const node = nodesRef.current.find(n => n.id === nodeId);
      if (!node) return;
      pushHistory(fromFlow(nodesRef.current, edgesRef.current), 'duplicate-node');
      const data: any = node.data ?? {};
      const clone = makeFlowNode(
        {
          id: newId('n'),
          componentKey: data.componentKey,
          label: `${data.label} (copy)`,
          position: { x: node.position.x + 48, y: node.position.y + 48 },
          config: { ...(data.config ?? {}) },
        },
        defsMapRef.current,
      );
      setNodes(nds => [...nds, clone]);
      setSelectedNodeId(clone.id);
      setSelectedEdgeId(null);
      markDirty();
    },
    [editable, pushHistory, markDirty],
  );

  const deleteEdgeById = useCallback(
    (edgeId: string) => {
      if (!editable) return;
      const edge = edgesRef.current.find(e => e.id === edgeId);
      if (!edge || (edge.data as any)?.locked) return;
      pushHistory(fromFlow(nodesRef.current, edgesRef.current), 'delete-edge');
      setEdges(eds => eds.filter(e => e.id !== edgeId));
      setSelectedEdgeId(null);
      markDirty();
    },
    [editable, pushHistory, markDirty],
  );

  const duplicateSelected = useCallback(() => {
    if (!editable) return;
    const selected = nodesRef.current.filter(n => n.selected || n.id === selectedNodeId);
    if (selected.length === 0) return;
    pushHistory(fromFlow(nodesRef.current, edgesRef.current), 'duplicate-selected');
    const idMap = new Map<string, string>();
    const clones = selected.map(node => {
      const data: any = node.data ?? {};
      const id = newId('n');
      idMap.set(node.id, id);
      return {
        ...node,
        id,
        position: { x: node.position.x + 48, y: node.position.y + 48 },
        selected: true,
        draggable: true,
        deletable: true,
        data: { ...data, label: `${data.label} (copy)`, config: { ...(data.config ?? {}) }, locked: false },
      } as Node;
    });
    const newEdges: Edge[] = [];
    for (const e of edgesRef.current) {
      if (idMap.has(e.source) && idMap.has(e.target)) {
        const data: any = e.data ?? {};
        const cloneEdge = makeFlowEdge({
          id: newId('e'),
          source: idMap.get(e.source)!,
          target: idMap.get(e.target)!,
          connectionType: data.connectionType || 'HTTP_API',
          sourceHandle: e.sourceHandle ?? undefined,
          targetHandle: e.targetHandle ?? undefined,
        });
        newEdges.push(cloneEdge);
      }
    }
    setNodes(nds => [...nds.map(n => ({ ...n, selected: false } as Node)), ...clones]);
    setEdges(eds => [...eds, ...newEdges]);
    setSelectedNodeId(clones[clones.length - 1]?.id ?? null);
    setSelectedEdgeId(null);
    markDirty();
  }, [editable, selectedNodeId, pushHistory, markDirty]);

  const handleNodeDragStart = useCallback(() => {
    if (!editable) return;
    dragSnapshotRef.current = fromFlow(nodesRef.current, edgesRef.current);
  }, [editable]);

  const handleNodeDragStop = useCallback(() => {
    if (!editable) return;
    if (dragSnapshotRef.current) {
      pushHistory(dragSnapshotRef.current);
      dragSnapshotRef.current = null;
      markDirty();
    }
  }, [editable, pushHistory, markDirty]);

  // ── Validate ──────────────────────────────────────────────────────────────
  const runValidation = useCallback(async () => {
    if (!attempt) return;
    setValidating(true);
    setValidationError(null);
    setShowValidationPanel(true);
    try {
      const res = await systemDesignApi.validateAttempt(attemptId, currentDiagram());
      setValidation(res);
      return res;
    } catch (e: any) {
      const message = e?.message || 'Validation failed';
      setValidationError(message);
      return null;
    } finally {
      setValidating(false);
    }
  }, [attempt, attemptId, currentDiagram]);

  // ── Submit ────────────────────────────────────────────────────────────────
  const openSubmitConfirm = useCallback(async () => {
    if (!attempt || submitting) return;
    if (!timeUp) {
      await runValidation();
    }
    setShowSubmitConfirm(true);
  }, [attempt, submitting, timeUp, runValidation]);

  const confirmSubmit = useCallback(async () => {
    if (!attempt || submitting) return;
    setSubmitting(true);
    try {
      await systemDesignApi.submitAttempt(attemptId, currentDiagram());
      toast.success('Design submitted and evaluated');
      navigate(`/system-design/attempts/${attemptId}/result`, { replace: true });
    } catch (e: any) {
      toast.error(e?.message || 'Submission failed');
      setSubmitting(false);
    }
  }, [attempt, submitting, attemptId, currentDiagram, navigate]);

  // ── Hints ─────────────────────────────────────────────────────────────────
  const revealHint = useCallback(
    async (hintId: string) => {
      setRevealingHintId(hintId);
      try {
        const res = await systemDesignApi.revealHint(attemptId, hintId);
        setAttempt(prev =>
          prev
            ? {
                ...prev,
                hints: prev.hints.map(h => (h.id === hintId ? { ...h, revealed: true, text: res.text } : h)),
                revealedHints: prev.revealedHints.some(h => h.hintId === hintId)
                  ? prev.revealedHints
                  : [...prev.revealedHints, { hintId, revealedAt: new Date().toISOString(), penaltyMarks: res.penaltyMarks }],
              }
            : prev,
        );
        toast.success(res.alreadyRevealed ? 'Hint already revealed' : `Hint revealed (−${res.penaltyMarks} marks)`);
      } catch (e: any) {
        toast.error(e?.message || 'Unable to reveal hint');
      } finally {
        setRevealingHintId(null);
      }
    },
    [attemptId],
  );

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
      } else if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveNow();
      } else if (mod && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        duplicateSelected();
      } else if (event.key === 'Escape') {
        clearSelection();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [undo, redo, saveNow, duplicateSelected, clearSelection]);

  const stats = useMemo(() => describeStats(nodes, edges), [nodes, edges]);

  const selectedNode = nodes.find(n => n.id === selectedNodeId) ?? null;
  const selectedEdge = edges.find(e => e.id === selectedEdgeId) ?? null;

  const selectedNodeInfo = selectedNode
    ? {
        id: selectedNode.id,
        label: String((selectedNode.data as any)?.label ?? ''),
        componentKey: String((selectedNode.data as any)?.componentKey ?? ''),
        config: ((selectedNode.data as any)?.config ?? {}) as Record<string, unknown>,
        locked: Boolean((selectedNode.data as any)?.locked),
        definition: ((selectedNode.data as any)?.definition ?? fallbackComponentDef('')) as SdComponentDef,
      }
    : null;

  const selectedEdgeInfo = selectedEdge
    ? (() => {
        const sourceNode = nodes.find(n => n.id === selectedEdge.source);
        const targetNode = nodes.find(n => n.id === selectedEdge.target);
        const sourceDef = (sourceNode?.data as any)?.definition as SdComponentDef | undefined;
        const targetDef = (targetNode?.data as any)?.definition as SdComponentDef | undefined;
        const edgeData: any = selectedEdge.data ?? {};
        return {
          edge: {
            id: selectedEdge.id,
            source: selectedEdge.source,
            target: selectedEdge.target,
            sourceHandle: selectedEdge.sourceHandle ?? undefined,
            targetHandle: selectedEdge.targetHandle ?? undefined,
            connectionType: String(edgeData.connectionType ?? 'HTTP_API'),
            label: String(edgeData.label ?? ''),
            locked: Boolean(edgeData.locked),
          } as DiagramEdge,
          sourceName: String((sourceNode?.data as any)?.label ?? sourceDef?.name ?? 'Component'),
          targetName: String((targetNode?.data as any)?.label ?? targetDef?.name ?? 'Component'),
          sourceCategory: sourceDef?.category ?? 'application',
          targetCategory: targetDef?.category ?? 'application',
        };
      })()
    : null;

  // Ensure react re-render consumers know history changed (canUndo/canRedo read refs)
  void historyTick;
  const canUndo = editable && pastRef.current.length > 0;
  const canRedo = editable && futureRef.current.length > 0;

  // ── Render states ─────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading workspace…
      </div>
    );
  }

  if (loadError || !attempt) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
        <h1 className="mt-3 text-lg font-bold">Workspace unavailable</h1>
        <p className="mt-1 text-sm text-muted-foreground">{loadError || 'Attempt not found.'}</p>
        <Link to="/system-design" className="mt-4 inline-block rounded-lg bg-primary px-4 py-2 text-xs font-bold text-white">
          Back to System Design
        </Link>
      </div>
    );
  }

  if (attempt.status !== 'IN_PROGRESS') {
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-16 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
        <h1 className="text-xl font-bold">This attempt has been submitted</h1>
        <p className="text-sm text-muted-foreground">Submitted designs are read-only. Open the result page to review your score and feedback.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => navigate(`/system-design/attempts/${attemptId}/result`)}
            className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-white hover:bg-primary/90"
          >
            View result
          </button>
          <Link to="/system-design" className="rounded-lg border border-border px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
            Back to System Design
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col overflow-hidden bg-slate-100">
      {/* Top bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-white px-3 py-2">
        <Link
          to="/system-design"
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
          title="Leave workspace (progress is autosaved)"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Exit
        </Link>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900">{attempt.assessment.title}</p>
          <p className="text-[10px] text-slate-500">
            Attempt #{attempt.attemptNumber} · {attempt.assessment.difficultyLabel} · {attempt.maxMarks} marks
          </p>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold ${
              remaining <= 60 ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-700'
            }`}
            title="Time remaining"
          >
            <Clock className="h-3.5 w-3.5" /> {formatClock(remaining)}
          </span>

          <button
            type="button"
            onClick={() => void saveNow()}
            disabled={!editable || saveStatus === 'saving'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
            title={isDirty ? 'Save now (Ctrl+S)' : 'All changes saved'}
          >
            {saveStatus === 'saving' ? (
              <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</>
            ) : saveStatus === 'error' ? (
              <><AlertTriangle className="h-3.5 w-3.5 text-rose-500" /> Save failed</>
            ) : saveStatus === 'unsaved' ? (
              <><Save className="h-3.5 w-3.5 text-amber-600" /> Unsaved</>
            ) : (
              <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Saved{lastSavedAt ? ` ${new Date(lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}</>
            )}
          </button>

          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            className="rounded-lg border border-border p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            className="rounded-lg border border-border p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={duplicateSelected}
            disabled={!editable}
            className="rounded-lg border border-border p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            title="Duplicate selected (Ctrl+D)"
            aria-label="Duplicate selected"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>

          {attempt.assessment.hintsEnabled && attempt.hints.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHints(v => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
            >
              <Lightbulb className="h-3.5 w-3.5" /> Hints ({attempt.revealedHints.length}/{attempt.hints.length})
            </button>
          )}

          <button
            type="button"
            onClick={() => void runValidation()}
            disabled={validating}
            className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-[11px] font-bold text-primary hover:bg-primary/15 disabled:opacity-60"
          >
            {validating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Validate
          </button>
          <button
            type="button"
            onClick={() => void openSubmitConfirm()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-bold text-white hover:bg-primary/90"
          >
            <Send className="h-3.5 w-3.5" /> Submit
          </button>
        </div>
      </div>

      {timeUp && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-800">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4" /> Time is up. Editing is locked — submit your saved design to see the result.
          </span>
          <button type="button" onClick={() => setShowSubmitConfirm(true)} className="rounded-lg bg-rose-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-rose-700">
            Submit now
          </button>
        </div>
      )}

      {/* Main editor area */}
      <div className="flex min-h-0 flex-1">
        {/* Left: component palette */}
        <aside className="hidden w-64 shrink-0 border-r border-border bg-white md:block">
          <ComponentPalette
            components={attempt.components}
            readOnly={!editable}
            onAdd={editable ? addComponentAtDefault : undefined}
          />
        </aside>

        {/* Center: canvas */}
        <section className="relative min-w-0 flex-1">
          <DesignCanvas
            nodes={nodes}
            edges={edges}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={handleConnect}
            isValidConnection={isValidConnection}
            onNodeClick={handleNodeClick}
            onEdgeClick={handleEdgeClick}
            onPaneClick={clearSelection}
            onDropComponent={addComponent}
            onNodeDragStart={handleNodeDragStart}
            onNodeDragStop={handleNodeDragStop}
            readOnly={!editable}
            fitView
            emptyHint="Drag a component from the left panel onto the canvas to start building."
          />
          <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-white/90 px-2.5 py-1.5 text-[10px] text-slate-500 shadow-sm">
            Ctrl+Z undo · Ctrl+Shift+Z redo · Ctrl+D duplicate · Ctrl+S save · Shift+click multi-select · Delete removes selected
          </div>
        </section>

        {/* Right: properties */}
        <aside className="hidden w-80 shrink-0 overflow-y-auto border-l border-border bg-white lg:block">
          <PropertiesPanel
            selectedNode={selectedNodeInfo}
            selectedEdge={selectedEdgeInfo}
            onUpdateNode={updateNode}
            onUpdateEdge={updateEdge}
            onDeleteNode={deleteNodeById}
            onDuplicateNode={duplicateNodeById}
            onDeleteEdge={deleteEdgeById}
            readOnly={!editable}
            issues={validation?.issues?.map(i => ({ nodeId: i.nodeId, message: i.message })) ?? []}
            selectedCount={nodes.filter(n => n.selected).length}
          />
        </aside>
      </div>

      {/* Bottom: validation */}
      <div className="shrink-0">
        {showValidationPanel ? (
          <ValidationPanel
            stats={stats}
            result={validation}
            validating={validating}
            error={validationError}
            onValidate={() => void runValidation()}
            disabled={validating}
            onClose={() => setShowValidationPanel(false)}
          />
        ) : (
          <button
            type="button"
            onClick={() => setShowValidationPanel(true)}
            className="flex w-full items-center justify-center gap-1.5 border-t border-border bg-white px-4 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
          >
            <ChevronUp className="h-3.5 w-3.5" /> Show validation panel
          </button>
        )}
      </div>

      {/* Hints modal */}
      {showHints && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Hints">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900"><Lightbulb className="h-4 w-4 text-amber-500" /> Hints</h2>
              <button type="button" onClick={() => setShowHints(false)} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Close hints">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">Revealing a hint deducts its penalty from your total score.</p>
            <div className="mt-3 max-h-[60vh] space-y-2 overflow-y-auto">
              {attempt.hints.map(hint => (
                <div key={hint.id} className="rounded-xl border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-700">
                      Available after {hint.availableAfterMinutes} min · −{hint.penaltyMarks} marks
                    </span>
                    {hint.revealed ? (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> Revealed</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void revealHint(hint.id)}
                        disabled={!hint.available || revealingHintId === hint.id || !editable}
                        className="rounded-lg bg-amber-500 px-2.5 py-1 text-[10.5px] font-bold text-white hover:bg-amber-600 disabled:opacity-50"
                      >
                        {revealingHintId === hint.id ? 'Revealing…' : hint.available ? 'Reveal hint' : 'Not yet available'}
                      </button>
                    )}
                  </div>
                  {hint.revealed && hint.text && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">{hint.text}</p>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Submit confirmation dialog */}
      {showSubmitConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Confirm submission">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900"><Send className="h-4 w-4 text-primary" /> Submit your design?</h2>
              <button type="button" onClick={() => !submitting && setShowSubmitConfirm(false)} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              After submission the design is locked and evaluated by the server. Your final score is computed with the configured rule-based criteria; AI feedback is added without changing the score.
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs">
              <div><p className="text-[10px] uppercase text-slate-400">Components</p><p className="font-bold text-slate-800">{stats.components}</p></div>
              <div><p className="text-[10px] uppercase text-slate-400">Connections</p><p className="font-bold text-slate-800">{stats.connections}</p></div>
              <div><p className="text-[10px] uppercase text-slate-400">Unconnected</p><p className="font-bold text-slate-800">{stats.unconnected}</p></div>
            </div>
            {validation && validation.issues.length > 0 && (
              <div className="mt-3 max-h-36 overflow-y-auto rounded-xl border border-amber-200 bg-amber-50 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5" /> {validation.issues.length} validation item(s) before submission
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[10.5px] text-amber-800">
                  {validation.issues.slice(0, 8).map((issue, i) => <li key={i}>{issue.message}</li>)}
                </ul>
              </div>
            )}
            {remaining <= 60 && (
              <p className="mt-3 flex items-center gap-1.5 text-[11px] font-semibold text-rose-700">
                <Clock className="h-3.5 w-3.5" /> {remaining === 0 ? 'Time is up.' : `Only ${remaining} seconds remain.`}
              </p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSubmitConfirm(false)}
                disabled={submitting}
                className="rounded-lg border border-border px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={() => void confirmSubmit()}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-white hover:bg-primary/90 disabled:opacity-60"
              >
                {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                {submitting ? 'Submitting & evaluating…' : 'Confirm submission'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
