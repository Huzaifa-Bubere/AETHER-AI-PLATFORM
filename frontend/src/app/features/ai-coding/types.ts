export interface AcAssessmentCard {
  _id: string;
  title: string;
  description: string;
  category: string;
  difficulty: string;
  technologyStack: string[];
  stageCount: number;
  stageTypes: string[];
  totalDuration: number;
  totalMarks: number;
  stage1Marks: number;
  stage2Marks: number;
  attemptLimit: number;
  attemptsUsed: number;
  attemptsRemaining: number;
  bestScore: number | null;
  completionStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  activeAttemptId: string | null;
  availability: { available: boolean; reason: string };
  aiAssistancePolicy: { mode: string; label: string };
  durationBucket?: string[];
}

export interface AcStageView {
  stageType: 'repair' | 'feature';
  title: string;
  instructions: string;
  durationMinutes: number;
  marks: number;
  objectives: string[];
  visibleClues?: string[];
  acceptanceCriteria?: string[];
  requirements?: Array<{ requirementId: string; title: string; description: string; category: string; mandatory: boolean; validationCriteria: string }>;
  criteria?: Array<{ key: string; label: string; maxMarks: number }>;
}

export interface AcAttemptView {
  id: string;
  assessmentId: string;
  attemptNumber: number;
  workspaceId: string;
  currentStage: number;
  stageStatuses: Record<string, string>;
  status: string;
  startedAt: string;
  expiresAt: string;
  serverTime: string;
  timeRemainingSeconds: number;
  timeLimitSeconds: number;
  maxMarks: number;
  score: number | null;
  percentage: number | null;
  aiUsage: { count: number; limit: number; recordUsage: boolean };
  assessment: any;
  template: any;
  stageScores?: any;
}

export interface AcStageResponse {
  attempt: AcAttemptView;
  activeStage: AcStageView | null;
  stage1: AcStageView | null;
  stage2: AcStageView | null;
  stage2Enabled: boolean;
  awaitingApproval: boolean;
  transition: {
    mode: string;
    stage2Status: string;
    unlocked: boolean;
  };
}

export interface AcCommandResult {
  command: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
}

export interface AcPreviewStart {
  started: boolean;
  message: string;
  token?: string;
  previewPath?: string;
  port?: number;
}

export interface AcAiResponse {
  type: string;
  policy: string;
  policyLabel: string;
  answer: string;
  hints: string[];
  nextSteps: string[];
  usage: { used: number; limit: number };
  disclaimer: string;
}

export interface AcSubmitResponse {
  attempt: AcAttemptView;
  stage: number;
  final?: boolean;
  stage2Unlocked?: boolean;
  awaitingApproval?: boolean;
  alreadyEvaluated?: boolean;
  evaluation?: any;
  transition?: any;
  result?: any;
}
