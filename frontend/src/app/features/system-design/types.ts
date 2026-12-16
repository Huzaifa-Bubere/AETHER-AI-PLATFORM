export type SdDifficulty = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' | 'EXPERT';

export interface SdPropertyDef {
  key: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'select' | 'multiselect' | 'textarea';
  options?: string[];
  default?: unknown;
  required?: boolean;
  min?: number;
  max?: number;
  help?: string;
}

export interface SdHandleDef {
  id: string;
  label?: string;
}

export interface SdComponentDef {
  key: string;
  name: string;
  description: string;
  category: string;
  categoryLabel: string;
  icon: string;
  defaultConfig: Record<string, unknown>;
  propertySchema: SdPropertyDef[];
  inputHandles: SdHandleDef[];
  outputHandles: SdHandleDef[];
  supportedConnections: string[];
  version?: number;
  isActive?: boolean;
  isArchived?: boolean;
}

export interface DiagramNode {
  id: string;
  componentKey: string;
  label: string;
  position: { x: number; y: number };
  config: Record<string, unknown>;
  locked?: boolean;
}

export interface DiagramEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
  connectionType: string;
  label?: string;
  locked?: boolean;
}

export interface SdDiagram {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
}

export interface SdCheckDef {
  id: string;
  type: string;
  label?: string;
  weight?: number;
  hidden?: boolean;
  componentKey?: string;
  componentKeys?: string[];
  fromKey?: string;
  toKey?: string;
  connectionType?: string;
  property?: string;
  operator?: string;
  value?: unknown;
}

export interface SdCriterionConfig {
  key: string;
  label: string;
  maxMarks: number;
  checks: SdCheckDef[];
}

export interface SdEvaluationConfig {
  criteria: SdCriterionConfig[];
  requiredComponents: string[];
  optionalComponents: string[];
  forbiddenComponents: string[];
  requiredConnections: Array<{ from: string; to: string; type?: string }>;
  forbiddenConnections: Array<{ from: string; to: string; type?: string }>;
  requiredProperties: Array<{ componentKey: string; property: string; operator: string; value?: unknown }>;
  minComponents: number;
  maxComponents: number;
}

export interface SdHintDef {
  id: string;
  text: string;
  availableAfterMinutes: number;
  penaltyMarks: number;
}

export interface SdStarter {
  mode: string;
  label: string;
  diagram: SdDiagram;
  lockedNodeIds: string[];
  lockedEdgeIds: string[];
}

export interface AssessmentProgress {
  attemptsCount: number;
  completedCount: number;
  bestScore: { totalScore: number; maxMarks: number; percentage: number; attemptId: string } | null;
  averagePercentage: number | null;
  inProgressAttemptId: string | null;
  lastAttemptAt: string | null;
  lastStatus: string | null;
  progressStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
}

export interface UserAssessmentSummary {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  categoryLabel: string;
  difficulty: SdDifficulty;
  difficultyLabel: string;
  durationMinutes: number;
  maxMarks: number;
  tags: string[];
  starterMode: string;
  starterModeLabel: string;
  hintsCount: number;
  version: number;
  availableFrom: string | null;
  availableUntil: string | null;
  allowResubmission: boolean;
  reviewPreviousAttempts: boolean;
}

export interface AssessmentListing extends UserAssessmentSummary {
  progress: AssessmentProgress;
}

export interface PreviousAttemptSummary {
  id: string;
  attemptNumber: number;
  status: string;
  totalScore: number | null;
  maxMarks: number | null;
  percentage: number | null;
  timeSpentSeconds: number | null;
  startedAt: string;
  submittedAt: string | null;
}

export interface UserAssessmentDetail extends UserAssessmentSummary {
  problemStatement: string;
  functionalRequirements: string[];
  nonFunctionalRequirements: string[];
  constraints: string[];
  instructions: string[];
  expectedTraffic: string;
  expectedUsers: string;
  dataStorageRequirements: string;
  performanceConstraints: string;
  availabilityRequirements: string;
  designConstraints: string;
  hintsEnabled: boolean;
  starter: SdStarter;
  evaluationOverview: Array<{ key: string; label: string; maxMarks: number }>;
  hints: Array<{ id: string; availableAfterMinutes: number; penaltyMarks: number }>;
  previousAttempts: PreviousAttemptSummary[];
  progress: AssessmentProgress;
}

export interface AttemptHint {
  id: string;
  availableAfterMinutes: number;
  penaltyMarks: number;
  available: boolean;
  revealed: boolean;
  text?: string;
}

export interface AttemptAssessmentSummary {
  id: string;
  title: string;
  category: string;
  categoryLabel: string;
  difficulty: SdDifficulty;
  difficultyLabel: string;
  durationMinutes: number;
  maxMarks: number;
  allowResubmission: boolean;
  reviewPreviousAttempts: boolean;
  hintsEnabled: boolean;
}

export interface AttemptData {
  id: string;
  assessmentId: string;
  assessmentVersion: number;
  attemptNumber: number;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'EVALUATED' | 'ABANDONED';
  startedAt: string;
  lastSavedAt: string | null;
  submittedAt: string | null;
  expiresAt: string;
  serverTime: string;
  timeRemainingSeconds: number;
  timeLimitSeconds: number;
  timeSpentSeconds: number;
  architecture: SdDiagram;
  maxMarks: number;
  totalScore: number | null;
  percentage: number | null;
  revealedHints: Array<{ hintId: string; revealedAt: string; penaltyMarks: number }>;
  lockedNodeIds: string[];
  lockedEdgeIds: string[];
  assessment: AttemptAssessmentSummary;
  components: SdComponentDef[];
  hints: AttemptHint[];
}

export interface CheckResult {
  id: string;
  label: string;
  matched: boolean;
  weight: number;
}

export interface CriterionResult {
  key: string;
  label: string;
  maxMarks: number;
  awardedMarks: number;
  checks: CheckResult[];
}

export interface IssueItem {
  type: string;
  severity: 'error' | 'warning';
  message: string;
  nodeId?: string;
  edgeId?: string;
}

export interface ValidateResponse {
  valid: boolean;
  stats: Record<string, number>;
  issues: IssueItem[];
}

export interface AiFeedback {
  available: boolean;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  bottlenecks: string[];
  missingConsiderations: string[];
  suggestions: string[];
  alternatives: string[];
}

export interface EvaluationResult {
  engineVersion: string;
  criteria: CriterionResult[];
  rawScore: number;
  totalScore: number;
  maxMarks: number;
  percentage: number;
  hintPenalty: number;
  correctComponents: Array<{ key: string; name: string }>;
  missingComponents: Array<{ key: string; name: string }>;
  forbiddenComponents: Array<{ key: string; name: string }>;
  requiredConnectionsMissing: Array<{ from: string; to: string; type: string; label: string }>;
  forbiddenConnectionsPresent: Array<{ from: string; to: string; label: string }>;
  invalidConnections: Array<{ message: string }>;
  propertyIssues: IssueItem[];
  warnings: IssueItem[];
  ruleViolations: IssueItem[];
  stats: Record<string, number>;
  aiFeedback?: AiFeedback;
  evaluatedAt?: string;
}

export interface ResultData {
  attemptId: string;
  assessmentId: string;
  assessmentVersion: number;
  attemptNumber: number;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  timeSpentSeconds: number;
  timeLimitSeconds: number | null;
  assessment: (AttemptAssessmentSummary & { problemStatement?: string }) | null;
  evaluation: EvaluationResult;
  finalArchitecture: SdDiagram;
  components: SdComponentDef[];
  revealedHints: Array<{ hintId: string; revealedAt: string; penaltyMarks: number }>;
}

export interface HistoryAttempt {
  id: string;
  assessmentId: string | null;
  assessmentTitle: string;
  category: string | null;
  categoryLabel: string | null;
  difficulty: string | null;
  attemptNumber: number;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  timeSpentSeconds: number;
  totalScore: number | null;
  maxMarks: number | null;
  percentage: number | null;
  canReview: boolean;
}

export interface HistoryData {
  attempts: HistoryAttempt[];
  statistics: {
    totalAttempts: number;
    completedAttempts: number;
    averagePercentage: number | null;
    bestPercentage: number | null;
  };
}

// ── Admin types ──────────────────────────────────────────────────────────────

export interface AdminAssessment {
  _id: string;
  id?: string;
  slug: string;
  title: string;
  description: string;
  problemStatement: string;
  functionalRequirements: string[];
  nonFunctionalRequirements: string[];
  constraints: string[];
  instructions: string[];
  expectedTraffic: string;
  expectedUsers: string;
  dataStorageRequirements: string;
  performanceConstraints: string;
  availabilityRequirements: string;
  designConstraints: string;
  category: string;
  difficulty: string;
  tags: string[];
  durationMinutes: number;
  maxMarks: number;
  starter: SdStarter;
  allowedComponentKeys: string[];
  evaluationConfig: SdEvaluationConfig;
  hints: SdHintDef[];
  status: string;
  visibility: string;
  availableFrom: string | null;
  availableUntil: string | null;
  allowResubmission: boolean;
  reviewPreviousAttempts: boolean;
  hintsEnabled: boolean;
  aiFeedbackEnabled: boolean;
  version: number;
  attemptsCount?: number;
  evaluatedCount?: number;
  updatedAt?: string;
}

export interface AdminAttemptSummary {
  id: string;
  user: { id: string; email: string; name: string } | null;
  assessment: { id: string; title: string; category: string; difficulty: string } | null;
  assessmentVersion: number;
  attemptNumber: number;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  timeSpentSeconds: number;
  totalScore: number | null;
  maxMarks: number | null;
  percentage: number | null;
}

export interface AdminAttemptDetail {
  id: string;
  user: { id: string; email: string; name: string } | null;
  assessment: { id: string; title: string; category: string; difficulty: string; maxMarks: number } | null;
  attemptNumber: number;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  timeSpentSeconds: number;
  totalScore: number | null;
  maxMarks: number | null;
  percentage: number | null;
  architecture: SdDiagram;
  revealedHints: Array<{ hintId: string; penaltyMarks: number }>;
  evaluation: (EvaluationResult & { aiFeedback?: AiFeedback }) | null;
}

export interface AdminAnalytics {
  assessments: { total: number; published: number; draft: number; archived: number };
  attempts: {
    total: number;
    inProgress: number;
    submitted: number;
    evaluated: number;
    averagePercentage: number | null;
    averageScore: number | null;
    averageTimeSpentSeconds: number | null;
  };
  byAssessment: Array<{
    id: string;
    title: string;
    category: string;
    difficulty: string;
    status: string;
    attempts: number;
    evaluated: number;
    averagePercentage: number | null;
  }>;
}
