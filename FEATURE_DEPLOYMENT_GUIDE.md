# AETHER – Feature Deployment Round

This guide covers the Feature Deployment assessment module: architecture, APIs, database collections, execution and security design, admin and candidate workflows, evaluation, tests, deployment, and known limits.

## 1. Existing architecture reused

AETHER already provides:

- JWT authentication, candidate/admin roles, and route-level authorization.
- Express 5 + TypeScript backend mounted in `backend/src/app.ts`.
- React + Vite frontend with Monaco (`@monaco-editor/react`), Tailwind, and existing admin navigation.
- MongoDB/Mongoose models and rate limiters.
- Gemini integration through `backend/src/services/ai/provider.ts`.
- Existing execution patterns from Coding/Debugging modules.

The new module is integrated into those conventions. It does not create a second application.

## 2. Module structure

### Backend

`backend/src/featureDeployment/`

- `constants.ts` – difficulties, statuses, technologies, limits, default criteria and test config.
- `models/`
  - `FeatureDeploymentAssessment.ts`
  - `FeatureDeploymentProjectTemplate.ts`
  - `FeatureDeploymentAttempt.ts`
  - `FeatureDeploymentEvaluation.ts`
  - `WorkspaceMetadata.ts`
- `services/`
  - `assessment.service.ts` – assessment CRUD, publish/unpublish/archive/duplicate, candidate listing, hidden-test redaction.
  - `projectTemplate.service.ts` – template CRUD, ZIP archive validation, HTTPS Git import, baseline validation and publishing.
  - `workspace.service.ts` – isolated workspace folders, safe file operations, allow-listed command execution, timeouts, output caps, preview process management, cleanup.
  - `attempt.service.ts` – attempt lifecycle, autosave, build/test, preview, reset, submit, results, admin attempts, analytics.
  - `evaluation.service.ts` – deterministic build/test/regression/hidden-test evaluation, requirement results, static quality checks, optional AI review.
  - `seed.service.ts` – idempotent sample seeding with starter validation.
  - `utils.ts` – path traversal protection, path containment, limits, errors.
- `routes/`
  - `featureDeployment.routes.ts` – candidate APIs.
  - `featureDeployment.admin.routes.ts` – admin APIs.
  - `preview.routes.ts` – token-scoped preview proxy (no AETHER auth cookies forwarded).
- `seed/sampleProjects.ts` – eight working Node.js starter projects with baseline tests, hidden tests, requirements and evaluation config.
- `backend/src/scripts/seedFeatureDeployment.ts` – seed entry point (`npm run seed:feature-deployment`).

### Frontend

`frontend/src/app/features/feature-deployment/`

- `pages/FeatureDeploymentDashboardPage.tsx` – backend-driven cards, filters, attempt/best-score summary, instructions gate.
- `pages/FeatureDeploymentWorkspacePage.tsx` – file explorer, Monaco tabs, save/autosave, timer, build/test/terminal/log/errors/history panels, preview iframe, resizable panels.
- `pages/FeatureDeploymentResultPage.tsx` – score breakdown, requirement results, regression status, code quality, AI feedback, changed-file viewer.
- `pages/AdminFeatureDeploymentPage.tsx` – assessment CRUD/publish/duplicate/preview, ZIP upload, Git import, file browser, template validation/publish, attempts, analytics.
- `services/featureDeployment.ts` – typed API client.
- `types.ts` – shared frontend types.
- `utils.ts` – language detection, timer/output formatting, file tree, dirty-file and best-score helpers.
- `featureDeployment.test.ts` – frontend logic tests.

Routes and navigation are wired in `frontend/src/app/App.tsx` and `frontend/src/app/components/navigation.ts`.

## 3. Database collections added

- `FeatureDeploymentProjectTemplate`
  - name, description, technology stack, file manifest, runtime, build/test/preview/start commands, allowed commands, dependency config, baseline test results, version, status, createdBy.
- `FeatureDeploymentAssessment`
  - title, description, problem statement, existing/required functionality, requirements, evaluation config, test config (including hidden tests), difficulty, duration, marks, attempts, publication status, version, availability dates.
- `FeatureDeploymentAttempt`
  - user, assessment/template references and versions, attempt number, workspace id, status, files snapshot, start/save/submit timestamps, expiry, time spent, score, evaluation reference, change summary, snapshot with private evaluation secrets.
- `FeatureDeploymentEvaluation`
  - build/test/visible/regression/hidden results, acceptance results, criterion scores, final score, pass status, code quality, performance, AI feedback.
- `WorkspaceMetadata`
  - workspace id, attempt/user ids, provider, status, root path, limits, creation/expiry/cleanup fields.

Indexes are defined on user, assessment, workspace, attempt, and evaluation ids. Attempt and evaluation docs are linked by `attemptId`.

## 4. Workspace execution and security

Implemented controls:

- Every attempt gets a unique workspace directory under `<tmp>/aether-fd-workspaces/<workspaceId>`.
- File paths use POSIX normalization and containment checks. Absolute and `..` escapes are rejected.
- Symbolic links are rejected on file reads/writes and in uploaded archives.
- Commands run with `spawn(..., { shell: false })`. Only allow-listed commands can run.
- Command arguments with shell metacharacters are rejected.
- Windows resolves global `npm`/`npx` to `node .../npm-cli.js` and `node` to the current Node executable, so workspace commands work without `shell: true`.
- Commands receive an allow-listed environment only. Backend secrets such as `JWT_ACCESS_SECRET` and database URLs are not inherited.
- Timeouts kill the process tree on Windows (`taskkill /T /F`) or send `SIGKILL` elsewhere.
- Output is capped by `FD_LIMITS.maxCommandOutputBytes`.
- File count and size limits are enforced for templates and workspaces.
- Attempts enforce ownership, status, expiry, attempt limits and terminal command limits.
- Workspaces are destroyed after submission and preview processes are stopped on cleanup.
- Local process execution is allowed in development/tests. In production, it is rejected unless `ALLOW_UNSAFE_LOCAL_CODE_EXECUTION=true` is explicitly set.
- No production secrets or Docker socket are mounted into a workspace.

### Preview proxy

`POST /api/feature-deployment/attempts/:attemptId/preview/start` starts the configured preview command with a free local port and a random preview token. The browser loads `/api/feature-deployment/preview/:token/...`.

- The proxy only connects to the registered workspace preview port.
- It strips incoming cookies/Authorization and outgoing `Set-Cookie` headers.
- The iframe uses `sandbox="allow-scripts allow-forms"` (no `allow-same-origin`), giving the preview an opaque origin that cannot read AETHER storage.
- Starting a new preview stops the old preview for that workspace.

### ZIP and Git template import

ZIP upload (`POST /api/admin/feature-deployment/templates/upload`) is parsed in memory with JSZip:

- Rejects archive over size limit, too many entries, oversized files, and excessive total extracted size.
- Rejects path traversal using JSZip's original entry names.
- Rejects UNIX symlink entries.
- Rejects `node_modules`, `.git`, and NUL-containing binary files.
- Strips a common top-level folder when all files share one.
- Never writes extracted paths until files are validated into the template.

Git import (`POST /api/admin/feature-deployment/templates/import-git`):

- Accepts HTTPS URLs only.
- Rejects credentials in the URL.
- Allows only hosts in `FD_GIT_ALLOWED_HOSTS` (default `github.com`).
- Clones to a temporary directory with `GIT_TERMINAL_PROMPT=0`, then reads only validated text source files.
- Skips symlinks and `.git`/`node_modules`.

## 5. Evaluation algorithm

On submission:

1. The full workspace is snapshotted into the attempt, not only open editor tabs.
2. Build command runs from the attempt's template snapshot.
3. Visible test command runs on the submitted workspace.
4. Starter test files (`baselineTestPaths` or test-like paths from the template) are restored over the workspace, then the regression command runs. This prevents candidates from weakening baseline tests.
5. Hidden tests are injected from the attempt's private `evaluationSecrets`, run with the hidden command, then removed.
6. Hidden output lines like `PASS req-1` / `FAIL req-2 - message` map to requirement ids. Missing markers fail the requirement when hidden tests are configured.
7. Deterministic criteria scores are calculated:
   - feature correctness: hidden acceptance pass rate,
   - acceptance criteria: mandatory requirement pass rate,
   - regression safety: baseline regression result,
   - integration quality: build result plus real changes,
   - code quality: deterministic static checks on changed files,
   - error handling: validation/error-pattern checks,
   - tests and documentation: changed tests or README.
8. Final score is capped at `maxMarks`; pass/fail uses `passingPercentage`.
9. Gemini review is optional and advisory only. It is schema-normalized and cannot change test results or scores. Evaluation completes if AI is unavailable.

Candidate result output redacts hidden test stdout/stderr and only exposes summary counts. Admin attempts expose hidden results for review.

## 6. Sample assessments

The seed contains eight working Node.js starters, each with baseline tests, hidden tests, requirements, evaluation config and preview server:

1. Task Management – priority management.
2. E-commerce – wishlist.
3. Blog – comments and replies.
4. Expense Tracker – monthly analytics.
5. Chat – message search.
6. Job Portal – application tracking.
7. Library Management – book reservation.
8. Employee Management – role-based permissions.

Each starter builds, passes baseline tests, and fails the hidden feature checks before implementation. Seeding validates build and baseline tests before publishing each template and assessment.

## 7. API summary

All candidate routes require a candidate JWT. Admin routes require an admin JWT and are rate limited.

Candidate (`/api/feature-deployment`):

- `GET /assessments?difficulty=&technology=&search=`
- `GET /assessments/:assessmentId`
- `POST /assessments/:assessmentId/start`
- `GET /attempts/:attemptId`
- `PUT /attempts/:attemptId/save`
- `GET /attempts/:attemptId/files`
- `GET /attempts/:attemptId/files/*filePath`
- `PUT /attempts/:attemptId/files/*filePath`
- `POST /attempts/:attemptId/files`
- `POST /attempts/:attemptId/files/rename`
- `POST /attempts/:attemptId/folders`
- `DELETE /attempts/:attemptId/files/*filePath`
- `POST /attempts/:attemptId/commands`
- `POST /attempts/:attemptId/build`
- `POST /attempts/:attemptId/test`
- `POST /attempts/:attemptId/preview/start`
- `POST /attempts/:attemptId/preview/stop`
- `GET /attempts/:attemptId/preview/logs`
- `POST /attempts/:attemptId/reset`
- `POST /attempts/:attemptId/submit`
- `GET /attempts/:attemptId/result`
- `GET /history`

Preview proxy (token-authenticated, no candidate JWT required):

- `ALL /api/feature-deployment/preview/:token/*`

Admin (`/api/admin/feature-deployment`):

- `GET/POST /assessments`
- `GET/PUT/DELETE /assessments/:assessmentId`
- `POST /assessments/:assessmentId/publish|unpublish|archive|duplicate`
- `GET /assessments/:assessmentId/preview`
- `POST /assessments/:assessmentId/requirements`
- `PUT /assessments/:assessmentId/evaluation`
- `GET/POST /templates`
- `POST /templates/upload`
- `POST /templates/import-git`
- `GET/PUT/DELETE /templates/:templateId`
- `POST /templates/:templateId/validate|publish`
- `GET /attempts`
- `GET /attempts/:attemptId`
- `GET /analytics`
- `POST /seed`

## 8. Environment variables

Add to `backend/.env`:

```text
FD_EXECUTION_PROVIDER=local-isolated
FD_WORKSPACE_ROOT=
FD_GIT_ALLOWED_HOSTS=github.com
ALLOW_UNSAFE_LOCAL_CODE_EXECUTION=false
```

`ALLOW_UNSAFE_LOCAL_CODE_EXECUTION` is only needed when deliberately running the local provider in production. For a hardened production deployment, use container-per-workspace execution.

## 9. Local setup and deployment

Backend:

```bash
cd backend
npm install
npm run build
npm run seed:feature-deployment
npm run dev
```

Frontend:

```bash
cd frontend
npm install
npm run build
npm run dev
```

The existing Docker Compose setup still applies to the main AETHER services. MongoDB must be reachable through `MONGODB_URI` for seeding and normal use.

### Resource requirements

- MongoDB for module collections.
- Node.js 20+ for backend and workspace projects.
- Disk space for isolated workspaces under the configured temp root; clean after submission.
- Sufficient RAM/CPU for concurrent build/test/preview processes. Local process limits are timeouts, output caps and file caps; OS-level CPU/memory/network quotas require the container provider.

## 10. Tests run

- Backend build: `cd backend && npm run build`
- Feature Deployment routes: `npx jest tests/feature-deployment.test.js --runInBand` – 6 passed
- Feature Deployment workflow (ZIP security, workspace isolation, secrets, timeout, preview proxy, hidden-test evaluation): `npx jest tests/feature-deployment-workflow.test.js --runInBand` – 11 passed
- Regression suites (Debugging + System Design + Coding + Auth): passed in the runs recorded in the final response.
- Frontend typecheck: `cd frontend && npm run typecheck`
- Frontend Feature Deployment tests: `npm run test:feature-deployment` – 6 passed
- Frontend production build: `cd frontend && npm run build`

## 11. Known limitations

- The default/only execution provider is a local isolated child-process workspace. It blocks secrets, restricts paths/commands, and applies timeouts and output limits, but it is not OS-level isolation. In production, local execution is rejected unless the explicit override is set. A Docker/container workspace provider is the recommended next step for untrusted public use.
- CPU, memory, disk, network, process-count and connection-count quotas are not enforced at OS level by the local provider.
- Network access is not blocked at OS level for workspace commands; dependency installation is restricted by command policy and install policy, but the local child process can still use the host network.
- Live preview is served through a token proxy and opaque-origin iframe. It is not a separate hostname and does not implement per-project proxy hardening beyond the documented header stripping and sandbox.
- The eight sample projects are Node.js/JavaScript projects. React/Python/FastAPI templates can be added by admins, but the seeded samples do not include them.
- UI workflows were typechecked and built, but not clicked through in a browser in this environment.
- The configured Atlas database was not modified during verification; run `npm run seed:feature-deployment` or use the admin Seed button to load samples.
