import { MarkerType, type Edge, type Node } from '@xyflow/react';
import type { DiagramEdge, DiagramNode, SdComponentDef, SdDiagram } from '../types';
import { CONNECTION_TYPE_MAP } from '../connectionTypes';

export const COMPONENT_DRAG_MIME = 'application/aether-sd-component';

export function fallbackComponentDef(key: string): SdComponentDef {
  return {
    key,
    name: key || 'Component',
    description: '',
    category: 'infrastructure',
    categoryLabel: 'Infrastructure',
    icon: 'Box',
    defaultConfig: {},
    propertySchema: [],
    inputHandles: [{ id: 'in', label: 'Input' }],
    outputHandles: [{ id: 'out', label: 'Output' }],
    supportedConnections: [],
  };
}

export function defsToMap(defs: SdComponentDef[] | undefined): Map<string, SdComponentDef> {
  return new Map((defs ?? []).map(d => [d.key, d]));
}

export function makeFlowNode(
  n: DiagramNode,
  defs: Map<string, SdComponentDef>,
  lockedIds: string[] = [],
): Node {
  const definition = defs.get(n.componentKey) ?? fallbackComponentDef(n.componentKey);
  const locked = Boolean(n.locked) || lockedIds.includes(n.id);
  return {
    id: n.id,
    type: 'designNode',
    position: { x: Number(n.position?.x) || 0, y: Number(n.position?.y) || 0 },
    data: {
      componentKey: n.componentKey,
      label: n.label || definition.name,
      config: { ...(n.config ?? {}) },
      definition,
      locked,
    },
    draggable: !locked,
    deletable: !locked,
    selectable: true,
  } as Node;
}

export function makeFlowEdge(e: DiagramEdge, lockedIds: string[] = []): Edge {
  const locked = Boolean(e.locked) || lockedIds.includes(e.id);
  const info = CONNECTION_TYPE_MAP[e.connectionType];
  return {
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle,
    targetHandle: e.targetHandle,
    type: 'smoothstep',
    label: e.label || info?.label || e.connectionType,
    data: {
      connectionType: e.connectionType,
      label: e.label ?? '',
      locked,
    },
    style: { stroke: info?.color ?? '#64748b', strokeWidth: 2 },
    labelStyle: { fontSize: 9, fontWeight: 700, fill: '#475569' },
    labelBgStyle: { fill: '#ffffff', fillOpacity: 0.9 },
    markerEnd: { type: MarkerType.ArrowClosed, color: info?.color ?? '#64748b', width: 16, height: 16 },
    deletable: !locked,
    selectable: true,
  } as Edge;
}

export function toFlowNodes(
  arch: SdDiagram | undefined,
  defs: Map<string, SdComponentDef>,
  lockedIds: string[] = [],
): Node[] {
  return (arch?.nodes ?? []).map(n => makeFlowNode(n, defs, lockedIds));
}

export function toFlowEdges(arch: SdDiagram | undefined, lockedIds: string[] = []): Edge[] {
  return (arch?.edges ?? []).map(e => makeFlowEdge(e, lockedIds));
}

export function toFlowDiagram(
  arch: SdDiagram | undefined,
  defs: Map<string, SdComponentDef>,
  lockedNodeIds: string[] = [],
  lockedEdgeIds: string[] = [],
): { nodes: Node[]; edges: Edge[] } {
  return {
    nodes: toFlowNodes(arch, defs, lockedNodeIds),
    edges: toFlowEdges(arch, lockedEdgeIds),
  };
}

export function fromFlow(nodes: Node[], edges: Edge[]): SdDiagram {
  const diagramNodes: DiagramNode[] = nodes.map(n => ({
    id: n.id,
    componentKey: String((n.data as any)?.componentKey ?? ''),
    label: String((n.data as any)?.label ?? ''),
    position: { x: Math.round(n.position?.x ?? 0), y: Math.round(n.position?.y ?? 0) },
    config: { ...((n.data as any)?.config ?? {}) },
    locked: Boolean((n.data as any)?.locked),
  }));
  const diagramEdges: DiagramEdge[] = edges.map(e => {
    const data: any = e.data ?? {};
    const edge: DiagramEdge = {
      id: e.id,
      source: e.source,
      target: e.target,
      connectionType: String(data.connectionType ?? 'HTTP_API'),
      locked: Boolean(data.locked),
    };
    if (e.sourceHandle) edge.sourceHandle = e.sourceHandle;
    if (e.targetHandle) edge.targetHandle = e.targetHandle;
    if (data.label) edge.label = String(data.label);
    return edge;
  });
  return { nodes: diagramNodes, edges: diagramEdges };
}

export function describeStats(nodes: Node[], edges: Edge[]) {
  return {
    components: nodes.length,
    connections: edges.length,
    unconnected: nodes.filter(n => !edges.some(e => e.source === n.id || e.target === n.id)).length,
  };
}

let idCounter = 0;
export function newId(prefix: 'n' | 'e'): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}
