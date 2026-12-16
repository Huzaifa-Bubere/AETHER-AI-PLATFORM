import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import type { SdComponentDef } from '../types';
import { categoryStyle, ComponentIcon } from './icons';
import { COMPONENT_DRAG_MIME } from './diagramUtils';

interface ComponentPaletteProps {
  components: SdComponentDef[];
  readOnly?: boolean;
  onAdd?: (componentKey: string) => void;
}

/** Searchable, categorised component library. Components are data from the backend. */
export function ComponentPalette({ components, readOnly = false, onAdd }: ComponentPaletteProps) {
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const groups = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = components
      .filter(c => !c.isArchived)
      .filter(c => {
        if (!term) return true;
        return (
          c.name.toLowerCase().includes(term) ||
          c.key.toLowerCase().includes(term) ||
          (c.description ?? '').toLowerCase().includes(term) ||
          (c.categoryLabel ?? c.category ?? '').toLowerCase().includes(term)
        );
      });
    const byCategory = new Map<string, { label: string; items: SdComponentDef[] }>();
    for (const c of filtered) {
      const key = c.category || 'other';
      const group = byCategory.get(key) ?? { label: c.categoryLabel || c.category || 'Other', items: [] };
      group.items.push(c);
      byCategory.set(key, group);
    }
    return [...byCategory.entries()].sort((a, b) => a[1].label.localeCompare(b[1].label));
  }, [components, search]);

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border p-3">
        <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Component library</p>
        <div className="relative mt-2">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search components..."
            aria-label="Search components"
            className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-2 text-xs outline-none focus:border-primary"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {groups.length === 0 && (
          <p className="p-3 text-xs text-muted-foreground">No components match "{search}".</p>
        )}
        {groups.map(([category, group]) => {
          const isCollapsed = Boolean(collapsed[category]);
          const style = categoryStyle(category);
          return (
            <div key={category} className="mb-1.5">
              <button
                type="button"
                onClick={() => setCollapsed(prev => ({ ...prev, [category]: !prev[category] }))}
                className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                aria-expanded={!isCollapsed}
              >
                <span className="flex items-center gap-1.5">
                  {isCollapsed ? <ChevronRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                  {group.label}
                </span>
                <span className="rounded bg-slate-100 px-1.5 text-[10px] font-semibold text-slate-500">{group.items.length}</span>
              </button>
              {!isCollapsed && (
                <div className="mt-0.5 space-y-1">
                  {group.items.map(c => (
                    <div
                      key={c.key}
                      draggable={!readOnly}
                      onDragStart={event => {
                        if (readOnly) return;
                        event.dataTransfer.setData(COMPONENT_DRAG_MIME, c.key);
                        event.dataTransfer.setData('text/plain', c.key);
                        event.dataTransfer.effectAllowed = 'move';
                      }}
                      onClick={() => !readOnly && onAdd?.(c.key)}
                      title={`${c.description || c.name}${readOnly ? '' : '\nDrag onto the canvas'}`}
                      className={`flex items-start gap-2 rounded-lg border border-transparent p-1.5 text-left ${readOnly ? 'cursor-default' : 'cursor-grab hover:border-border hover:bg-slate-50 active:cursor-grabbing'}`}
                      data-testid={`sd-palette-${c.key}`}
                    >
                      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${style.tile}`}>
                        <ComponentIcon name={c.icon} className="h-3.5 w-3.5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-semibold text-slate-800">{c.name}</span>
                        <span className="block truncate text-[10px] text-slate-500">{c.description}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {!readOnly && (
        <div className="border-t border-border px-3 py-2 text-[10px] text-slate-500">
          Drag a component onto the canvas, or click it to add.
        </div>
      )}
    </div>
  );
}

export default ComponentPalette;
