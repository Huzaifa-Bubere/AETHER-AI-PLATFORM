export interface DoAssessmentCard {
  _id: string;
  title: string;
  description: string;
  category: string;
  categoryLabel: string;
  difficulty: string;
  technologies: string[];
  requiredSkills: string[];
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
  aiAssistancePolicy: { mode: string; label: string };
  durationBucket?: string[];
}

export interface DoTaskView {
  taskId: string;
  order: number;
  title: string;
  description: string;
  taskType: string;
  category: string;
  categoryLabel: string;
  difficulty: string;
  scenario: string;
  instructions: string;
  objectives: string[];
  requiredTools: string[];
  expectedFinalState: string;
  hints: string[];
  marks: number;
  durationMinutes: number;
  dependencies: string[];
  visibleTests: Array<{ testName: string; testCategory: string; expectedResult: string; marks: number }>;
  hiddenTestCount: number;
  allowedTools: string[];
  status?: string;
}

export interface DoAttemptView {
  id: string;
  assessmentId: string;
  attemptNumber: number;
  workspaceId: string;
  environmentStatus: string;
  status: string;
  currentTask: string;
  taskStatuses: Record<string, string>;
  taskCount: number;
  startedAt: string;
  lastSavedAt?: string;
  expiresAt: string;
  serverTime: string;
  timeRemainingSeconds: number;
  timeLimitSeconds: number;
  maxMarks: number;
  score: number | null;
  percentage: number | null;
  commandCount: number;
  runCount: number;
  hintCount: number;
  terminalCwd: string;
  aiUsage: { count: number; limit: number; policy: string; policyLabel: string; recordUsage: boolean };
  assessment: any;
}

export interface DoAttemptResponse {
  attempt: DoAttemptView;
  currentTask: DoTaskView | null;
  tasks: Array<{ taskId: string; order: number; title: string; marks: number; category: string; categoryLabel: string; taskType: string; dependencies: string[]; status: string; hiddenTestCount: number; visibleTestCount: number; isCurrent: boolean }>;
  submissions: any[];
  recentExecutions: any[];
  meta: { currentOrder: number };
}

export interface DoTerminalResult {
  command: string;
  cwd: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  simulated: boolean;
  serverTime: string;
  timeRemainingSeconds: number;
  commandCount: number;
  note?: string;
}

export interface DoEnvironmentInfo {
  attemptId: string;
  workspaceId: string;
  status: string;
  alive?: boolean;
  fileCount?: number;
  cwd: string;
  environmentType: string;
  installedTools: string[];
  allowedCommands?: string[];
  simulatedCommands?: string[];
  networkPolicy?: any;
}

export interface DoCheckResponse {
  taskId: string;
  taskTitle: string;
  passed: boolean;
  passedCount: number;
  total: number;
  results: Array<{ id: string; title: string; testCategory: string; marks: number; passed: boolean; status: string; detail: string }>;
  note?: string;
}

export interface DoAiResponse {
  type: string;
  policy: string;
  policyLabel: string;
  answer: string;
  hints: string[];
  nextSteps: string[];
  usage: { used: number; limit: number };
  disclaimer: string;
}

export interface DoSubmitResponse {
  attempt: DoAttemptView;
  final: boolean;
  alreadyEvaluated?: boolean;
  evaluation?: any;
  taskResults?: any[];
  result?: any;
}
