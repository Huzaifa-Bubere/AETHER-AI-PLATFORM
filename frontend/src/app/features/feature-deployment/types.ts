export interface FdAssessmentCard {
  _id: string;
  title: string;
  description: string;
  requiredFeature: string;
  technologyStack: string[];
  difficulty: string;
  estimatedMinutes: number;
  durationMinutes: number;
  maxMarks: number;
  status: string;
  requirements?: any[];
}

export interface FdAssessmentDetail {
  assessment: any;
  template: any;
}

export interface FdAttemptFile {
  path: string;
  content: string;
}

export interface FdAttempt {
  id: string;
  workspaceId: string;
  status: string;
  files: FdAttemptFile[];
  startedAt: string;
  expiresAt: string;
  serverTime: string;
  timeRemainingSeconds: number;
  timeLimitSeconds: number;
  maxMarks: number;
  attemptNumber?: number;
  assessment: any;
  template: any;
}

export interface FdCommandResult {
  command: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
}

export interface FdPreviewStart {
  started: boolean;
  message: string;
  token?: string;
  previewPath?: string;
  port?: number;
}
