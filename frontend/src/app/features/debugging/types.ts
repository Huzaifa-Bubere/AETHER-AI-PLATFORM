export type DebuggingDifficulty = 'Easy' | 'Medium' | 'Hard' | 'Expert';

export interface DebuggingTemplateFile {
  name: string;
  content: string;
  isEntry: boolean;
}

export interface DebuggingLanguageTemplate {
  language: string;
  label: string;
  monaco: string;
  runtimeVersion: string;
  entryPoint: string;
  starterCodeVersion: number;
  files: DebuggingTemplateFile[];
}

export interface PublicTestCase {
  id: string;
  index: number;
  label: string;
  group: string;
  input: string;
  expectedOutput: string;
  weight: number;
}

export interface AttemptProgress {
  attemptsCount: number;
  completedCount: number;
  bestScore: { score: number; maxMarks: number; percentage: number; attemptId: string } | null;
  inProgressAttemptId: string | null;
  lastAttemptAt: string | null;
  lastStatus: string | null;
  progressStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
}

export interface DebuggingProblemCard {
  id: string;
  title: string;
  slug: string;
  shortDescription: string;
  difficulty: DebuggingDifficulty;
  category: string;
  topic: string;
  tags: string[];
  problemType: string;
  languages: string[];
  estimatedMinutes: number;
  durationMinutes: number;
  maxMarks: number;
  maxAttempts: number;
  bugCount: number | null;
  bugCategories: string[];
  version: number;
  progress: AttemptProgress;
}

export interface DebuggingHintMeta {
  index: number;
  hintId: string;
  order: number;
  availableAfterMinutes: number;
  penaltyMarks: number;
}

export interface DebuggingProblemDetail {
  id: string;
  title: string;
  slug: string;
  shortDescription: string;
  problemStatement: string;
  expectedBehavior: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string[];
  instructions: string[];
  examples: Array<{ input: string; output: string; explanation?: string }>;
  difficulty: DebuggingDifficulty;
  category: string;
  topic: string;
  tags: string[];
  problemType: string;
  estimatedMinutes: number;
  durationMinutes: number;
  maxMarks: number;
  maxAttempts: number;
  version: number;
  languages: Array<{ key: string; label: string; monaco: string; runtimeVersion: string; entryPoint: string }>;
  templates: DebuggingLanguageTemplate[];
  publicTestCases: PublicTestCase[];
  hintsEnabled: boolean;
  hints: DebuggingHintMeta[];
  bugCount: number | null;
  bugCategories: string[];
  availableFrom: string | null;
  availableUntil: string | null;
  progress: AttemptProgress | null;
}

export interface ProblemFilters {
  difficulties: string[];
  topics: string[];
  languages: Array<{ key: string; label: string }>;
}

export interface DebuggingListingResponse {
  problems: DebuggingProblemCard[];
  filters: ProblemFilters;
  statistics: {
    totalProblems: number;
    attemptedProblems: number;
    completedProblems: number;
    totalAttempts: number;
    averagePercentage: number | null;
    bestPercentage: number | null;
  };
}

export interface AttemptHint {
  index: number;
  hintId: string;
  order: number;
  availableAfterMinutes: number;
  penaltyMarks: number;
  revealed: boolean;
  available: boolean;
  text?: string;
}

export interface AttemptDraft {
  language: string;
  sourceCode: string;
  files: Array<{ name: string; content: string }>;
  updatedAt?: string;
}

export interface AttemptProblem {
  id: string;
  title: string;
  shortDescription: string;
  problemStatement: string;
  expectedBehavior: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string[];
  instructions: string[];
  examples: Array<{ input: string; output: string; explanation?: string }>;
  difficulty: DebuggingDifficulty;
  category: string;
  topic: string;
  tags: string[];
  problemType: string;
  estimatedMinutes: number;
  durationMinutes: number;
  maxMarks: number;
  bugCount: number | null;
  bugCategories: string[];
  templates: DebuggingLanguageTemplate[];
  publicTestCases: PublicTestCase[];
}

export interface DebuggingAttempt {
  id: string;
  problemId: string;
  problemVersion: number;
  attemptNumber: number;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'EVALUATED' | 'ABANDONED';
  language: string;
  sourceCode: string;
  files: Array<{ name: string; content: string }>;
  drafts: AttemptDraft[];
  startedAt: string;
  lastSavedAt: string | null;
  submittedAt: string | null;
  expiresAt: string;
  serverTime: string;
  timeRemainingSeconds: number;
  timeLimitSeconds: number;
  timeSpentSeconds: number;
  maxMarks: number;
  score: number | null;
  percentage: number | null;
  runCount: number;
  runLimit: number;
  hints: AttemptHint[];
  evaluationId: string | null;
  problem: AttemptProblem;
}

export interface RunTestResult {
  index: number;
  label: string;
  group: string;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  passed: boolean;
  status: string;
  error: string;
  runtimeMs: number;
  memoryKb: number | null;
}

export interface RunCodeResponse {
  results: RunTestResult[];
  summary: { passed: number; total: number; compileStatus: string; runtimeStatus: string };
  runCount: number;
  runLimit: number;
  executionId: string;
}

export interface CriterionScore {
  key: string;
  label: string;
  earned: number;
  maxMarks: number;
  detail: string;
}

export interface AiFeedback {
  available: boolean;
  reason?: string;
  summary: string;
  originalBugs: string[];
  whatYouFixed: string[];
  remainingIssues: string[];
  alternativeFixes: string[];
  qualitySuggestions: string[];
  improvementSuggestions: string[];
}

export interface HiddenTestResult {
  index: number;
  label: string;
  group: string;
  visibility: 'hidden';
  passed: boolean;
  status: string;
  runtimeMs: number;
  memoryKb: number | null;
}

export interface ResultData {
  attemptId: string;
  problemId: string;
  title: string;
  shortDescription: string;
  difficulty: DebuggingDifficulty;
  category: string;
  topic: string;
  problemType: string;
  language: string;
  languageLabel: string;
  attemptNumber: number;
  status: string;
  submittedAt: string;
  timeTakenSeconds: number;
  timeLimitMinutes: number;
  score: number;
  maxMarks: number;
  percentage: number;
  passed: boolean;
  compilationStatus: string;
  runtimeStatus: string;
  performance: { avgRuntimeMs: number; maxRuntimeMs: number; maxMemoryKb: number | null; timeLimitMs: number };
  testSummary: {
    total: number;
    passed: number;
    failed: number;
    publicTotal: number;
    publicPassed: number;
    hiddenTotal: number;
    hiddenPassed: number;
  };
  hintPenalty: number;
  evaluationBreakdown: CriterionScore[];
  codeQuality: { scorePercent: number; notes: string[]; metrics: Record<string, unknown> };
  aiFeedback: AiFeedback;
  evaluationEngineVersion: string;
  visibleTestResults: RunTestResult[];
  hiddenTestResults: HiddenTestResult[];
  hiddenSummary: { total: number; passed: number };
  originalBuggyCode: string | null;
  userCode: string | null;
  bugs: Array<{
    bugId: string;
    category: string;
    severity: string;
    description: string;
    expectedCorrection: string;
    file: string;
    lineStart: number;
    lineEnd: number;
  }>;
  bugCount: number | null;
  referenceSolution: { language: string; code: string } | null;
  hints: Array<{ hintId: string; order: number; text: string; penaltyMarks: number }>;
  disclosure: {
    showBuggyCodeAfterSubmit: boolean;
    showUserCodeAfterSubmit: boolean;
    showBugDescriptionsAfterSubmit: boolean;
    showReferenceSolutionAfterSubmit: boolean;
  };
  autoSubmitted?: boolean;
}

export interface HistoryAttempt {
  attemptId: string;
  problemId: string;
  title: string;
  difficulty: string;
  category: string;
  language: string;
  attemptNumber: number;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  score: number | null;
  maxMarks: number;
  percentage: number | null;
  timeSpentSeconds: number;
}

export interface HistoryResponse {
  attempts: HistoryAttempt[];
  statistics: {
    totalAttempts: number;
    completedAttempts: number;
    averagePercentage: number | null;
    bestPercentage: number | null;
  };
}

// ── Admin types ──────────────────────────────────────────────────────────────

export interface AdminTestCase {
  _id?: string;
  label: string;
  group: 'normal' | 'edge' | 'boundary' | 'performance' | 'custom';
  visibility: 'public' | 'hidden';
  input: string;
  expectedOutput: string;
  validationMode: 'exact' | 'json' | 'custom';
  customValidator?: string;
  weight: number;
  timeoutMs: number;
}

export interface AdminBug {
  bugId: string;
  category: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  internalExplanation: string;
  file: string;
  lineStart: number;
  lineEnd: number;
  expectedCorrection: string;
  marks: number;
}

export interface AdminHint {
  hintId: string;
  order: number;
  text: string;
  availableAfterMinutes: number;
  penaltyMarks: number;
  isActive: boolean;
}

export interface AdminEvaluationConfig {
  criteria: Array<{ key: string; label: string; maxMarks: number }>;
  maxMarks: number;
  hintsEnabled: boolean;
  hintPenaltyMarks: number;
  hintsVisibleAfterSubmission: boolean;
  showBugCount: boolean;
  showBugCategories: boolean;
  showBuggyCodeAfterSubmit: boolean;
  showUserCodeAfterSubmit: boolean;
  showBugDescriptionsAfterSubmit: boolean;
  showReferenceSolutionAfterSubmit: boolean;
  aiFeedbackEnabled: boolean;
  runLimit: number;
  timeoutMs: number;
  maxSourceBytes: number;
  passingPercentage: number;
  responseTimeoutMs: number;
}

export interface AdminProblem {
  _id: string;
  title: string;
  slug: string;
  shortDescription: string;
  problemStatement: string;
  expectedBehavior: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string[];
  instructions: string[];
  examples: Array<{ input: string; output: string; explanation?: string }>;
  difficulty: DebuggingDifficulty;
  category: string;
  tags: string[];
  problemType: string;
  supportedLanguages: string[];
  languageTemplates: Array<{
    language: string;
    runtimeVersion: string;
    entryPoint: string;
    starterCodeVersion: number;
    files: Array<{ name: string; content: string; isEntry: boolean }>;
    referenceSolution: string;
  }>;
  testCases: AdminTestCase[];
  bugConfig: { showCount: boolean; bugs: AdminBug[] };
  evaluationConfig: AdminEvaluationConfig;
  hints: AdminHint[];
  estimatedMinutes: number;
  durationMinutes: number;
  maxMarks: number;
  maxAttempts: number;
  isPublished: boolean;
  archived: boolean;
  visibility: 'PUBLIC' | 'HIDDEN';
  availableFrom: string | null;
  availableUntil: string | null;
  version: number;
  attemptsCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminAttemptSummary {
  id: string;
  userId: string;
  problemId: string;
  title: string;
  difficulty: string;
  category: string;
  problemVersion: number;
  attemptNumber: number;
  language: string;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  score: number | null;
  maxMarks: number;
  percentage: number | null;
  timeSpentSeconds: number;
  runCount: number;
}

export interface AdminAttemptDetail {
  id: string;
  userId: string;
  problemId: string;
  problemVersion: number;
  attemptNumber: number;
  status: string;
  language: string;
  sourceCode: string;
  files: Array<{ name: string; content: string }>;
  startedAt: string;
  lastSavedAt: string | null;
  submittedAt: string | null;
  expiresAt: string;
  timeSpentSeconds: number;
  runCount: number;
  revealedHints: Array<{ hintIndex: number; hintId: string; penaltyMarks: number; revealedAt: string }>;
  score: number | null;
  maxMarks: number;
  percentage: number | null;
  snapshotProblem: {
    title: string;
    difficulty: string;
    category: string;
    problemType: string;
    durationMinutes?: number;
    evaluationConfig: AdminEvaluationConfig;
    bugConfig: { bugs: AdminBug[] };
    languageTemplates: Array<{ language: string; files: Array<{ name: string; content: string }>; referenceSolution?: string }>;
  };
  evaluation: {
    engineVersion: string;
    compilationStatus: string;
    runtimeStatus: string;
    testSummary: Record<string, number>;
    testResults: Array<{
      index: number;
      label: string;
      group: string;
      visibility: string;
      passed: boolean;
      status: string;
      input: string;
      expectedOutput: string;
      actualOutput: string;
      error: string;
      runtimeMs: number;
      memoryKb: number | null;
    }>;
    criterionScores: CriterionScore[];
    performance: { avgRuntimeMs: number; maxRuntimeMs: number; maxMemoryKb: number | null; timeLimitMs: number };
    codeQuality: { scorePercent: number; notes: string[] };
    hintPenalty: number;
    aiFeedback: AiFeedback;
    finalScore: number;
    maxMarks: number;
    percentage: number;
    passed: boolean;
    evaluatedAt: string;
  } | null;
}

export interface AdminAnalytics {
  totals: {
    totalProblems: number;
    publishedProblems: number;
    archivedProblems: number;
    totalAttempts: number;
    completedAttempts: number;
    inProgressAttempts: number;
    completionRate: number | null;
    averageScorePercentage: number | null;
    averageScore: number | null;
    averageTimeSeconds: number | null;
    evaluationCount: number;
  };
  mostDifficult: Array<{ id: string; title: string; averagePercentage: number | null; attempts: number }>;
  mostFailed: Array<{ id: string; title: string; passRate: number | null; attempts: number }>;
  byLanguage: Array<{ language: string; label: string; attempts: number; averagePercentage: number | null }>;
  byTopic: Array<{ topic: string; attempts: number; averagePercentage: number | null }>;
  byUser: Array<{ userId: string; attempts: number; completed: number; averagePercentage: number | null; averageTimeSeconds: number | null }>;
  testCaseStats: Array<{ visibility: string; group: string; passed: number; failed: number; total: number }>;
  problems: Array<{
    id: string;
    title: string;
    difficulty: string;
    category: string;
    isPublished: boolean;
    attempts: number;
    completed: number;
    averagePercentage: number | null;
    passRate: number | null;
  }>;
}
