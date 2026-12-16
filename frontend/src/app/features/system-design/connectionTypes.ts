import type { SdComponentDef } from './types';

export interface ConnectionTypeInfo {
  key: string;
  label: string;
  color: string;
}

export const CONNECTION_TYPES: ConnectionTypeInfo[] = [
  { key: 'HTTP_API', label: 'HTTP / API', color: '#3b82f6' },
  { key: 'DATABASE', label: 'Database', color: '#10b981' },
  { key: 'MESSAGE_EVENT', label: 'Message / Event', color: '#f59e0b' },
  { key: 'CACHE', label: 'Cache Access', color: '#ec4899' },
  { key: 'FILE_STORAGE', label: 'File / Storage', color: '#8b5cf6' },
  { key: 'INTERNAL_SERVICE', label: 'Internal Service', color: '#64748b' },
];

export const CONNECTION_TYPE_MAP: Record<string, ConnectionTypeInfo> = Object.fromEntries(
  CONNECTION_TYPES.map(t => [t.key, t]),
);

export const CONNECTION_TARGET_CATEGORIES: Record<string, string[]> = {
  HTTP_API: ['client', 'networking', 'application'],
  DATABASE: ['database'],
  CACHE: ['database'],
  MESSAGE_EVENT: ['messaging', 'application'],
  FILE_STORAGE: ['storage'],
  INTERNAL_SERVICE: ['networking', 'application', 'database', 'messaging', 'storage', 'monitoring', 'infrastructure'],
};

export const CATEGORY_DEFAULT_CONNECTIONS: Record<string, string[]> = {
  client: ['HTTP_API'],
  networking: ['HTTP_API', 'INTERNAL_SERVICE'],
  application: ['HTTP_API', 'DATABASE', 'CACHE', 'MESSAGE_EVENT', 'FILE_STORAGE', 'INTERNAL_SERVICE'],
  database: ['DATABASE', 'CACHE', 'INTERNAL_SERVICE'],
  messaging: ['MESSAGE_EVENT', 'INTERNAL_SERVICE'],
  storage: ['FILE_STORAGE', 'INTERNAL_SERVICE'],
  monitoring: ['INTERNAL_SERVICE', 'MESSAGE_EVENT'],
  infrastructure: ['INTERNAL_SERVICE', 'HTTP_API'],
};

export function supportedConnectionsFor(def: SdComponentDef): string[] {
  if (Array.isArray(def.supportedConnections) && def.supportedConnections.length > 0) return def.supportedConnections;
  return CATEGORY_DEFAULT_CONNECTIONS[def.category] ?? CONNECTION_TYPES.map(t => t.key);
}

/** Human-readable error, or null when the connection is allowed. */
export function connectionError(
  connectionType: string,
  sourceDef: SdComponentDef | undefined,
  targetDef: SdComponentDef | undefined,
): string | null {
  const info = CONNECTION_TYPE_MAP[connectionType];
  if (!info) return `Unknown connection type "${connectionType}"`;
  if (!sourceDef) return 'Source component is not defined';
  if (!targetDef) return 'Target component is not defined';
  if (!supportedConnectionsFor(sourceDef).includes(connectionType)) {
    return `${sourceDef.name} cannot use ${info.label} connections`;
  }
  const allowedTargets = CONNECTION_TARGET_CATEGORIES[connectionType] ?? [];
  if (!allowedTargets.includes(targetDef.category)) {
    return `${info.label} connections cannot target ${targetDef.name}`;
  }
  return null;
}

/** Pick the first connection type that is valid between two components. */
export function defaultConnectionType(sourceDef: SdComponentDef | undefined, targetDef: SdComponentDef | undefined): string | null {
  if (!sourceDef || !targetDef) return null;
  const supported = supportedConnectionsFor(sourceDef);
  const ordered = CONNECTION_TYPES.map(t => t.key).filter(k => supported.includes(k));
  for (const type of ordered) {
    if (!connectionError(type, sourceDef, targetDef)) return type;
  }
  return null;
}
