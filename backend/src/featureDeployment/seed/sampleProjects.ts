export const SAMPLE_TEMPLATES = [
  {
    name: 'Task Management Application',
    description: 'A small Node.js task management API with in-memory storage.',
    technologyStack: ['Node.js', 'JavaScript'],
    runtime: 'node',
    buildCommand: 'npm run build',
    testCommand: 'npm test',
    previewCommand: 'npm run dev',
    startCommand: 'npm run dev',
    allowedCommands: ['npm', 'node', 'npx', 'git', 'ls', 'cat', 'pwd'],
    files: [
      {
        path: 'package.json',
        content: JSON.stringify({
          name: 'task-management',
          version: '1.0.0',
          scripts: { build: 'node -e "console.log(\'build ok\')"', test: 'node tests/run.js', dev: 'node src/server.js' },
        }, null, 2),
        isEntry: false,
      },
      {
        path: 'src/tasks.js',
        content: `const tasks = [];
let nextId = 1;

function createTask(title) {
  const task = { id: nextId++, title, completed: false };
  tasks.push(task);
  return task;
}

function listTasks() {
  return tasks.slice();
}

function updateTask(id, patch) {
  const task = tasks.find((t) => t.id === id);
  if (!task) return null;
  Object.assign(task, patch);
  return task;
}

function deleteTask(id) {
  const index = tasks.findIndex((t) => t.id === id);
  if (index === -1) return false;
  tasks.splice(index, 1);
  return true;
}

function filterTasks(predicate) {
  return tasks.filter(predicate);
}

module.exports = { tasks, createTask, listTasks, updateTask, deleteTask, filterTasks };
`,
        isEntry: false,
      },
      {
        path: 'src/server.js',
        content: `const http = require('http');
const { createTask, listTasks, updateTask, deleteTask } = require('./tasks');

const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.url === '/tasks' && req.method === 'GET') {
    res.end(JSON.stringify(listTasks()));
    return;
  }
  if (req.url === '/tasks' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const data = JSON.parse(body || '{}');
      res.end(JSON.stringify(createTask(data.title)));
    });
    return;
  }
  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'Not found' }));
});

if (require.main === module) {
  server.listen(3000, () => console.log('Task app listening on 3000'));
}

module.exports = server;
`,
        isEntry: true,
      },
      {
        path: 'tests/run.js',
        content: `const assert = require('assert');
const tasks = require('../src/tasks');

tasks.tasks.length = 0;
const created = tasks.createTask('First task');
assert.equal(created.title, 'First task');
assert.equal(tasks.listTasks().length, 1);
tasks.updateTask(created.id, { completed: true });
assert.equal(tasks.listTasks()[0].completed, true);
assert.equal(tasks.deleteTask(created.id), true);
assert.equal(tasks.listTasks().length, 0);
console.log('baseline tests passed');
`,
        isEntry: false,
      },
      {
        path: 'README.md',
        content: '# Task Management Application\n\nImplement task priority management.\n',
        isEntry: false,
      },
    ],
  },
];

export const SAMPLE_ASSESSMENTS = [
  {
    title: 'Task Management Application - Add Priority Management',
    description: 'Extend the task management application with priority management.',
    problemStatement: 'Given a working task management application, add Low, Medium, and High priority support.',
    existingFunctionality: ['Create tasks', 'Edit tasks', 'Delete tasks', 'View tasks', 'Filter tasks'],
    requiredFeature: 'Task priority management',
    functionalRequirements: [
      'Allow assigning Low, Medium, or High priority to a task.',
      'Display priority on each task.',
      'Allow filtering tasks by priority.',
      'Allow sorting tasks by priority.',
    ],
    nonFunctionalRequirements: ['Preserve existing CRUD functionality.', 'Add validation.'],
    acceptanceCriteria: [
      'Users can assign priority to tasks.',
      'Tasks can be filtered by priority.',
      'Existing task CRUD operations continue to work.',
    ],
    restrictions: ['Do not break existing functionality.'],
    technologyStack: ['Node.js', 'JavaScript'],
    difficulty: 'Intermediate',
    estimatedMinutes: 120,
    durationMinutes: 180,
    maxMarks: 100,
    maxAttempts: 5,
    requirements: [
      { requirementId: 'req-1', title: 'Assign priority', description: 'Users can assign priority.', category: 'functional', priority: 'high', mandatory: true, weight: 1, associatedTests: [], validationCriteria: 'createTask accepts priority' },
      { requirementId: 'req-2', title: 'Filter by priority', description: 'Filter tasks by priority.', category: 'functional', priority: 'high', mandatory: true, weight: 1, associatedTests: [], validationCriteria: 'filterTasks supports priority' },
      { requirementId: 'req-3', title: 'Preserve CRUD', description: 'Existing CRUD works.', category: 'regression', priority: 'high', mandatory: true, weight: 1, associatedTests: [], validationCriteria: 'baseline tests pass' },
    ],
    evaluationConfig: {
      criteria: [
        { key: 'featureCorrectness', label: 'New feature correctness', maxMarks: 35 },
        { key: 'acceptanceCriteria', label: 'Acceptance criteria', maxMarks: 20 },
        { key: 'regressionSafety', label: 'Existing functionality preservation', maxMarks: 15 },
        { key: 'integrationQuality', label: 'Integration quality', maxMarks: 10 },
        { key: 'codeQuality', label: 'Code quality and maintainability', maxMarks: 10 },
        { key: 'errorHandling', label: 'Error handling and validation', maxMarks: 5 },
        { key: 'testsDocumentation', label: 'Tests and documentation', maxMarks: 5 },
      ],
      maxMarks: 100,
      aiFeedbackEnabled: true,
      passingPercentage: 40,
    },
    testConfig: {
      buildCommand: 'npm run build',
      testCommand: 'npm test',
      regressionTestCommand: 'npm test',
      hiddenTestCommand: 'npm test',
      previewCommand: 'npm run dev',
      startCommand: 'npm run dev',
      installPolicy: 'locked',
      allowedCommands: ['npm', 'node', 'npx', 'git', 'ls', 'cat', 'pwd'],
    },
  },
];
