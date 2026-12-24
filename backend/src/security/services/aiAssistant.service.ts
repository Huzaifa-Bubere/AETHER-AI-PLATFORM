import { SEC_AI_ASSIST_TYPES, SEC_AI_POLICY_LABELS, SEC_ALLOWED_AI_TYPES, SEC_LIMITS } from '../constants';
import { generateJson } from '../../services/ai/provider';
import * as workspace from '../../featureDeployment/services/workspace.service';
import { createHttpError, safeRelativePath } from './utils';

const POLICY_GUIDANCE: Record<string, string> = {
  concepts: 'Give only conceptual hints. Do not provide corrected code or a complete fix.',
  vulnerability_explanation: 'Explain the vulnerability class and why the observed code pattern is risky. Do not provide a complete corrected file.',
  code_review: 'Review the code and point out likely weaknesses and improvements. Do not write the complete corrected file or complete solution.',
  full: 'You may give detailed debugging guidance and small illustrative snippets, but do not write the entire solution or complete files for the candidate.',
};

export function assertAiPolicyAllows(policy: any, type: string): void {
  const mode = String(policy?.mode || 'none');
  if (mode === 'none') throw createHttpError(403, 'AI assistance is not enabled for this assessment.');
  if (!(SEC_AI_ASSIST_TYPES as readonly string[]).includes(type)) throw createHttpError(400, `Unsupported AI assistance type: ${type}`);
  const allowed = SEC_ALLOWED_AI_TYPES[mode] || [];
  if (!allowed.includes(type)) {
    throw createHttpError(403, `AI assistance type '${type}' is not allowed by the '${SEC_AI_POLICY_LABELS[mode] || mode}' policy.`);
  }
}

/**
 * Ask the configured AI provider for advisory help during a Security Round attempt.
 * The prompt never includes hidden tests, expected remediation text, keyword lists,
 * secrets, or other candidates' data. AI output never changes the score.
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
  const maxRequests = Math.min(Number(policy.maxRequests ?? 20), SEC_LIMITS.maxAiRequestsPerAttempt);
  if (used >= maxRequests) throw createHttpError(429, 'AI assistance request limit reached for this attempt.');

  const message = String(opts.payload?.message || opts.payload?.prompt || opts.payload?.error || '').slice(0, 4000);
  if (!message.trim() && type !== 'code_review' && type !== 'findings_review') {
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
        code = (await workspace.readWorkspaceFile(attempt.workspaceId, filePath)).slice(0, 8000);
      } catch {
        // File may be missing after a reset. Continue with the message only.
      }
    }
  } else if (opts.payload?.code) {
    code = String(opts.payload.code).slice(0, 8000);
  }

  const snapshot = attempt.snapshot || {};
  const currentOrder = Number(attempt.currentTask || 1);
  const task: any = (snapshot.assessment?.tasks || []).find((t: any) => Number(t.order) === currentOrder) || {};
  const findings = Array.isArray(attempt.findings) ? attempt.findings.slice(0, 10) : [];

  const prompt = `You are AETHER's AI security assistant inside an assessment. Follow the assessment AI policy strictly.
Policy: ${SEC_AI_POLICY_LABELS[policy.mode] || policy.mode}. ${POLICY_GUIDANCE[policy.mode] || ''}
Never reveal hidden tests, expected solutions, or confidential remediation details. If asked for hidden tests or the complete solution, refuse politely and give guidance instead.
Assessment: ${snapshot.assessment?.title || ''} (${snapshot.assessment?.assessmentTypeLabel || ''}).
Task ${currentOrder}: ${task.title || ''}.
Vulnerability category: ${task.vulnerabilityCategory || ''}.
Task instructions: ${String(task.instructions || '').slice(0, 2000)}
Expected behavior: ${String(task.expectedBehavior || '').slice(0, 1000)}
Current file: ${filePath || 'not attached'}
Code context:
${code || 'not provided'}
Candidate findings: ${JSON.stringify(findings)}
Candidate request (${type}): ${message || 'Review the attached code or findings.'}
Return JSON with keys: answer (string, concise), hints (string array), nextSteps (string array).`;

  const raw: any = await generateJson(prompt, 30000);
  if (policy.recordUsage !== false) await opts.recordUsage(type);
  return {
    type,
    policy: policy.mode,
    policyLabel: SEC_AI_POLICY_LABELS[policy.mode] || policy.mode,
    answer: String(raw?.answer || '').slice(0, 6000),
    hints: Array.isArray(raw?.hints) ? raw.hints.map(String).slice(0, 10) : [],
    nextSteps: Array.isArray(raw?.nextSteps) ? raw.nextSteps.map(String).slice(0, 10) : [],
    usage: {
      used: used + (policy.recordUsage !== false ? 1 : 0),
      limit: maxRequests,
    },
    advisory: true,
    disclaimer: 'AI assistance is a learning aid. Deterministic security checks and configured scoring rules determine your score.',
  };
}
