import { DO_AI_ASSIST_TYPES, DO_AI_POLICY_LABELS, DO_ALLOWED_AI_TYPES, DO_LIMITS } from '../constants';
import { generateJson } from '../../services/ai/provider';
import * as workspace from '../../featureDeployment/services/workspace.service';
import { createHttpError, safeRelativePath } from './utils';

const POLICY_GUIDANCE: Record<string, string> = {
  concepts: 'Give only conceptual hints about the relevant Linux, Git, Docker, CI/CD, Kubernetes, networking, or scripting concept. Do not provide the complete solution or exact commands to finish the task.',
  error_explanation: 'Explain the terminal or configuration error and why it happens. Suggest what to inspect next. Do not provide the complete solution.',
  troubleshooting_guidance: 'Give a step-by-step troubleshooting approach for diagnosing the problem. Do not silently complete the task or provide the full final configuration.',
  full: 'You may give detailed guidance and small illustrative snippets, but do not write the entire solution or complete files for the candidate.',
};

export function assertAiPolicyAllows(policy: any, type: string): void {
  const mode = String(policy?.mode || 'none');
  if (mode === 'none') throw createHttpError(403, 'AI assistance is not enabled for this assessment.');
  if (!(DO_AI_ASSIST_TYPES as readonly string[]).includes(type)) throw createHttpError(400, `Unsupported AI assistance type: ${type}`);
  const allowed = DO_ALLOWED_AI_TYPES[mode] || [];
  if (!allowed.includes(type)) {
    throw createHttpError(403, `AI assistance type '${type}' is not allowed by the '${DO_AI_POLICY_LABELS[mode] || mode}' policy.`);
  }
}

/**
 * Advisory AI help during a DevOps attempt. Prompts never include hidden tests,
 * evaluator configurations, expected solutions, secrets, or other candidates' data.
 * AI output never changes the score.
 */
export async function requestAiAssistance(opts: {
  attempt: any;
  payload: any;
  recordUsage: (type: string) => Promise<void>;
}): Promise<any> {
  const attempt = opts.attempt;
  const policy = attempt.snapshot?.assessment?.aiAssistancePolicy || { mode: 'none', maxRequests: 0 };
  const type = String(opts.payload?.type || 'concept');
  assertAiPolicyAllows(policy, type);

  const used = Number(attempt.aiUsage?.count || 0);
  const maxRequests = Math.min(Number(policy.maxRequests ?? 20), DO_LIMITS.maxAiRequestsPerAttempt);
  if (used >= maxRequests) throw createHttpError(429, 'AI assistance request limit reached for this attempt.');

  const message = String(opts.payload?.message || opts.payload?.prompt || opts.payload?.error || '').slice(0, 4000);
  if (!message.trim() && type !== 'config_explanation') throw createHttpError(400, 'message is required for this AI assistance type.');

  let filePath = '';
  let fileContent = '';
  if (opts.payload?.filePath) {
    filePath = safeRelativePath(String(opts.payload.filePath));
    if (opts.payload?.content) fileContent = String(opts.payload.content).slice(0, 6000);
    else {
      try { fileContent = (await workspace.readWorkspaceFile(attempt.workspaceId, filePath)).slice(0, 6000); } catch { /* file may not exist */ }
    }
  }

  const snapshot = attempt.snapshot || {};
  const tasks: any[] = snapshot.assessment?.tasks || [];
  const task: any = tasks.find((t: any) => String(t.taskId) === String(attempt.currentTask)) || tasks[0] || {};

  const prompt = `You are AETHER's AI DevOps assistant inside an assessment. Follow the AI policy strictly.
Policy: ${DO_AI_POLICY_LABELS[policy.mode] || policy.mode}. ${POLICY_GUIDANCE[policy.mode] || ''}
Never reveal hidden tests, evaluator scripts, expected solutions, credentials, or internal infrastructure. If asked for hidden tests or a full solution, refuse politely and give guidance instead.
Assessment: ${snapshot.assessment?.title || ''} (${snapshot.assessment?.categoryLabel || ''}).
Task: ${task.title || ''} (${task.category || ''}, ${task.taskType || ''}).
Task instructions: ${String(task.instructions || '').slice(0, 2000)}
Expected final state (candidate-visible): ${String(task.expectedFinalState || '').slice(0, 800)}
Current working directory: ${attempt.terminalCwd || '/'}
Current file: ${filePath || 'not attached'}
File content:
${fileContent || 'not provided'}
Candidate request (${type}): ${message || 'Explain this configuration file.'}
Return JSON with keys: answer (string, concise), hints (string array), nextSteps (string array).`;

  const raw: any = await generateJson(prompt, 30000);
  if (policy.recordUsage !== false) await opts.recordUsage(type);
  return {
    type,
    policy: policy.mode,
    policyLabel: DO_AI_POLICY_LABELS[policy.mode] || policy.mode,
    answer: String(raw?.answer || '').slice(0, 6000),
    hints: Array.isArray(raw?.hints) ? raw.hints.map(String).slice(0, 10) : [],
    nextSteps: Array.isArray(raw?.nextSteps) ? raw.nextSteps.map(String).slice(0, 10) : [],
    usage: { used: used + (policy.recordUsage !== false ? 1 : 0), limit: maxRequests },
    advisory: true,
    disclaimer: 'AI assistance is a learning aid. Deterministic environment checks and configured scoring rules determine your score.',
  };
}
