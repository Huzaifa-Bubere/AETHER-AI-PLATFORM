import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFileTree,
  computeBestScores,
  formatClock,
  formatCommandOutput,
  formatSaveLabel,
  getDirtyFiles,
  languageFor,
} from './utils';

test('detects editor language from file extension', () => {
  assert.equal(languageFor('src/App.tsx'), 'typescript');
  assert.equal(languageFor('src/tasks.js'), 'javascript');
  assert.equal(languageFor('README.md'), 'markdown');
  assert.equal(languageFor('unknown.xyz'), 'plaintext');
});

test('formats countdown timer values', () => {
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(65), '01:05');
  assert.equal(formatClock(3661), '01:01:01');
  assert.equal(formatClock(-10), '00:00');
});

test('formats command results with stdout, stderr, and timeout', () => {
  const text = formatCommandOutput({
    command: 'npm test',
    exitCode: 1,
    stdout: 'fail',
    stderr: 'detail',
    durationMs: 12,
    timedOut: true,
  });
  assert.match(text, /\$ npm test/);
  assert.match(text, /fail/);
  assert.match(text, /detail/);
  assert.match(text, /timed out/);
  assert.equal(formatCommandOutput(null), '');
});

test('builds a nested file tree from multi-folder paths', () => {
  const tree = buildFileTree(['package.json', 'src/tasks.js', 'tests/run.js', 'src/features/priority.js']);
  assert.equal(tree['package.json'], 'package.json');
  assert.equal(tree.src['tasks.js'], 'src/tasks.js');
  assert.equal(tree.src.features['priority.js'], 'src/features/priority.js');
  assert.equal(tree.tests['run.js'], 'tests/run.js');
});

test('computes best score, attempt count, and completion count per assessment', () => {
  const stats = computeBestScores({
    attempts: [
      { assessmentId: 'a1', status: 'EVALUATED', percentage: 70 },
      { assessmentId: 'a1', status: 'EVALUATED', percentage: 55 },
      { assessmentId: 'a1', status: 'SUBMITTED', percentage: 100 },
      { assessmentId: 'a2', status: 'IN_PROGRESS', percentage: null },
    ],
  });
  assert.equal(stats.a1.attempts, 3);
  assert.equal(stats.a1.completed, 2);
  assert.equal(stats.a1.best, 70);
  assert.equal(stats.a2.attempts, 1);
  assert.equal(stats.a2.completed, 0);
});

test('detects dirty files and shows accurate save status', () => {
  const files = [
    { path: 'a.js', content: 'new', savedContent: 'old' },
    { path: 'b.js', content: 'same', savedContent: 'same' },
  ];
  assert.deepEqual(getDirtyFiles(files).map((f) => f.path), ['a.js']);
  assert.equal(formatSaveLabel('dirty', 1), 'Unsaved (1)');
  assert.equal(formatSaveLabel('saving', 0), 'Saving...');
  assert.equal(formatSaveLabel('error', 0), 'Save failed');
  assert.equal(formatSaveLabel('saved', 0, '10:30:00'), 'Saved 10:30:00');
  assert.equal(formatSaveLabel('saved', 0), 'Saved');
});
