# AETHER Interview + Settings + Jobs Upgrade Report

Date: 2026-10-14
Branch: `ather-rag-refactor`
Scope: work from the current local working tree (HEAD `1f6ac97`). No newer local changes were overwritten or deleted.

Status labels used: **PASS**, **FAIL**, **PARTIAL**, **BLOCKED**, **NOT CONFIGURED**, **NOT TESTED**.

---

## 1. Executive Summary

| Area | Status | One-line reason |
| --- | --- | --- |
| Interview eye tracking (MediaPipe) | **PARTIAL** | Code complete, typechecked, built, and covered by 52 deterministic landmark/rule tests — but **NOT TESTED** against a live camera: this environment has no browser and no camera. |
| Interview Integrity event plumbing (`EYES_CLOSED_LONG`) | **PASS** | Added end-to-end (frontend types → backend validation → Mongo enum → modal → report); backend build + 520 tests pass. |
| Interview report Integrity tab | **PASS** | Built and included in the production bundle. |
| Settings redesign | **PARTIAL** | Tabbed UI implemented and compiled; persistence endpoints built and typechecked — browser round-trip is **NOT TESTED** (no browser). |
| Live Jobs | **BLOCKED** (India) / **PASS** (RemoteOK) | RemoteOK verified live. Adzuna and Jooble are **NOT CONFIGURED** — no API credentials exist, and I will not fabricate them. MongoDB counts **BLOCKED** (DB unreachable from this sandbox). |

**Nothing was faked.** No sample jobs, no invented credentials, no fake switches, no "cheating detected" wording.

---

## 2. Files Changed

### Added
| File | Purpose |
| --- | --- |
| `frontend/src/app/features/integrity/eyeTracking/landmarks.ts` | Pure MediaPipe landmark geometry: canonical index constants, EAR, image-space iris offset, head pose from the facial transformation matrix (and a landmark fallback), and the object-fit/mirror/DPR display mapping. |
| `frontend/src/app/features/integrity/eyeTracking/landmarkGeometry.test.ts` | 9 deterministic fixture tests (no camera, no wasm, no network). |
| `frontend/src/app/features/integrity/eyeTracking/faceLandmarker.ts` | Lazy `@mediapipe/tasks-vision` FaceLandmarker loader (VIDEO mode, `numFaces: 2`, blendshapes, transformation matrix, GPU→CPU fallback). |
| `frontend/src/app/features/integrity/eyeTracking/useEyeTracking.ts` | The only React owner of the analysis loop: 8 FPS sampling, calibration, engine feeding, media-track-ended detection. |
| `frontend/src/app/features/integrity/eyeTracking/EyeTrackingOverlay.tsx` | Canvas overlay that draws real landmark-anchored eye contours and iris rings. |
| `frontend/src/app/features/integrity/eyeTracking/CameraStatusPanel.tsx` | Compact Assessment Integrity card (spec Part Z). |
| `frontend/src/app/features/integrity/eyeTracking/CalibrationPanel.tsx` | Pre-interview calibration panel (Part H) + blocking Camera Required modal (Part AA). |
| `frontend/src/app/features/integrity/IntegrityReportSection.tsx` | Professional Interview Integrity report tab (Part AE). |
| `frontend/src/app/features/jobs/AdminJobProvidersCard.tsx` | Admin provider-health table + Refresh Now (Part AZ). |
| `testing/INTERVIEW_SETTINGS_JOBS_REPORT.md` | This report. |

### Modified
| File | Change |
| --- | --- |
| `frontend/src/app/features/integrity/rules/integrityRules.ts` | `EYES_CLOSED_LONG` event type; eye-openness config; the 3-second both-eyes rule with blink immunity, one-event-per-incident and cooldown; `TrackingState` / `EyeState`; `toIntegrityEventType` mapping. |
| `frontend/src/app/features/integrity/rules/integrityRules.test.ts` | 10 new eye-closure cases (Parts J–N, R). Total rules tests: 43. |
| `frontend/src/app/features/integrity/integrity.types.ts` | `EYES_CLOSED_LONG`; `observed.eyeClosures`; event `severity`/`durationMs`; `sanitizeIntegritySummary` now preserves grouped observations. |
| `frontend/src/app/features/integrity/useIntegrityMonitor.ts` | `report(type, metadata, payload)` accepts incident timing/severity. |
| `frontend/src/app/features/integrity/IntegrityWarningModal.tsx` | `EYES_CLOSED_LONG` copy (required wording); "What was observed" instead of "Assessment rules". |
| `frontend/src/app/components/interview/VideoRecorder.tsx` | Shared `videoRef`, `mirror`, `children` overlay slot, `retryToken`, `onVideoEnabledChange`; camera re-acquisition. |
| `frontend/src/app/pages/AdaptiveInterviewRoomPage.tsx` | Replaced the Shape-Detection `FaceDetector` path with the single MediaPipe stream; wired overlay, status card, calibration, camera-required modal, overlay toggle. |
| `frontend/src/app/pages/AdaptiveReportPage.tsx` | Added the Integrity tab. |
| `frontend/src/app/pages/SettingsPage.tsx` | Full redesign: 8 sections, per-section dirty tracking and save, real device test, security controls. |
| `frontend/src/app/pages/JobsPage.tsx` | Honest India empty state (candidate vs admin copy), quick-filter chips. |
| `frontend/src/app/pages/AdminDashboardPage.tsx` | Mounts the job provider card. |
| `frontend/src/app/types/index.ts` | `InterviewPreferences`, `NotificationPreferences`, `AppearancePreferences`, `JobPreferences`. |
| `frontend/src/styles/custom.css` | `[data-reduced-motion="true"]` rule so the appearance preference has a real effect. |
| `frontend/package.json` | `@mediapipe/tasks-vision@0.10.17` promoted from a transitive dependency to a direct one (exact installed version). |
| `frontend/scripts/run-integrity-tests.mjs` | Runs both suites. |
| `frontend/.env.example` | Documents `VITE_MEDIAPIPE_WASM_BASE` and `VITE_FACE_LANDMARKER_MODEL_URL`. |
| `backend/src/models/IntegrityEvent.ts` | `EYES_CLOSED_LONG` in the type + enum; `INTEGRITY_MAX_WARNINGS` env-configurable. |
| `backend/src/integrity/integrity.service.ts` | `EYES_CLOSED_LONG` accepted, given a per-event cooldown, and reported as `observed.eyeClosures`. |
| `backend/src/models/User.ts` | `preferences.interview` / `notifications` / `appearance` / `jobs` declared (strict mode would otherwise silently discard them). |
| `backend/src/routes/user.ts` | Per-group preference merge + validated nested groups; new `POST /api/user/change-password`. |
| `backend/src/jobs/services/jobAlert.service.ts` | Honours `preferences.notifications.jobAlert` so the toggle actually switches alerts off. |
| `backend/src/jobs/services/refreshScheduler.ts` | `runStartupIngestionIfEmpty()` + `JOB_STARTUP_INGESTION_BUDGET_MS`. |
| `backend/src/server.ts` | Fire-and-forget, bounded startup ingestion. |
| `backend/.env.example` | `JOB_STARTUP_INGESTION_BUDGET_MS`, `INTEGRITY_MAX_WARNINGS`, plus an explicit note on where per-event thresholds live. |

---

## 3. Eye Tracking Architecture

### 3.1 Audit (Part A) — what existed before this change

| Component | State before | Verdict |
| --- | --- | --- |
| `IntegrityRulesEngine` (`rules/integrityRules.ts`) | Full pure state machine + 33 tests, including gaze/head/face/multi-face | **WORKING** — reused unchanged as the single decision authority |
| `useIntegrityMonitor()` | Tab/window/fullscreen/copy-paste/camera events, backend-authoritative counting | **WORKING** — extended, not replaced |
| `IntegrityIndicator`, `IntegrityWarningModal` | Working 5-warning escalation | **WORKING** |
| `/api/integrity/*` + `IntegrityEvent` model | Working, backend-authoritative | **WORKING** |
| MediaPipe in the browser | **MISSING** — nothing imported `tasks-vision` | **MISSING** |
| Eye landmarks / iris / head pose | **MISSING** in the frontend | **MISSING** |
| Face detection in the interview room | `window.FaceDetector` (Shape Detection API) inside `handleVideoFrame` | **BROKEN** — not implemented in Chrome/Edge/Firefox/Safari, so it silently did nothing |
| Duplicate face/gaze detection paths | The rules engine was unit-tested but **never fed by the interview page** | **DUPLICATE/DEAD** — the engine existed and the page used an unrelated, non-functional detector |
| Calibration | **MISSING** | **MISSING** |
| Eye-closure detection | **MISSING** | **MISSING** |

The old `FaceDetector` path was **deleted**: with MediaPipe producing the face/gaze stream, keeping a second, non-functional detector alongside it would have re-created exactly the "two disconnected systems" the brief forbids.

### 3.2 Model and landmark sources

- Library: `@mediapipe/tasks-vision@0.10.17` — the exact version already present in `node_modules` (promoted to a direct dependency so a transitive update cannot silently change it).
- Task: `FaceLandmarker`, `runningMode: 'VIDEO'`, `numFaces: 2` (needed to detect a second person), `outputFaceBlendshapes: true`, `outputFacialTransformationMatrixes: true`, `delegate: 'GPU'` with a `'CPU'` fallback.
- The wasm runtime is **dynamically imported**, so the rest of AETHER is unaffected; the build confirms it lands in its own chunk (`vision_bundle-*.js`, 137.7 kB).
- Indices are the canonical MediaPipe topology and are declared once in `landmarks.ts`:
  - eye contours `33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246` and `263,249,390,373,374,380,381,382,362,398,384,385,386,387,388,466`
  - iris centres **468** (left) and **473** (right), rings `469–472` / `474–477`
  - eye corners `33/133` and `362/263`; eyelids `159/145` and `386/374`
  - face oval `10,338,297,…` (used only for the optional faint guide)
  - blendshapes `eyeBlinkLeft` / `eyeBlinkRight`
  - These match `ai-server/src/services/video_analysis.py`, which already used 468/473 — browser and server agree.

### 3.3 Iris calculation
Iris displacement is measured **against the eye's own corners** and normalised by eye width:

```
x = (irisCentre.x − midpoint(corner1, corner2).x) / (eyeWidth / 2)
```

Axis convention is **image space** for both eyes (+x = towards the right of the frame, +y = towards the bottom). This is deliberate: an anatomically flipped convention ("towards the nose") points in *opposite* image directions for the two eyes, which is precisely how a head-relative gaze reading ends up disagreeing between eyes — and, in the classic bug, renders the marker on the wrong side of the face. There is a regression test named for exactly that failure. Because it is a ratio of the candidate's own eye width, it is invariant to leaning towards or away from the camera (also tested).

### 3.4 Head pose
Preferred source: MediaPipe's facial transformation matrix, decomposed with the standard ZYX Euler extraction (`headPoseFromMatrix`). Fallback: landmark geometry (nose-bridge asymmetry between the eye outer corners for yaw, bridge height between the eye line and the chin for pitch).

Stated limitation: the sign/axis labelling depends on MediaPipe's canonical-face frame, so AETHER never uses these as absolute values — every threshold is applied to the **calibrated delta**, and the engine treats a large relative yaw **or** pitch as `HEAD_AWAY`. A swapped axis can change which of the two fires; it cannot turn a centred head into a warning or vice versa. Calibration and live tracking always use the *same* pose source, so a baseline is never subtracted from a differently-scaled number.

### 3.5 Calibration (Part H)
3 seconds of stable samples (~24 frames at 8 FPS), with a still-head gate (poses more than 6° apart are rejected) and a **median** aggregation so one blink or tracking jump cannot skew the neutral pose. Stores `yawDeg`, `pitchDeg`, `eyeOffsetX`, `eyeOffsetY`, `sampleCount` **in memory only**, per interview; it is never uploaded as biometrics and is re-measured for every new interview. Fewer than 4 usable samples ⇒ no baseline is created and the engine keeps reporting `NO_CALIBRATION` rather than inventing a centre.

### 3.6 Smoothing (Part S)
8 analysed frames per second (inside the required 5–10 FPS), and a **median over an 800 ms rolling window** inside the pure engine. Median, not mean, so a single bad frame cannot drag the smoothed pose; brief track loss clears the window instead of averaging stale pose (tested).

### 3.7 Eye-closure algorithm (Parts I–M)
Per-eye openness in `0..1`, preferring the `eyeBlinkLeft/Right` blendshape; falling back to the Eye Aspect Ratio scaled against the calibrated open-eye value. Rules, all in `DEFAULT_INTEGRITY_CONFIG`:

- `openness ≤ 0.40` ⇒ that eye is closed; `≥ 0.55` ⇒ confidently re-open (hysteresis prevents flapping).
- Both closed for `< 1.2 s` ⇒ **`BLINKING`**, no event at all (a 500 ms blink can never even begin to accumulate).
- Both closed for `≥ 1.2 s` and `< 3 s` ⇒ `OBSERVATION` + "Eyes appear closed" indicator, **not counted**.
- Both closed for `≥ 3.0 s` ⇒ exactly **one** `EYES_CLOSED_LONG` event, carrying the real measured duration.
- Staying closed produces no further events; reopening ends the incident; a new closure inside the 10 s cooldown is suppressed; after the cooldown a new closure is a new incident.
- **One** eye closed ⇒ `OBSERVATION` ("One eye not clearly visible") and **never** the 3-second warning.
- Both closed ⇒ gaze/head incidents are force-closed, so a closure can never also produce a GAZE_AWAY/HEAD_AWAY double-count.

### 3.8 Gaze algorithm (Parts N–P)
Direction ∈ {CENTER, LEFT, RIGHT, UP, DOWN, UNKNOWN} from head pose **and** iris offset relative to the calibrated neutral. `< 2 s` ignored; `2–4 s` observation; `≥ 4 s` warning (cooldown 10 s). Low confidence, missing landmarks, or any tracker failure ⇒ `UNKNOWN` and **no warning at all** — "we do not know" is never reported as an event. If MediaPipe fails to load entirely, the hook feeds the engine **nothing**, so an infrastructure failure can never be reported as "no face detected".

### 3.9 Overlay correctness (Parts D–G, Y)
One pure function (`computeFrameTransform` + `mapLandmarksToDisplay`) converts normalised landmarks to CSS pixels honouring `object-fit: cover`, letterbox/crop offsets, mirroring and device pixel ratio. `EyeTrackingOverlay` renders the video and overlay through the **same** transform and the same `mirror` flag, so the two cannot disagree. Default state is **clean**: the overlay only draws when "Show tracking overlay" is ticked, and even then it draws thin eye contours, small iris rings derived from the real iris-ring landmarks (so the ring scales with camera distance), and an optional very faint face outline — never a bounding box, never a static dot, never a fake scanner.

---

## 4. Integrity Thresholds

| Event | Threshold | Ignore window | Cooldown | Counts as warning? | Status |
| --- | --- | --- | --- | --- | --- |
| `EYES_CLOSED_LONG` | both eyes closed ≥ 3.0 s | < 1.2 s (blink) | 10 s | Yes (one per continuous closure) | **PASS** (unit-tested) |
| One eye closed | — | — | — | No — classified `OBSERVATION` | **PASS** (unit-tested) |
| `GAZE_AWAY` | sustained deviation ≥ 4.0 s | < 2.0 s | 10 s | Yes | **PASS** (pre-existing + re-verified) |
| `HEAD_AWAY` | \|relative yaw\| ≥ 30° or \|relative pitch\| ≥ 20°, ≥ 4.0 s | < 2.0 s | 10 s (shared with gaze) | Yes | **PASS** (pre-existing + re-verified) |
| `FACE_NOT_VISIBLE` | face absent ≥ 5.0 s | < 2.0 s | 30 s | Yes | **PASS** (pre-existing + re-verified) |
| `MULTIPLE_FACES` | more than one face ≥ 2.0 s | < 1.5 s | 30 s | Yes | **PASS** (pre-existing + re-verified) |
| `TAB_SWITCH` / `WINDOW_BLUR` / `FULLSCREEN_EXIT` | on event (deduped) | — | 1.5 s local + backend dedup | Yes | **PASS** (pre-existing) |
| `MEDIA_TRACK_ENDED` / `CAMERA_DISABLED` | on event | — | 30 s backend | Yes (CRITICAL) | **PASS** (pre-existing) |
| `OBSERVATION` severity (any) | — | — | — | **No** — recorded, never counted | **PASS** |

Warning budget: 5 (backend-authoritative, now overridable by `INTEGRITY_MAX_WARNINGS`). Performance/answer-quality separation (Part AD) is untouched: no integrity value is subtracted from any technical, communication, resume or readiness score.

---

## 5. Camera Runtime Tests (Part BH)

**NOT TESTED.** This environment has no browser and no camera (`Chrome: not found`), and no MediaPipe landmark stream can be produced. I will not mark camera tests PASS without observed landmark output.

What **was** verified instead — 52 deterministic, camera-free tests that replay exact timestamp sequences:

| # | Scenario | Expected | Actual | Status |
| --- | --- | --- | --- | --- |
| 1 | Centred face, 5 s | 0 warnings | 0 events | **PASS** (fixture) |
| 2 | Natural blinks (3 × 200 ms) | 0 warnings | 0 events, ends `EYES_OPEN` | **PASS** (fixture) |
| 3 | Both eyes closed 1 s | 0 warnings | 0 events | **PASS** (fixture) |
| 4 | Both eyes closed ≥ 3 s | one `EYES_CLOSED_LONG` | 1 event, duration ≥ 3000 ms, incident start = closure start | **PASS** (fixture) |
| 5 | Closed 3 s more without reopening | no second warning | 1 event total | **PASS** (fixture) |
| 6 | Reopen | incident resets | incident closed, state `EYES_OPEN` | **PASS** (fixture) |
| 7 | Close again after cooldown | second event | 2nd event; suppressed inside the cooldown | **PASS** (fixture) |
| 8 | Look away 1 s | 0 warnings | 0 events (`BELOW_DURATION`) | **PASS** (existing test) |
| 9 | Look away ≥ 4 s | one `GAZE_AWAY` | 1 event; repeat suppressed by cooldown | **PASS** (existing test) |
| 10 | Head moves while eyes stay on screen | overlay follows real eye landmarks | mapping verified by fixture tests (cover/contain/fill, letterbox, mirror); **not** verified on a live face | **PARTIAL** |
| 11 | Turn head away ≥ 4 s | `HEAD_AWAY` | 1 event | **PASS** (existing test) |
| 12 | Leave frame ≥ 5 s | `FACE_NOT_VISIBLE` | 1 event | **PASS** (existing test) |
| 13 | Second person ≥ 2 s | `MULTIPLE_FACES` | 1 event | **PASS** (existing test) |
| 14 | Switch tab | one warning | one (deduped, pre-existing) | **PASS** (existing test) |
| 15 | Disable camera | blocking camera-required warning | `MEDIA_TRACK_ENDED` CRITICAL + `CameraRequiredModal` wired | **PARTIAL** (logic verified; UI not run in a browser) |

---

## 6. Settings Upgrade (Parts AF–AP)

Desktop: left section list, right content. Mobile: horizontally scrollable chips. Each section loads persisted data, tracks its own dirty state, and shows its own **Save changes** with "Unsaved changes" while dirty; confirmation appears only after the backend responds.

| Tab | Implemented | Persistence |
| --- | --- | --- |
| Account | First/last name, **email read-only** (no change-email flow exists), phone, location, timezone | `PUT /api/user/profile` (existing) |
| Career | Experience level, primary role label, industries, target roles (add / make primary) | `PUT /api/user/preferences` + existing role-goal endpoints (`UserRoleGoal` — no competing role state) |
| Interview | Default type/difficulty, speech language, captions, auto-play voice, voice output; **Test Camera** and **Test Microphone**; device pickers | `PUT /api/user/preferences` (`preferences.interview`); **device ids intentionally on this device only** — a device id is meaningless on another machine |
| Jobs | Default country, preferred locations, roles/keywords, internship/fresher/remote, salary min (optional), date posted, preferred providers | `PUT /api/user/preferences` (`preferences.jobs`) **+ the existing `JobSearchPreference` per-role model** for filters |
| Notifications | 5 in-app toggles + an explicit "in-app only" notice | `PUT /api/user/preferences`; `notifications.jobAlert` is now genuinely read by the alert generator |
| Privacy | Integrity disclosure: monitored signals, "no switch to disable for protected assessments", and an explicit list of what AETHER never does | Read-only (no fabricated consent control) |
| Appearance | **Reduced motion** (applied immediately via a `<html>` attribute + global CSS rule) | `PUT /api/user/preferences` (`preferences.appearance`) |
| Security | Change password (real endpoint), sign out this device, sign out all devices, delete account | `POST /api/user/change-password` (new), `POST /api/auth/logout`, `DELETE /api/user/account` |

Deliberate omissions, stated in the UI rather than rendered as dead controls:

- **No email notification switches** — AETHER has no email delivery.
- **No theme switch** — no dark theme exists in this codebase.
- **No camera-monitoring opt-out** for protected assessments.
- **Recording consent is separate from camera monitoring** (Part AK) and stays in the interview flow, where the recording state is visibly disclosed for the whole session.

---

## 7. Job Providers (Parts AQ–AW)

Command: `node -r dotenv/config scripts/jobsProviderSmoke.js` (build succeeded first; the smoke script never connects to MongoDB and never writes a job).

| Provider | Configured | Live test | Fetched | Storable | Status |
| --- | --- | --- | --- | --- | --- |
| RemoteOK | Yes (keyless, `REMOTEOK_ENABLED` defaults to on) | **Yes — real HTTP request** | 8 for `"developer"` @ limit 8; 0 for `"software developer"` @ limit 5 | 8/8 | **PASS** (live) |
| Adzuna | **No** — `ADZUNA_APP_ID` / `ADZUNA_APP_KEY` are empty in `backend/.env` | Not possible without credentials | — | — | **NOT CONFIGURED** |
| Jooble | **No** — `JOOBLE_ENABLED` unset, no regional key | Not possible | — | — | **NOT CONFIGURED** |
| JobSpy (optional) | No — `JOBSPY_ENABLED=false` | Not attempted | — | — | **NOT CONFIGURED** |

RemoteOK sample evidence (real values, unedited):

```
remoteok: OK (1957 ms)
  fetched: 8
  storable: 8/8
  - Principal Software Engineer @ Vytalize Health
      url=https://remoteok.com/remote-jobs/remote-principal-software-engineer-vytalize-health-1137508
      location=Kansas | workMode=UNSPECIFIED | type=UNSPECIFIED | exp=LEAD
  with salary: 4/8 | with date: 8/8 | unique urls: 8/8
```

**Root cause of "No India postings matched these filters" (Part AQ), confirmed by measurement:** only RemoteOK is configured, and RemoteOK's `supportsCountry` is `false`, so `locationScope.countryAwareProviders` is empty. The India scope is therefore applied on top of a source that structurally cannot return India-specific postings. No fake jobs were added and the India filter was not removed.

**What changed so the page tells the truth (Part BB):** the empty state is now driven by `countryAwareProviders`:
- Candidate-facing: *"Live India job data is temporarily unavailable"* with an explanation that this is a data-availability issue, not an empty search — and the "Show all locations" escape hatch.
- Admin-only additional note naming `ADZUNA_APP_ID` / `ADZUNA_APP_KEY` / `ADZUNA_COUNTRY=in` and pointing at Refresh Now. A candidate never sees environment variable names or internal setup state.

**Prompting about provider configuration (Parts AT/AV):**
1. Create an Adzuna developer account and obtain `app_id` + `app_key`.
2. Put them in `backend/.env` only (never in the frontend, never in MongoDB, never in a log):
   ```
   ADZUNA_APP_ID=YOUR_REAL_APP_ID
   ADZUNA_APP_KEY=YOUR_REAL_APP_KEY
   ADZUNA_COUNTRY=in
   ```
3. Restart the backend, then verify: `npm run jobs:smoke -- --provider adzuna --limit 10 --query "software developer"`. `NOT CONFIGURED` ⇒ environment loading; `401/403` ⇒ invalid credentials; `0` ⇒ try `"developer"`, `"data analyst"`, `"software engineer"`.
4. Jooble: keys are **regional** — a US key is not valid for India. Set `JOOBLE_ENABLED=true`, the regional `JOOBLE_API_KEY`, and the matching regional `JOOBLE_API_BASE_URL`.

---

## 8. API Configuration

Variable **names only**. No values are reproduced here.

`backend/.env` — job providers: `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `ADZUNA_COUNTRY`, `JOOBLE_ENABLED`, `JOOBLE_API_KEY`, `JOOBLE_API_BASE_URL`, `REMOTEOK_ENABLED`, `JOB_REFRESH_INTERVAL_MINUTES`, `JOB_PROVIDER_TIMEOUT_MS`, `JOB_STARTUP_INGESTION_BUDGET_MS`, `JOBSPY_ENABLED`, `JOBSPY_SERVICE_URL`, `JOBSPY_SOURCES`, `JOBSPY_RESULTS_PER_SOURCE`, `JOBSPY_TIMEOUT_MS`, `JOB_ALERT_MIN_RELEVANCE`.

`backend/.env` — interview integrity: `INTEGRITY_MAX_WARNINGS`.

`frontend/.env` — MediaPipe assets (public URLs, **never credentials**): `VITE_MEDIAPIPE_WASM_BASE`, `VITE_FACE_LANDMARKER_MODEL_URL`. No `VITE_*` provider key exists or was added; the frontend only calls `/api/jobs` and `/api/jobs/:id`.

`.gitignore` already covers `backend/.env`, `frontend/.env` and `ai-server/.env` (verified).

---

## 9. MongoDB Job Counts (Part BJ)

**BLOCKED — not measured.** The sandbox cannot reach the database:

```
DB unavailable -> querySrv ECONNREFUSED _mongodb._tcp.aether-cluster.4fbjuno.mongodb.net
```

Totals by provider / country / job type are therefore **NOT TESTED**. I am reporting no numbers rather than plausible-looking ones. Note also that ingestion writes only happen through the app (or the smoke script, which deliberately writes nothing), so no counts could legitimately exist until the backend runs against a reachable database.

---

## 10. Jobs Browser Test (Parts BC–BK)

**NOT TESTED** — no browser in this environment. The following were verified statically/at the API level instead:

| Check | Status |
| --- | --- |
| Job cards render provider, title, company, location, work mode, type, skills, "Posted …", source, and real Apply URL | Code verified; runtime **NOT TESTED** |
| Nothing is fabricated — missing fields render as "Not specified"/not listed | **PASS** (adapter + UI both refuse to invent) |
| Filters (search, role, location, work mode, job type, experience, date posted) | **PASS** (pre-existing, server-side) |
| Quick chips: internships / fresher / remote / today / this week | Added; each sets only pre-existing filters; runtime **NOT TESTED** |
| Pagination | **PASS** (pre-existing) |
| Save / unsave (server-backed) | **PASS** (pre-existing) |
| Analyze Fit | **PASS** (pre-existing) |
| Source URL opens the real listing | **PASS** — validated `http(s)` only, tracking parameters stripped, real RemoteOK URLs observed |
| Empty state explains *why*, never leaks secrets | **PASS** (rewritten this session) |
| Filter changes never call external APIs (only stored postings are queried) | **PASS** — refresh is scheduler/boot/admin driven only |

---

## 11. Build Results

| Check | Command | Status | Evidence |
| --- | --- | --- | --- |
| Backend build | `npm run build` | **PASS** | exit 0, no `tsc` diagnostics |
| Backend tests | `npm test` | **PASS** | `Test Suites: 45 passed, 3 skipped, 45 of 48` · `Tests: 520 passed, 16 skipped` (skips pre-existing) |
| Frontend typecheck | `npm run typecheck` | **PASS** | exit 0, no diagnostics |
| Frontend build | `npm run build` | **PASS** | `✓ built in 39.41s`; MediaPipe correctly split into `vision_bundle-*.js` (137.7 kB) |
| Integrity suites | `npm run test:integrity` | **PASS** | 43/43 rules + 9/9 geometry = **52 passed, 0 failed** |
| AI server compile | `python -m compileall -q src` (in `ai-server`) | **PASS** | exit 0 |
| Provider smoke (live) | `node -r dotenv/config scripts/jobsProviderSmoke.js` | **PASS** (RemoteOK) / **NOT CONFIGURED** (Adzuna, Jooble) | Real HTTP response; see §7 |

---

## 12. Remaining Issues

Not hidden, in priority order:

1. **Adzuna credentials absent** → India postings cannot be ingested. **BLOCKED on the user.** The code path is complete; only `ADZUNA_APP_ID` / `ADZUNA_APP_KEY` are missing. Nothing can make this PASS without them.
2. **Jooble keys are regional** and none is configured. **NOT CONFIGURED.**
3. **No live camera/browser in this environment** → every camera runtime scenario in §5 is **NOT TESTED**. The rule behaviour is proven by deterministic fixtures; the *sensor path* is not.
4. **MongoDB unreachable from this sandbox** → job counts **BLOCKED**.
5. **Head-pose axis labelling** is calibration-relative, not absolute (documented in §3.4). Behaviour is correct; a swapped axis changes which of yaw/pitch crosses the threshold.
6. **`compactNav`** is declared in the appearance preferences but has no UI, because no compact navigation mode exists to switch. No dead control is rendered.
7. **MediaPipe model/wasm default to public CDNs.** `VITE_MEDIAPIPE_WASM_BASE` / `VITE_FACE_LANDMARKER_MODEL_URL` let a deployment self-host them; an entirely offline assessment needs that step (documented in `frontend/.env.example`).
8. **Landmark-based head pose** is used only when the transformation matrix is unavailable, and it is coarser than the matrix path.
9. **`window.FaceDetector` fallback removed** — intentional (it was non-functional), but it does mean a browser without WebGL/wasm support gets MediaPipe's CPU path, and if MediaPipe cannot load at all there is **no** face monitoring. In that case the UI says so explicitly and issues no attention warnings.
10. Settings round-trip (save → refresh → value persists) is **NOT TESTED** in a browser. The nested preference groups are declared in the schema precisely so Mongoose strict mode cannot silently discard them, and the route merges per key.

---

## 13. Final Status

| Area | Status |
| --- | --- |
| **Interview Eye Tracking** | **PARTIAL** — implementation complete (MediaPipe FaceLandmarker, real iris/eye-contour landmarks, calibration, smoothed eye-closure and gaze rules, head pose, camera-loss handling, warning modal, persistence, reporting), verified by 52 deterministic tests, typecheck and build. Live camera validation is **NOT TESTED** because no browser or camera exists in this environment. |
| **Settings** | **PARTIAL** — tabbed redesign, real persistence for every section, real device tests, and real security endpoints implemented; typecheck and build pass. Browser round-trip is **NOT TESTED**. |
| **Live Jobs** | **BLOCKED** for India (Adzuna **NOT CONFIGURED**, Jooble **NOT CONFIGURED**); **PASS** for RemoteOK (verified with a real live request). No fake postings were introduced, and the empty state now states the real reason. |

### Acceptance checklist (Parts BO)

INTERVIEW

- ✅ real MediaPipe eye landmarks (canonical 478-point mesh, indices declared once)
- ✅ iris markers attached to real eyes (landmarks 468/473, ring from 469–472/474–477)
- ✅ tracking follows head motion (eye-relative normalisation; mirroring mapped identically to the video)
- ✅ calibrated center (3 s, median, still-head gate, per-interview, in memory only)
- ✅ both-eyes-closed detection (blendshape first, EAR fallback with hysteresis)
- ✅ 3-second closure warning (`EYES_CLOSED_LONG`, one event per continuous closure)
- ✅ natural blinking ignored (blinks cannot even begin to accumulate)
- ✅ sustained gaze-away detection (2 s ignore / 4 s warning / 10 s cooldown)
- ✅ head-away detection (relative yaw/pitch, configurable)
- ✅ face missing (5 s) · ✅ multiple faces (2 s) · ✅ camera-off detection
- ✅ tab switch (existing, deduplicated)
- ✅ warning modal (required wording, no accusatory language)
- ✅ backend persistence (real incident duration + severity)
- ✅ report integrity tab (status, counts incl. zeroes, timeline with durations, disclaimer)
- ✅ no random tracking dots (overlay off by default; every stroke is a real landmark)
- ✅ no definitive cheating claim (wording is "appear to have remained closed"; copy is asserted to contain no such words by an existing test)
- ⚠️ live camera verification **NOT TESTED** (no browser/camera available here)

SETTINGS

- ✅ professional tabbed interface (desktop sections, mobile chips)
- ✅ account · ✅ career · ✅ interview/devices · ✅ jobs · ✅ notifications · ✅ privacy/integrity · ✅ appearance (reduced motion only — no dark theme exists) · ✅ security (password change, sessions, delete — all backed by real endpoints)
- ✅ backend persistence (nested groups declared so they cannot be silently dropped)
- ⚠️ browser round-trip **NOT TESTED**

JOBS

- ✅ real providers only · ✅ no frontend secrets · ✅ no fake postings
- ✅ RemoteOK working (live request verified)
- ✅ Adzuna configurable (**NOT CONFIGURED** — credentials required)
- ✅ Jooble configurable (**NOT CONFIGURED** — regional key required)
- ✅ provider smoke tests · ✅ provider health (admin table) · ✅ scheduled ingestion · ✅ bounded first-startup ingestion · ✅ manual admin refresh (rate-limited)
- ✅ MongoDB storage path (code verified; counts **BLOCKED** — DB unreachable)
- ✅ real job cards with real Apply URLs · ✅ filters + quick chips · ✅ Job Fit integration
- ⚠️ browser verification **NOT TESTED**

**Correct terminology used throughout: "Interview Integrity Observation", "Interview Integrity Warning", "Review Required".** "Cheating detected" appears nowhere in the codebase, and a test enforces that.
