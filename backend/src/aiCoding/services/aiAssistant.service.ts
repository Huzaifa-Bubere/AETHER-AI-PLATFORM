import { AC_AI_ASSIST_TYPES, AC_AI_POLICY_LABELS, AC_LIMITS } from '../constants';
import { generateJson } from '../../services/ai/provider';
import * as workspace from '../../featureDeployment/services/workspace.service';
import { createHttpError, safeRelativePath } from './utils';

const ALLOWED_TYPES_BY_POLICY: Record<string, string[]> = {
  none: [],
  concepts: ['concept', 'file_explanation'],
  error_explanation: ['error_explanation', 'file_explanation'],
  code_review: ['concept', 'error_explanation', 'file_explanation', 'code_review', 'edge_cases'],
  full: [...AC_AI_ASSIST_TYPES],
};

export function isAiTypeAllowed(policyMode: string, type: string): boolean {
  const allowed = ALLOWED_TYPES_BY_POLICY[String(policyMode || 'none')] || [];
  return allowed.includes(String(type));
}

export function assertAiPolicyAllows(policy: any, type: string): void {
  const mode = String(policy?.mode || 'none');
  if (mode === 'none') throw createHttpError(403, 'AI assistance is not enabled for this assessment.');
  if (!AC_AI_ASSIST_TYPES.includes(type as any)) throw createHttpError(400, `Unsupported AI assistance type: ${type}`);
  if (!isAiTypeAllowed(mode, type)) {
    throw createHttpError(403, `AI assistance type '${type}' is not allowed by the '${AC_AI_POLICY_LABELS[mode] || mode}' policy.`);
  }
}

const POLICY_GUIDANCE: Record<string, string> = {
  concepts: 'Give only conceptual hints and explanations of ideas. Do not give corrected code or complete implementations.',
  error_explanation: 'Explain the error message and why it happens. Suggest what area to inspect. Do not provide corrected code or the full fix.',
  code_review: 'Review the code and point out likely problems, edge cases, and improvements. Do not write the complete corrected file or feature.',
  full: 'You may give detailed debugging guidance and small illustrative snippets, but do not write the entire solution or complete files for the candidate.',
};

/**
 * Ask AETHER's configured AI provider for assistance during an attempt.
 * The prompt never includes hidden tests, expected solutions, secrets, or other
 * candidates' data. Hidden tests and defect internals are stripped from the
 * context passed to the model.
 */
export async function requestAiAssistance(opts: {
  userId: string;
  attempt: any;
  payload: any;
  recordUsage: (type: string) => Promise<void>;
}): Promise<any> {
  const attempt = opts.attempt;
  const policy = attempt.snapshot?.assessment?.aiAssistancePolicy || { mode: 'none', maxRequests: 0 };
  const type = String(opts.payload?.type || 'concept');
  assertAiPolicyAllows(policy, type);

  const used = Number(attempt.aiUsage?.count || 0);
  const maxRequests = Math.min(Number(policy.maxRequests ?? 20), AC_LIMITS.maxAiRequestsPerAttempt);
  if (used >= maxRequests) throw createHttpError(429, 'AI assistance request limit reached for this attempt.');

  const message = String(opts.payload?.message || opts.payload?.prompt || opts.payload?.error || '').slice(0, 4000);
  if (!message.trim() && type !== 'code_review' && type !== 'file_explanation') {
    throw createHttpError(400, 'message is required for this AI assistance type.');
  }

  let filePath = '';
  let code = '';
  if (opts.payload?.filePath) {
    filePath = safeRelativePath(String(opts.payload.filePath));
    if (opts.payload?.code) {
      code = String(opts.payload.code).slice(0, 8000);
    } else {
      try {
        const content = await workspace.readWorkspaceFile(attempt.workspaceId, filePath);
        code = content.slice(0, 8000);
      } catch {
        // File may be missing after a reset. Continue with the message only.
      }
    }
  } else if (opts.payload?.code) {
    code = String(opts.payload.code).slice(0, 8000);
  }

  const snapshot = attempt.snapshot || {};
  const stageMeta = (snapshot.assessment?.stages || []).find((s: any) => s.stageType === (attempt.currentStage === 2 ? 'feature' : 'repair')) || {};
  const stageInstructions = String(stageMeta.instructions || '').slice(0, 3000);
  const objectives = (stageMeta.objectives || []).slice(0, 10).join('; ');
  const techStack = (snapshot.assessment?.technologyStack || []).join(', ');

  const prompt = `You are AETHER's AI coding assistant inside an assessment. Follow the assessment AI policy strictly.
Policy: ${AC_AI_POLICY_LABELS[policy.mode] || policy.mode}. ${POLICY_GUIDANCE[policy.mode] || ''}
Never reveal hidden tests, expected solutions, or admin defect lists. If asked for hidden tests or complete solutions, refuse politely and give guidance instead.
Project: ${snapshot.assessment?.title || ''} (${techStack || 'software project'}).
Stage ${attempt.currentStage}: ${stageMeta.title || ''}.
Stage instructions: ${stageInstructions}
Stage objectives: ${objectives}
Current file: ${filePath || 'not attached'}
Code context:
${code || 'not provided'}
Candidate request (${type}): ${message || 'Review the attached code.'}
Return JSON with keys: answer (string, concise), hints (string array), nextSteps (string array).`;

  const raw: any = await generateJson(prompt, 30000);
  if (policy.recordUsage !== false) {
    await opts.recordUsage(type);
  }
  return {
    type,
    policy: policy.mode,
    policyLabel: AC_AI_POLICY_LABELS[policy.mode] || policy.mode,
    answer: String(raw?.answer || '').slice(0, 6000),
    hints: Array.isArray(raw?.hints) ? raw.hints.map(String).slice(0, 10) : [],
    nextSteps: Array.isArray(raw?.nextSteps) ? raw.nextSteps.map(String).slice(0, 10) : [],
    usage: {
      used: used + (policy.recordUsage !== false ? 1 : 0),
      limit: maxRequests,
    },
    disclaimer: 'AI assistance is a learning aid. Tests and deterministic checks determine your score.',
  };
}
