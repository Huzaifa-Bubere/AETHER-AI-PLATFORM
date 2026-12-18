const ALLOWED_COMMANDS = ['npm', 'node', 'npx', 'git', 'ls', 'cat', 'pwd'];

function packageJson(name: string, moduleName: string, description: string): string {
  return JSON.stringify(
    {
      name,
      version: '1.0.0',
      description,
      private: true,
      scripts: {
        build: `node -e "require('./src/${moduleName}'); console.log('build ok')"`,
        test: 'node tests/run.js',
        dev: 'node src/server.js',
      },
    },
    null,
    2,
  );
}

function serverSource(moduleName: string, listExpression: string): string {
  return `const http = require('http');
const m = require('./${moduleName}');

const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.url === '/health') {
    const items = ${listExpression};
    res.end(JSON.stringify({ ok: true, count: Array.isArray(items) ? items.length : 0 }));
    return;
  }
  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'Not found' }));
});

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '127.0.0.1', () => console.log('listening on ' + port));
}

module.exports = server;
`;
}

function hiddenTest(moduleName: string, checks: string, ids: string[]): string {
  return `const assert = require('assert');
const m = require('../src/${moduleName}');
const results = {};
function check(id, fn) {
  try {
    fn();
    results[id] = true;
  } catch (err) {
    results[id] = false;
    console.log('FAIL ' + id + ' - ' + (err && err.message ? err.message : 'failed'));
  }
}
${checks}
let ok = true;
for (const id of ${JSON.stringify(ids)}) {
  if (results[id]) console.log('PASS ' + id);
  else ok = false;
}
process.exit(ok ? 0 : 1);
`;
}

function readme(title: string, existing: string[], feature: string): string {
  return `# ${title}

## Existing functionality
${existing.map((x) => `- ${x}`).join('\n')}

## New feature
${feature}

## Commands
- Build: npm run build
- Test: npm test
- Preview: npm run dev

Run the preview server on 127.0.0.1 with the PORT environment variable.
`;
}

const DEFAULT_CRITERIA = [
  { key: 'featureCorrectness', label: 'New feature correctness', maxMarks: 35 },
  { key: 'acceptanceCriteria', label: 'Acceptance criteria', maxMarks: 20 },
  { key: 'regressionSafety', label: 'Existing functionality preservation', maxMarks: 15 },
  { key: 'integrationQuality', label: 'Integration quality', maxMarks: 10 },
  { key: 'codeQuality', label: 'Code quality and maintainability', maxMarks: 10 },
  { key: 'errorHandling', label: 'Error handling and validation', maxMarks: 5 },
  { key: 'testsDocumentation', label: 'Tests and documentation', maxMarks: 5 },
];

function testConfig(hiddenContent: string) {
  return {
    buildCommand: 'npm run build',
    testCommand: 'npm test',
    regressionTestCommand: 'node tests/run.js',
    hiddenTestCommand: 'node tests/hidden.test.js',
    previewCommand: 'npm run dev',
    startCommand: 'npm run dev',
    installPolicy: 'locked',
    allowedCommands: ALLOWED_COMMANDS,
    baselineTestPaths: ['tests/run.js'],
    hiddenTests: [{ path: 'tests/hidden.test.js', content: hiddenContent }],
  };
}

function template(
  name: string,
  description: string,
  moduleName: string,
  source: string,
  baselineTest: string,
  readmeText: string,
) {
  return {
    name,
    description,
    technologyStack: ['Node.js', 'JavaScript'],
    runtime: 'node',
    buildCommand: 'npm run build',
    testCommand: 'npm test',
    previewCommand: 'npm run dev',
    startCommand: 'npm run dev',
    allowedCommands: ALLOWED_COMMANDS,
    dependencyConfig: { installPolicy: 'locked', lockfile: false },
    files: [
      { path: 'package.json', content: packageJson(name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), moduleName, description) },
      { path: `src/${moduleName}.js`, content: source },
      { path: 'src/server.js', content: serverSource(moduleName, `m.${moduleName === 'store' ? 'listProducts' : moduleName === 'blog' ? 'listPosts' : moduleName === 'expenses' ? 'listExpenses' : moduleName === 'chat' ? 'listMessages' : moduleName === 'jobs' ? 'listJobs' : moduleName === 'library' ? 'listBooks' : moduleName === 'employees' ? 'listEmployees' : 'listTasks'}()`), isEntry: true },
      { path: 'tests/run.js', content: baselineTest },
      { path: 'README.md', content: readmeText },
    ],
  };
}

// 1. Task Management - Priority Management
const tasksSource = `const tasks = [];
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
`;
const tasksBaseline = `const assert = require('assert');
const m = require('../src/tasks');

m.tasks.length = 0;
const created = m.createTask('First task');
assert.equal(created.title, 'First task');
assert.equal(m.listTasks().length, 1);
m.updateTask(created.id, { completed: true });
assert.equal(m.listTasks()[0].completed, true);
assert.equal(m.deleteTask(created.id), true);
assert.equal(m.listTasks().length, 0);
console.log('baseline tests passed');
`;
const tasksHidden = hiddenTest('tasks', `
check('req-1', () => {
  assert.equal(m.createTask('Default task').priority, 'Medium');
  const high = m.createTask('Urgent task', 'High');
  assert.equal(high.priority, 'High');
  assert.throws(() => m.createTask('Bad task', 'Critical'), /priority/i);
  const updated = m.updateTask(high.id, { priority: 'Low' });
  assert.equal(updated.priority, 'Low');
});

check('req-2', () => {
  m.tasks.length = 0;
  const low = m.createTask('Low task', 'Low');
  const high = m.createTask('High task', 'High');
  const medium = m.createTask('Medium task', 'Medium');
  assert.deepEqual(m.filterTasksByPriority('High').map((t) => t.id), [high.id]);
  assert.deepEqual(m.sortTasksByPriority(m.listTasks()).map((t) => t.id), [high.id, medium.id, low.id]);
  assert.deepEqual(m.sortTasksByPriority(m.listTasks(), 'asc').map((t) => t.id), [low.id, medium.id, high.id]);
  assert.throws(() => m.filterTasksByPriority('Unknown'), /priority/i);
});

check('req-3', () => {
  m.tasks.length = 0;
  const t = m.createTask('Regression task', 'High');
  assert.equal(m.listTasks().length, 1);
  m.updateTask(t.id, { title: 'Renamed' });
  assert.equal(m.listTasks()[0].title, 'Renamed');
  assert.equal(m.deleteTask(t.id), true);
  assert.equal(m.listTasks().length, 0);
});
`, ['req-1', 'req-2', 'req-3']);

// 2. E-commerce - Wishlist
const storeSource = `const products = [
  { id: 1, name: 'Laptop', price: 1200 },
  { id: 2, name: 'Headphones', price: 150 },
  { id: 3, name: 'Keyboard', price: 80 },
];
const cart = [];

function listProducts() {
  return products.slice();
}

function findProduct(productId) {
  return products.find((p) => p.id === productId) || null;
}

function addToCart(productId, quantity = 1) {
  const product = findProduct(productId);
  if (!product) throw new Error('Product not found');
  if (!Number.isInteger(quantity) || quantity <= 0) throw new Error('Invalid quantity');
  const item = cart.find((c) => c.productId === productId);
  if (item) item.quantity += quantity;
  else cart.push({ productId, quantity });
  return cart.slice();
}

function removeFromCart(productId) {
  const index = cart.findIndex((c) => c.productId === productId);
  if (index === -1) return false;
  cart.splice(index, 1);
  return true;
}

function getCart() {
  return cart.map((item) => {
    const product = findProduct(item.productId);
    return { ...item, name: product ? product.name : 'Unknown', price: product ? product.price : 0 };
  });
}

module.exports = { products, cart, listProducts, findProduct, addToCart, removeFromCart, getCart };
`;
const storeBaseline = `const assert = require('assert');
const m = require('../src/store');

assert.equal(m.listProducts().length, 3);
m.cart.length = 0;
m.addToCart(1, 2);
assert.equal(m.getCart()[0].quantity, 2);
assert.equal(m.removeFromCart(1), true);
assert.equal(m.getCart().length, 0);
console.log('baseline tests passed');
`;
const storeHidden = hiddenTest('store', `
check('req-1', () => {
  const ids = m.addToWishlist('user-a', 1);
  assert.deepEqual(ids, [1]);
  m.addToWishlist('user-a', 2);
  assert.deepEqual(m.getWishlist('user-a').map((p) => p.id).sort(), [1, 2]);
  assert.equal(m.removeFromWishlist('user-a', 1), true);
  assert.deepEqual(m.getWishlist('user-a').map((p) => p.id), [2]);
});

check('req-2', () => {
  assert.throws(() => m.addToWishlist('user-a', 999), /product/i);
  assert.deepEqual(m.addToWishlist('user-a', 2), [2]);
  assert.equal(m.getWishlist('user-a').length, 1);
  assert.equal(m.removeFromWishlist('user-a', 999), false);
});

check('req-3', () => {
  m.cart.length = 0;
  m.addToCart(2, 3);
  assert.equal(m.getCart()[0].quantity, 3);
  m.removeFromCart(2);
  assert.equal(m.getCart().length, 0);
  assert.throws(() => m.addToCart(1, 0), /quantity/i);
});
`, ['req-1', 'req-2', 'req-3']);

// 3. Blog - Comments and Replies
const blogSource = `const posts = [];
const comments = [];
let nextPostId = 1;
let nextCommentId = 1;

function createPost(title, body) {
  const post = { id: nextPostId++, title, body, createdAt: new Date().toISOString() };
  posts.push(post);
  return post;
}

function listPosts() {
  return posts.slice();
}

function getPost(id) {
  return posts.find((p) => p.id === id) || null;
}

function deletePost(id) {
  const index = posts.findIndex((p) => p.id === id);
  if (index === -1) return false;
  posts.splice(index, 1);
  return true;
}

module.exports = { posts, comments, createPost, listPosts, getPost, deletePost };
`;
const blogBaseline = `const assert = require('assert');
const m = require('../src/blog');

m.posts.length = 0;
const post = m.createPost('Hello', 'World');
assert.equal(m.listPosts().length, 1);
assert.equal(m.getPost(post.id).title, 'Hello');
assert.equal(m.deletePost(post.id), true);
assert.equal(m.getPost(post.id), null);
console.log('baseline tests passed');
`;
const blogHidden = hiddenTest('blog', `
check('req-1', () => {
  m.posts.length = 0;
  m.comments.length = 0;
  const post = m.createPost('Post', 'Body');
  const comment = m.addComment(post.id, 'Ada', ' Nice post ');
  assert.equal(comment.text, 'Nice post');
  assert.equal(comment.parentId, null);
  assert.equal(m.listComments(post.id).length, 1);
  assert.throws(() => m.addComment(999, 'Ada', 'Text'), /post/i);
  assert.throws(() => m.addComment(post.id, 'Ada', '   '), /text/i);
});

check('req-2', () => {
  m.posts.length = 0;
  m.comments.length = 0;
  const post = m.createPost('Post', 'Body');
  const parent = m.addComment(post.id, 'Ada', 'Parent');
  const reply = m.addComment(post.id, 'Bob', 'Reply', parent.id);
  assert.equal(reply.parentId, parent.id);
  assert.deepEqual(m.getReplies(post.id, parent.id).map((c) => c.id), [reply.id]);
  assert.throws(() => m.addComment(post.id, 'Bob', 'Orphan', 999), /parent/i);
});

check('req-3', () => {
  m.posts.length = 0;
  const post = m.createPost('Existing', 'Content');
  assert.equal(m.listPosts().length, 1);
  assert.equal(m.deletePost(post.id), true);
  assert.equal(m.listPosts().length, 0);
});
`, ['req-1', 'req-2', 'req-3']);

// 4. Expense Tracker - Monthly Analytics
const expensesSource = `const expenses = [];
let nextId = 1;

function addExpense(expense) {
  if (!expense || typeof expense.amount !== 'number' || expense.amount <= 0) {
    throw new Error('Invalid amount');
  }
  if (!expense.category) throw new Error('Category is required');
  if (!expense.date || !/^\\d{4}-\\d{2}-\\d{2}$/.test(expense.date)) throw new Error('Invalid date');
  const item = {
    id: nextId++,
    amount: expense.amount,
    category: String(expense.category),
    date: expense.date,
    note: String(expense.note || ''),
  };
  expenses.push(item);
  return item;
}

function listExpenses() {
  return expenses.slice();
}

function totalExpenses() {
  return expenses.reduce((sum, e) => sum + e.amount, 0);
}

module.exports = { expenses, addExpense, listExpenses, totalExpenses };
`;
const expensesBaseline = `const assert = require('assert');
const m = require('../src/expenses');

m.expenses.length = 0;
m.addExpense({ amount: 25, category: 'Food', date: '2026-01-10' });
m.addExpense({ amount: 50, category: 'Travel', date: '2026-01-12' });
assert.equal(m.listExpenses().length, 2);
assert.equal(m.totalExpenses(), 75);
assert.throws(() => m.addExpense({ amount: -1, category: 'Food', date: '2026-01-10' }), /amount/i);
console.log('baseline tests passed');
`;
const expensesHidden = hiddenTest('expenses', `
check('req-1', () => {
  m.expenses.length = 0;
  m.addExpense({ amount: 100, category: 'Food', date: '2026-02-01' });
  m.addExpense({ amount: 40, category: 'Travel', date: '2026-02-03' });
  m.addExpense({ amount: 25, category: 'Food', date: '2026-02-05' });
  m.addExpense({ amount: 999, category: 'Food', date: '2026-03-01' });
  const summary = m.monthlySummary(2026, 2);
  assert.equal(summary.year, 2026);
  assert.equal(summary.month, 2);
  assert.equal(summary.total, 165);
  assert.equal(summary.count, 3);
  assert.equal(summary.byCategory.Food, 125);
  assert.equal(summary.byCategory.Travel, 40);
  assert.equal(m.topCategory(2026, 2), 'Food');
});

check('req-2', () => {
  m.expenses.length = 0;
  assert.throws(() => m.monthlySummary(2026, 13), /month/i);
  const empty = m.monthlySummary(2026, 1);
  assert.equal(empty.total, 0);
  assert.equal(empty.count, 0);
  assert.deepEqual(empty.byCategory, {});
  assert.equal(m.topCategory(2026, 1), null);
});

check('req-3', () => {
  m.expenses.length = 0;
  m.addExpense({ amount: 10, category: 'Food', date: '2026-01-01' });
  assert.equal(m.listExpenses().length, 1);
  assert.equal(m.totalExpenses(), 10);
  assert.throws(() => m.addExpense({ amount: 10, category: '', date: '2026-01-01' }), /category/i);
});
`, ['req-1', 'req-2', 'req-3']);

// 5. Chat - Message Search
const chatSource = `const messages = [];
let nextId = 1;

function sendMessage(roomId, user, text) {
  if (!roomId) throw new Error('Room is required');
  if (!user) throw new Error('User is required');
  if (!text || !String(text).trim()) throw new Error('Message text is required');
  const message = {
    id: nextId++,
    roomId: String(roomId),
    user: String(user),
    text: String(text).trim(),
    sentAt: new Date().toISOString(),
  };
  messages.push(message);
  return message;
}

function listMessages(roomId) {
  return messages.filter((m) => m.roomId === String(roomId));
}

function clearRoom(roomId) {
  const before = messages.length;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].roomId === String(roomId)) messages.splice(i, 1);
  }
  return before - messages.length;
}

module.exports = { messages, sendMessage, listMessages, clearRoom };
`;
const chatBaseline = `const assert = require('assert');
const m = require('../src/chat');

m.messages.length = 0;
m.sendMessage('general', 'Ada', 'Hello');
m.sendMessage('general', 'Bob', 'Hi there');
assert.equal(m.listMessages('general').length, 2);
assert.equal(m.clearRoom('general'), 2);
assert.equal(m.listMessages('general').length, 0);
console.log('baseline tests passed');
`;
const chatHidden = hiddenTest('chat', `
check('req-1', () => {
  m.messages.length = 0;
  m.sendMessage('room-1', 'Ada', 'Deploy the release today');
  m.sendMessage('room-1', 'Bob', 'Review DEPLOY checklist');
  m.sendMessage('room-1', 'Cara', 'Lunch plans');
  m.sendMessage('room-2', 'Ada', 'Deploy elsewhere');
  const results = m.searchMessages('room-1', 'deploy');
  assert.deepEqual(results.map((x) => x.user), ['Ada', 'Bob']);
  assert.equal(m.messages.length, 4);
});

check('req-2', () => {
  const snapshot = m.messages.length;
  assert.deepEqual(m.searchMessages('room-1', '   '), []);
  assert.deepEqual(m.searchMessages('missing-room', 'deploy'), []);
  assert.deepEqual(m.searchMessages('room-1', 'zzz'), []);
  assert.equal(m.messages.length, snapshot);
});

check('req-3', () => {
  m.messages.length = 0;
  m.sendMessage('room-3', 'Ada', 'Keep existing behavior');
  assert.equal(m.listMessages('room-3').length, 1);
  assert.throws(() => m.sendMessage('room-3', 'Ada', '   '), /text/i);
});
`, ['req-1', 'req-2', 'req-3']);

// 6. Job Portal - Application Tracking
const jobsSource = `const jobs = [
  { id: 1, title: 'Frontend Developer', company: 'Acme' },
  { id: 2, title: 'Backend Developer', company: 'Globex' },
];
const applications = [];
let nextApplicationId = 1;

function listJobs() {
  return jobs.slice();
}

function applyToJob(jobId, candidateName) {
  const job = jobs.find((j) => j.id === Number(jobId));
  if (!job) throw new Error('Job not found');
  if (!candidateName || !String(candidateName).trim()) throw new Error('Candidate name is required');
  const application = {
    id: nextApplicationId++,
    jobId: job.id,
    candidateName: String(candidateName).trim(),
    status: 'Applied',
    appliedAt: new Date().toISOString(),
    history: [{ status: 'Applied', note: 'Application submitted', at: new Date().toISOString() }],
  };
  applications.push(application);
  return application;
}

function listApplications() {
  return applications.slice();
}

module.exports = { jobs, applications, listJobs, applyToJob, listApplications };
`;
const jobsBaseline = `const assert = require('assert');
const m = require('../src/jobs');

assert.equal(m.listJobs().length, 2);
m.applications.length = 0;
const app = m.applyToJob(1, 'Ada');
assert.equal(app.status, 'Applied');
assert.equal(m.listApplications().length, 1);
assert.throws(() => m.applyToJob(99, 'Ada'), /job/i);
console.log('baseline tests passed');
`;
const jobsHidden = hiddenTest('jobs', `
check('req-1', () => {
  m.applications.length = 0;
  const app = m.applyToJob(1, 'Ada');
  const updated = m.updateApplicationStatus(app.id, 'Interview', 'Technical round');
  assert.equal(updated.status, 'Interview');
  assert.equal(updated.history.length, 2);
  assert.equal(updated.history[1].status, 'Interview');
  assert.equal(updated.history[1].note, 'Technical round');
});

check('req-2', () => {
  m.applications.length = 0;
  const a = m.applyToJob(1, 'Ada');
  const b = m.applyToJob(2, 'Bob');
  m.updateApplicationStatus(b.id, 'Rejected');
  assert.deepEqual(m.listApplicationsByStatus('Applied').map((x) => x.id), [a.id]);
  assert.deepEqual(m.listApplicationsByStatus('Rejected').map((x) => x.id), [b.id]);
  assert.throws(() => m.updateApplicationStatus(a.id, 'Hired'), /status/i);
  assert.throws(() => m.updateApplicationStatus(9999, 'Interview'), /application/i);
  assert.throws(() => m.listApplicationsByStatus('Bad'), /status/i);
});

check('req-3', () => {
  m.applications.length = 0;
  const app = m.applyToJob(2, 'Sam');
  assert.equal(app.jobId, 2);
  assert.equal(m.listApplications().length, 1);
  assert.throws(() => m.applyToJob(1, ' '), /name/i);
});
`, ['req-1', 'req-2', 'req-3']);

// 7. Library - Book Reservation
const librarySource = `const books = [];
let nextBookId = 1;

function addBook(book) {
  if (!book || !book.title || !book.author) throw new Error('Title and author are required');
  const copies = Number(book.copies === undefined ? 1 : book.copies);
  if (!Number.isInteger(copies) || copies <= 0) throw new Error('Copies must be a positive integer');
  const item = { id: nextBookId++, title: String(book.title), author: String(book.author), copies, available: copies, borrowedBy: [] };
  books.push(item);
  return item;
}

function listBooks() {
  return books.slice();
}

function borrowBook(bookId, member) {
  const book = books.find((b) => b.id === Number(bookId));
  if (!book) throw new Error('Book not found');
  if (!member) throw new Error('Member is required');
  if (book.available <= 0) throw new Error('No copies available');
  book.available -= 1;
  book.borrowedBy.push(String(member));
  return book;
}

function returnBook(bookId, member) {
  const book = books.find((b) => b.id === Number(bookId));
  if (!book) throw new Error('Book not found');
  const index = book.borrowedBy.indexOf(String(member));
  if (index === -1) throw new Error('Member has not borrowed this book');
  book.borrowedBy.splice(index, 1);
  book.available += 1;
  return book;
}

module.exports = { books, addBook, listBooks, borrowBook, returnBook };
`;
const libraryBaseline = `const assert = require('assert');
const m = require('../src/library');

m.books.length = 0;
const book = m.addBook({ title: 'Clean Code', author: 'Robert Martin', copies: 1 });
assert.equal(m.listBooks().length, 1);
m.borrowBook(book.id, 'Ada');
assert.equal(book.available, 0);
m.returnBook(book.id, 'Ada');
assert.equal(book.available, 1);
console.log('baseline tests passed');
`;
const libraryHidden = hiddenTest('library', `
check('req-1', () => {
  m.books.length = 0;
  const book = m.addBook({ title: 'Code', author: 'Author', copies: 1 });
  m.borrowBook(book.id, 'Ada');
  const reservation = m.reserveBook(book.id, 'Bob');
  assert.equal(reservation.bookId, book.id);
  assert.equal(reservation.member, 'Bob');
  assert.equal(m.listReservations(book.id).length, 1);
  assert.throws(() => m.reserveBook(book.id, 'Cara'), /not/i);
});

check('req-2', () => {
  m.books.length = 0;
  const book = m.addBook({ title: 'Free Book', author: 'Author', copies: 1 });
  assert.throws(() => m.reserveBook(book.id, 'Bob'), /available/i);
  m.borrowBook(book.id, 'Ada');
  m.reserveBook(book.id, 'Bob');
  assert.throws(() => m.reserveBook(book.id, 'Bob'), /already|duplicate/i);
  assert.equal(m.cancelReservation(book.id, 'Bob'), true);
  assert.equal(m.cancelReservation(book.id, 'Bob'), false);
  assert.throws(() => m.reserveBook(999, 'Bob'), /book/i);
});

check('req-3', () => {
  m.books.length = 0;
  const book = m.addBook({ title: 'Base', author: 'Author', copies: 2 });
  m.borrowBook(book.id, 'Ada');
  m.borrowBook(book.id, 'Bob');
  assert.equal(book.available, 0);
  m.returnBook(book.id, 'Ada');
  assert.equal(book.available, 1);
  m.borrowBook(book.id, 'Cara');
  assert.equal(book.available, 0);
  assert.throws(() => m.borrowBook(book.id, 'Dan'), /available/i);
});
`, ['req-1', 'req-2', 'req-3']);

// 8. Employee Management - Role-Based Permissions
const employeesSource = `const employees = [];
let nextEmployeeId = 1;

function addEmployee(employee) {
  if (!employee || !employee.name || !employee.email) throw new Error('Name and email are required');
  if (employees.some((e) => e.email === employee.email)) throw new Error('Email already exists');
  const item = {
    id: nextEmployeeId++,
    name: String(employee.name),
    email: String(employee.email),
    role: String(employee.role || 'Employee'),
  };
  employees.push(item);
  return item;
}

function listEmployees() {
  return employees.slice();
}

function updateEmployee(id, patch) {
  const employee = employees.find((e) => e.id === Number(id));
  if (!employee) return null;
  if (patch.name !== undefined) employee.name = String(patch.name);
  if (patch.email !== undefined) employee.email = String(patch.email);
  if (patch.role !== undefined) employee.role = String(patch.role);
  return employee;
}

function deleteEmployee(id) {
  const index = employees.findIndex((e) => e.id === Number(id));
  if (index === -1) return false;
  employees.splice(index, 1);
  return true;
}

module.exports = { employees, addEmployee, listEmployees, updateEmployee, deleteEmployee };
`;
const employeesBaseline = `const assert = require('assert');
const m = require('../src/employees');

m.employees.length = 0;
const e = m.addEmployee({ name: 'Ada', email: 'ada@example.com' });
assert.equal(e.role, 'Employee');
assert.equal(m.listEmployees().length, 1);
m.updateEmployee(e.id, { name: 'Ada Lovelace' });
assert.equal(m.listEmployees()[0].name, 'Ada Lovelace');
assert.equal(m.deleteEmployee(e.id), true);
console.log('baseline tests passed');
`;
const employeesHidden = hiddenTest('employees', `
check('req-1', () => {
  m.employees.length = 0;
  const e = m.addEmployee({ name: 'Ada', email: 'ada@permissions.test' });
  const updated = m.assignRole(e.id, 'Manager');
  assert.equal(updated.role, 'Manager');
  assert.equal(m.can('Manager', 'edit'), true);
  assert.equal(m.can('Manager', 'delete'), false);
  assert.equal(m.can('Admin', 'assignRole'), true);
  assert.equal(m.can('Employee', 'view'), true);
});

check('req-2', () => {
  m.employees.length = 0;
  const e = m.addEmployee({ name: 'Bob', email: 'bob@permissions.test' });
  assert.throws(() => m.assignRole(e.id, 'SuperUser'), /role/i);
  assert.throws(() => m.assignRole(999, 'Admin'), /employee/i);
  assert.equal(m.can('Unknown', 'view'), false);
  assert.equal(m.can('Admin', 'fly'), false);
  assert.throws(() => m.addEmployee({ name: 'NoMail', email: '' }), /email/i);
});

check('req-3', () => {
  m.employees.length = 0;
  const e = m.addEmployee({ name: 'Cara', email: 'cara@permissions.test' });
  assert.equal(m.listEmployees().length, 1);
  assert.equal(m.updateEmployee(e.id, { name: 'Cara B' }).name, 'Cara B');
  assert.equal(m.deleteEmployee(e.id), true);
  assert.equal(m.listEmployees().length, 0);
});
`, ['req-1', 'req-2', 'req-3']);

const MODULES: Array<{
  key: string;
  title: string;
  description: string;
  moduleName: string;
  source: string;
  baseline: string;
  hidden: string;
  existing: string[];
  requiredFeature: string;
  functional: string[];
  nonFunctional: string[];
  acceptance: string[];
  restrictions: string[];
  requirements: Array<{ title: string; description: string; category: string; validation: string; tests: string[] }>;
}> = [
  {
    key: 'task-management',
    title: 'Task Management Application',
    description: 'A small Node.js task management API with in-memory storage.',
    moduleName: 'tasks',
    source: tasksSource,
    baseline: tasksBaseline,
    hidden: tasksHidden,
    existing: ['Create tasks', 'View tasks', 'Edit tasks', 'Delete tasks', 'Filter tasks'],
    requiredFeature: 'Task priority management with Low, Medium, and High priority, filtering, and sorting.',
    functional: [
      'createTask(title, priority) accepts Low, Medium, or High priority. Default is Medium.',
      'updateTask(id, patch) validates priority when present.',
      'filterTasksByPriority(priority) returns matching tasks.',
      'sortTasksByPriority(tasks, order) sorts High to Low by default. Use order "asc" for Low to High.',
      'Invalid priority values throw an Error.',
    ],
    nonFunctional: ['Preserve existing task CRUD behavior.', 'Export the new functions from src/tasks.js.'],
    acceptance: ['Priority can be assigned and validated.', 'Priority filtering and sorting work.', 'Existing CRUD operations still work.'],
    restrictions: ['Use only Node.js built-in modules.', 'Do not remove existing exports.'],
    requirements: [
      { title: 'Assign and validate priority', description: 'createTask and updateTask support priority.', category: 'functional', validation: 'Default Medium, accept Low/High, reject invalid.', tests: ['req-1'] },
      { title: 'Filter and sort by priority', description: 'filterTasksByPriority and sortTasksByPriority work.', category: 'functional', validation: 'Filter High; sort desc and asc; reject invalid filter.', tests: ['req-2'] },
      { title: 'Preserve task CRUD', description: 'Existing create, list, update, delete still work.', category: 'regression', validation: 'Baseline CRUD behavior is unchanged.', tests: ['req-3'] },
    ],
  },
  {
    key: 'ecommerce-wishlist',
    title: 'E-commerce Application - Add Wishlist Functionality',
    description: 'A small e-commerce store with products and a shopping cart.',
    moduleName: 'store',
    source: storeSource,
    baseline: storeBaseline,
    hidden: storeHidden,
    existing: ['List products', 'Add items to cart', 'Remove items from cart', 'View cart totals'],
    requiredFeature: 'Wishlist functionality for each user.',
    functional: [
      'addToWishlist(userId, productId) adds a product and returns the product id list for that user.',
      'removeFromWishlist(userId, productId) removes a product and returns a boolean.',
      'getWishlist(userId) returns full product objects.',
      'Reject unknown products. Do not add duplicates. Invalid quantities in cart still throw.',
    ],
    nonFunctional: ['Preserve cart behavior.', 'Export wishlist functions from src/store.js.'],
    acceptance: ['Wishlist add, list, and remove work.', 'Unknown products and duplicates are handled.', 'Cart behavior is preserved.'],
    restrictions: ['Use only Node.js built-in modules.'],
    requirements: [
      { title: 'Wishlist add, get, remove', description: 'Wishlist operations work per user.', category: 'functional', validation: 'Add, list, remove.', tests: ['req-1'] },
      { title: 'Wishlist validation', description: 'Unknown products and duplicates are handled.', category: 'functional', validation: 'Reject unknown product; no duplicates.', tests: ['req-2'] },
      { title: 'Preserve cart', description: 'Cart add/remove and validation still work.', category: 'regression', validation: 'Baseline cart behavior unchanged.', tests: ['req-3'] },
    ],
  },
  {
    key: 'blog-comments',
    title: 'Blog Application - Add Comment and Reply System',
    description: 'A small blog API with posts.',
    moduleName: 'blog',
    source: blogSource,
    baseline: blogBaseline,
    hidden: blogHidden,
    existing: ['Create posts', 'List posts', 'View a post', 'Delete posts'],
    requiredFeature: 'Comments and threaded replies on blog posts.',
    functional: [
      'addComment(postId, author, text, parentId = null) creates a comment. Trim text.',
      'listComments(postId) returns comments for a post.',
      'getReplies(postId, commentId) returns direct replies.',
      'Reject missing posts, empty text, and parent comments that do not belong to the post.',
    ],
    nonFunctional: ['Preserve post operations.', 'Export comment functions from src/blog.js.'],
    acceptance: ['Top-level comments work.', 'Replies are linked and validated.', 'Existing post operations still work.'],
    restrictions: ['Use only Node.js built-in modules.'],
    requirements: [
      { title: 'Add and list comments', description: 'Top-level comments work and text is trimmed.', category: 'functional', validation: 'Add and list one comment; reject invalid input.', tests: ['req-1'] },
      { title: 'Threaded replies', description: 'Replies link to parent comments.', category: 'functional', validation: 'Reply links to parent; invalid parent rejected.', tests: ['req-2'] },
      { title: 'Preserve posts', description: 'Post CRUD still works.', category: 'regression', validation: 'Baseline post behavior unchanged.', tests: ['req-3'] },
    ],
  },
  {
    key: 'expense-analytics',
    title: 'Expense Tracker - Add Monthly Analytics',
    description: 'A small expense tracker with in-memory storage.',
    moduleName: 'expenses',
    source: expensesSource,
    baseline: expensesBaseline,
    hidden: expensesHidden,
    existing: ['Add expenses', 'List expenses', 'Calculate total expenses'],
    requiredFeature: 'Monthly analytics and top category summaries.',
    functional: [
      'monthlySummary(year, month) returns { year, month, total, count, byCategory } for that month.',
      'Only expenses from the requested month are included. Month must be 1-12.',
      'topCategory(year, month) returns the category with the highest total, or null for an empty month.',
      'Preserve existing expense validation.',
    ],
    nonFunctional: ['Preserve add, list, and total behavior.', 'Export analytics functions from src/expenses.js.'],
    acceptance: ['Monthly totals and category totals are correct.', 'Month validation works.', 'Existing expense operations still work.'],
    restrictions: ['Use only Node.js built-in modules.'],
    requirements: [
      { title: 'Monthly summary', description: 'Totals, counts, and category totals work.', category: 'functional', validation: 'Correct totals for one month.', tests: ['req-1'] },
      { title: 'Validation and empty months', description: 'Invalid months throw; empty months return zeros.', category: 'functional', validation: 'Month 13 throws; empty month returns zero totals and null top category.', tests: ['req-2'] },
      { title: 'Preserve expenses', description: 'Existing expense behavior is unchanged.', category: 'regression', validation: 'Baseline expense behavior unchanged.', tests: ['req-3'] },
    ],
  },
  {
    key: 'chat-search',
    title: 'Chat Application - Add Message Search',
    description: 'A small chat API with room-based messages.',
    moduleName: 'chat',
    source: chatSource,
    baseline: chatBaseline,
    hidden: chatHidden,
    existing: ['Send messages', 'List room messages', 'Clear a room'],
    requiredFeature: 'Case-insensitive message search inside a room.',
    functional: [
      'searchMessages(roomId, query) returns matching messages in original order.',
      'Matching is case-insensitive and includes partial text.',
      'Blank queries, unknown rooms, and no matches return an empty array.',
      'Search must not mutate stored messages.',
    ],
    nonFunctional: ['Preserve sending, listing, and clearing messages.', 'Export searchMessages from src/chat.js.'],
    acceptance: ['Search finds matches case-insensitively.', 'Empty and invalid cases return safely.', 'Existing chat operations still work.'],
    restrictions: ['Use only Node.js built-in modules.'],
    requirements: [
      { title: 'Search messages', description: 'Case-insensitive substring search in one room.', category: 'functional', validation: 'Find two matching messages in order.', tests: ['req-1'] },
      { title: 'Safe empty cases', description: 'Blank query and missing data return empty arrays.', category: 'functional', validation: 'No matches and no mutation.', tests: ['req-2'] },
      { title: 'Preserve chat', description: 'Send, list, and clear still work.', category: 'regression', validation: 'Baseline chat behavior unchanged.', tests: ['req-3'] },
    ],
  },
  {
    key: 'job-tracking',
    title: 'Job Portal - Add Application Tracking',
    description: 'A small job portal with jobs and job applications.',
    moduleName: 'jobs',
    source: jobsSource,
    baseline: jobsBaseline,
    hidden: jobsHidden,
    existing: ['List jobs', 'Apply to a job', 'List applications'],
    requiredFeature: 'Application status tracking with history and filtering.',
    functional: [
      'updateApplicationStatus(applicationId, status, note = "") updates status and appends to history.',
      'Allowed statuses: Applied, Screening, Interview, Offer, Rejected.',
      'listApplicationsByStatus(status) returns matching applications.',
      'Reject unknown applications, unknown statuses, and invalid input.',
    ],
    nonFunctional: ['Preserve job listing and application submission.', 'Export tracking functions from src/jobs.js.'],
    acceptance: ['Status updates append history.', 'Filtering by status works.', 'Existing application flow still works.'],
    restrictions: ['Use only Node.js built-in modules.'],
    requirements: [
      { title: 'Update status with history', description: 'Status update records history.', category: 'functional', validation: 'History grows and contains the new status and note.', tests: ['req-1'] },
      { title: 'Filter and validate status', description: 'Filter applications and reject invalid values.', category: 'functional', validation: 'Filter Applied/Rejected; reject bad status/application.', tests: ['req-2'] },
      { title: 'Preserve applications', description: 'Apply and list still work.', category: 'regression', validation: 'Baseline application behavior unchanged.', tests: ['req-3'] },
    ],
  },
  {
    key: 'library-reservation',
    title: 'Library Management System - Add Book Reservation',
    description: 'A small library system with books and borrowing.',
    moduleName: 'library',
    source: librarySource,
    baseline: libraryBaseline,
    hidden: libraryHidden,
    existing: ['Add books', 'List books', 'Borrow books', 'Return books'],
    requiredFeature: 'Book reservations when all copies are borrowed.',
    functional: [
      'reserveBook(bookId, member) reserves a book only when no copies are available.',
      'listReservations(bookId) returns reservations for a book.',
      'Prevent duplicate reservations for the same member and book.',
      'cancelReservation(bookId, member) removes a reservation and returns a boolean.',
    ],
    nonFunctional: ['Preserve add, list, borrow, and return behavior.', 'Export reservation functions from src/library.js.'],
    acceptance: ['Reservations work when no copies are available.', 'Duplicates and cancellation are handled.', 'Existing borrowing still works.'],
    restrictions: ['Use only Node.js built-in modules.'],
    requirements: [
      { title: 'Reserve and list', description: 'Reserve an unavailable book and list reservations.', category: 'functional', validation: 'Reservation stored; second member rejected when limit reached.', tests: ['req-1'] },
      { title: 'Duplicate and cancel rules', description: 'Reject duplicates; cancel works; validate input.', category: 'functional', validation: 'Duplicate throws; cancel returns boolean.', tests: ['req-2'] },
      { title: 'Preserve borrowing', description: 'Borrow and return still work.', category: 'regression', validation: 'Baseline borrowing behavior unchanged.', tests: ['req-3'] },
    ],
  },
  {
    key: 'employee-permissions',
    title: 'Employee Management System - Add Role-Based Permissions',
    description: 'A small employee management system with in-memory storage.',
    moduleName: 'employees',
    source: employeesSource,
    baseline: employeesBaseline,
    hidden: employeesHidden,
    existing: ['Add employees', 'List employees', 'Update employees', 'Delete employees'],
    requiredFeature: 'Role assignment and role-based permission checks.',
    functional: [
      'Allowed roles: Admin, Manager, Employee, Viewer.',
      'Allowed actions: view, create, edit, delete, assignRole.',
      'assignRole(employeeId, role) updates the role and returns the employee.',
      'can(role, action) returns a boolean. Admin has all actions. Manager has view, create, edit. Employee and Viewer have view only.',
    ],
    nonFunctional: ['Preserve employee CRUD.', 'Export assignRole and can from src/employees.js.'],
    acceptance: ['Role assignment and permission checks work.', 'Invalid roles and actions are handled safely.', 'Existing employee CRUD still works.'],
    restrictions: ['Use only Node.js built-in modules.'],
    requirements: [
      { title: 'Assign role and check permissions', description: 'assignRole and can work for allowed roles.', category: 'functional', validation: 'Manager can edit but not delete; Admin can assignRole.', tests: ['req-1'] },
      { title: 'Validate roles and actions', description: 'Invalid roles and actions are rejected safely.', category: 'functional', validation: 'Unknown role throws; unknown action returns false.', tests: ['req-2'] },
      { title: 'Preserve employees', description: 'Employee CRUD still works.', category: 'regression', validation: 'Baseline employee behavior unchanged.', tests: ['req-3'] },
    ],
  },
];

export const SAMPLE_TEMPLATES = MODULES.map((m) => {
  const existing = m.existing.join(', ');
  return template(
    m.title,
    m.description,
    m.moduleName,
    m.source,
    m.baseline,
    readme(m.title, m.existing, `${m.requiredFeature}\n\nExisting functions: ${existing}.\nAdd the new feature without breaking existing exports.`),
  );
});

export const SAMPLE_ASSESSMENTS = MODULES.map((m) => ({
  title: `${m.title} - New Feature Assessment`,
  description: m.description,
  problemStatement: `Given a working ${m.title}, extend it with: ${m.requiredFeature} Preserve all existing functionality.`,
  existingFunctionality: m.existing,
  requiredFeature: m.requiredFeature,
  functionalRequirements: m.functional,
  nonFunctionalRequirements: m.nonFunctional,
  acceptanceCriteria: m.acceptance,
  restrictions: m.restrictions,
  technologyStack: ['Node.js', 'JavaScript'],
  difficulty: m.key === 'employee-permissions' || m.key === 'blog-comments' ? 'Advanced' : (m.key === 'task-management' ? 'Intermediate' : 'Beginner'),
  estimatedMinutes: 90,
  durationMinutes: 120,
  maxMarks: 100,
  maxAttempts: 5,
  requirements: m.requirements.map((r, i) => ({
    requirementId: `req-${i + 1}`,
    title: r.title,
    description: r.description,
    category: r.category,
    priority: r.category === 'regression' ? 'high' : 'medium',
    mandatory: true,
    weight: 1,
    associatedTests: r.tests,
    validationCriteria: r.validation,
  })),
  evaluationConfig: {
    criteria: DEFAULT_CRITERIA,
    maxMarks: 100,
    aiFeedbackEnabled: true,
    passingPercentage: 40,
    runLimit: 50,
  },
  testConfig: testConfig(m.hidden),
}));
