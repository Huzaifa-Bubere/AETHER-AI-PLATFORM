export interface SecAssessmentCard {
  _id: string;
  title: string;
  description: string;
  category: string;
  categoryLabel: string;
  difficulty: string;
  assessmentType: string;
  assessmentTypeLabel: string;
  supportedLanguages: string[];
  taskCount: number;
  testCount: number;
  durationMinutes: number;
  totalMarks: number;
  attemptLimit: number;
  attemptsUsed: number;
  attemptsRemaining: number;
  bestScore: number | null;
  completionStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  activeAttemptId: string | null;
  availability: { available: boolean; reason: string };
  findingsRequired: boolean;
  aiAssistancePolicy: { mode: string; label: string };
  durationBucket?: string[];
}

export interface SecFinding {
  vulnerabilityCategory: string;
  affectedFile: string;
  affectedLocation: string;
  rootCause: string;
  securityImpact: string;
  proposedRemediation: string;
}

export interface SecTaskView {
  taskId: string;
  order: number;
  title: string;
  description: string;
  vulnerabilityCategory: string;
  vulnerabilityType: string;
  riskLevel: string;
  difficulty: string;
  programmingLanguage: string;
  instructions: string;
  expectedBehavior: string;
  hints: string[];
  marks: number;
  timeAllocationMinutes: number;
  findingsRequired: boolean;
  vulnerability: { category: string; type: string; riskLevel: string };
  visibleTests: Array<{ testName: string; testCategory: string; path: string; expectedResult: string }>;
  hiddenTestCount: number;
  commands: { buildCommand: string; testCommand: string; securityCheckCommand: string; regressionCommand: string };
  allowedTools: string[];
  submissionRequirements: string[];
}

export interface SecAttemptView {
  id: string;
  assessmentId: string;
  attemptNumber: number;
  workspaceId: string;
  status: string;
  currentTask: number;
  taskStatuses: Record<string, string>;
  taskCount: number;
  startedAt: string;
  expiresAt: string;
  serverTime: string;
  timeRemainingSeconds: number;
  timeLimitSeconds: number;
  maxMarks: number;
  score: number | null;
  percentage: number | null;
  aiUsage: { count: number; limit: number; recordUsage: boolean };
  findings: SecFinding[];
  assessment: any;
}

export interface SecAttemptResponse {
  attempt: SecAttemptView;
  currentTask: SecTaskView | null;
  tasks: Array<{ taskId: string; order: number; title: string; marks: number; vulnerabilityCategory: string; status: string }>;
  submissions: any[];
}

export interface SecCommandResult {
  command: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
}

export interface SecSecurityCheckResponse {
  passed: boolean;
  markers: Array<{ id: string; status: string }>;
  checks: Array<{ id: string; title: string; passed: boolean; status: string }>;
  result: SecCommandResult;
  note?: string;
}

export interface SecAiResponse {
  type: string;
  policy: string;
  policyLabel: string;
  answer: string;
  hints: string[];
  nextSteps: string[];
  usage: { used: number; limit: number };
  disclaimer: string;
}

export interface SecSubmitResponse {
  attempt: SecAttemptView;
  taskOrder: number;
  final: boolean;
  nextTaskOrder?: number;
  alreadyEvaluated?: boolean;
  evaluation?: any;
  result?: any;
}
