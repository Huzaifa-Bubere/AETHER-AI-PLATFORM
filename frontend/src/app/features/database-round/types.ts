export interface DatabaseAssessmentCard {
  _id: string;
  title: string;
  description: string;
  category: string;
  assessmentType: 'QUERY' | 'OPTIMIZATION' | 'DESIGN' | 'NORMALIZATION';
  difficulty: string;
  databaseEngine: string;
  sqlDialect: string;
  durationMinutes: number;
  maxMarks: number;
  status?: string;
  version?: number;
  hiddenTestCount?: number;
  publicTestCount?: number;
  completed: boolean;
  bestScore: number | null;
  bestPercentage: number | null;
  previousAttempts: number;
  completedAttempts: number;
  inProgressAttemptId: string | null;
}

export interface DatabaseColumn {
  id?: string;
  name: string;
  type: string;
  primaryKey?: boolean;
  notNull?: boolean;
  unique?: boolean;
  defaultValue?: any;
  autoIncrement?: boolean;
  references?: { table: string; column?: string } | null;
}

export interface DatabaseTable {
  id?: string;
  name: string;
  columns: DatabaseColumn[];
  indexes?: Array<{ name?: string; columns: string[]; unique?: boolean }>;
  constraints?: string[];
  x?: number;
  y?: number;
}

export interface DatabaseRelationship {
  id?: string;
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn?: string;
  type?: string;
}

export interface VisualSchema {
  name?: string;
  tables: DatabaseTable[];
  relationships: DatabaseRelationship[];
}

export interface DatabaseAttempt {
  id: string;
  assessmentId: string;
  assessmentVersion: number;
  attemptNumber: number;
  status: string;
  query: string;
  queryTabs: Array<{ id: string; name: string; sql: string }>;
  activeTabId: string;
  queryHistory: any[];
  executionHistory: any[];
  visualSchema: VisualSchema;
  generatedDDL: string;
  ddlEdited: boolean;
  explanation: string;
  hintReveals: any[];
  startedAt: string;
  lastSavedAt: string | null;
  submittedAt: string | null;
  expiresAt: string;
  serverTime: string;
  timeRemainingSeconds: number;
  timeLimitSeconds: number;
  timeSpentSeconds: number;
  maxMarks: number;
  maxAttempts: number;
  runCount: number;
  assessment: any;
}

export interface QueryExecutionResult {
  id?: string;
  success: boolean;
  status?: string;
  columns: string[];
  rows: any[][];
  rowCount: number;
  truncated: boolean;
  maxRows?: number;
  affectedRows: number;
  durationMs: number;
  timedOut?: boolean;
  error?: string | null;
  engineVersion?: string;
}

export interface ExplainResult {
  success: boolean;
  error?: string;
  plan: Array<{ detail: string }>;
  analysis?: {
    fullScans: number;
    fullScanDetails: string[];
    indexUses: number;
    indexUseDetails: string[];
    indexedScans?: number;
    temporaryBTrees: number;
    note?: string;
  };
  durationMs?: number;
}
