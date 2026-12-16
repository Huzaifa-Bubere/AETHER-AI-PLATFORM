import { Copy, Lock, Trash2, Unlock } from 'lucide-react';
import type { DiagramEdge, SdComponentDef, SdPropertyDef } from '../types';
import { CONNECTION_TYPES, connectionError } from '../connectionTypes';
import { categoryStyle, ComponentIcon } from './icons';

interface SelectedNodeInfo {
  id: string;
  label: string;
  componentKey: string;
  config: Record<string, unknown>;
  locked?: boolean;
  definition: SdComponentDef;
}

interface SelectedEdgeInfo {
  edge: DiagramEdge;
  sourceName: string;
  targetName: string;
  sourceCategory: string;
  targetCategory: string;
}

interface PropertiesPanelProps {
  selectedNode: SelectedNodeInfo | null;
  selectedEdge: SelectedEdgeInfo | null;
  onUpdateNode?: (nodeId: string, patch: { label?: string; config?: Record<string, unknown> }) => void;
  onUpdateEdge?: (edgeId: string, patch: { connectionType?: string; label?: string }) => void;
  onDeleteNode?: (nodeId: string) => void;
  onDuplicateNode?: (nodeId: string) => void;
  onDeleteEdge?: (edgeId: string) => void;
  onToggleLockNode?: (nodeId: string) => void;
  onToggleLockEdge?: (edgeId: string) => void;
  readOnly?: boolean;
  allowLockToggle?: boolean;
  issues?: Array<{ nodeId?: string; message: string }>;
  selectedCount?: number;
}

function Field({ label, children, help }: { label: string; children: React.ReactNode; help?: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] font-semibold text-slate-600">{label}</span>
      {children}
      {help && <span className="block text-[10px] text-slate-400">{help}</span>}
    </label>
  );
}

function PropertyField({
  prop,
  value,
  disabled,
  onChange,
}: {
  prop: SdPropertyDef;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const inputClass = 'w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs outline-none focus:border-primary disabled:opacity-60';

  if (prop.type === 'boolean') {
    return (
      <label className="flex items-center gap-2 rounded-lg border border-border px-2 py-1.5 text-xs">
        <input
          type="checkbox"
          checked={Boolean(value)}
          disabled={disabled}
          onChange={e => onChange(e.target.checked)}
          className="h-3.5 w-3.5"
        />
        <span className="font-medium text-slate-700">{prop.label}</span>
        {prop.required && <span className="ml-auto text-[10px] text-rose-500">required</span>}
      </label>
    );
  }
  if (prop.type === 'select') {
    return (
      <Field label={prop.label} help={prop.help}>
        <select className={inputClass} value={String(value ?? '')} disabled={disabled} onChange={e => onChange(e.target.value)}>
          {(prop.options ?? []).map(opt => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
          {!(prop.options ?? []).includes(String(value ?? '')) && value !== undefined && (
            <option value={String(value)}>{String(value)}</option>
          )}
        </select>
      </Field>
    );
  }
  if (prop.type === 'multiselect') {
    const selected = Array.isArray(value) ? (value as string[]) : [];
    return (
      <Field label={prop.label} help={prop.help}>
        <div className="space-y-1 rounded-lg border border-border p-2">
          {(prop.options ?? []).map(opt => (
            <label key={opt} className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={selected.includes(opt)}
                disabled={disabled}
                onChange={e => {
                  const next = e.target.checked ? [...selected, opt] : selected.filter(s => s !== opt);
                  onChange(next);
                }}
                className="h-3.5 w-3.5"
              />
              {opt}
            </label>
          ))}
        </div>
      </Field>
    );
  }
  if (prop.type === 'number') {
    return (
      <Field label={prop.label} help={prop.help}>
        <input
          type="number"
          className={inputClass}
          value={value === undefined || value === null || value === '' ? '' : Number(value)}
          min={prop.min}
          max={prop.max}
          disabled={disabled}
          onChange={e => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
        />
      </Field>
    );
  }
  if (prop.type === 'textarea') {
    return (
      <Field label={prop.label} help={prop.help}>
        <textarea
          className={`${inputClass} min-h-[64px]`}
          value={String(value ?? '')}
          disabled={disabled}
          onChange={e => onChange(e.target.value)}
        />
      </Field>
    );
  }
  return (
    <Field label={prop.label} help={prop.help}>
      <input
        type="text"
        className={inputClass}
        value={String(value ?? '')}
        disabled={disabled}
        onChange={e => onChange(e.target.value)}
      />
    </Field>
  );
}

/** Schema-driven properties panel for the selected component or connection. */
export function PropertiesPanel({
  selectedNode,
  selectedEdge,
  onUpdateNode,
  onUpdateEdge,
  onDeleteNode,
  onDuplicateNode,
  onDeleteEdge,
  onToggleLockNode,
  onToggleLockEdge,
  readOnly = false,
  allowLockToggle = false,
  issues = [],
  selectedCount = 0,
}: PropertiesPanelProps) {
  if (!selectedNode && !selectedEdge) {
    return (
      <div className="p-4 text-xs text-muted-foreground">
        <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Properties</p>
        <p className="mt-3">Select a component or connection on the canvas to view and edit its configuration.</p>
        {selectedCount > 1 && <p className="mt-2 text-slate-500">{selectedCount} items selected. Use the toolbar to duplicate or delete.</p>}
      </div>
    );
  }

  if (selectedEdge) {
    const { edge, sourceName, targetName, sourceCategory, targetCategory } = selectedEdge;
    const sourceDef: SdComponentDef = {
      key: '',
      name: sourceName,
      description: '',
      category: sourceCategory,
      categoryLabel: sourceCategory,
      icon: 'Box',
      defaultConfig: {},
      propertySchema: [],
      inputHandles: [],
      outputHandles: [],
      supportedConnections: [],
    };
    void sourceDef;
    const disabled = readOnly || Boolean(edge.locked);
    const label = edge.label ?? '';
    const typeInfo = CONNECTION_TYPES.find(t => t.key === edge.connectionType);
    return (
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Connection</p>
          <span className="rounded px-1.5 py-0.5 text-[10px] font-bold text-white" style={{ background: typeInfo?.color ?? '#64748b' }}>
            {typeInfo?.label ?? edge.connectionType}
          </span>
        </div>
        <div className="rounded-lg bg-slate-50 p-2 text-xs">
          <p className="font-semibold text-slate-800">{sourceName}</p>
          <p className="text-[10px] text-slate-500">connects to</p>
          <p className="font-semibold text-slate-800">{targetName}</p>
        </div>
        <Field label="Connection label">
          <input
            className="w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs outline-none focus:border-primary disabled:opacity-60"
            value={label}
            disabled={disabled}
            placeholder="e.g. redirect lookup"
            onChange={e => onUpdateEdge?.(edge.id, { label: e.target.value })}
          />
        </Field>
        <p className="text-[10px] text-slate-500">
          Connection type is chosen when the edge is created. Delete and reconnect to change the protocol.
        </p>
        {!readOnly && (
          <div className="flex flex-wrap gap-2 pt-1">
            {!edge.locked && onDeleteEdge && (
              <button type="button" onClick={() => onDeleteEdge(edge.id)} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50">
                <Trash2 className="h-3 w-3" /> Delete
              </button>
            )}
            {allowLockToggle && onToggleLockEdge && (
              <button type="button" onClick={() => onToggleLockEdge(edge.id)} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50">
                {edge.locked ? <><Unlock className="h-3 w-3" /> Unlock</> : <><Lock className="h-3 w-3" /> Lock</>}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  if (!selectedNode) return null;
  const def = selectedNode.definition;
  const disabled = readOnly || Boolean(selectedNode.locked);
  const style = categoryStyle(def.category);
  const nodeIssues = issues.filter(i => i.nodeId === selectedNode.id);

  const updateConfig = (key: string, value: unknown) => {
    const next = { ...selectedNode.config };
    if (value === undefined) delete next[key];
    else next[key] = value;
    onUpdateNode?.(selectedNode.id, { config: next });
  };

  return (
    <div className="space-y-3 p-4">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Component</p>
        {selectedNode.locked && (
          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
            <Lock className="h-3 w-3" /> Locked
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${style.tile}`}>
          <ComponentIcon name={def.icon} className="h-4 w-4" />
        </span>
        <div>
          <p className="text-xs font-bold text-slate-900">{def.name}</p>
          <p className="text-[10px] text-slate-500">{def.categoryLabel || def.category}</p>
        </div>
      </div>
      {def.description && <p className="text-[11px] leading-relaxed text-slate-500">{def.description}</p>}

      <Field label="Display name">
        <input
          className="w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs outline-none focus:border-primary disabled:opacity-60"
          value={selectedNode.label}
          disabled={disabled}
          onChange={e => onUpdateNode?.(selectedNode.id, { label: e.target.value })}
        />
      </Field>

      {def.propertySchema.length > 0 ? (
        <div className="space-y-2.5">
          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Configuration</p>
          {def.propertySchema.map(prop => (
            <PropertyField
              key={prop.key}
              prop={prop}
              value={selectedNode.config?.[prop.key] ?? prop.default}
              disabled={disabled}
              onChange={value => updateConfig(prop.key, value)}
            />
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-slate-500">This component has no configurable properties.</p>
      )}

      {nodeIssues.length > 0 && (
        <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-2">
          {nodeIssues.map((issue, i) => (
            <p key={i} className="text-[11px] text-amber-800">• {issue.message}</p>
          ))}
        </div>
      )}

      {!readOnly && (
        <div className="flex flex-wrap gap-2 pt-1">
          {!selectedNode.locked && onDuplicateNode && (
            <button type="button" onClick={() => onDuplicateNode(selectedNode.id)} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50">
              <Copy className="h-3 w-3" /> Duplicate
            </button>
          )}
          {!selectedNode.locked && onDeleteNode && (
            <button type="button" onClick={() => onDeleteNode(selectedNode.id)} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50">
              <Trash2 className="h-3 w-3" /> Delete
            </button>
          )}
          {allowLockToggle && onToggleLockNode && (
            <button type="button" onClick={() => onToggleLockNode(selectedNode.id)} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50">
              {selectedNode.locked ? <><Unlock className="h-3 w-3" /> Unlock</> : <><Lock className="h-3 w-3" /> Lock</>}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default PropertiesPanel;
