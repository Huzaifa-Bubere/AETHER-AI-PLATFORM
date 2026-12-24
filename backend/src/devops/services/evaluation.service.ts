import { promises as fs } from 'fs';
import path from 'path';
import * as workspace from '../../featureDeployment/services/workspace.service';
import { generateJson } from '../../services/ai/provider';
import { DO_DEFAULT_CRITERIA, DO_EVALUATION_ENGINE_VERSION } from '../constants';
import * as execution from './execution.service';
import { clamp, createHttpError, parseMarkers, round2, safeRelativePath } from './utils';

const EVAL_COMMANDS = ['node', 'bash', 'sh', 'python', 'python3', 'git'];

export interface CheckOutcome {
  type: string;
  passed: boolean;
  detail: string;
}

async function readText(evalId: string, filePath: string): Promise<string | null> {
  try { return await workspace.readWorkspaceFile(evalId, safeRelativePath(filePath)); } catch { return null; }
}

async function runEvalCommand(evalId: string, command: string, allowed: string[] = EVAL_COMMANDS, timeoutMs = 30000) {
  const parts = String(command || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { exitCode: 1, stdout: '', stderr: 'empty command', timedOut: false };
  try {
    const r = await workspace.runWorkspaceCommand(evalId, parts[0], parts.slice(1), {
      allowedCommands: allowed.length > 0 ? allowed : EVAL_COMMANDS,
      timeoutMs,
      installPolicy: 'disabled',
    });
    return r;
  } catch (err: any) {
    return { exitCode: null as number | null, stdout: '', stderr: err?.message || 'command failed', timedOut: false };
  }
}

function normalizeMode(value: any): string {
  const s = String(value ?? '').trim().replace(/^0o/, '');
  if (/^[0-7]{3,4}$/.test(s)) return s.slice(-3);
  return s;
}

async function actualMode(evalId: string, rel: string): Promise<string> {
  try {
    const full = path.join(workspace.workspaceDir(evalId), rel);
    const st = await fs.stat(full);
    return (st.mode & 0o777).toString(8).padStart(3, '0');
  } catch {
    return '';
  }
}

function includesCI(haystack: string, needle: string): boolean {
  return String(haystack || '').toLowerCase().includes(String(needle || '').toLowerCase());
}

async function evaluateCheck(evalId: string, meta: any, check: any, allowed: string[]): Promise<CheckOutcome> {
  const type = String(check?.type || '').trim();
  const fail = (detail: string): CheckOutcome => ({ type, passed: false, detail });
  const pass = (detail: string): CheckOutcome => ({ type, passed: true, detail });
  try {
    switch (type) {
      case 'path_exists': {
        const rel = safeRelativePath(String(check.path || ''));
        const full = path.join(workspace.workspaceDir(evalId), rel);
        const st = await fs.stat(full).catch(() => null);
        if (!st) return fail(`Expected path does not exist: ${rel}`);
        if (check.kind === 'file' && !st.isFile()) return fail(`Expected a file: ${rel}`);
        if (check.kind === 'dir' && !st.isDirectory()) return fail(`Expected a directory: ${rel}`);
        return pass(`Path exists: ${rel}`);
      }
      case 'path_absent': {
        const rel = safeRelativePath(String(check.path || ''));
        const full = path.join(workspace.workspaceDir(evalId), rel);
        const exists = await fs.stat(full).then(() => true).catch(() => false);
        return exists ? fail(`Path should not exist: ${rel}`) : pass(`Path removed: ${rel}`);
      }
      case 'file_exists': {
        const rel = safeRelativePath(String(check.path || ''));
        const content = await readText(evalId, rel);
        return content !== null ? pass(`File exists: ${rel}`) : fail(`Missing file: ${rel}`);
      }
      case 'file_contains': {
        const rel = safeRelativePath(String(check.path || ''));
        const content = await readText(evalId, rel);
        if (content === null) return fail(`Missing file: ${rel}`);
        if (check.regex) {
          const ok = new RegExp(String(check.value), String(check.flags || 'i')).test(content);
          return ok ? pass(`Pattern found in ${rel}`) : fail(`Required pattern not found in ${rel}`);
        }
        return includesCI(content, String(check.value ?? '')) ? pass(`Expected content found in ${rel}`) : fail(`Missing expected content in ${rel}: ${check.value}`);
      }
      case 'file_not_contains': {
        const rel = safeRelativePath(String(check.path || ''));
        const content = await readText(evalId, rel);
        if (content === null) return fail(`Missing file: ${rel}`);
        const found = check.regex ? new RegExp(String(check.value), String(check.flags || 'i')).test(content) : includesCI(content, String(check.value ?? ''));
        return found ? fail(`Disallowed content still present in ${rel}`) : pass(`Disallowed content removed from ${rel}`);
      }
      case 'file_equals': {
        const rel = safeRelativePath(String(check.path || ''));
        const content = await readText(evalId, rel);
        if (content === null) return fail(`Missing file: ${rel}`);
        return content.trim() === String(check.value ?? '').trim() ? pass(`File matches expected content: ${rel}`) : fail(`File content does not match for ${rel}`);
      }
      case 'file_matches': {
        const rel = safeRelativePath(String(check.path || ''));
        const content = await readText(evalId, rel);
        if (content === null) return fail(`Missing file: ${rel}`);
        return new RegExp(String(check.regex || check.value || '.'), String(check.flags || 'm')).test(content) ? pass(`File matches pattern: ${rel}`) : fail(`File does not match pattern for ${rel}`);
      }
      case 'file_permissions': {
        const rel = safeRelativePath(String(check.path || ''));
        const expected = normalizeMode(check.mode);
        const recorded = meta?.permissions?.[rel];
        const recordedOwner = meta?.permissions?.[`${rel}@owner`];
        const actual = normalizeMode(recorded) || (process.platform !== 'win32' ? await actualMode(evalId, rel) : '');
        const effective = actual || (/\.(sh|bash)$/i.test(rel) ? '755' : '644');
        const ownerOk = !check.owner || String(recordedOwner || check.owner).split(':')[0] === String(check.owner).split(':')[0];
        if (effective !== expected) return fail(`Expected permissions ${expected} for ${rel}, found ${effective}`);
        return ownerOk ? pass(`Permissions ${expected} verified for ${rel}`) : fail(`Ownership mismatch for ${rel}`);
      }
      case 'directory_contains': {
        const rel = safeRelativePath(String(check.path || ''));
        const dir = path.join(workspace.workspaceDir(evalId), rel);
        const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => null);
        if (!entries) return fail(`Missing directory: ${rel}`);
        const names = entries.map((e) => e.name);
        const wanted = String(check.name || '').trim();
        return wanted ? (names.includes(wanted) ? pass(`Found ${wanted} in ${rel}`) : fail(`Missing ${wanted} in ${rel}`)) : pass(`Directory exists: ${rel}`);
      }
      case 'git_branch': {
        const want = String(check.branch || check.value || '');
        const r = await runEvalCommand(evalId, 'git rev-parse --abbrev-ref HEAD');
        const branch = String(r.stdout || '').trim();
        return branch === want ? pass(`Current branch is ${want}`) : fail(`Expected branch ${want}, found ${branch || 'unknown'}`);
      }
      case 'git_branch_exists': {
        const want = String(check.branch || check.value || '');
        const r = await runEvalCommand(evalId, `git branch -a`);
        return String(r.stdout || '').split(/\r?\n/).some((l) => l.replace(/^[\s*]+/, '').trim() === want || l.trim() === `remotes/origin/${want}`)
          ? pass(`Branch exists: ${want}`) : fail(`Branch not found: ${want}`);
      }
      case 'git_commit': {
        const branch = String(check.branch || '');
        const count = Number(check.minCount ?? 1);
        const log = await runEvalCommand(evalId, branch ? `git log ${branch} --pretty=format:%H%x09%s` : 'git log --pretty=format:%H%x09%s');
        const lines = String(log.stdout || '').split(/\r?\n/).filter(Boolean);
        if (check.messageContains) {
          const ok = lines.some((l) => includesCI(l, String(check.messageContains)));
          return ok ? pass(`Found commit matching "${check.messageContains}"`) : fail(`No commit message contains "${check.messageContains}"`);
        }
        return lines.length >= count ? pass(`Found ${lines.length} commit(s)`) : fail(`Expected at least ${count} commit(s), found ${lines.length}`);
      }
      case 'git_merged': {
        const branch = String(check.branch || '');
        const into = String(check.into || 'main');
        const log = await runEvalCommand(evalId, `git log ${into} --pretty=format:%s`);
        const merged = await runEvalCommand(evalId, `git branch --merged ${into}`);
        const ok = String(merged.stdout || '').split(/\r?\n/).some((l) => l.trim().replace(/^\*\s*/, '') === branch)
          || (check.commitMessage ? includesCI(String(log.stdout || ''), String(check.commitMessage)) : false);
        return ok ? pass(`Branch ${branch} is merged into ${into}`) : fail(`Branch ${branch} is not merged into ${into}`);
      }
      case 'git_clean': {
        const r = await runEvalCommand(evalId, 'git status --porcelain');
        return String(r.stdout || '').trim() === '' ? pass('Working tree is clean') : fail('Working tree has uncommitted changes');
      }
      case 'git_file_committed': {
        const rel = safeRelativePath(String(check.path || ''));
        const ref = String(check.branch || 'HEAD');
        const r = await runEvalCommand(evalId, `git show ${ref}:${rel}`);
        return r.exitCode === 0 ? pass(`${rel} is committed on ${ref}`) : fail(`${rel} is not committed on ${ref}`);
      }
      case 'dockerfile_valid': {
        const rel = safeRelativePath(String(check.path || 'Dockerfile'));
        const content = await readText(evalId, rel);
        if (content === null) return fail(`Dockerfile not found: ${rel}`);
        const parsed = execution.parseDockerfile(content);
        if (!parsed.from) return fail('Dockerfile is missing a FROM instruction');
        if (check.baseImage && !includesCI(parsed.from, String(check.baseImage))) return fail(`Expected base image ${check.baseImage}`);
        if (check.exposePort && !parsed.expose.includes(Number(check.exposePort))) return fail(`Dockerfile must EXPOSE ${check.exposePort}`);
        if (check.multiStage === true && !parsed.hasMultiStage) return fail('Multi-stage build expected');
        if (check.multiStage === false && parsed.hasMultiStage) return fail('Single-stage build expected');
        return pass(`Dockerfile is valid (FROM ${parsed.from}${parsed.expose.length ? `, EXPOSE ${parsed.expose.join(' ')}` : ''})`);
      }
      case 'compose_service': {
        const rel = safeRelativePath(String(check.path || 'docker-compose.yml'));
        const content = await readText(evalId, rel);
        if (content === null) return fail(`Compose file not found: ${rel}`);
        const services = execution.extractComposeServices(content);
        const service = services[String(check.service || '')];
        if (!service) return fail(`Service "${check.service}" is not configured`);
        if (check.image && !includesCI(JSON.stringify(service.image ?? ''), String(check.image))) return fail(`Service ${check.service} has wrong image`);
        if (check.build !== undefined && !service.build && !service.image) return fail(`Service ${check.service} needs a build or image`);
        if (check.port && !JSON.stringify(service.ports ?? '').includes(String(check.port))) return fail(`Service ${check.service} does not map port ${check.port}`);
        if (Array.isArray(check.dependsOn)) {
          const deps = JSON.stringify(service.depends_on ?? '');
          for (const d of check.dependsOn) if (!includesCI(deps, String(d))) return fail(`Service ${check.service} must depend on ${d}`);
        }
        if (check.healthcheck === true && !service.healthcheck) return fail(`Service ${check.service} needs a healthcheck`);
        if (check.restart && String(service.restart || '').toLowerCase() !== String(check.restart).toLowerCase()) return fail(`Service ${check.service} restart policy must be ${check.restart}`);
        if (check.environment && typeof check.environment === 'object') {
          const envText = JSON.stringify(service.environment ?? {});
          for (const [k, v] of Object.entries(check.environment)) {
            if (!includesCI(envText, k) || (v !== undefined && !includesCI(envText, String(v)))) return fail(`Service ${check.service} missing environment ${k}`);
          }
        }
        return pass(`Service ${check.service} is configured correctly`);
      }
      case 'compose_services_count': {
        const rel = safeRelativePath(String(check.path || 'docker-compose.yml'));
        const content = await readText(evalId, rel);
        if (content === null) return fail(`Compose file not found: ${rel}`);
        const services = Object.keys(execution.extractComposeServices(content));
        const min = Number(check.min ?? 2);
        return services.length >= min ? pass(`Compose defines ${services.length} services`) : fail(`Expected at least ${min} services, found ${services.length}`);
      }
      case 'yaml_valid': {
        const rel = safeRelativePath(String(check.path || ''));
        const content = await readText(evalId, rel);
        if (content === null) return fail(`File not found: ${rel}`);
        if (!content.trim()) return fail(`File is empty: ${rel}`);
        if (/^\s*\t/m.test(content)) return fail(`YAML indentation uses tabs in ${rel}`);
        const parsed = execution.parseSimpleYaml(content);
        if (Object.keys(parsed).length === 0) return fail(`YAML has no top-level keys: ${rel}`);
        for (const key of Array.isArray(check.requiredKeys) ? check.requiredKeys : []) {
          if (parsed[key] === undefined) return fail(`Missing required key "${key}" in ${rel}`);
        }
        if (check.key) {
          const v = parsed[String(check.key)];
          if (v === undefined) return fail(`Missing key "${check.key}" in ${rel}`);
          if (check.value !== undefined && String(v) !== String(check.value)) return fail(`Key "${check.key}" should be ${check.value}`);
        }
        return pass(`YAML is valid: ${rel}`);
      }
      case 'ci_workflow': {
        const rel = safeRelativePath(String(check.path || '.github/workflows/ci.yml'));
        const content = await readText(evalId, rel);
        if (content === null) return fail(`Workflow file not found: ${rel}`);
        const text = content.toLowerCase();
        const required: string[] = Array.isArray(check.requires) ? check.requires : [];
        for (const req of required) {
          if (!includesCI(text, req)) return fail(`Workflow is missing required step or key: ${req}`);
        }
        if (check.trigger && !includesCI(text, String(check.trigger))) return fail(`Workflow trigger missing: ${check.trigger}`);
        if (check.jobs && !/jobs:\s*/.test(text)) return fail('Workflow has no jobs section');
        return pass(`Workflow configuration valid: ${rel}`);
      }
      case 'docker_image': {
        const images = meta?.docker?.images || [];
        const found = images.find((i: any) => i.name === check.name || i.name.split(':')[0] === String(check.name).split(':')[0]);
        if (!found) return fail(`Built image not found: ${check.name}`);
        if (check.exposePort && !(found.ports || []).includes(Number(check.exposePort))) return fail(`Image does not expose port ${check.exposePort}`);
        return pass(`Image exists: ${check.name}`);
      }
      case 'docker_container': {
        const containers = meta?.docker?.containers || [];
        const found = containers.find((c: any) => (!check.name || c.name === check.name) && (!check.image || c.image === check.image || c.image.split(':')[0] === String(check.image).split(':')[0]));
        if (!found) return fail(`Running container not found${check.name ? `: ${check.name}` : ''}`);
        if (check.running !== false && found.status !== 'running') return fail(`Container ${found.name} is not running`);
        if (check.port) {
          const spec = String(check.port);
          const [h, c] = spec.split(':');
          if (c !== undefined) {
            if (!(found.ports || []).some((p: any) => p.container === Number(c) && (check.hostPort === undefined || p.host === Number(check.hostPort)))) return fail(`Container ${found.name} must map port ${spec}`);
          } else if (!(found.ports || []).some((p: any) => p.container === Number(spec) || p.host === Number(spec))) return fail(`Container ${found.name} must map port ${spec}`);
        }
        if (check.env && typeof check.env === 'object') {
          for (const [k, v] of Object.entries(check.env)) {
            if (!found.env || String(found.env[k] ?? '') !== String(v)) return fail(`Container ${found.name} missing env ${k}=${v}`);
          }
        }
        return pass(`Container verified: ${found.name}`);
      }
      case 'k8s_resource': {
        const resources = meta?.k8s?.resources || [];
        const kind = String(check.kind || '').toLowerCase();
        const found = resources.find((r: any) => r.kind.toLowerCase() === kind || (kind === 'deployment' && r.kind === 'Deployment') || (kind === 'service' && r.kind === 'Service'));
        const matched = resources.find((r: any) => r.kind.toLowerCase() === kind && (!check.name || r.name === check.name) && (!check.namespace || r.namespace === check.namespace));
        if (!matched) return fail(`Kubernetes ${check.kind}${check.name ? ` "${check.name}"` : ''} is not applied${found ? '' : ' (no resources found)'}`);
        if (check.replicas !== undefined && Number(matched.replicas ?? 1) !== Number(check.replicas)) return fail(`${matched.name} should have ${check.replicas} replicas`);
        if (check.image && !includesCI(matched.image || '', String(check.image))) return fail(`${matched.name} has wrong image`);
        if (check.port !== undefined && Number(matched.port) !== Number(check.port)) return fail(`${matched.name} should expose port ${check.port}`);
        if (check.manifestContains && !includesCI(matched.raw || '', String(check.manifestContains))) return fail(`${matched.name} manifest missing "${check.manifestContains}"`);
        return pass(`Kubernetes ${matched.kind} ${matched.name} verified`);
      }
      case 'k8s_resource_count': {
        const resources = meta?.k8s?.resources || [];
        const kind = String(check.kind || '').toLowerCase();
        const min = Number(check.min ?? 1);
        const count = resources.filter((r: any) => r.kind.toLowerCase() === kind).length;
        return count >= min ? pass(`Found ${count} ${check.kind} resource(s)`) : fail(`Expected at least ${min} ${check.kind} resource(s), found ${count}`);
      }
      case 'script_exit': {
        const rel = safeRelativePath(String(check.path || ''));
        const exists = await readText(evalId, rel);
        if (exists === null) return fail(`Script not found: ${rel}`);
        const ext = path.extname(rel).toLowerCase();
        const defaultInterp = ext === '.py' ? (process.platform === 'win32' ? 'python' : 'python3') : ext === '.sh' ? 'bash' : 'node';
        const command = String(check.command || `${defaultInterp} ${rel}`);
        const r = await runEvalCommand(evalId, command, EVAL_COMMANDS, Number(check.timeoutMs) || 20000);
        const expectedExit = Number(check.expectedExitCode ?? 0);
        const exitOk = expectedExit === -1 ? r.exitCode !== 0 : r.exitCode === expectedExit;
        if (!exitOk) return fail(`Script exited with ${r.exitCode}, expected ${expectedExit}`);
        if (check.stdoutContains && !includesCI(r.stdout || '', String(check.stdoutContains))) return fail(`Script output missing "${check.stdoutContains}"`);
        if (check.stdoutMatches && !new RegExp(String(check.stdoutMatches), 'm').test(r.stdout || '')) return fail(`Script output did not match expected pattern`);
        if (check.repeatable === true) {
          const second = await runEvalCommand(evalId, command, EVAL_COMMANDS, Number(check.timeoutMs) || 20000);
          if (second.exitCode !== r.exitCode) return fail('Script is not repeatable (second run produced a different exit code)');
        }
        return pass(`Script ran successfully: ${rel}`);
      }
      case 'command': {
        const command = String(check.command || '').trim();
        if (!command) return fail('Evaluator command is empty');
        const r = await runEvalCommand(evalId, command, Array.isArray(check.allowedCommands) && check.allowedCommands.length > 0 ? check.allowedCommands : EVAL_COMMANDS, Number(check.timeoutMs) || 30000);
        const expectedExit = check.expectedExitCode === undefined ? 0 : Number(check.expectedExitCode);
        if (r.exitCode !== expectedExit) return fail(`Command exited with ${r.exitCode}, expected ${expectedExit}`);
        if (check.stdoutContains && !includesCI(r.stdout || '', String(check.stdoutContains))) return fail(`Command output missing "${check.stdoutContains}"`);
        if (check.stdoutMatches && !new RegExp(String(check.stdoutMatches), 'm').test(r.stdout || '')) return fail('Command output did not match expected pattern');
        if (check.stderrContains && !includesCI(r.stderr || '', String(check.stderrContains))) return fail(`Command error output missing "${check.stderrContains}"`);
        return pass('Verification command passed');
      }
      default:
        return fail(`Unsupported check type: ${type}`);
    }
  } catch (err: any) {
    return fail(err?.message || `Check failed: ${type}`);
  }
}

async function evaluateTestCase(evalId: string, meta: any, tc: any, allowed: string[]): Promise<{ passed: boolean; checks: CheckOutcome[]; detail: string }> {
  const cfg = tc.evaluatorConfiguration || {};
  const checks: CheckOutcome[] = [];
  for (const check of Array.isArray(cfg.checks) ? cfg.checks : []) {
    checks.push(await evaluateCheck(evalId, meta, check, allowed));
  }
  let scriptPassed: boolean | null = null;
  if (cfg.script?.path && cfg.script?.content) {
    try {
      await workspace.writeWorkspaceFile(evalId, safeRelativePath(cfg.script.path), String(cfg.script.content));
      const ext = path.extname(cfg.script.path).toLowerCase();
      const interp = ext === '.py' ? (process.platform === 'win32' ? 'python' : 'python3') : ext === '.sh' ? 'bash' : 'node';
      const command = String(cfg.command || `${interp} ${cfg.script.path}`).trim();
      const r = await runEvalCommand(evalId, command, EVAL_COMMANDS, 30000);
      const markers = parseMarkers(`${r.stdout || ''}\n${r.stderr || ''}`);
      const marker = markers.find((m) => m.id === tc.testName);
      if (marker) scriptPassed = marker.status === 'PASS';
      else scriptPassed = r.exitCode === 0 && !markers.some((m) => m.status === 'FAIL');
      checks.push({ type: 'script', passed: scriptPassed, detail: marker ? marker.message || marker.status : (scriptPassed ? 'Script test passed' : 'Script test failed') });
    } catch (err: any) {
      scriptPassed = false;
      checks.push({ type: 'script', passed: false, detail: err?.message || 'Evaluator script failed' });
    }
  }
  const passed = checks.length > 0 && checks.every((c) => c.passed);
  const detail = passed
    ? 'All checks passed.'
    : checks.filter((c) => !c.passed).map((c) => `${c.type}: ${c.detail}`).join('; ') || 'No evaluator checks configured for this test.';
  return { passed, checks, detail };
}

export async function evaluateTaskSubmission(opts: {
  attempt: any;
  task: any;
  tests: any[];
  files: Array<{ path: string; content: string }>;
  evaluationConfiguration?: any;
}): Promise<any> {
  const task = opts.task || {};
  const tests: any[] = opts.tests || [];
  const taskMarks = Number(task.marks || 0);
  const evalId = `devops-eval-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  let workspaceCreated = false;
  try {
    await workspace.createWorkspace(evalId, opts.files || []);
    workspaceCreated = true;
    await execution.copyMeta(String(opts.attempt.workspaceId), evalId).catch(() => undefined);
    const meta = await execution.getMeta(evalId);
    const allowed = EVAL_COMMANDS;

    const testResults: Array<{ testName: string; testCategory: string; visibility: string; marks: number; passed: boolean; expectedResult: string; detail: string; checks: CheckOutcome[] }> = [];
    for (const tc of tests) {
      const result = await evaluateTestCase(evalId, meta, tc, allowed);
      testResults.push({
        testName: tc.testName,
        testCategory: tc.testCategory,
        visibility: tc.visibility,
        marks: Number(tc.marks || 0),
        passed: result.passed,
        expectedResult: tc.expectedResult || '',
        detail: tc.visibility === 'hidden'
          ? (result.passed ? 'Hidden check passed.' : 'Hidden check failed. Review the task requirements.')
          : result.detail,
        checks: tc.visibility === 'hidden' ? [] : result.checks,
      });
    }

    const visibleResults = testResults.filter((r) => r.visibility === 'visible').map((r) => ({
      id: r.testName, testCategory: r.testCategory, marks: r.marks, passed: r.passed, expectedResult: r.expectedResult, detail: r.detail,
    }));
    const hiddenTests = testResults.filter((r) => r.visibility === 'hidden');
    const hiddenTestSummary = {
      total: hiddenTests.length,
      passed: hiddenTests.filter((r) => r.passed).length,
      failed: hiddenTests.filter((r) => !r.passed).length,
      passRate: hiddenTests.length > 0 ? hiddenTests.filter((r) => r.passed).length / hiddenTests.length : 0,
      results: hiddenTests.map((r) => ({ testName: r.testName, passed: r.passed })),
    };

    // Weighted test pass ratio -> task marks.
    const totalWeight = testResults.reduce((s, r) => s + (r.marks > 0 ? r.marks : 1), 0);
    const passedWeight = testResults.reduce((s, r) => s + (r.passed ? (r.marks > 0 ? r.marks : 1) : 0), 0);
    const overallRatio = totalWeight > 0 ? passedWeight / totalWeight : 0;

    const criteriaBase: any[] = Array.isArray(opts.evaluationConfiguration?.criteria) && opts.evaluationConfiguration.criteria.length > 0
      ? opts.evaluationConfiguration.criteria
      : DO_DEFAULT_CRITERIA;
    const weightSum = criteriaBase.reduce((s: number, c: any) => s + Number(c.weight ?? c.maxMarks ?? 1), 0) || 1;
    const stateTests = testResults.filter((r) => r.testCategory === 'state');
    const stateRatio = stateTests.length > 0 ? stateTests.filter((r) => r.passed).length / stateTests.length : overallRatio;
    const criterionScores = criteriaBase.map((c: any) => {
      const frac = Number(c.weight ?? c.maxMarks ?? 1) / weightSum;
      const maxMarks = round2(taskMarks * frac);
      let ratio = overallRatio;
      if (c.key === 'taskCompletion') ratio = overallRatio;
      else if (c.key === 'stateCorrectness') ratio = stateRatio;
      else if (c.key === 'bestPractices') ratio = testResults.some((r) => r.testCategory === 'security' || r.testCategory === 'regression')
        ? testResults.filter((r) => r.testCategory === 'security' || r.testCategory === 'regression').filter((r) => r.passed).length
          / testResults.filter((r) => r.testCategory === 'security' || r.testCategory === 'regression').length
        : overallRatio;
      return { key: c.key, label: c.label || c.key, weight: Number(c.weight ?? 0), maxMarks, ratio, score: round2(maxMarks * clamp(ratio, 0, 1)) };
    });
    const totalScore = criteriaBase === DO_DEFAULT_CRITERIA
      ? round2(taskMarks * overallRatio)
      : round2(criterionScores.reduce((s: number, c: any) => s + c.score, 0));
    const percentage = taskMarks > 0 ? Math.round((totalScore / taskMarks) * 100) : 0;
    const passingPercentage = Number(opts.evaluationConfiguration?.passingPercentage ?? 40);
    const passed = percentage >= passingPercentage;

    const failedVisible = visibleResults.filter((r) => !r.passed);
    const strengths: string[] = [];
    const weaknesses: string[] = [];
    const improvementSuggestions: string[] = [];
    const recommendedTopics: string[] = [];
    if (passed) strengths.push('All configured checks for this task passed.');
    if (testResults.some((r) => r.passed)) strengths.push(`${testResults.filter((r) => r.passed).length} of ${testResults.length} checks passed.`);
    if (failedVisible.length > 0) {
      weaknesses.push(`${failedVisible.length} visible check(s) failed: ${failedVisible.map((f) => f.id).slice(0, 5).join(', ')}.`);
      improvementSuggestions.push('Run the visible task checks, complete the expected final state, and verify the environment again before submitting.');
    }
    if (hiddenTestSummary.failed > 0) {
      weaknesses.push('Some hidden checks failed. Re-read the task objectives and ensure the resulting environment state matches them.');
    }
    if (task.category) recommendedTopics.push(task.category);
    if (!passed) recommendedTopics.push('Troubleshooting checklist: verify files, permissions, config syntax, and service state.');

    let aiFeedback: any = { available: false, reason: 'disabled' };
    const aiFeedbackEnabled = opts.evaluationConfiguration?.aiFeedbackEnabled !== false;
    if (aiFeedbackEnabled) {
      if (process.env.GEMINI_API_KEY) {
        try {
          const prompt = `You are AETHER's DevOps assessment coach. Provide concise advisory feedback only. Never reveal hidden tests or evaluator scripts, and never change the score.
Assessment task: ${task.title || ''} (${task.category || ''}, ${task.taskType || ''}).
Task objectives: ${String(task.instructions || '').slice(0, 1500)}
Score: ${totalScore}/${taskMarks} (${percentage}%).
Visible results: ${visibleResults.map((v) => `${v.id}=${v.passed ? 'PASS' : 'FAIL'}`).join(', ') || 'none'}.
Hidden test summary: ${hiddenTestSummary.passed}/${hiddenTestSummary.total} passed.
Return JSON with keys: summary, strengths (string[]), weaknesses (string[]), recommendedTopics (string[]).`;
          const raw: any = await generateJson(prompt, 25000);
          aiFeedback = {
            available: true,
            advisory: true,
            summary: String(raw?.summary || '').slice(0, 3000),
            strengths: Array.isArray(raw?.strengths) ? raw.strengths.map(String).slice(0, 8) : [],
            weaknesses: Array.isArray(raw?.weaknesses) ? raw.weaknesses.map(String).slice(0, 8) : [],
            recommendedTopics: Array.isArray(raw?.recommendedTopics) ? raw.recommendedTopics.map(String).slice(0, 8) : [],
            disclaimer: 'AI feedback is advisory. Deterministic environment checks set the score.',
          };
        } catch (err: any) {
          aiFeedback = { available: false, reason: err?.message || 'AI unavailable' };
        }
      } else {
        aiFeedback = { available: false, reason: 'GEMINI_API_KEY not configured' };
      }
    }

    return {
      evaluationVersion: DO_EVALUATION_ENGINE_VERSION,
      taskId: String(task.taskId || task._id || ''),
      taskOrder: Number(task.order || 1),
      taskTitle: task.title || '',
      category: task.category || '',
      checkResults: testResults.map((r) => ({ id: r.testName, testCategory: r.testCategory, visibility: r.visibility, marks: r.marks, passed: r.passed, expectedResult: r.expectedResult, detail: r.detail })),
      visibleResults,
      hiddenTestSummary,
      criterionScores,
      totalScore,
      maxMarks: taskMarks,
      percentage,
      passed,
      feedback: {
        summary: `${task.title || 'Task'}: ${percentage}% (${totalScore}/${taskMarks}).`,
        strengths: Array.from(new Set(strengths)).slice(0, 10),
        weaknesses: Array.from(new Set(weaknesses)).slice(0, 10),
        improvementSuggestions: Array.from(new Set(improvementSuggestions)).slice(0, 10),
        recommendedTopics: Array.from(new Set(recommendedTopics)).slice(0, 6),
      },
      aiFeedback,
    };
  } finally {
    if (workspaceCreated) {
      await workspace.destroyWorkspace(evalId).catch(() => undefined);
      await execution.deleteMeta(evalId).catch(() => undefined);
    }
  }
}

/** Evaluate a single visible task check early (no final scoring). */
export async function runVisibleTaskCheck(opts: {
  workspaceId: string;
  task: any;
  tests: any[];
}): Promise<any> {
  const evalId = `devops-check-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    const files = await workspace.snapshotWorkspaceFiles(opts.workspaceId);
    await workspace.createWorkspace(evalId, files);
    await execution.copyMeta(opts.workspaceId, evalId).catch(() => undefined);
    const meta = await execution.getMeta(evalId);
    const visible = (opts.tests || []).filter((t) => t.visibility === 'visible');
    const results: any[] = [];
    for (const tc of visible) {
      const r = await evaluateTestCase(evalId, meta, tc, EVAL_COMMANDS);
      results.push({ id: tc.testName, title: tc.expectedResult || tc.testName, testCategory: tc.testCategory, marks: tc.marks || 0, passed: r.passed, status: r.passed ? 'PASS' : 'FAIL', detail: r.detail });
    }
    const passedCount = results.filter((r) => r.passed).length;
    return {
      taskId: String(opts.task._id || opts.task.taskId || ''),
      taskTitle: opts.task.title || '',
      passed: results.length > 0 && passedCount === results.length,
      passedCount,
      total: results.length,
      results,
      note: 'These are the visible checks for this task. Hidden checks run only on the server at final submission.',
    };
  } finally {
    await workspace.destroyWorkspace(evalId).catch(() => undefined);
    await execution.deleteMeta(evalId).catch(() => undefined);
  }
}
