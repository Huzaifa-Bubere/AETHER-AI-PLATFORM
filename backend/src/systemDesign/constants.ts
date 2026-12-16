/**
 * AETHER System Design Round — shared constants.
 *
 * These are the only place the category, difficulty, connection-type and
 * component-category vocabularies are defined. Routes, evaluation and the
 * admin validation all read from here.
 */

export const SD_DIFFICULTIES = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'] as const;
export type SdDifficulty = (typeof SD_DIFFICULTIES)[number];

export const SD_CATEGORIES = [
  'HLD',
  'LLD',
  'DISTRIBUTED_SYSTEMS',
  'DATABASE_ARCHITECTURE',
  'MICROSERVICES',
  'CLOUD_ARCHITECTURE',
  'SCALABILITY_PERFORMANCE',
  'RELIABILITY_FAULT_TOLERANCE',
  'REAL_WORLD_SYSTEM_DESIGN',
] as const;

export const SD_CATEGORY_LABELS: Record<string, string> = {
  HLD: 'High-Level Design (HLD)',
  LLD: 'Low-Level Design (LLD)',
  DISTRIBUTED_SYSTEMS: 'Distributed Systems',
  DATABASE_ARCHITECTURE: 'Database Architecture',
  MICROSERVICES: 'Microservices',
  CLOUD_ARCHITECTURE: 'Cloud Architecture',
  SCALABILITY_PERFORMANCE: 'Scalability and Performance',
  RELIABILITY_FAULT_TOLERANCE: 'Reliability and Fault Tolerance',
  REAL_WORLD_SYSTEM_DESIGN: 'Real-World System Design',
};

export const SD_DIFFICULTY_LABELS: Record<string, string> = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
  EXPERT: 'Expert',
};

export const SD_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export const SD_STARTER_MODES = ['BLANK', 'PARTIAL', 'DEFECTIVE', 'IMPROVEMENT', 'EXTENSION'] as const;
export const SD_STARTER_MODE_LABELS: Record<string, string> = {
  BLANK: 'Blank Canvas',
  PARTIAL: 'Partial Architecture',
  DEFECTIVE: 'Existing Architecture with Defects',
  IMPROVEMENT: 'Architecture Improvement',
  EXTENSION: 'Architecture Extension',
};

export const COMPONENT_CATEGORIES: Array<{ key: string; label: string }> = [
  { key: 'client', label: 'Client and Entry Points' },
  { key: 'networking', label: 'Networking' },
  { key: 'application', label: 'Application Layer' },
  { key: 'database', label: 'Database' },
  { key: 'messaging', label: 'Messaging' },
  { key: 'storage', label: 'Storage' },
  { key: 'monitoring', label: 'Monitoring and Reliability' },
  { key: 'infrastructure', label: 'Infrastructure' },
];

export const COMPONENT_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  COMPONENT_CATEGORIES.map(c => [c.key, c.label]),
);

export const CONNECTION_TYPES: Array<{ key: string; label: string; color: string }> = [
  { key: 'HTTP_API', label: 'HTTP / API', color: '#3b82f6' },
  { key: 'DATABASE', label: 'Database', color: '#10b981' },
  { key: 'MESSAGE_EVENT', label: 'Message / Event', color: '#f59e0b' },
  { key: 'CACHE', label: 'Cache Access', color: '#ec4899' },
  { key: 'FILE_STORAGE', label: 'File / Storage', color: '#8b5cf6' },
  { key: 'INTERNAL_SERVICE', label: 'Internal Service', color: '#64748b' },
];

export const CONNECTION_TYPE_KEYS = CONNECTION_TYPES.map(c => c.key);
export const CONNECTION_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  CONNECTION_TYPES.map(c => [c.key, c.label]),
);

/** Allowed target categories for each connection type. */
export const CONNECTION_TARGET_CATEGORIES: Record<string, string[]> = {
  HTTP_API: ['client', 'networking', 'application'],
  DATABASE: ['database'],
  CACHE: ['database'],
  MESSAGE_EVENT: ['messaging', 'application'],
  FILE_STORAGE: ['storage'],
  INTERNAL_SERVICE: ['networking', 'application', 'database', 'messaging', 'storage', 'monitoring', 'infrastructure'],
};

/** Default outgoing connection types when a component definition does not list its own. */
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

export const LIMITS = {
  maxNodes: 200,
  maxEdges: 400,
  maxConfigKeys: 40,
  maxConfigValueLength: 500,
  maxLabelLength: 120,
  maxHints: 20,
  maxCriteria: 12,
  maxChecksPerCriterion: 25,
  maxRequirements: 30,
  maxStarterNodes: 120,
  maxStarterEdges: 240,
};

export const EVALUATION_ENGINE_VERSION = 'sd-eval-v1';

/** Standard evaluation criteria. Admins can rename or re-weight them. */
export const STANDARD_CRITERIA: Array<{ key: string; label: string; maxMarks: number }> = [
  { key: 'componentSelection', label: 'Correct component selection', maxMarks: 20 },
  { key: 'connections', label: 'Correct architecture connections', maxMarks: 20 },
  { key: 'scalability', label: 'Scalability', maxMarks: 20 },
  { key: 'reliability', label: 'Reliability and fault tolerance', maxMarks: 15 },
  { key: 'databaseDesign', label: 'Database design', maxMarks: 15 },
  { key: 'security', label: 'Security', maxMarks: 10 },
];

export const CHECK_TYPES = [
  'hasComponent',
  'hasAnyComponent',
  'noComponent',
  'componentCountAtLeast',
  'componentCountAtMost',
  'hasConnection',
  'noConnection',
  'hasConnectionType',
  'hasProperty',
  'noUnconnectedComponents',
  'hasDataPath',
  'noSinglePointOfFailure',
  'hasMinComponents',
  'maxTotalComponents',
] as const;

export const PROPERTY_TYPES = ['string', 'number', 'boolean', 'select', 'multiselect', 'textarea'] as const;

export const PROPERTY_OPERATORS = ['equals', 'notEquals', 'truthy', 'falsy', 'gte', 'lte', 'includes'] as const;

export const MAX_ATTEMPTS_PER_ASSESSMENT = 50;
