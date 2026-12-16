import {
  CATEGORY_DEFAULT_CONNECTIONS,
  COMPONENT_CATEGORY_LABELS,
  CONNECTION_TARGET_CATEGORIES,
  CONNECTION_TYPE_KEYS,
  CONNECTION_TYPE_LABELS,
  LIMITS,
  PROPERTY_TYPES,
} from '../constants';

export interface ComponentDef {
  key: string;
  name: string;
  description?: string;
  category: string;
  categoryLabel?: string;
  icon?: string;
  defaultConfig?: Record<string, unknown>;
  propertySchema?: any[];
  inputHandles?: Array<{ id: string; label?: string }>;
  outputHandles?: Array<{ id: string; label?: string }>;
  supportedConnections?: string[];
  validationRules?: Record<string, unknown>;
  version?: number;
  isActive?: boolean;
  isArchived?: boolean;
}

export interface SdNode {
  id: string;
  componentKey: string;
  label: string;
  position: { x: number; y: number };
  config: Record<string, unknown>;
  locked?: boolean;
}

export interface SdEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
  connectionType: string;
  label?: string;
  locked?: boolean;
}

export interface SdArchitecture {
  nodes: SdNode[];
  edges: SdEdge[];
}

export interface DiagramIssue {
  type: string;
  severity: 'error' | 'warning';
  message: string;
  nodeId?: string;
  edgeId?: string;
}

export interface DiagramValidationResult {
  valid: boolean;
  errors: string[];
  warnings: DiagramIssue[];
  propertyIssues: DiagramIssue[];
  architecture: SdArchitecture;
}

const NODE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const EDGE_ID_RE = /^[A-Za-z0-9_:-]{1,80}$/;

export function toComponentMap(defs: any[]): Map<string, ComponentDef> {
  const map = new Map<string, ComponentDef>();
  for (const d of Array.isArray(defs) ? defs : []) {
    if (d && typeof d.key === 'string') map.set(d.key, d as ComponentDef);
  }
  return map;
}

export function supportedConnectionsFor(def: ComponentDef): string[] {
  if (Array.isArray(def.supportedConnections) && def.supportedConnections.length > 0) {
    return def.supportedConnections;
  }
  return CATEGORY_DEFAULT_CONNECTIONS[def.category] ?? CONNECTION_TYPE_KEYS;
}

/** Returns a human-readable error, or null when the connection is allowed. */
export function connectionValidationError(
  connectionType: string,
  sourceDef: ComponentDef | undefined,
  targetDef: ComponentDef | undefined,
): string | null {
  if (!CONNECTION_TYPE_KEYS.includes(connectionType)) {
    return `Unknown connection type "${connectionType}"`;
  }
  if (!sourceDef) return 'Source component is not defined';
  if (!targetDef) return 'Target component is not defined';
  const label = CONNECTION_TYPE_LABELS[connectionType] ?? connectionType;
  if (!supportedConnectionsFor(sourceDef).includes(connectionType)) {
    return `${sourceDef.name} cannot use ${label} connections`;
  }
  const allowedTargets = CONNECTION_TARGET_CATEGORIES[connectionType] ?? [];
  if (!allowedTargets.includes(targetDef.category)) {
    const targetLabel = COMPONENT_CATEGORY_LABELS[targetDef.category] ?? targetDef.category;
    return `${label} connections cannot target ${targetDef.name} (${targetLabel})`;
  }
  return null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function safeKey(key: string): boolean {
  return key.length > 0 && key.length <= 60 && !key.startsWith('$') && !key.includes('.') && !key.includes('__proto__');
}

/** Validate and coerce one property value against its schema definition. */
export function coerceProperty(
  prop: any,
  raw: unknown,
): { value: unknown; error: string | null } {
  const label = prop?.label || prop?.key || 'value';
  const type = prop?.type || 'string';
  if (raw === undefined) return { value: prop?.default, error: null };
  if (raw === null) return { value: prop?.default ?? null, error: null };

  if (type === 'number') {
    const num = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isFinite(num)) return { value: undefined, error: `${label} must be a number` };
    if (typeof prop.min === 'number' && num < prop.min) return { value: undefined, error: `${label} must be at least ${prop.min}` };
    if (typeof prop.max === 'number' && num > prop.max) return { value: undefined, error: `${label} must be at most ${prop.max}` };
    return { value: num, error: null };
  }
  if (type === 'boolean') {
    if (typeof raw !== 'boolean') return { value: undefined, error: `${label} must be true or false` };
    return { value: raw, error: null };
  }
  if (type === 'select') {
    const str = String(raw);
    const options: string[] = Array.isArray(prop.options) ? prop.options.map(String) : [];
    if (options.length && !options.includes(str)) {
      return { value: undefined, error: `${label} must be one of: ${options.join(', ')}` };
    }
    return { value: str, error: null };
  }
  if (type === 'multiselect') {
    if (!Array.isArray(raw)) return { value: undefined, error: `${label} must be a list` };
    const options: string[] = Array.isArray(prop.options) ? prop.options.map(String) : [];
    const values = raw.map(String);
    if (options.length && values.some(v => !options.includes(v))) {
      return { value: undefined, error: `${label} contains an unsupported option` };
    }
    return { value: values.slice(0, 20), error: null };
  }
  if (type === 'textarea') {
    return { value: String(raw).slice(0, 2000), error: null };
  }
  return { value: String(raw).slice(0, LIMITS.maxConfigValueLength), error: null };
}

export function sanitizeConfig(
  raw: unknown,
  propertySchema: any[] | undefined,
): { config: Record<string, unknown>; issues: DiagramIssue[] } {
  const issues: DiagramIssue[] = [];
  const config: Record<string, unknown> = {};
  const schema = Array.isArray(propertySchema) ? propertySchema : [];
  const input = isPlainObject(raw) ? raw : {};

  if (schema.length === 0) {
    let count = 0;
    for (const [key, value] of Object.entries(input)) {
      if (count >= LIMITS.maxConfigKeys) break;
      if (!safeKey(key)) continue;
      if (['string', 'number', 'boolean'].includes(typeof value)) {
        config[key] = typeof value === 'string' ? value.slice(0, LIMITS.maxConfigValueLength) : value;
        count += 1;
      } else if (Array.isArray(value)) {
        config[key] = value.slice(0, 20).filter(v => typeof v === 'string' || typeof v === 'number').map(String);
        count += 1;
      }
    }
    return { config, issues };
  }

  for (const prop of schema) {
    if (!prop || typeof prop.key !== 'string' || !safeKey(prop.key)) continue;
    const hasValue = Object.prototype.hasOwnProperty.call(input, prop.key);
    if (!hasValue) {
      if (prop.default !== undefined) config[prop.key] = prop.default;
      else if (prop.required) {
        issues.push({ type: 'CONFIG_REQUIRED', severity: 'warning', message: `${prop.label || prop.key} is required` });
      }
      continue;
    }
    const { value, error } = coerceProperty(prop, input[prop.key]);
    if (error) {
      issues.push({ type: 'CONFIG_INVALID', severity: 'warning', message: error });
      if (prop.default !== undefined) config[prop.key] = prop.default;
    } else if (value !== undefined) {
      config[prop.key] = value;
    }
  }
  return { config, issues };
}

export interface ValidateDiagramOptions {
  components: Map<string, ComponentDef>;
  allowedKeys?: string[];
  lockedNodeIds?: string[];
  lockedEdgeIds?: string[];
  /** Starter items that must keep their component type / endpoints when present. */
  lockedStarter?: {
    nodes?: Array<{ id: string; componentKey: string }>;
    edges?: Array<{ id: string; source: string; target: string; connectionType: string }>;
  };
  enforceAllowed?: boolean;
  maxNodes?: number;
  maxEdges?: number;
}

export function validateDiagram(raw: any, opts: ValidateDiagramOptions): DiagramValidationResult {
  const errors: string[] = [];
  const warnings: DiagramIssue[] = [];
  const propertyIssues: DiagramIssue[] = [];
  const maxNodes = opts.maxNodes ?? LIMITS.maxNodes;
  const maxEdges = opts.maxEdges ?? LIMITS.maxEdges;
  const lockedNodeIds = new Set(opts.lockedNodeIds ?? []);
  const lockedEdgeIds = new Set(opts.lockedEdgeIds ?? []);
  const enforceAllowed = opts.enforceAllowed !== false;
  const allowedKeys = (opts.allowedKeys ?? []).filter(Boolean);

  const rawNodes = isPlainObject(raw) && Array.isArray(raw.nodes) ? raw.nodes : [];
  const rawEdges = isPlainObject(raw) && Array.isArray(raw.edges) ? raw.edges : [];

  if (rawNodes.length > maxNodes) errors.push(`Too many components (${rawNodes.length}). Maximum is ${maxNodes}.`);
  if (rawEdges.length > maxEdges) errors.push(`Too many connections (${rawEdges.length}). Maximum is ${maxEdges}.`);

  const nodes: SdNode[] = [];
  const nodeIds = new Set<string>();
  const nodeById = new Map<string, SdNode>();

  for (const rawNode of rawNodes.slice(0, maxNodes)) {
    if (!isPlainObject(rawNode)) {
      errors.push('A component entry is malformed');
      continue;
    }
    const id = String(rawNode.id ?? '').trim();
    if (!NODE_ID_RE.test(id)) {
      errors.push(`Invalid component id "${id.slice(0, 40)}"`);
      continue;
    }
    if (nodeIds.has(id)) {
      errors.push(`Duplicate component id "${id}"`);
      continue;
    }
    const componentKey = String(rawNode.componentKey ?? '').trim();
    const def = opts.components.get(componentKey);
    if (!def || def.isArchived) {
      errors.push(`Unknown or archived component "${componentKey}"`);
      continue;
    }
    if (enforceAllowed && allowedKeys.length > 0 && !allowedKeys.includes(componentKey)) {
      errors.push(`Component "${def.name}" is not allowed in this assessment`);
      continue;
    }
    const pos = isPlainObject(rawNode.position) ? rawNode.position : {};
    const x = Number((pos as any).x);
    const y = Number((pos as any).y);
    const position = {
      x: Number.isFinite(x) ? Math.max(-5000, Math.min(5000, x)) : 0,
      y: Number.isFinite(y) ? Math.max(-5000, Math.min(5000, y)) : 0,
    };
    const label = String(rawNode.label ?? def.name ?? '').trim().slice(0, LIMITS.maxLabelLength) || def.name;
    const { config, issues } = sanitizeConfig(rawNode.config, def.propertySchema);
    for (const issue of issues) {
      propertyIssues.push({ ...issue, message: `${def.name}: ${issue.message}`, nodeId: id });
    }
    const locked = Boolean(rawNode.locked) || lockedNodeIds.has(id);
    const node: SdNode = { id, componentKey, label, position, config, locked };
    nodes.push(node);
    nodeIds.add(id);
    nodeById.set(id, node);
  }

  const edges: SdEdge[] = [];
  const edgeIds = new Set<string>();
  const edgeSeen = new Set<string>();

  for (const rawEdge of rawEdges.slice(0, maxEdges)) {
    if (!isPlainObject(rawEdge)) {
      errors.push('A connection entry is malformed');
      continue;
    }
    const id = String(rawEdge.id ?? '').trim();
    if (!EDGE_ID_RE.test(id)) {
      errors.push(`Invalid connection id "${id.slice(0, 40)}"`);
      continue;
    }
    if (edgeIds.has(id)) {
      errors.push(`Duplicate connection id "${id}"`);
      continue;
    }
    const source = String(rawEdge.source ?? '').trim();
    const target = String(rawEdge.target ?? '').trim();
    if (!nodeIds.has(source) || !nodeIds.has(target)) {
      errors.push('A connection references a component that does not exist');
      continue;
    }
    if (source === target) {
      errors.push('A component cannot connect to itself');
      continue;
    }
    const connectionType = String(rawEdge.connectionType ?? 'HTTP_API').trim();
    const sourceDef = opts.components.get(nodeById.get(source)!.componentKey);
    const targetDef = opts.components.get(nodeById.get(target)!.componentKey);
    const connError = connectionValidationError(connectionType, sourceDef, targetDef);
    if (connError) {
      errors.push(`Invalid connection: ${connError}`);
      continue;
    }
    const dedupeKey = `${source}|${target}|${connectionType}`;
    if (edgeSeen.has(dedupeKey)) {
      errors.push(`Duplicate connection between the same components`);
      continue;
    }
    edgeSeen.add(dedupeKey);
    const sourceHandle = rawEdge.sourceHandle ? String(rawEdge.sourceHandle).slice(0, 32) : undefined;
    const targetHandle = rawEdge.targetHandle ? String(rawEdge.targetHandle).slice(0, 32) : undefined;
    const label = rawEdge.label ? String(rawEdge.label).slice(0, 80) : undefined;
    const locked = Boolean(rawEdge.locked) || lockedEdgeIds.has(id);
    const edge: SdEdge = { id, source, target, connectionType, locked };
    if (sourceHandle) edge.sourceHandle = sourceHandle;
    if (targetHandle) edge.targetHandle = targetHandle;
    if (label) edge.label = label;
    edges.push(edge);
    edgeIds.add(id);
  }

  // Locked starter items must stay in the diagram.
  for (const lockedId of lockedNodeIds) {
    if (!nodeIds.has(lockedId)) {
      errors.push('A locked starter component was removed from the design');
      break;
    }
  }
  for (const lockedId of lockedEdgeIds) {
    if (!edgeIds.has(lockedId)) {
      errors.push('A locked starter connection was removed from the design');
      break;
    }
  }
  for (const lockedNode of opts.lockedStarter?.nodes ?? []) {
    const node = nodeById.get(lockedNode.id);
    if (node && node.componentKey !== lockedNode.componentKey) {
      errors.push('A locked starter component cannot change its type');
      break;
    }
  }
  for (const lockedEdge of opts.lockedStarter?.edges ?? []) {
    const edge = edges.find(e => e.id === lockedEdge.id);
    if (edge && (edge.source !== lockedEdge.source || edge.target !== lockedEdge.target || edge.connectionType !== lockedEdge.connectionType)) {
      errors.push('A locked starter connection cannot be changed');
      break;
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    propertyIssues,
    architecture: { nodes, edges },
  };
}

// ── Structural analysis ─────────────────────────────────────────────────────

const PRIMARY_DB_KEYS = ['sql-database', 'postgresql', 'mysql', 'mongodb', 'cassandra'];
const APP_SPOF_KEYS = ['application-server', 'microservice'];

export interface StructuralAnalysis {
  stats: {
    components: number;
    connections: number;
    unconnectedComponents: number;
    singlePointsOfFailure: number;
  };
  unconnected: Array<{ nodeId: string; label: string }>;
  singlePointsOfFailure: Array<{ nodeIds: string[]; componentKey: string; label: string }>;
  hasDataPath: boolean;
  hasCycle: boolean;
  warnings: DiagramIssue[];
}

export function analyzeStructure(
  architecture: SdArchitecture,
  components: Map<string, ComponentDef>,
): StructuralAnalysis {
  const nodes = architecture.nodes;
  const edges = architecture.edges;
  const nodeById = new Map(nodes.map(n => [n.id, n]));
  const degree = new Map<string, number>();
  const outAdj = new Map<string, string[]>();
  const undirected = new Map<string, string[]>();

  for (const n of nodes) {
    degree.set(n.id, 0);
    outAdj.set(n.id, []);
    undirected.set(n.id, []);
  }
  for (const e of edges) {
    if (!nodeById.has(e.source) || !nodeById.has(e.target)) continue;
    degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
    degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
    outAdj.get(e.source)!.push(e.target);
    undirected.get(e.source)!.push(e.target);
    undirected.get(e.target)!.push(e.source);
  }

  const unconnected = nodes
    .filter(n => (degree.get(n.id) ?? 0) === 0)
    .map(n => ({ nodeId: n.id, label: n.label }));

  const warnings: DiagramIssue[] = [];
  for (const item of unconnected) {
    warnings.push({
      type: 'UNCONNECTED_COMPONENT',
      severity: 'warning',
      message: `${item.label} is not connected to any other component`,
      nodeId: item.nodeId,
    });
  }

  // Single points of failure
  const byKey = new Map<string, SdNode[]>();
  for (const n of nodes) {
    const list = byKey.get(n.componentKey) ?? [];
    list.push(n);
    byKey.set(n.componentKey, list);
  }
  const singlePointsOfFailure: StructuralAnalysis['singlePointsOfFailure'] = [];
  const hasReplicaOrShard = byKey.has('read-replica') || byKey.has('db-sharding');
  for (const [key, list] of byKey.entries()) {
    const def = components.get(key);
    if (!def || list.length !== 1) continue;
    const isAppTier = APP_SPOF_KEYS.includes(key);
    const isPrimaryDb = PRIMARY_DB_KEYS.includes(key) && !hasReplicaOrShard;
    if (isAppTier || isPrimaryDb) {
      singlePointsOfFailure.push({ nodeIds: [list[0].id], componentKey: key, label: list[0].label });
      warnings.push({
        type: 'SINGLE_POINT_OF_FAILURE',
        severity: 'warning',
        message: `${list[0].label} is a single point of failure (only one instance)`,
        nodeId: list[0].id,
      });
    }
  }

  // Directed reachability from any client component to any database component.
  const clientIds = nodes.filter(n => components.get(n.componentKey)?.category === 'client').map(n => n.id);
  const dbIds = new Set(nodes.filter(n => components.get(n.componentKey)?.category === 'database').map(n => n.id));
  let hasDataPath = true;
  if (clientIds.length > 0 && dbIds.size > 0) {
    const visited = new Set<string>(clientIds);
    const queue = [...clientIds];
    let reachable = false;
    while (queue.length) {
      const current = queue.shift()!;
      if (dbIds.has(current)) {
        reachable = true;
        break;
      }
      for (const next of outAdj.get(current) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    hasDataPath = reachable;
    if (!hasDataPath) {
      warnings.push({
        type: 'MISSING_DATA_PATH',
        severity: 'warning',
        message: 'No directed data path connects a client to a database',
      });
    }
  }

  // Directed cycle detection
  const color = new Map<string, number>();
  let hasCycle = false;
  const dfs = (id: string): void => {
    color.set(id, 1);
    for (const next of outAdj.get(id) ?? []) {
      if (color.get(next) === 1) {
        hasCycle = true;
        return;
      }
      if (!color.get(next)) {
        dfs(next);
        if (hasCycle) return;
      }
    }
    color.set(id, 2);
  };
  for (const n of nodes) {
    if (!color.get(n.id)) dfs(n.id);
    if (hasCycle) break;
  }
  if (hasCycle) {
    warnings.push({
      type: 'CIRCULAR_DEPENDENCY',
      severity: 'warning',
      message: 'The diagram contains a circular dependency between components',
    });
  }

  return {
    stats: {
      components: nodes.length,
      connections: edges.length,
      unconnectedComponents: unconnected.length,
      singlePointsOfFailure: singlePointsOfFailure.length,
    },
    unconnected,
    singlePointsOfFailure,
    hasDataPath,
    hasCycle,
    warnings,
  };
}

/** Strip locked flags for the public starter preview if needed. */
export function emptyArchitecture(): SdArchitecture {
  return { nodes: [], edges: [] };
}

export function isValidPropertyType(type: unknown): boolean {
  return typeof type === 'string' && (PROPERTY_TYPES as readonly string[]).includes(type);
}
