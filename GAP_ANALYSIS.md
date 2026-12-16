# AETHER gap analysis vs. reference products — 2026-09-17

Scope: compare AETHER's audited current source against four capability areas named by the user — **PlacementPrep-style exam UX/admin**, **test-generator-web test lifecycle**, **Recall.cs question quality + adaptive/no-repeat logic**, **EduVault subject-scoped RAG** — while preserving the existing AETHER MongoDB/RAG/Gemini architecture. None of the four reference names are referenced in the repository today; the analysis maps each capability area onto the actual implementation, not the product names.

Evidence: source reads of `backend/src/services/rag/*`, `backend/src/services/questions/*`, `backend/src/services/aptitudeAvailability.service.ts`, `backend/src/services/questionSelector.service.ts`, `backend/src/controllers/studentAptitude.controller.ts`, `backend/src/controllers/adminAptitude.controller.ts`, `backend/src/routes/rag.ts`, models (`AptitudeTest`, `AptitudeQuestion`, `AptitudeAttempt`, `RagSource`, `RagChunk`, `IntegrityEvent`), frontend `pages/aptitude/*`, `pages/admin/aptitude/*`, `components/aptitude/*`, `store/aptitudeStore.ts`, and the standing audit ledgers (`REFACTOR_PLAN.md`, `CURRENT_ARCHITECTURE.md`, `audit/APTITUDE_REVIEW_2026-09-14.md`, `RAG.md`).

---

## 1. PlacementPrep-style exam UX & admin

What exists and works: a real NTA-style exam room (timer from server deadline, question palette with status colors, save & next, mark for review, clear response, confirm-submit, beforeunload guard), immutable question snapshots, autosave + resume via a sparse-unique `activeKey`, server-side grading with pass-status on unrounded ratio, integrity/proctoring warnings with 5-strike auto-submit and `IntegrityEvent` persistence, results with pie/bar analytics, AI commentary that cannot replace measured scores, and an admin triad (dashboard, question manager with bulk/image upload, test manager with publish-gated availability) plus student performance and block/unblock.

| Gap | Severity | Evidence | What the reference-style system adds |
|---|---|---|---|
| G1. No per-question time or section switching | Medium | `ExamRoom.tsx` has one global timer and one flat question list; `AptitudeTest.difficultyPlan` has per-level `count`/`marksPerQuestion` but no per-level time budget | Section/sectional-timer exams (e.g., 20 min quant, 20 min reasoning) with auto lock when a section closes |
| G2. No question flagging beyond mark-for-review, no candidate notes/comments | Low | `QuestionPalette` statuses are only visited/answered/marked | Reference UX usually keeps per-question flags + candidate notes persisted with the attempt |
| G3. No candidate-facing "instructions page" with per-test instructions | Low | `TestSelection.tsx` shows a one-line warning; the rest is implicit | A proper pre-exam instruction page (language, marking scheme, sections) is standard placement-prep UX |
| G4. Admin has no analytics beyond global aggregates | Medium | `getDashboardStats` returns six global numbers; `listStudentPerformance` aggregates attempts per user | Per-test score distribution, per-category/difficulty item analysis (p-value/discrimination), export |
| G5. No admin-side attempt inspection | Low | Admin sees aggregate student rows; there is no drill-down into one attempt's responses | Reference admins can open a student's attempt (timeline, warnings, responses) for dispute resolution |
| G6. No multi-language or accessibility options in the exam room | Low | `ExamRoom.tsx` renders single-language text; zoom exists for images only | Font-size control, language toggle where content allows, high-contrast mode |

## 2. test-generator-web-style test lifecycle

What exists: draft → publish is real and availability-gated (a test cannot publish until every difficulty quota is satisfiable; `requireAvailableQuestions` runs on publish and on published edits). Attempts are protected: existing attempts resume even if the test is unpublished, and completed attempts keep frozen snapshots, duration and marks. That is a sound core, but the lifecycle has exactly two states.

| Gap | Severity | Evidence | What the reference-style system adds |
|---|---|---|---|
| G7. Lifecycle is binary draft/published — no scheduling windows | High | `AptitudeTest` has `isPublished` only; a grep for `availableFrom/availableUntil/scheduledAt/batch/assignedTo` finds nothing in backend or admin UI | `availableFrom`/`availableUntil` window, scheduled auto-publish, late-entry cutoff, auto-close |
| G8. No audience assignment: every published test is visible to every candidate | High | `listPublishedTests` returns all published tests; `startAttempt` requires only `isPublished: true` | Per-batch/cohort/student assignment with visibility rules; invite links or codes |
| G9. No attempt windows/retake policy per test | High | Retakes are implicitly unlimited while a test is published (only single-active-attempt is enforced via `activeKey`) | Configurable max attempts, retake cooldown, attempt window per test or per cohort |
| G10. No visibility/timestamp hygiene: `listTests` returns every test with per-test availability computed serially | Medium | `listTests` awaits availability per test in a loop; no pagination, no status filter | Status filter + pagination; scheduler fields surfaced in the admin table with overdue/close states |
| G11. No notifications or calendar surface for scheduled tests | Low | Scheduling service exists for interviews (`/api/scheduling`) but nothing for tests | Email/in-app reminders tied to the test window |
| G12. No expiry/re-opening semantics on publish toggling for future windows | Medium | `togglePublishTest` flips `isPublished` directly; combined with G7 this makes "close exam" impossible without "unpublish everything" | A `closed` state distinct from draft, preserving the published record for reporting |

## 3. Recall.cs-style question quality + adaptive/no-repeat logic

What exists: the strongest area. Structural MCQ validation (exact citations to retrieved chunks, difficulty-evidence rubric with per-level reasoning-step/concept counts, hard requires explicit edge case), independent AI review verdicts, text fingerprints + conservative near-duplicate detection (token shingles with number/operator/negation guards, so `<=` vs `<` is a different question), 30-day per-user no-repeat across bank + attempt snapshots, exact-difficulty selection with explicit shortage errors (never cross-difficulty substitution), per-source diversification during retrieval, 7-day fingerprint-cached generation with unique sparse `generation.key`, provenance retention after cache expiry, and generation coalescing per user/test.

| Gap | Severity | Evidence | What the reference-style system adds |
|---|---|---|---|
| G13. No spaced-repeat scheduling of question pools | Medium | `generation.ts` hard-codes `limit(30)` recent attempts and `QUESTION_REPEAT_COOLDOWN_DAYS` is global (1–365, default 30) | Per-category/pool repeat policy, spaced repetition across a cohort's history |
| G14. No difficulty adaptation *within* an exam (item-response adaptation) | Medium | Difficulty is fixed by the test's difficulty plan; adaptation exists only in interviews (`AdaptiveInterviewEngine`), not in MCQ exams | Section-adaptive flow: next question's difficulty depends on running accuracy (Recall.cs-style adaptive testing) |
| G15. No post-exam item analysis feeding quality control | Medium | Questions have `timesUsed` and per-question p-value could be derived from attempts, but no service computes it | Difficulty index (p-value) and discrimination index per question; auto-flag outliers for review |
| G16. No reported-question workflow for candidates | Low | No route exists for candidates to report a question during an exam | Flag-during-exam with admin review queue, mirroring real exam bodies |
| G17. Near-duplicate detection is conservative text-based only | Low (documented) | `identity.ts` documents the limit; OCR/perceptual hash and embedding similarity are open items in the plan | Embedding-based semantic dedup of question stems; image dedup beyond identical URLs |

## 4. EduVault-style subject-scoped RAG

What exists: RAG is genuinely scoped — by `topic` string on `RagSource` and `RagChunk`, with retrieval filtered by topic + embeddingModel + current revision, generation requires the test's single `ragTopic` and one category, cache invalidation on disable/refresh, provenance (chunkId, sourceId, revision, quote, title, url, retrievedAt) persisted on each generated question, and availability checks require an enabled ingested source. This is the architecture EduVault-style subject scoping would extend, not replace.

| Gap | Severity | Evidence | What the reference-style system adds |
|---|---|---|---|
| G18. "Subject" is a free-text `topic` string — no subject catalog, no taxonomy | High | `RagSource.topic` is a required string (2–80 chars) matched exactly; `AptitudeTest.ragTopic` is another free string; nothing prevents `react hooks` vs `React-Hooks` | A `subjects` collection (code, name, category mapping) referenced by ID; normalization on write; admin subject management |
| G19. No multi-subject tests: `ragTopic` forces one category, ≤10 questions, non-coding | High | `AptitudeTestSchema.pre('validate')` invalidates ragTopic otherwise; `prepareAssessment` generates only from `test.categories[0]` | Subject-scoped sections within one test: section per subject, each section grounded in its own topic's corpus |
| G20. No subject-level access control on sources | Medium | All admins share one global source list; `createdBy` exists but is not enforced | Optional owner/department scoping of sources and tests; read/write roles per subject |
| G21. No per-subject retrieval quality controls or chunk-level metadata beyond ordinal/hash | Medium | `RagChunk` has topic/revision/hash/ordinal; no section/chapter/page metadata | Chapter/section metadata for finer filtering and better generation prompts; per-subject `RAG_MIN_SIMILARITY` |
| G22. Exact-mode retrieval caps at 1,000 chunks per topic with explicit failure above the bound | Low (documented) | `retrieval.ts` throws above the bound; Atlas mode exists but requires manual index creation | Larger per-subject corpora require Atlas; a documented growth path exists but is manual |
| G23. No browser-verified admin ingestion UX | Low (documented) | `KnowledgeSourcesPage.tsx` exists and routes are mounted, but audits note browser verification remains unavailable | Visual confirmation of ingestion status polling, error display and cache listing |

---

## Prioritized recommendations

1. **G7 + G8 + G9 — test lifecycle windows and assignment.** Highest leverage: additive fields on `AptitudeTest` (`availableFrom`, `availableUntil`, `maxAttempts`, `assignment` list) with filtering in `listPublishedTests` + `startAttempt` guards, and a matching admin form section. No destructive migration; absent fields keep current behavior.
2. **G18 + G19 — subject catalog and multi-subject sections.** Normalizes the free-text topic into a catalog while keeping string topics readable; unlocks subject-wise sections grounded in per-subject corpora. Requires additive indexes and a normalization pass over existing topics.
3. **G15 + G13 — item analysis and repeat policy tuning.** Derive p-value/discrimination from existing attempt data (no new writes needed), expose in admin question manager; make repeat cooldown per-category via additive per-question fields.
4. **G1 + G3 — exam UX.** Sectional timers and a real instructions page are the biggest visible candidate-facing improvements; both are additive to `ExamRoom` and `AptitudeTest`.
5. **G4 + G5 — admin analytics/inspection.** Per-test distributions and attempt drill-down reuse existing aggregations.

Sequencing note: items 1–2 change `AptitudeTest`/`RagSource` shapes additively; do them before item-analysis work (item 3) so per-section analytics land once, not twice. All four areas keep the Node-owned API and Gemini/Mongo stack unchanged; no reference product code is imported.
