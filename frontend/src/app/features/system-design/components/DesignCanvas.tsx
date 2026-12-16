import { useCallback, type ReactNode } from 'react';
import {
  Background,
  ConnectionLineType,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type OnEdgesChange,
  type OnNodesChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { SD_NODE_TYPES } from './DesignNode';
import { COMPONENT_DRAG_MIME } from './diagramUtils';

export interface DesignCanvasProps {
  nodes: Node[];
  edges: Edge[];
  onNodesChange?: OnNodesChange;
  onEdgesChange?: OnEdgesChange;
  onConnect?: (connection: Connection) => void;
  isValidConnection?: (connection: Connection | Edge) => boolean;
  onNodeClick?: (nodeId: string) => void;
  onEdgeClick?: (edgeId: string) => void;
  onPaneClick?: () => void;
  onDropComponent?: (componentKey: string, position: { x: number; y: number }) => void;
  onNodeDragStart?: () => void;
  onNodeDragStop?: () => void;
  readOnly?: boolean;
  showMiniMap?: boolean;
  showToolbar?: boolean;
  fitView?: boolean;
  emptyHint?: string;
  className?: string;
  children?: ReactNode;
}

function CanvasInner({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  isValidConnection,
  onNodeClick,
  onEdgeClick,
  onPaneClick,
  onDropComponent,
  onNodeDragStart,
  onNodeDragStop,
  readOnly = false,
  showMiniMap = true,
  showToolbar = true,
  fitView = true,
  emptyHint,
  children,
}: DesignCanvasProps) {
  const { screenToFlowPosition, fitView: fit, zoomIn, zoomOut } = useReactFlow();

  const handleDragOver = useCallback((event: React.DragEvent) => {
    if (readOnly) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, [readOnly]);

  const handleDrop = useCallback((event: React.DragEvent) => {
    if (readOnly || !onDropComponent) return;
    event.preventDefault();
    const key = event.dataTransfer.getData(COMPONENT_DRAG_MIME) || event.dataTransfer.getData('text/plain');
    if (!key) return;
    const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    onDropComponent(key, position);
  }, [readOnly, onDropComponent, screenToFlowPosition]);

  return (
    <div className="h-full w-full" onDragOver={handleDragOver} onDrop={handleDrop} data-testid="sd-canvas">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={SD_NODE_TYPES}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        isValidConnection={isValidConnection}
        onNodeClick={(_, node) => onNodeClick?.(node.id)}
        onEdgeClick={(_, edge) => onEdgeClick?.(edge.id)}
        onPaneClick={() => onPaneClick?.()}
        onNodeDragStart={() => onNodeDragStart?.()}
        onNodeDragStop={() => onNodeDragStop?.()}
        nodesDraggable={!readOnly}
        nodesConnectable={!readOnly}
        elementsSelectable
        edgesReconnectable={false}
        connectionLineType={ConnectionLineType.SmoothStep}
        defaultEdgeOptions={{ type: 'smoothstep' }}
        deleteKeyCode={readOnly ? null : ['Backspace', 'Delete']}
        multiSelectionKeyCode="Shift"
        selectionKeyCode="Shift"
        panOnScroll
        zoomOnScroll
        fitView={fitView}
        fitViewOptions={{ padding: 0.2, maxZoom: 1.1 }}
        minZoom={0.2}
        maxZoom={2}
        snapToGrid
        snapGrid={[16, 16]}
        proOptions={{ hideAttribution: true }}
        className="bg-slate-50"
      >
        <Background gap={16} color="#cbd5e1" />
        <Controls showInteractive={false} />
        {showMiniMap && (
          <MiniMap pannable zoomable nodeStrokeWidth={3} nodeColor={() => '#cbd5e1'} maskColor="rgba(241,245,249,0.7)" />
        )}
        {showToolbar && (
          <Panel position="top-right" className="!m-2">
            <div className="flex items-center gap-1 rounded-lg border border-border bg-white/95 p-1 shadow-sm">
              <button type="button" onClick={() => zoomIn({ duration: 150 })} className="rounded p-1.5 text-slate-600 hover:bg-slate-100" title="Zoom in" aria-label="Zoom in">
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => zoomOut({ duration: 150 })} className="rounded p-1.5 text-slate-600 hover:bg-slate-100" title="Zoom out" aria-label="Zoom out">
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => fit({ padding: 0.2, duration: 200 })} className="rounded p-1.5 text-slate-600 hover:bg-slate-100" title="Fit to screen" aria-label="Fit to screen">
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </Panel>
        )}
        {nodes.length === 0 && emptyHint && (
          <Panel position="top-center" className="!mt-16">
            <div className="rounded-xl border border-dashed border-slate-300 bg-white/90 px-4 py-3 text-center text-xs text-slate-500">
              {emptyHint}
            </div>
          </Panel>
        )}
        {children}
      </ReactFlow>
    </div>
  );
}

/** Reusable interactive architecture canvas (React Flow). */
export function DesignCanvas(props: DesignCanvasProps) {
  return (
    <div className={`relative h-full w-full ${props.className ?? ''}`}>
      <ReactFlowProvider>
        <CanvasInner {...props} />
      </ReactFlowProvider>
    </div>
  );
}

export default DesignCanvas;
