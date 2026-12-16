import test from 'node:test';
import assert from 'node:assert/strict';
import {
  entryContent,
  formatClock,
  formatDuration,
  groupLabel,
  languageNameFromKey,
  remainingFromServer,
  resolveLanguageSwitch,
  statusLabel,
  templateForLanguage,
  testsPassedSummary,
} from './debuggingUtils';
import type { DebuggingLanguageTemplate, RunTestResult } from './types';

const templates: DebuggingLanguageTemplate[] = [
  {
    language: 'python',
    label: 'Python',
    monaco: 'python',
    runtimeVersion: 'python3',
    entryPoint: 'main.py',
    starterCodeVersion: 1,
    files: [{ name: 'main.py', content: 'BUGGY_PY', isEntry: true }],
  },
  {
    language: 'javascript',
    label: 'JavaScript',
    monaco: 'javascript',
    runtimeVersion: 'node20',
    entryPoint: 'main.js',
    starterCodeVersion: 1,
    files: [{ name: 'main.js', content: 'BUGGY_JS', isEntry: true }],
  },
];

test('formatClock renders mm:ss and hh:mm:ss and never goes negative', () => {
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(65), '01:05');
  assert.equal(formatClock(3661), '1:01:01');
  assert.equal(formatClock(-10), '00:00');
});

test('remainingFromServer counts down from the fetched remaining time', () => {
  const serverTime = '2026-01-01T10:00:00.000Z';
  const fetchedAt = Date.parse(serverTime);
  assert.equal(remainingFromServer(serverTime, 120, fetchedAt, fetchedAt + 20_000), 100);
  assert.equal(remainingFromServer(serverTime, 5, fetchedAt, fetchedAt + 30_000), 0);
});

test('templateForLanguage returns the matching template or the first fallback', () => {
  assert.equal(templateForLanguage(templates, 'javascript')?.language, 'javascript');
  assert.equal(templateForLanguage(templates, 'java')?.language, 'python');
  assert.equal(templateForLanguage([], 'python'), null);
});

test('entryContent picks the entry file from a multi-file template', () => {
  const multi: DebuggingLanguageTemplate = {
    ...templates[0],
    entryPoint: 'main.py',
    files: [
      { name: 'helper.py', content: 'HELPER', isEntry: false },
      { name: 'main.py', content: 'MAIN', isEntry: true },
    ],
  };
  assert.equal(entryContent(multi), 'MAIN');
  assert.equal(entryContent(null), '');
});

test('resolveLanguageSwitch restores a saved draft before the buggy template', () => {
  const draft = resolveLanguageSwitch(templates, [
    { language: 'javascript', sourceCode: 'FIXED_JS', files: [{ name: 'main.js', content: 'FIXED_JS' }] },
  ], 'javascript');
  assert.equal(draft.sourceCode, 'FIXED_JS');

  const fresh = resolveLanguageSwitch(templates, [], 'javascript');
  assert.equal(fresh.sourceCode, 'BUGGY_JS');
  assert.equal(fresh.files[0].name, 'main.js');
});

test('testsPassedSummary counts passed tests only', () => {
  const results = [
    { passed: true } as RunTestResult,
    { passed: false } as RunTestResult,
    { passed: true } as RunTestResult,
  ];
  assert.deepEqual(testsPassedSummary(results), { passed: 2, total: 3 });
  assert.deepEqual(testsPassedSummary([]), { passed: 0, total: 0 });
});

test('status labels distinguish compile, runtime, timeout and wrong output', () => {
  assert.equal(statusLabel('compile_error'), 'Compilation error');
  assert.equal(statusLabel('runtime_error'), 'Runtime error');
  assert.equal(statusLabel('timeout'), 'Time limit exceeded');
  assert.equal(statusLabel('failed'), 'Wrong output');
  assert.equal(statusLabel('passed'), 'Passed');
});

test('display helpers format durations, groups and language names', () => {
  assert.equal(formatDuration(75), '1m 15s');
  assert.equal(formatDuration(9), '9s');
  assert.equal(groupLabel('edge'), 'Edge case');
  assert.equal(groupLabel('normal'), 'Normal');
  assert.equal(languageNameFromKey('cpp'), 'C++');
  assert.equal(languageNameFromKey('sql'), 'SQL');
});
