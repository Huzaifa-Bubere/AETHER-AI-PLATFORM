# Aptitude verification - 2026-09-14

Scope: all active aptitude admin/student pages, components, store, API client, routes, controllers, models, selection, image uploads and analysis, plus all 20 compatibility re-export files in `aptitude-module`. Also checked application route mounting and shared authentication. Findings were established from source and executable checks; existing README/audit claims were not used as evidence.

The source baseline for this continuation is commit `c6fcb79`, captured before these edits. Original references below identify the faulty code in that baseline; fixed references identify the updated working tree.

## Confirmed issues and repairs

| ID | Severity | Original source | Confirmed problem | Updated source and behavior |
|---|---|---|---|---|
| A01 | High | `backend/src/controllers/adminAptitude.controller.ts:297` | New tests published automatically although the UI promised drafts. | `backend/src/controllers/adminAptitude.controller.ts:135` - New tests default to draft; publishing is explicit. |
| A02 | High | `backend/src/controllers/adminAptitude.controller.ts:321` | Tests could be published with too few active questions; students failed at start. | `backend/src/services/aptitudeAvailability.service.ts:15` - Publishing and published edits check every difficulty quota; both UIs show availability. |
| A03 | High | `backend/src/controllers/adminAptitude.controller.ts:150` | Bulk import accepted empty question content and silently supplied answer A. | `backend/src/controllers/adminAptitude.controller.ts:38` - Shared model validation requires a complete image or text plus four options, with an explicit correct answer. |
| A04 | Medium | `backend/src/controllers/adminAptitude.controller.ts:262` | Question status updates skipped enum validation; string booleans were also coerced for publishing and blocking. | `backend/src/controllers/adminAptitude.controller.ts:105` - Strict status and boolean validation returns consistent 400 responses. |
| A05 | High | `backend/src/controllers/adminAptitude.controller.ts:417` | The student block route could lock administrators and returned the complete user document. | `backend/src/controllers/adminAptitude.controller.ts:241` - Administrator accounts are excluded; blocked sessions are revoked; response contains only user ID and blocked status. |
| A06 | High | `backend/src/utils/aptitudeImageUpload.ts:27` | Offline uploads embedded full image data in questions and every attempt, risking MongoDB document-size limits; JPEGs were labelled PNG. | `backend/src/utils/aptitudeImageUpload.ts:11` - Validate and normalize images, store one local asset when Cloudinary is unavailable, and serve a stable image URL. |
| A07 | Medium | `frontend/src/pages/admin/aptitude/QuestionManager.tsx:127` | The admin form required an image and offered no text-question fields despite backend text support. | `frontend/src/pages/admin/aptitude/QuestionManager.tsx:170` - Admin can create text questions or complete image questions. |
| A08 | Medium | `frontend/src/pages/admin/aptitude/TestManager.tsx:47` | There was no admin test-edit UI; the question manager also lacked an edit action. | `frontend/src/pages/admin/aptitude/TestManager.tsx:80` - Added test editing and unused-question editing with populated current values. |
| A09 | Medium | `frontend/src/pages/admin/aptitude/QuestionManager.tsx:248` | Retrying a partly successful bulk upload submitted successful entries again. | `frontend/src/pages/admin/aptitude/QuestionManager.tsx:279` - Retry metadata and files now contain only failed entries. |
| A10 | Medium | `backend/src/controllers/adminAptitude.controller.ts:191` | Invalid pagination produced NaN, and a literal search containing [ was treated as invalid regex. | `backend/src/controllers/adminAptitude.controller.ts:81` - Search is escaped and bounded; pagination has valid defaults. HTTP integration covers these cases. |
| A11 | High | `backend/src/controllers/studentAptitude.controller.ts:20` | Concurrent starts could create multiple active attempts for one user and test. | `backend/src/models/AptitudeAttempt.ts:146` - A sparse unique active key arbitrates starts and is released on completion. Five concurrent HTTP starts produced one attempt. |
| A12 | Medium | `backend/src/services/questionSelector.service.ts:56` | Question usage was incremented before an attempt was created, including losing concurrent starts. | `backend/src/controllers/studentAptitude.controller.ts:56` - Usage increments after successful creation; integration confirms a count of one after five concurrent requests. |
| A13 | Medium | `backend/src/controllers/studentAptitude.controller.ts:18` | Unpublishing a test prevented the start/resume route from finding an existing attempt. | `backend/src/controllers/studentAptitude.controller.ts:19` - Existing owned attempts are resumed before publication is checked for new attempts. |
| A14 | Medium | `backend/src/routes/aptitudeStudent.routes.ts:11` | Students had no attempt-history endpoint or UI to recover a saved test or previous result. | `backend/src/controllers/studentAptitude.controller.ts:60` - Added paginated own-attempt history, resume/result links, and expiry finalization on history reads. |
| A15 | High | `frontend/src/store/aptitudeStore.ts:84` | A late navigation save could change the newly loaded attempt; the first displayed question stayed not-visited. | `frontend/src/store/aptitudeStore.ts:51` - Save/navigation callbacks are scoped to the loaded attempt; navigation is serialized and the first question is marked visited. |
| A16 | High | `frontend/src/store/aptitudeStore.ts:132` | Submission resent every locally cached answer, potentially overwriting answers saved by another tab. | `frontend/src/store/aptitudeStore.ts:154` - Submission sends only unsaved/current changes and waits for queued saves. State tests verify untouched answers are omitted. |
| A17 | Medium | `backend/src/controllers/studentAptitude.controller.ts:140` | Failed or unconfigured Gemini left category feedback absent; AI calls happened outside the JSON fallback catch. | `backend/src/controllers/studentAptitude.controller.ts:167` - Measured feedback is always available; optional AI commentary is bounded, validated and cannot replace measured category scores. |
| A18 | Medium | `backend/src/services/aptitudeAI.service.ts:133` | Fallback feedback marked the same category as both strong and weak when the test contained one category. | `backend/src/services/aptitudeAI.service.ts:137` - Strong and weak topics use disjoint accuracy thresholds. |
| A19 | Medium | `backend/src/controllers/studentAptitude.controller.ts:162` | Rounding a score such as 39.6% to 40% awarded a pass. | `backend/src/controllers/studentAptitude.controller.ts:189` - Pass status uses the unrounded ratio; the displayed score percentage retains two decimal places. |
| A20 | Medium | `frontend/src/store/aptitudeStore.ts:77` | The visible timer trusted the client clock instead of remaining time from the server. | `frontend/src/store/aptitudeStore.ts:91` - The server returns its current time; the client computes remaining time from the server deadline. |

## Verification

- Baseline: 11 aptitude regression tests passed, but did not cover the newly confirmed gaps.
- Updated aptitude regressions: **22 passed**, covering selection, validation, image storage, scoring, answer secrecy, submission, stale saves and client state transitions.
- Real MongoDB + HTTP integration: **7 scenarios passed** with real authentication and database queries, including admin access, JSON/multipart validation, draft/publish/edit, five concurrent starts, snapshots, ownership, save/resume/submit, result privacy, admin statistics, blocking, expiry and retakes.
- Full regular regression suite: **47 passed**. The seven database scenarios are intentionally opt-in and were run separately, successfully; they are not silently counted as passes when skipped.
- Backend TypeScript build and ESLint: **passed**.
- Frontend TypeScript check and Vite production build: **passed**.
- All 20 compatibility re-export files resolve to existing active source files.
- `git diff --check`: **passed**.
- Live frontend `/aptitude` and `/admin/aptitude`, and backend `/health`: HTTP **200**. Frontend is running on port **5175**. The existing project backend on **5001** is managed by nodemon and reloads source changes.

The database tests force a uniquely named `aptitude_verify_<unique-id>` database through Mongoose's `dbName` option. They never use the application's database for test records; the generated database and test image are removed afterward. Email, AI calls and cloud image uploads are not triggered by this workflow. The first sandboxed connection timed out; an authorized network run then exposed a test-database naming limit, which was corrected before the successful run.

## Run again

From `backend`:

```powershell
npm.cmd run test:aptitude
npm.cmd run test:aptitude:integration
npm.cmd run lint
```

The integration command uses `APTITUDE_TEST_MONGODB_URI` when set, otherwise the configured backend URI, always overriding the database with a fresh isolated test name. From `frontend`, run `npm.cmd run build`.

## Diffs

- [Admin validation, publishing, editing and image handling](10-aptitude-admin.patch)
- [Attempt lifecycle, student UI, results and workflow tests](11-aptitude-workflow.patch)

## Operating notes and remaining verification limits

- Admin: `/admin/aptitude`; student: `/aptitude`. Add active questions, create a draft, check the displayed availability, then publish. Test difficulty weights determine the exam score; bank marks are not silently substituted for test weights.
- Questions already referenced by attempts remain protected against editing/deletion. Deactivate and add a replacement to preserve existing reviews. Existing attempts keep their frozen questions, duration and marks when a test is edited or unpublished.
- Existing tab-switch/minimize auto-submission remains enabled and is now disclosed before starting. A failed save or submission displays an error and supports retry.
- Local image fallback requires persistent `backend/uploads` storage in deployment. Cloudinary success and Gemini-generated commentary were not exercised against paid/external providers; the local image and computed-analysis paths passed.
- Older attempts without snapshots cannot recover question content that was deleted before these repairs. No historical user answers or records were rewritten.
- Browser automation reported **"No browser is available"**. Actual browser rendering/click-through and visual layout remain unverified; state-module tests and HTTP 200 checks do not substitute for that check.
