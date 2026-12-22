# AI Coding Round — Implementation & Run Guide

Two-stage practical assessment module for AETHER:

1. **Stage 1 — Project Repair and Debugging**: the candidate receives a runnable starter project with hidden defects, repairs it, and keeps existing functionality working.
2. **Stage 2 — New Feature Implementation**: the candidate continues in the **same workspace** (repaired Stage 1 files are retained) and implements new requirements.

## Architecture and reuse

The module builds on existing AETHER infrastructure; it does not duplicate it.

- **Workspace/sandbox**: reuses `backend/src/featureDeployment/services/workspace.service.ts` (isolated workspace directories, safe environment, approved command allowlist, local provider gating with `ALLOW_UNSAFE_LOCAL_CODE_EXECUTION`).
- **Archive validation & Git import**: reuses `extractArchiveFiles` and `runGit` from `backend/src/featureDeployment/services/projectTemplate.service.ts`.
- **Preview proxy**: `featureDeploymentPreviewRoutes` mounted at `/api/ai-coding/preview`.
- **Frontend primitives**: reuses Feature Deployment utilities (file tree, language detection, output formatting, best-score computation) and the existing auth, role guards, routing, and UI styling.

### Backend (`backend/src/aiCoding/`)

- `constants.ts` — limits, default criteria, weights, AI policies, default test configuration.
- `models/` — `AICodingProjectTemplate`, `AICodingAssessment`, `AICodingStage`, `AICodingAttempt`, `AICodingSubmission`, `AICodingEvaluation`.
- `services/assessment.service.ts` — CRUD, versioning, stage upsert, criteria normalization, candidate-safe sanitization.
- `services/projectTemplate.service.ts` — template upload (ZIP), approved Git import, validation, publish, delete.
- `services/attempt.service.ts` — start, workspace files, save/rename/delete, command runs (build/test), preview, reset, submit stage, stage transition, AI assistance, results, history, admin listing.
- `services/evaluation.service.ts` — evaluates submissions in a **temporary cloned workspace** (never mutates candidate workspace): build, visible tests, injected hidden tests, regression tests, hidden Stage 1 re-run in Stage 2, defect/requirement marker parsing, criterion scoring, distinctions, deterministic feedback.
- `services/aiAssistant.service.ts` — policy gate and AI requests through the existing JSON-generation service; hidden tests/expected solutions are never included.
- `services/seed.service.ts` + `seed/sampleProjects.ts` — 12 sample assessments (4 Easy, 4 Medium, 4 Hard).
- `routes/aiCoding.routes.ts` — candidate API at `/api/ai-coding`.
- `routes/aiCoding.admin.routes.ts` — admin API at `/api/admin/ai-coding`.

### Frontend (`frontend/src/app/features/ai-coding/`)

- `pages/AiCodingDashboardPage.tsx` — catalogue with difficulty, technology, category, status, and duration filters; instruction acceptance before start.
- `pages/AiCodingWorkspacePage.tsx` — file explorer, Monaco editor, autosave, terminal, build/test/logs/problems/history, preview, AI panel, instructions, stage submit, awaiting-approval banner.
- `pages/AiCodingResultPage.tsx` — overall and stage scores, criteria breakdown, build/visible/hidden/regression summaries, defect and acceptance outcomes, distinctions, deterministic and AI feedback, submission history.
- `pages/AdminAiCodingPage.tsx` — Assessments, Project Templates, Attempts, Analytics tabs; create/edit assessments with defects/requirements/hidden tests JSON, template ZIP upload/Git import, inspection, Stage 2 approval, seed button.
- `services/aiCoding.ts`, `types.ts`, `utils.ts` — API clients and helpers.

Routes registered in `frontend/src/app/App.tsx` and `frontend/src/app/components/navigation.ts`:

| Path | Access |
| --- | --- |
| `/ai-coding` | Candidate |
| `/ai-coding/attempts/:attemptId` | Candidate |
| `/ai-coding/attempts/:attemptId/result` | Candidate |
| `/admin/ai-coding` | Admin |

## Evaluation flow

1. Starting an attempt snapshots the sanitized assessment, template, and protected evaluation secrets (hidden tests, defects, requirements, expected behavior, mappings). Candidates never receive hidden tests or defect lists.
2. Saving files updates the candidate workspace only.
3. Stage 1 submission evaluates in a temporary clone: build → visible tests → hidden defect tests (markers `PASS <id>` / `FAIL <id>`) → regression tests. Criteria are normalized and scaled to the stage marks.
4. Stage transition modes: `after_evaluation` (default), `auto_after_submit`, or `manual_approval` (admin approves through Attempts → Inspect).
5. Stage 2 submission evaluates the candidate's continued workspace and also re-runs Stage 1 hidden tests to detect regressions. `newlyIntroducedDefects` distinguishes defects broken in Stage 2 from original/unrepaired defects.
6. AI feedback is optional, policy-gated, and never part of the deterministic score.

## Security highlights

- No candidate code runs in the backend process; workspaces are isolated per attempt and commands are restricted by the template allowlist.
- Evaluation runs on a clone, so hidden tests are injected only in the temporary evaluation workspace and never persist in the candidate workspace.
- Path traversal, absolute paths, backslashes, symlinks, binaries, `node_modules`, and `.git` are rejected in archive/file handling.
- API responses are sanitized; admin-only routes require admin role; candidate can only access their own attempts.
- Git import accepts HTTPS URLs from `AG_GIT_ALLOWED_HOSTS` / `FD_GIT_ALLOWED_HOSTS` (default `github.com`).

## Environment variables

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | Existing database connection |
| `GEMINI_API_KEY` | Existing key used by AI assistance/feedback (AI features degrade gracefully when unavailable) |
| `FD_WORKSPACE_ROOT` | Workspace root reused from Feature Deployment |
| `ALLOW_UNSAFE_LOCAL_CODE_EXECUTION=true` | Required in production for the local execution provider (development/test already allow it) |
| `AG_GIT_ALLOWED_HOSTS` or `FD_GIT_ALLOWED_HOSTS` | Comma-separated approved Git import hosts (default `github.com`) |

## Commands

```bash
# Backend
cd backend
npm run build
npm run seed:ai-coding        # seeds/refreshes 12 sample assessments and publishes them
npx jest tests/ai-coding.test.js --runInBand

# Frontend
cd frontend
npm run typecheck
npm run build
```

Admins can also use **Admin → AI Coding Round → Seed sample assessments**.

## Tests

`backend/tests/ai-coding.test.js` (29 tests) covers role/auth route guards, instruction acceptance, stage submit error mapping, command allowlist, admin approve/analytics/publish wiring, response sanitization, criteria/weight normalization, marker parsing, defect/requirement results, criterion scoring, distinctions, AI policy gate, path traversal, archive/ZIP security, real isolated-workspace evaluation end-to-end, and sample-data consistency.

A one-off verification also confirmed for all 12 samples: starter builds, all hidden repair checks fail on the starter, feature checks run with the expected markers, and regression tests pass on the starter.

## Known limitations

- Sample projects are Node.js-runnable for a zero-dependency local sandbox; the technology stack labels reflect the concepts exercised.
- Local execution provider is subject to the same production gating as Feature Deployment; use container execution for hardened production.
- Evaluation commands are expected to print `PASS <id>` / `FAIL <id>` marker lines from injected hidden tests (as in the samples/templates).
- Frontend pages were typechecked and built, but the UI was not viewed in a browser in this environment.
