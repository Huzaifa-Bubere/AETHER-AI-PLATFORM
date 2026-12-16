# AETHER System Verification & Upgrade Plan

Audit, verification, graphical visualizer upgrade, test suite creation, and end-to-end verification plan for **AETHER** (Adaptive Explainable Transformer Framework for AI-Based Skill Assessment, Career Intelligence and Personalized Recommendations).

---

## 1. Executive Architecture & Audit Findings

### Component Verification Status
- **Backend (Node.js/Express + TypeScript 5.3 + Mongoose 8.22)**:
  - TypeScript compilation (`npm run build`) passed with zero errors (`exit code 0`).
  - Existing Jest test suite (20 test suites, 152 tests) passes cleanly.
  - MongoDB Atlas connection verified (`state: 1`, 28 collections active).
  - DNS fallback utility (`ensureDnsFallback()`) successfully bridges Windows c-ares SRV lookups via `1.1.1.1` and `8.8.8.8`.
  - Redis 7.2 ping verified (`PONG`).
- **Frontend (React 18.3 + TypeScript + Vite 6.4 + TailwindCSS + Monaco Editor)**:
  - Typecheck (`tsc --noEmit`) passes with zero errors.
  - Production build (`vite build`) successfully compiles all chunks in 10.4s.
- **AI Server (Python 3.13 + FastAPI + Uvicorn + Loguru + Pydantic v2)**:
  - Bytecode compilation (`python -m compileall src`) passes.
  - Integration unit tests (`tests/test_integration.py`) pass (5 of 5 tests).
- **Docker Compose**:
  - Services defined: `frontend`, `backend`, `ai-server`, `mongodb`, `redis`, `nginx`.

### Critical Findings & Bugs Discovered During Initial Audit
1. **Outdated Gemini Model (`gemini-2.5-flash`)**:
   - `gemini-2.5-flash` is hardcoded or set as fallback in `backend/.env`, `ai-server/.env`, `render.yaml`, `backend/src/career/services/courseAI.service.ts`, `backend/src/services/aiRefine.ts`, `backend/src/routes/resumeBuilder.ts`, `backend/src/coding/services/explanation.service.ts`, and `ai-server/src/services/gemini_service.py`.
   - `gemini-2.5-flash` returns 404 (model not found). Central configuration must standardize on `GEMINI_MODEL=gemini-3.6-flash` (or environment override) with graceful fallbacks.
2. **Coding Execution Service Local Fallback**:
   - `backend/src/services/codeExecution.ts` attempted public Piston endpoints (`emkc.org`, `piston.rs`), which return 401 Unauthorized or SSL certificate mismatch when public access is restricted.
   - Local code execution was only enabled if `ALLOW_UNSAFE_LOCAL_CODE_EXECUTION=true` was explicitly defined. It was in `backend/.env` but missing from root `.env` and `docker-compose.yml`.
   - Local fallback must be guaranteed for development/testing so Python, JS, and TS code execution and tracing run reliably without external dependency failures.
3. **Coding Execution Visualizer Representation**:
   - The current visualizer in `frontend/src/app/features/coding/components/ExecutionVisualizer.tsx` used tabs where data structures were segregated from code and execution, and showed simple text representations for variables/collections rather than graphical data structures.
   - Must be upgraded into a full 4-quadrant layout with **Code** (Monaco line highlight), **Program State** (Variables + graphical Array, Stack, Queue, HashMap, Matrix), **Call Stack** (hierarchical tree), **Output** (terminal console), and comprehensive Timeline controls.

---

## 2. Feature Architecture & Verification Matrix

| # | Feature | Frontend Entry Point | Backend Route | Backend Service | Database Model | AI Integration | External Dependencies | Existing Tests | Planned Test Coverage |
|---|---|---|---|---|---|---|---|---|---|
| 1 | **Authentication** | `/login`, `/signup`, `App.tsx` | `/api/auth/*` | `routes/auth.ts`, `utils/auth.ts` | `User` | None | JWT, bcryptjs | `auth.test.js`, `authorization.test.js` | `backend/tests/features/auth.test.js`, `testing/01-auth.md` |
| 2 | **Dashboard** | `/dashboard`, `DashboardPage.tsx` | `/api/user/*`, `/api/coding/*`, `/api/aptitude/*` | `routes/user.ts`, `services/user.ts` | `User`, `AptitudeAttempt`, `CodingSubmission`, `AdaptiveInterview` | None | None | `browser-auth.test.js` | `backend/tests/features/dashboard.test.js`, `testing/02-dashboard.md` |
| 3 | **Aptitude** | `/aptitude`, `/aptitude/attempts/:id` | `/api/aptitude/*` | `routes/aptitudeStudent.routes.ts` | `AptitudeTest`, `AptitudeQuestion`, `AptitudeAttempt` | None | None | `aptitude-attempt.test.js`, `aptitude-selection.test.js` | `backend/tests/features/aptitude.test.js`, `testing/03-aptitude.md` |
| 4 | **Technical MCQ** | `/aptitude` (category: Technical) | `/api/aptitude/*`, `/api/admin/rag/*` | `services/rag/*`, `routes/aptitudeStudent.routes.ts` | `AptitudeTest`, `RagSource`, `RagChunk` | Gemini embedding & generation | Gemini API | `rag.test.js`, `rag-lifecycle.test.js`, `rag-generation.test.js` | `backend/tests/features/technical.test.js`, `testing/04-technical.md` |
| 5 | **Coding** | `/coding`, `/coding/problems/:slug` | `/api/coding/*` | `coding/services/execution.service.ts`, `services/codeExecution.ts` | `CodingProblem`, `CodingSubmission`, `CodingProgress` | Gemini feedback | Judge0 / Piston / Local runner | `coding-ast.test.js` | `backend/tests/features/coding.test.js`, `testing/05-coding.md` |
| 6 | **Coding Visualizer** | `ExecutionVisualizer.tsx` in `/coding/problems/:slug` | `/api/coding/submissions/:id/trace` | `coding/trace/trace.service.ts`, `pythonTrace.ts`, `jsTrace.ts` | `CodingSubmission` | None (Real Trace deterministic) | Python sys.settrace / Acorn AST | Verified trace generation for TwoSum, Stock, BS, Fib | `backend/tests/features/coding-trace.test.js`, `testing/06-coding-visualizer.md` |
| 7 | **AI Interview** | `/ai-interview`, `/ai-interview/:id` | `/api/adaptive-interview/*`, `/api/interview/*` | `interview/services/adaptiveInterview.service.ts` | `AdaptiveInterview`, `QuestionHistory` | Gemini (structured cross-questions) | MediaRecorder, Web Speech, AI Server | `adaptive-interview.test.js`, `interview-generation.test.js` | `backend/tests/features/interview.test.js`, `testing/07-interview.md` |
| 8 | **Resume Analyzer** | `/resume`, `ResumeAnalyzerPage.tsx` | `/api/resume/analyze`, `/api/resume/match-jd` | `routes/resume.ts`, `ai-server/services/resume_parser.py` | `Resume` | Gemini + AI Server NLP | PDF/DOCX parser, AI Server | `test_integration.py` (ai-server) | `backend/tests/features/resume.test.js`, `testing/08-resume-analyzer.md` |
| 9 | **Resume Builder** | `/resume-builder`, `ResumeBuilderPage.tsx` | `/api/resume/builder/*` | `routes/resumeBuilder.ts` | `ResumeVersion` | Gemini bullet polish | html2canvas / PDF parser | None | `backend/tests/features/resume-builder.test.js`, `testing/09-resume-builder.md` |
| 10 | **Career Learning** | `/career-learning`, `/career-learning/:slug` | `/api/careers/*` | `career/services/*`, `courseAI.service.ts` | `CareerRole`, `Course`, `LearningProgress` | Gemini AI Course Tutor | None | `career.test.js` | `backend/tests/features/career-learning.test.js`, `testing/10-career-learning.md` |
| 11 | **Career Intelligence** | `/career-intelligence`, `CareerIntelligencePage.tsx` | `/api/careers/intelligence/*` | `career/services/careerIntelligence.service.ts` | `CareerRole`, `RoleTrendSnapshot`, `MarketDataSource` | None (historical / market data) | None | Part of `career.test.js` | `backend/tests/features/career-intelligence.test.js`, `testing/11-career-intelligence.md` |
| 12 | **Analytics** | `/dashboard`, `/profile`, `/history` | `/api/user/*`, `/api/coding/*`, `/api/aptitude/*` | `routes/user.ts`, `controllers/userController.ts` | `UserSkillProfile`, `AptitudeAttempt`, `CodingSubmission` | None | Recharts / Chart.js | None | `backend/tests/features/analytics.test.js`, `testing/12-analytics.md` |
| 13 | **Admin Panel** | `/admin/*`, `AdminDashboardPage.tsx` | `/api/admin/*`, `/api/admin/aptitude/*`, `/api/admin/coding/*` | `routes/admin.ts`, `aptitudeAdmin.routes.ts`, `coding.admin.routes.ts` | `User`, `AptitudeQuestion`, `AptitudeTest`, `CodingProblem` | Gemini source generation | None | `aptitude-admin.test.js` | `backend/tests/features/admin.test.js`, `testing/13-admin.md` |
| 14 | **Integrity System** | `IntegrityWarningModal.tsx` | `/api/integrity/event` | `integrity/integrity.service.ts` | `IntegrityEvent` | None | Browser visibility/fullscreen/Webcam | None | `backend/tests/features/integrity.test.js`, `testing/14-integrity.md` |

---

## 3. Graphical Coding Execution Visualizer Upgrade

### Design & Layout Specification (Per User Prompt §§3, 4, 5, 6, 7)
The visualizer in `frontend/src/app/features/coding/components/ExecutionVisualizer.tsx` will be upgraded from the tabbed view to a rich 4-quadrant layout:

```
+-----------------------------------------------------------------------------------+
|                        AETHER EXECUTION VISUALIZER                                |
+------------------------------------------+----------------------------------------+
| CODE (Monaco Editor)                     | PROGRAM STATE                          |
|                                          |                                        |
| 1  def twoSum(nums, target):             | Variables (Scalars):                   |
| 2      seen = {}                         |  i = 2                                 |
| 3 >    for i, num in enumerate(nums):    |  num = 11                              |
| 4          diff = target - num           |  diff = -2                             |
| 5          if diff in seen:              |                                        |
| 6              return [seen[diff], i]    | Graphical Data Structures:             |
| 7          seen[num] = i                 |  Array: [ 2 ][ 7 ][ 11 ][ 15 ]         |
|                                          |                      ↑ (i=2)           |
|                                          |  HashMap:                              |
|                                          |  ┌─────────────┬─────────────┐         |
|                                          |  │ Key         │ Value       │         |
|                                          |  ├─────────────┼─────────────┤         |
|                                          |  │ 2           │ 0           │         |
|                                          |  │ 7           │ 1           │ (pulse) |
|                                          |  └─────────────┴─────────────┘         |
+------------------------------------------+----------------------------------------+
| CALL STACK                               | OUTPUT                                 |
|                                          |                                        |
| main                                     | [stdout / return values]               |
| └── twoSum(nums=[2,7,11,15], target=9)   | [0, 1]                                 |
+------------------------------------------+----------------------------------------+
| Timeline: |◀ (Restart)  ◀ (Prev)  ▶ (Play/Pause)  ▶ (Next)  ▶| (End)              |
| Step 7 / 23   [Scrubber ────────●────────]   Speed: [0.5x] [1x] [1.5x] [2x]       |
+-----------------------------------------------------------------------------------+
```

### Graphical Components to Implement:
1. **Array Component**:
   - Indexed cells `[ 0 | 1 | 2 | 3 ... ]` with rounded borders, smooth transitions.
   - Pointers: single pointer (`↑ current`), Two Pointer markers (`L ↓` and `R ↓` with distinct blue/emerald badges), and Sliding Window spanning container (`[─────]`).
2. **Stack Component**:
   - Vertical container rendered bottom-to-top with `← top` indicator.
   - Push and pop micro-animations with item highlighting.
3. **Queue Component**:
   - Horizontal conveyor with `front ↓` and `rear ↓` pointers and directional arrows `[ 2 ] → [ 4 ] → [ 7 ]`.
4. **HashMap Component**:
   - Structured 2-column table (`Key` | `Value`) with row highlight/pulse when a key is created or modified at the current step.
5. **Matrix Component**:
   - 2D grid with row and column headers `0, 1, 2...` and highlighted active cell `(r, c)` or `(i, j)`.
6. **Recursion / Call Tree Component**:
   - Visual call tree rendering parent-child call hierarchy with function names, input arguments, and return values.
7. **Graph Component**:
   - Node-edge adjacency visualizer highlighting BFS/DFS visited nodes and the current active node.
8. **Monaco Source Sync**:
   - Current line decoration automatically highlights active line and reveals line in center.
   - Clicking AST node highlights the source line in Monaco.
   - Clicking variable or structure highlights corresponding line.

---

## 4. Centralized Gemini Configuration & Safety

1. **Centralize Model Configuration**:
   - Replace all scattered instances of `'gemini-2.5-flash'` with `generationModel()` or default `'gemini-3.6-flash'`.
   - Update `backend/.env`, `ai-server/.env`, and `.env` to `GEMINI_MODEL=gemini-3.6-flash`.
   - Update `render.yaml` to `gemini-3.6-flash`.
2. **Robust Fallbacks**:
   - In `backend/src/services/ai/provider.ts`, handle 404, 429 rate limit, network timeout with informative errors and fallback mechanisms.
   - In `backend/src/career/services/courseAI.service.ts`, `aiRefine.ts`, `resumeBuilder.ts`, and `explanation.service.ts`: add try/catch safe fallbacks so AI failure never returns HTTP 500 or causes white screens.
   - In `ai-server/src/services/gemini_service.py`: fallback gracefully to structured heuristic response if Gemini fails.

---

## 5. Required Deliverables & File Structure

### Manual Testing Files (`testing/`)
- `testing/README.md`: Master manual testing guide with overview, environment setup, and test checklist.
- `testing/TEST_STATUS.md`: Structured matrix (`Feature | Build | API | UI | DB | Error Cases | Status`) with verifiable PASS/FAIL.
- `testing/TEST_ACCOUNTS.example.md`: Safe test credentials template (Candidate & Admin).
- `testing/TEST_DATA.md`: Curated safe test inputs for tests.
- `testing/FIX_LOG.md`: Detailed changelog of discovered bugs, root causes, file changes, and verification.
- `testing/01-auth.md` through `16-full-e2e.md`: 16 individual step-by-step test files adhering to the required 10-section format.
- `testing/06-coding-visualizer.md`: Complete copy-paste programs for Two Sum, Stock Profit, Binary Search, Stack, BFS, and Recursion with inputs, outputs, and expected graphical behaviors.
- `testing/07-interview.md`: Pre-scripted candidate interview responses and cross-question verification scenarios (e.g., Redis caching).
- `testing/fixtures/`: Synthetic safe test files (`sample-resume.txt`, `sample-job-description.txt`, `sample-course-answers.json`, `sample-coding-inputs.json`, synthetic resume PDF).

### Automated Test Scripts & Runners
- `scripts/smoke-test.js`: Node.js test script validating Backend Health, AI Server Health, Auth, Coding Trace, Career, Resume, and Interview endpoints with `[PASS]`, `[FAIL]`, `[SKIP]`.
- `scripts/Test-Aether.ps1`: Comprehensive PowerShell system validator checking Docker, Ports, Backend, AI Server, Redis, and endpoints via `Invoke-WebRequest`.
- `TEST_AETHER.bat`: Windows batch runner providing one-click status output.
- `backend/tests/features/`: Automated Jest integration test suites for core features.

---

## 6. Execution Phases

1. **Phase 1: Configuration & Core Fixes**:
   - Centralize Gemini configuration to `gemini-3.6-flash` across backend, ai-server, and env files.
   - Ensure `ALLOW_UNSAFE_LOCAL_CODE_EXECUTION=true` in `.env` and `docker-compose.yml` so code execution and tracing run locally without dependency on external Piston servers.
   - Verify native builds and ensure clean compilation.
2. **Phase 2: Graphical Coding Execution Visualizer Upgrade**:
   - Upgrade `frontend/src/app/features/coding/components/ExecutionVisualizer.tsx` with the 4-quadrant layout, Array/Two-Pointer/Sliding-Window, Stack, Queue, HashMap, Matrix, Call Tree, and AST synchronization.
   - Add visualizer safety checks (2000 step limit, payload size cap, timeout, memory cap).
3. **Phase 3: Automated Feature Tests & Smoke Test Scripts**:
   - Create `backend/tests/features/coding-trace.test.js` covering the 6 core algorithm traces.
   - Create feature test suites for Auth, Aptitude, Technical, Coding, Interview, Resume, Career, Integrity, and Admin.
   - Create `scripts/smoke-test.js`, `scripts/Test-Aether.ps1`, and `TEST_AETHER.bat`.
4. **Phase 4: Comprehensive Manual Testing Documentation & Fixtures**:
   - Create `testing/` directory, `README.md`, `TEST_STATUS.md`, `TEST_DATA.md`, `FIX_LOG.md`, `01-auth.md` through `16-full-e2e.md`, and `testing/fixtures/`.
5. **Phase 5: Verification & End-to-End Validation**:
   - Run backend tests, frontend typecheck/build, ai-server compile/tests, smoke tests, and Docker verification.
   - Fill in actual verified results in `testing/TEST_STATUS.md` and generate the final verification report.

---

## Verification Plan

### Automated Tests
- Backend Jest suite: `cd backend && npm test`
- Frontend build & typecheck: `cd frontend && npm run typecheck && npm run build`
- AI server compilation & tests: `cd ai-server && .\venv\Scripts\python.exe -m unittest tests/test_integration.py`
- Smoke test script: `node scripts/smoke-test.js`
- PowerShell test runner: `powershell -ExecutionPolicy Bypass -File scripts/Test-Aether.ps1`
- Windows batch check: `TEST_AETHER.bat`

### Manual Verification
- Visual inspection of the upgraded 4-quadrant Coding Visualizer across all 6 test programs (Two Sum, Stock Profit, Binary Search, Stack, BFS, Recursion).
- Full candidate journey walk-through as specified in `testing/16-full-e2e.md`.
- Error boundary checks (simulating offline services and verifying graceful degradation).
