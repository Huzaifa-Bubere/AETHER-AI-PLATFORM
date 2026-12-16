import { AlertTriangle, CheckCircle2, CircleAlert, Info, Loader2, XCircle } from 'lucide-react';
import type { IssueItem, ValidateResponse } from '../types';

interface ValidationPanelProps {
  stats: { components: number; connections: number; unconnected: number };
  result: ValidateResponse | null;
  validating?: boolean;
  error?: string | null;
  onValidate?: () => void;
  disabled?: boolean;
  onFocusNode?: (nodeId: string) => void;
  onClose?: () => void;
}

const TYPE_LABELS: Record<string, string> = {
  MISSING_COMPONENT: 'Missing mandatory component',
  FORBIDDEN_COMPONENT: 'Disallowed component',
  MISSING_CONNECTION: 'Missing connection',
  FORBIDDEN_CONNECTION: 'Invalid connection',
  INVALID_DIAGRAM: 'Invalid diagram',
  INVALID_CONNECTION: 'Invalid connection',
  UNCONNECTED_COMPONENT: 'Unconnected component',
  SINGLE_POINT_OF_FAILURE: 'Single point of failure',
  MISSING_DATA_PATH: 'Missing data path',
  CIRCULAR_DEPENDENCY: 'Circular dependency',
  COMPONENT_COUNT: 'Component count',
  CONFIG_REQUIRED: 'Configuration error',
  CONFIG_INVALID: 'Configuration error',
  REQUIRED_PROPERTY: 'Configuration error',
  ARCHITECTURE_RULE: 'Architecture warning',
};

function IssueRow({ issue, onFocusNode }: { issue: IssueItem; onFocusNode?: (nodeId: string) => void }) {
  const isError = issue.severity === 'error';
  return (
    <li className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${isError ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
      {isError ? <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
      <div className="min-w-0">
        <span className="mr-1 font-bold">{TYPE_LABELS[issue.type] ?? issue.type}:</span>
        <span>{issue.message}</span>
        {issue.nodeId && onFocusNode && (
          <button type="button" onClick={() => onFocusNode(issue.nodeId!)} className="ml-2 underline hover:no-underline">
            locate
          </button>
        )}
      </div>
    </li>
  );
}

/** Bottom validation panel: statistics, server validation results and warnings. */
export function ValidationPanel({
  stats,
  result,
  validating = false,
  error,
  onValidate,
  disabled = false,
  onFocusNode,
  onClose,
}: ValidationPanelProps) {
  const issues = result?.issues ?? [];
  const errorCount = issues.filter(i => i.severity === 'error').length;
  const warningCount = issues.filter(i => i.severity === 'warning').length;
  const missing = issues.filter(i => i.type === 'MISSING_COMPONENT').length;
  const invalidConns = issues.filter(i => i.type === 'INVALID_CONNECTION' || i.type === 'INVALID_DIAGRAM' || i.type === 'FORBIDDEN_CONNECTION').length;
  const configErrors = issues.filter(i => i.type.startsWith('CONFIG') || i.type === 'REQUIRED_PROPERTY').length;

  return (
    <div className="border-t border-border bg-white" data-testid="sd-validation-panel">
      <div className="flex flex-wrap items-center gap-3 px-4 py-2">
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 text-primary" />
          <span className="text-xs font-bold text-slate-800">Design validation</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">{stats.components} components</span>
          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">{stats.connections} connections</span>
          <span className={`rounded-md px-2 py-0.5 font-semibold ${stats.unconnected > 0 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-50 text-emerald-700'}`}>
            {stats.unconnected} unconnected
          </span>
          {result && (
            <>
              <span className={`rounded-md px-2 py-0.5 font-semibold ${errorCount ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>{errorCount} errors</span>
              <span className={`rounded-md px-2 py-0.5 font-semibold ${warningCount ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>{warningCount} warnings</span>
              {missing > 0 && <span className="rounded-md bg-rose-50 px-2 py-0.5 font-semibold text-rose-700">{missing} missing mandatory</span>}
              {invalidConns > 0 && <span className="rounded-md bg-rose-50 px-2 py-0.5 font-semibold text-rose-700">{invalidConns} invalid connections</span>}
              {configErrors > 0 && <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">{configErrors} configuration errors</span>}
            </>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {onValidate && (
            <button
              type="button"
              onClick={onValidate}
              disabled={disabled || validating}
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/15 disabled:opacity-50"
            >
              {validating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              {validating ? 'Validating…' : 'Validate Design'}
            </button>
          )}
          {onClose && (
            <button type="button" onClick={onClose} className="text-[11px] text-slate-500 hover:text-slate-800" aria-label="Hide validation panel">
              Hide
            </button>
          )}
        </div>
      </div>
      {(error || result) && (
        <div className="max-h-36 overflow-y-auto border-t border-border/70 px-4 py-2">
          {error && (
            <div className="flex items-center gap-2 text-[11px] text-rose-700">
              <CircleAlert className="h-3.5 w-3.5" /> {error}
            </div>
          )}
          {result && result.issues.length === 0 && (
            <div className="flex items-center gap-2 text-[11px] text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> No issues found. Your design meets the configured rules.
            </div>
          )}
          {result && result.issues.length > 0 && (
            <ul className="space-y-1">
              {result.issues.map((issue, index) => (
                <IssueRow key={`${issue.type}-${index}`} issue={issue} onFocusNode={onFocusNode} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export default ValidationPanel;
