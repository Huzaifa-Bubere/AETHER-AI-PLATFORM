import { Handle, Position } from '@xyflow/react';
import { Lock } from 'lucide-react';
import type { SdComponentDef, SdHandleDef } from '../types';
import { ComponentIcon, categoryStyle } from './icons';

/**
 * Dynamic node renderer: every architecture component (including ones created
 * later by an admin) is drawn by this single component from its definition.
 */
export function DesignNode({ data, selected }: any) {
  const def: SdComponentDef = data?.definition ?? {};
  const style = categoryStyle(def.category || 'infrastructure');
  const inputs: SdHandleDef[] = def.inputHandles?.length ? def.inputHandles : [{ id: 'in', label: 'Input' }];
  const outputs: SdHandleDef[] = def.outputHandles?.length ? def.outputHandles : [{ id: 'out', label: 'Output' }];

  return (
    <div
      className={`relative min-w-[176px] max-w-[220px] rounded-xl border-2 bg-white shadow-sm transition-shadow ${style.border} ${selected ? 'shadow-md ring-2 ring-primary/60' : ''} ${data?.locked ? 'border-dashed' : ''}`}
      title={`${def.name ?? 'Component'}${data?.locked ? ' (locked)' : ''}`}
      data-testid={`sd-node-${data?.componentKey ?? ''}`}
    >
      {inputs.map((h, i) => (
        <Handle
          key={`in-${h.id}`}
          id={h.id}
          type="target"
          position={Position.Left}
          style={{ top: `${((i + 1) / (inputs.length + 1)) * 100}%`, width: 10, height: 10, background: '#94a3b8', border: '2px solid #fff' }}
        />
      ))}
      <div className="flex items-center gap-2 px-2.5 py-2">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${style.tile}`}>
          <ComponentIcon name={def.icon} className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-bold text-slate-900">{data?.label || def.name}</p>
          <p className="truncate text-[10px] text-slate-500">{def.name}</p>
        </div>
        {data?.locked && (
          <span className="text-slate-400" title="Locked in starter design">
            <Lock className="h-3 w-3" />
          </span>
        )}
      </div>
      {outputs.map((h, i) => (
        <Handle
          key={`out-${h.id}`}
          id={h.id}
          type="source"
          position={Position.Right}
          style={{ top: `${((i + 1) / (outputs.length + 1)) * 100}%`, width: 10, height: 10, background: '#6366f1', border: '2px solid #fff' }}
        />
      ))}
    </div>
  );
}

export const SD_NODE_TYPES = { designNode: DesignNode };
