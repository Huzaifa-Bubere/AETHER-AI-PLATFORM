import { useCallback, useMemo } from 'react';
import {
  Background, Controls, Handle, MarkerType, MiniMap, Panel, Position, ReactFlow, ReactFlowProvider,
  type Connection, type Edge, type Node, type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { KeyRound, Link2 } from 'lucide-react';
import type { VisualSchema } from '../types';
import { addRelationshipToVisual, normalizeVisualSchema } from '../utils';

function TableNode({ data, selected }: NodeProps) {
  const table: any = (data as any).table;
  return (
    <div
      className={`min-w-[190px] max-w-[250px] rounded-lg border-2 bg-white text-left shadow-sm transition-shadow ${selected ? 'border-primary shadow-md ring-2 ring-primary/30' : 'border-slate-300'}`}
      data-testid={`db-table-node-${table.name}`}
    >
      <Handle type="target" position={Position.Left} className="!h-2.5 !w-2.5 !border-2 !border-white !bg-slate-400" />
      <div className="rounded-t-md border-b bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-white">
        {table.name || '(unnamed table)'}
      </div>
      <div className="divide-y">
        {(table.columns || []).map((col: any) => (
          <div key={col.id || col.name} className="flex items-center gap-1.5 px-2.5 py-1 text-[11px]">
            {col.primaryKey ? <KeyRound className="h-3 w-3 shrink-0 text-amber-500" /> : col.references?.table ? <Link2 className="h-3 w-3 shrink-0 text-blue-500" /> : <span className="inline-block h-3 w-3 shrink-0" />}
            <span className={`truncate font-mono ${col.primaryKey ? 'font-bold text-slate-900' : 'text-slate-700'}`}>{col.name}</span>
            <span className="ml-auto shrink-0 text-[10px] uppercase text-slate-400">{col.type}</span>
            {col.notNull ? <span className="text-[9px] font-bold text-red-500">NN</span> : null}
            {col.unique ? <span className="text-[9px] font-bold text-purple-500">U</span> : null}
          </div>
        ))}
        {(!table.columns || table.columns.length === 0) && <div className="px-2.5 py-2 text-[11px] italic text-slate-400">No columns</div>}
      </div>
      {(table.indexes || []).length > 0 && (
        <div className="border-t bg-slate-50 px-2.5 py-1 text-[10px] text-slate-500">
          Indexes: {table.indexes.map((i: any) => (i.columns || []).join(',')).join('; ')}
        </div>
      )}
      <Handle type="source" position={Position.Right} className="!h-2.5 !w-2.5 !border-2 !border-white !bg-primary" />
    </div>
  );
}

const NODE_TYPES = { tableNode: TableNode };

export interface ErDiagramProps {
  visual: VisualSchema;
  readOnly?: boolean;
  selectedTableId?: string;
  selectedRelationshipId?: string;
  onChange?: (next: VisualSchema) => void;
  onSelectTable?: (id?: string) => void;
  onSelectRelationship?: (id?: string) => void;
}

function ErDiagramInner({ visual, readOnly = false, selectedTableId, selectedRelationshipId, onChange, onSelectTable, onSelectRelationship }: ErDiagramProps) {
  const normalized = useMemo(() => normalizeVisualSchema(visual), [visual]);
  const byName = useMemo(() => {
    const map: Record<string, string> = {};
    for (const t of normalized.tables) map[t.name] = t.id || t.name;
    return map;
  }, [normalized]);

  const nodes: Node[] = useMemo(() => normalized.tables.map((t) => ({
    id: t.id || t.name,
    type: 'tableNode',
    position: { x: Number(t.x ?? 80), y: Number(t.y ?? 80) },
    data: { table: t },
    selected: selectedTableId === (t.id || t.name),
  })), [normalized, selectedTableId]);

  const edges: Edge[] = useMemo(() => normalized.relationships.map((r) => ({
    id: r.id || `${r.fromTable}-${r.toTable}`,
    source: byName[r.fromTable] || r.fromTable,
    target: byName[r.toTable] || r.toTable,
    label: `${r.fromColumn || '?'} → ${r.toColumn || 'id'}`,
    type: 'smoothstep',
    animated: selectedRelationshipId === r.id,
    selected: selectedRelationshipId === r.id,
    markerEnd: { type: MarkerType.ArrowClosed },
    style: { stroke: selectedRelationshipId === r.id ? '#4f46e5' : '#64748b', strokeWidth: 1.6 },
    labelStyle: { fontSize: 10, fill: '#475569' },
  })), [normalized, byName, selectedRelationshipId]);

  const handleNodesChange = useCallback((changes: any) => {
    if (readOnly || !onChange) return;
    const positionChanges = changes.filter((c: any) => c.type === 'position' && c.position);
    if (!positionChanges.length) return;
    const positions = new Map<string, any>(positionChanges.map((c: any) => [String(c.id), c.position]));
    const tables = normalized.tables.map((t) => {
      const pos = positions.get(t.id || t.name);
      return pos ? { ...t, x: pos.x, y: pos.y } : t;
    });
    onChange({ ...normalized, tables });
  }, [normalized, onChange, readOnly]);

  const handleConnect = useCallback((connection: Connection) => {
    if (readOnly || !onChange) return;
    const from = normalized.tables.find((t) => (t.id || t.name) === connection.source);
    const to = normalized.tables.find((t) => (t.id || t.name) === connection.target);
    if (!from || !to || from.name === to.name) return;
    const targetPk = to.columns.find((c) => c.primaryKey)?.name || to.columns[0]?.name || 'id';
    const fromCol = from.columns.find((c) => /_id$/i.test(c.name))?.name || from.columns.find((c) => !c.primaryKey)?.name || from.columns[0]?.name || 'id';
    onChange(addRelationshipToVisual(normalized, from.name, fromCol, to.name, targetPk));
  }, [normalized, onChange, readOnly]);

  return (
    <div className="h-full w-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodesChange={handleNodesChange}
        onConnect={handleConnect}
        onNodeClick={(_, node) => { onSelectTable?.(node.id); onSelectRelationship?.(undefined); }}
        onEdgeClick={(_, edge) => { onSelectRelationship?.(edge.id); onSelectTable?.(undefined); }}
        onPaneClick={() => { onSelectTable?.(undefined); onSelectRelationship?.(undefined); }}
        nodesDraggable={!readOnly}
        nodesConnectable={!readOnly}
        elementsSelectable
        edgesFocusable
        deleteKeyCode={null}
        panOnScroll
        zoomOnScroll
        fitView
        fitViewOptions={{ padding: 0.2, maxZoom: 1.05 }}
        minZoom={0.2}
        maxZoom={2}
        snapToGrid
        snapGrid={[16, 16]}
        proOptions={{ hideAttribution: true }}
        className="bg-slate-50"
      >
        <Background gap={16} color="#cbd5e1" />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable nodeStrokeWidth={2} nodeColor={() => '#cbd5e1'} maskColor="rgba(241,245,249,0.7)" />
        {normalized.tables.length === 0 && (
          <Panel position="top-center" className="!mt-10">
            <div className="rounded-lg border border-dashed bg-white/90 px-4 py-2 text-xs text-slate-500">Add a table to start designing the schema.</div>
          </Panel>
        )}
      </ReactFlow>
    </div>
  );
}

export function ErDiagram(props: ErDiagramProps) {
  return (
    <div className="h-full w-full">
      <ReactFlowProvider>
        <ErDiagramInner {...props} />
      </ReactFlowProvider>
    </div>
  );
}

export default ErDiagram;
