import { codeExecutionService } from '../../services/codeExecution';
import logger from '../../utils/logger';
import {
  DEBUGGING_LANGUAGE_MAP,
  DEBUGGING_LIMITS,
} from '../constants';
import { normalizeOutput, truncate } from './utils';

/**
 * Debugging Round execution adapter.
 *
 * It does NOT introduce a new execution engine: every candidate program is
 * sent to the existing AETHER execution service (Judge0/Piston/local sandbox
 * chain). This file only adds:
 *  - per-test orchestration and outcome classification,
 *  - output truncation,
 *  - a small SQL adapter that runs the candidate query inside the existing
 *    Python runner with an in-memory SQLite database (never a real DB).
 */

export type TestStatus =
  | 'passed'
  | 'failed'
  | 'compile_error'
  | 'runtime_error'
  | 'timeout'
  | 'memory_limit'
  | 'provider_error';

export interface RawExecution {
  ok: boolean;
  stdout: string;
  stderr: string;
  runtimeMs: number;
  memoryKb: number | null;
  status: TestStatus;
  error: string;
  providerUnavailable: boolean;
}

export interface DebuggingTestCaseLike {
  label?: string;
  group?: string;
  visibility?: string;
  input: string;
  expectedOutput: string;
  validationMode?: string;
  weight?: number;
  timeoutMs?: number;
}

export interface TestOutcome {
  index: number;
  label: string;
  group: string;
  visibility: string;
  passed: boolean;
  status: TestStatus;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  error: string;
  runtimeMs: number;
  memoryKb: number | null;
  weight: number;
}

function safeJsonLiteral(value: string): string {
  return JSON.stringify(String(value ?? ''));
}

/**
 * SQL problems execute inside the existing Python sandbox using SQLite in
 * memory. The test input is the setup SQL (schema + rows); the candidate's
 * query is executed read-only against that isolated database.
 */
function buildSqlHarness(query: string, setupSql: string): string {
  return [
    'import sqlite3, json, sys',
    `setup_sql = ${safeJsonLiteral(setupSql)}`,
    `query_sql = ${safeJsonLiteral(query)}`,
    "con = sqlite3.connect(':memory:')",
    'try:',
    '    con.executescript(setup_sql)',
    'except Exception as exc:',
    '    print("SQL_SETUP_ERROR: " + str(exc), file=sys.stderr)',
    '    sys.exit(2)',
    'try:',
    '    cur = con.execute(query_sql)',
    '    rows = [list(r) for r in cur.fetchall()]',
    '    print(json.dumps(rows, default=str, separators=(",", ":")))',
    'except Exception as exc:',
    '    print("SQL_ERROR: " + str(exc), file=sys.stderr)',
    '    sys.exit(1)',
  ].join('\n');
}

function classifyFailure(errorText: string): { status: TestStatus; providerUnavailable: boolean } {
  const text = String(errorText || '');
  if (/time.?limit|timed?\s*out|timeout|execution timeout/i.test(text)) {
    return { status: 'timeout', providerUnavailable: false };
  }
  if (/memory.?limit|out of memory|bad_alloc|MemoryError/i.test(text)) {
    return { status: 'memory_limit', providerUnavailable: false };
  }
  if (/isolated code execution service is unavailable|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|certificate|401|403|429|too many requests|not configured|unavailable/i.test(text)) {
    return { status: 'provider_error', providerUnavailable: true };
  }
  if (/compil|syntax|unexpected token|SyntaxError|error:|cannot find symbol|javac|g\+\+|gcc|fatal error/i.test(text)) {
    return { status: 'compile_error', providerUnavailable: false };
  }
  return { status: 'runtime_error', providerUnavailable: false };
}

/**
 * Run one program with stdin against the existing execution service.
 * Candidate code never runs inside the backend process.
 */
export async function runProgram(opts: {
  language: string;
  sourceCode: string;
  stdin: string;
  timeoutMs?: number;
}): Promise<RawExecution> {
  const def = DEBUGGING_LANGUAGE_MAP[opts.language];
  if (!def) {
    return {
      ok: false, stdout: '', stderr: '', runtimeMs: 0, memoryKb: null,
      status: 'provider_error', error: `Language '${opts.language}' is not supported.`, providerUnavailable: true,
    };
  }
  const source = String(opts.sourceCode ?? '');
  if (!source.trim()) {
    return {
      ok: false, stdout: '', stderr: '', runtimeMs: 0, memoryKb: null,
      status: 'compile_error', error: 'Source code is empty.', providerUnavailable: false,
    };
  }
  if (Buffer.byteLength(source, 'utf8') > DEBUGGING_LIMITS.maxSourceBytes) {
    return {
      ok: false, stdout: '', stderr: '', runtimeMs: 0, memoryKb: null,
      status: 'compile_error', error: 'Source code exceeds the size limit.', providerUnavailable: false,
    };
  }

  const code = def.adapter === 'sql'
    ? buildSqlHarness(source, String(opts.stdin ?? ''))
    : source;
  const runtimeLanguage = def.runtimeLanguage || def.key;

  try {
    const result: any = await codeExecutionService.execute({
      language: runtimeLanguage,
      code,
      stdin: def.adapter === 'sql' ? '' : String(opts.stdin ?? ''),
    });

    const stdout = truncate(result?.output ?? '', DEBUGGING_LIMITS.maxOutputBytes);
    const stderr = truncate(result?.error ?? '', DEBUGGING_LIMITS.maxOutputBytes);
    const runtimeMs = Math.max(0, Math.round(Number(result?.executionTime) || 0));
    const memoryKb = result?.memory != null && Number.isFinite(Number(result.memory))
      ? Math.round(Number(result.memory))
      : null;

    if (result?.success) {
      return { ok: true, stdout, stderr: '', runtimeMs, memoryKb, status: 'passed', error: '', providerUnavailable: false };
    }

    // A non-zero exit can still produce stdout; classify from the error text.
    const failure = classifyFailure(stderr);
    return {
      ok: false,
      stdout,
      stderr,
      runtimeMs,
      memoryKb,
      status: failure.status,
      error: stderr || 'Execution failed.',
      providerUnavailable: failure.providerUnavailable,
    };
  } catch (err: any) {
    const message = err?.message || 'Code execution failed.';
    logger.error('[debugging] execution adapter error:', message);
    const failure = classifyFailure(message);
    return {
      ok: false,
      stdout: '',
      stderr: message,
      runtimeMs: 0,
      memoryKb: null,
      status: failure.providerUnavailable ? 'provider_error' : failure.status,
      error: message,
      providerUnavailable: failure.providerUnavailable,
    };
  }
}

/** Run a candidate solution against a list of tests (public or hidden). */
export async function runTests(opts: {
  language: string;
  sourceCode: string;
  tests: DebuggingTestCaseLike[];
  timeoutMs?: number;
}): Promise<TestOutcome[]> {
  const outcomes: TestOutcome[] = [];
  const timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : 5000;
  let compileFailed = false;
  let compileErrorText = '';

  for (let i = 0; i < opts.tests.length; i++) {
    const test = opts.tests[i];
    const base = {
      index: i,
      label: test.label || `Test ${i + 1}`,
      group: test.group || 'normal',
      visibility: test.visibility || 'public',
      input: test.input ?? '',
      expectedOutput: test.expectedOutput ?? '',
      weight: Number(test.weight) > 0 ? Number(test.weight) : 1,
      actualOutput: '',
      error: '',
      runtimeMs: 0,
      memoryKb: null as number | null,
    };

    if (compileFailed) {
      outcomes.push({
        ...base,
        passed: false,
        status: 'compile_error',
        error: compileErrorText,
      });
      continue;
    }

    const raw = await runProgram({
      language: opts.language,
      sourceCode: opts.sourceCode,
      stdin: test.input ?? '',
      timeoutMs: Number(test.timeoutMs) > 0 ? Number(test.timeoutMs) : timeoutMs,
    });

    if (raw.status === 'provider_error') {
      outcomes.push({ ...base, passed: false, status: 'provider_error', error: raw.error });
      return outcomes;
    }

    if (raw.status === 'compile_error') {
      compileFailed = true;
      compileErrorText = raw.error;
      outcomes.push({
        ...base,
        passed: false,
        status: 'compile_error',
        actualOutput: raw.stdout,
        error: raw.error,
        runtimeMs: raw.runtimeMs,
        memoryKb: raw.memoryKb,
      });
      continue;
    }

    const passed = raw.ok && normalizeOutput(raw.stdout) === normalizeOutput(test.expectedOutput);
    outcomes.push({
      ...base,
      passed,
      status: passed ? 'passed' : raw.ok ? 'failed' : raw.status,
      actualOutput: raw.stdout,
      error: raw.ok ? '' : raw.error,
      runtimeMs: raw.runtimeMs,
      memoryKb: raw.memoryKb,
    });
  }

  return outcomes;
}

/**
 * Compose the active program from multi-file templates. For single-file
 * problems this is just the source. Multi-file support is limited to the
 * languages the single-program runner can concatenate (helper files first,
 * entry file last); this is documented as a known limitation.
 */
export function composeProgram(files: Array<{ name: string; content: string }>, sourceCode: string, entryPoint?: string): string {
  if (!files || files.length === 0) return sourceCode;
  if (files.length === 1) return files[0].content || sourceCode;
  const entryName = entryPoint || '';
  const entry = files.find(f => f.name === entryName) || files[files.length - 1];
  const rest = files.filter(f => f !== entry);
  return [...rest, entry].map(f => f.content || '').join('\n\n');
}
