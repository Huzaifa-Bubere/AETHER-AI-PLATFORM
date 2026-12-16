# AETHER — Complete Feature Testing Guide

> **Who this is for**: anyone (developer, QA, evaluator) who wants to verify
> every major feature end-to-end without reading the source code.
>
> **Prerequisites**: all three services running locally.
>
> ```bash
> # Terminal 1
> cd backend && npm run build && npm start         # API on :5001
>
> # Terminal 2
> cd frontend && npm install && npm run dev        # UI on :5175
>
> # Terminal 3
> cd ai-server && uvicorn src.main:app --port 8000 --reload
> ```
> Open http://localhost:5175 in Chrome.

---

## Feature Index

| # | Feature |
|---|---------|
| 1 | Registration and Login |
| 2 | Aptitude / MCQ Test |
| 3 | Aptitude Admin Panel |
| 4 | AI Mock Interview |
| 5 | Interview Playback and Report |
| 6 | Coding Challenges |
| 7 | Execution Visualizer (Graphical) |
| 8 | Resume Builder and ATS Scoring |
| 9 | Career Learning |
| 10 | Learning Recommendations |
| 11 | Skill Profile |
| 12 | Dashboard |
| 13 | Settings and Account |

---

## 1. Registration and Login

### 1.1 Register a new account
1. Navigate to /register
2. Fill in Name, Email, and Password (at least 8 chars)
3. Click Create Account
4. EXPECTED: redirected to /dashboard; toast "Welcome to AETHER"

### 1.2 Login
1. Navigate to /login
2. Enter your registered credentials
3. Click Sign In
4. EXPECTED: redirected to /dashboard; navbar shows your name

### 1.3 Wrong password
1. Use correct email but wrong password, click Sign In
2. EXPECTED: error "Invalid credentials"; stays on /login

### 1.4 JWT persistence
1. Refresh the browser while logged in
2. EXPECTED: still logged in; no redirect to /login

### 1.5 Logout
1. Click avatar / menu then Logout
2. EXPECTED: redirected to /login; /dashboard redirects back to /login

---

## 2. Aptitude / MCQ Test

### 2.1 Browse and select a test
1. Go to /aptitude
2. EXPECTED: list of tests with subject, difficulty, time limit
3. Click any test then Start Test
4. EXPECTED: test begins; question number shown (1 of N)

### 2.2 Answer questions
1. Select an answer for each question
2. Navigate with Next / Previous
3. EXPECTED: selected answer highlighted; navigation does not lose answers

### 2.3 Time limit
1. Wait until the timer reaches 0 (or pick a short test)
2. EXPECTED: test auto-submits; results page shown

### 2.4 Submit and see results
1. Answer all questions then Submit
2. EXPECTED: score %, correct/incorrect count, per-question explanations

### 2.5 Attempt history
1. Go to /aptitude then My Attempts
2. EXPECTED: previous attempts listed with date, score, subject

---

## 3. Aptitude Admin Panel

> Must be logged in as an admin-role user.

### 3.1 Access admin panel
1. Go to /aptitude/admin
2. EXPECTED: admin dashboard with all tests and questions listed

### 3.2 Create a new test
1. Click Create Test
2. Fill: Title, Subject, Difficulty, Time Limit, Pass Threshold
3. Click Save
4. EXPECTED: test appears in list; visible to public users on /aptitude

### 3.3 Add questions
1. Open a test then Add Question
2. Fill: Question text, 4 options, Correct answer, Explanation
3. Click Save
4. EXPECTED: question added; question count increments

### 3.4 Edit / delete question
1. Edit a question, change text, Save
2. EXPECTED: question updated
3. Delete a question, confirm
4. EXPECTED: question removed

### 3.5 Publish / unpublish test
1. Toggle the Active switch on a test
2. EXPECTED: inactive tests are hidden from the public aptitude list

---

## 4. AI Mock Interview

### 4.1 Start an interview
1. Go to /interview then New Interview
2. Select role (e.g., Frontend Developer), experience level, optionally paste Job Description
3. Click Start Interview
4. EXPECTED: interview room opens; first question spoken or displayed

### 4.2 Answer via voice
1. Grant microphone permission
2. Speak your answer; wait for transcription
3. EXPECTED: transcript appears; next question generated

### 4.3 Resume-aware questions
1. Start interview after uploading a resume in Resume Builder
2. EXPECTED: at least one question references skills or projects from your resume

### 4.4 JD-aware questions
1. Paste a Job Description at interview setup
2. EXPECTED: questions cover JD keywords (e.g., JD mentions Redis -> caching question appears)

### 4.5 Non-repetitive questions
1. Complete a 6-question interview for a role
2. Start a second interview for the same role immediately
3. EXPECTED: second set has at most 1 similar question (fingerprint deduplication)

### 4.6 Cross-type questions
1. After 2-3 technical questions, observe the queue
2. EXPECTED: a behavioral question ("Tell me about a time...") interspersed

### 4.7 Recording consent
1. Before interview starts, verify consent checkbox is shown
2. Tick the box then proceed
3. EXPECTED: recording starts; consent timestamp stored

### 4.8 End interview
1. Click End Interview or complete all questions
2. EXPECTED: redirected to the report page

---

## 5. Interview Playback and Report

### 5.1 View report
1. Navigate to /interview/report/:id after an interview
2. EXPECTED: overall score, per-question scores, feedback, English analysis, STAR analysis

### 5.2 English and speaking metrics
1. Open a completed report
2. EXPECTED: Grammar, Clarity, Vocabulary, Coherence scores with evidence quotes; WPM, filler count, avg response time

### 5.3 STAR analysis
1. Click a behavioral question in the report
2. EXPECTED: STAR breakdown (Situation, Task, Action, Result); recommendation if a component is missing

### 5.4 Recording playback
1. Click Play Recording in the report
2. EXPECTED: video/audio plays; seeking works; no public URL exposed

### 5.5 Learning CTA
1. Find a skill gap in the report feedback
2. EXPECTED: "Start Learning" button links to the relevant course

---

## 6. Coding Challenges

### 6.1 Browse problems
1. Go to /coding
2. EXPECTED: list of problems with title, difficulty (Easy/Medium/Hard), tags; filter by difficulty/tag

### 6.2 Open and read a problem
1. Click any problem
2. EXPECTED: problem statement, examples, constraints; Monaco editor with starter code

### 6.3 Write and submit code (Python)
1. Write a correct solution (e.g., Two Sum)
2. Click Submit
3. EXPECTED: verdict shown (Accepted / Wrong Answer / TLE) with pass/fail count

### 6.4 Wrong answer feedback
1. Submit incorrect solution
2. EXPECTED: "Wrong Answer"; failing test case summary (no hidden inputs revealed)

### 6.5 Language switch
1. Switch language from Python to JavaScript using the dropdown
2. EXPECTED: editor language and syntax highlight updates; starter code adjusts

### 6.6 AST viewer
1. After submitting, click AST tab or Analyze Code
2. EXPECTED: parsed AST tree shown; clicking a node highlights the line in the editor

---

## 7. Execution Visualizer (Graphical)

> This is the flagship graphical feature — verify every sub-step.

### 7.1 Open the visualizer
1. Open any Python coding problem, write a solution, click Submit
2. Click Visualize Execution button
3. EXPECTED: full-screen modal opens with header "Execution Visualizer" and badge "Real Deterministic Trace"

### 7.2 Input selection screen
1. See the list of available sample inputs
2. Click any sample input
3. EXPECTED: loading spinner ("Running instrumented sandbox tracer..."); then 4-quadrant view appears

### 7.3 4-Quadrant Layout
All four quadrants must be visible simultaneously:
- Top-Left: SOURCE CODE (Monaco editor, read-only, active line highlighted blue)
- Top-Right: PROGRAM STATE AND DATA STRUCTURES (variables + graphical renders)
- Bottom-Left: CALL STACK (with depth counter)
- Bottom-Right: OUTPUT AND ALGORITHM CONTEXT (stdout, return value, patterns)

### 7.4 Step-by-step playback
1. Click Play in the timeline bar
2. EXPECTED:
   - Active line in code editor moves and is highlighted in blue
   - Changed variables in PROGRAM STATE show blue ring highlight
   - CALL STACK depth changes on function calls/returns
   - Output panel shows accumulated stdout

### 7.5 Graphical data structures

**HashMap (Two Sum "seen" dict):**
1. Advance steps until the seen dict has entries
2. EXPECTED: HashMap shown as key-to-value colored cell boxes (not plain text)

**Array traversal:**
1. Any array-iterating solution
2. EXPECTED: Array rendered as colored boxes; current index pointer indicated

**Two-Pointer (binary search with low, mid, high):**
1. Submit a binary search solution; run visualizer
2. EXPECTED: Two-Pointer visualization shows pointers positioned on the array

### 7.6 Timeline controls

| Control | Expected Result |
|---------|----------------|
| Skip to Start (double-left) | Jump to step 1 |
| Previous Step (left arrow) | Go back one step |
| Play / Pause (center button) | Toggle playback |
| Next Step (right arrow) | Go forward one step |
| Skip to End (double-right) | Jump to last step |
| Scrubber (drag slider) | Jump to arbitrary step |
| Speed 0.5x (speed picker) | Playback at half speed |
| Speed 2x (speed picker) | Playback at double speed |

### 7.7 Focus mode tabs
1. Click Data Structures tab -> EXPECTED: full-screen expanded structures view
2. Click Call Tree and Stack tab -> EXPECTED: recursion/call tree visualization
3. Click AST Code Sync tab -> EXPECTED: AST tree synchronized with current execution step
4. Click Complexity tab -> EXPECTED: Time/Space complexity + measured runtime in ms

### 7.8 Custom input
1. Find Custom Stdin Input section in the input selection screen
2. Enter custom input (e.g., "[1,3,5,7]" line 1, "6" line 2 for Two Sum)
3. Click Visualize Custom Input
4. EXPECTED: trace runs with custom input; result visualized

### 7.9 Safety guard (large loops)
1. Submit: `for i in range(1000000): pass`
2. Click Visualize
3. EXPECTED: "Truncated at 2,000 steps" banner appears; browser does not hang

### 7.10 Unsupported language graceful fallback
1. Open a C++ problem, submit, try to visualize
2. EXPECTED: "Visualization Unavailable" message with honest reason; no crash

---

## 8. Resume Builder and ATS Scoring

### 8.1 Open builder
1. Go to /resume-builder
2. EXPECTED: two-column layout; editor on left, live preview on right

### 8.2 Edit resume content
1. Add/edit Experience, Skills, Education
2. EXPECTED: preview updates in real-time

### 8.3 Choose a template
1. Click Template button
2. Select: ATS Classic / Modern Professional / Minimal / Graduate Fresher
3. EXPECTED: preview layout changes; all templates labeled "ATS-Optimized"

### 8.4 Auto-save
1. Make changes without clicking Save; refresh the page
2. EXPECTED: changes are preserved

### 8.5 Manual Save and Version History
1. Click Save; make more changes; Save again
2. Click Version History
3. EXPECTED: at least 2 versions listed; clicking one restores it

### 8.6 ATS Score breakdown
1. With resume content, click Check ATS Score
2. EXPECTED: overall score (0-100) with category breakdown (Contact, Summary, Experience, Education, Skills, Format)

### 8.7 ATS Score is deterministic
1. Click Check ATS Score twice without any changes
2. EXPECTED: exact same score both times

### 8.8 JD match analysis
1. Paste a Job Description; click Analyze
2. EXPECTED: match %, Matched Keywords list, Missing Keywords list, honesty note

### 8.9 Weak bullet detection
1. Add a bullet starting with "Responsible for..."
2. Click Check ATS Score
3. EXPECTED: bullet flagged as weak opener; suggested rewrite with action verb

### 8.10 Export PDF
1. Click Export PDF
2. EXPECTED: browser print dialog; Save as PDF produces correct resume layout

---

## 9. Career Learning

### 9.1 Browse courses
1. Go to /career-learning
2. EXPECTED: career roles listed; clicking a role shows courses

### 9.2 Open a course
1. Click any course
2. EXPECTED: modules and lessons hierarchy; estimated completion time

### 9.3 Read a lesson
1. Click a lesson
2. EXPECTED: markdown content, code examples, official docs links (MDN, PostgreSQL, etc.)

### 9.4 Lesson progress tracking
1. Complete a lesson (mark complete)
2. EXPECTED: lesson marked complete; course progress percentage updated

### 9.5 Quiz - take and grade
1. Click Take Quiz; answer all questions; Submit
2. EXPECTED: score with per-question explanations; best score kept across retakes

### 9.6 Ask AETHER Tutor
1. In any lesson, use the Ask AETHER chat input
2. Ask about the lesson topic
3. EXPECTED: answer grounded in lesson content; no fabrication

---

## 10. Learning Recommendations

### 10.1 Access recommendations
1. Go to /career-learning/recommendations OR open an interview report
2. EXPECTED: recommended courses with explanations

### 10.2 Recommendation reasons shown
1. Expand or click a recommendation
2. EXPECTED: explicit reason (e.g., "Skill confidence 42% - below threshold")

### 10.3 Priority ordering is stable
1. View recommendations; refresh
2. EXPECTED: same order (deterministic priority formula)

### 10.4 Personalized to target role
1. As a user targeting "Data Engineer"
2. EXPECTED: recommendations focus on Python, SQL, Spark - not frontend

---

## 11. Skill Profile

### 11.1 View profile
1. Go to /profile or /skills
2. EXPECTED: skill confidence scores listed; evidence count per skill

### 11.2 Evidence sources breakdown
1. Click any skill
2. EXPECTED: breakdown: Resume (RESUME_EVIDENCE), Interview (ASSESSMENT), Coding (PROJECT), Learning (COMPLETED_LEARNING)

### 11.3 Updates after course completion
1. Complete a course (all lessons + quiz above pass threshold)
2. Check skill profile
3. EXPECTED: relevant skill confidence increased; COMPLETED_LEARNING evidence added

### 11.4 Updates after interview
1. Complete a mock interview on JavaScript topics
2. Check JavaScript skill confidence
3. EXPECTED: confidence adjusted based on interview performance

---

## 12. Dashboard

### 12.1 Career readiness panel
1. Open /dashboard
2. EXPECTED: Career Readiness score based on real data

### 12.2 Continue Learning CTA
1. If a course is in progress, dashboard shows a Continue Learning card
2. Click it
3. EXPECTED: navigates to the next incomplete lesson

### 12.3 No placeholder data on fresh account
1. Create a new account with no activity
2. EXPECTED: empty states shown ("No interviews yet") - NOT fake numbers like "76% ready"

---

## 13. Settings and Account

### 13.1 Update profile info
1. Settings -> Profile; change display name; Save
2. EXPECTED: name updates in navbar immediately

### 13.2 Change password
1. Settings -> Security -> Change Password
2. Enter old password, new password, confirm
3. EXPECTED: password changed; must use new password next login

### 13.3 Target role setting
1. Settings -> Career; set Target Role to "Backend Engineer"
2. EXPECTED: recommendations and dashboard adapt to backend focus

---

## Automated Test Runner

```bash
# All tests
cd backend && npx jest --no-coverage
# Expected: 150+ passing, 0 failures

# By feature
npx jest --testPathPattern="auth" --no-coverage
npx jest --testPathPattern="interview" --no-coverage
npx jest --testPathPattern="aptitude" --no-coverage
npx jest --testPathPattern="coding-trace" --no-coverage
npx jest --testPathPattern="career" --no-coverage
npx jest --testPathPattern="rag" --no-coverage
npx jest --testPathPattern="question-quality" --no-coverage

# Frontend
cd frontend && npm run typecheck
# Expected: exits 0

# AI server
cd ai-server && python -m compileall src
# Expected: exits 0
```

---

## Known Limitations (Not Bugs)

| Limitation | Reason |
|-----------|--------|
| Java visualization is function-level only | Line-level Java tracing requires a bytecode agent |
| C/C++ visualization unavailable | Judge0 works; graphical trace not supported |
| PDF export uses browser print | Server-side renderer not integrated |
| Visualizer stops at 2,000 steps | Safety cap; communicated in UI |
| Interview recording consent in voice-first flow only | Classic REST flow not covered |
| >1MB chunk on InterviewRoomPage | Pre-existing; no new risk |

---

## Quick Smoke Test Checklist (5 minutes)

- [ ] Register -> Login -> see Dashboard
- [ ] Finish an Aptitude test -> see score and explanations
- [ ] Complete a Mock Interview -> see report with English metrics and STAR
- [ ] Submit a Python coding solution -> Visualize Execution -> play animation
- [ ] Verify in visualizer: changed variables highlighted + a data structure renders graphically
- [ ] Resume Builder: edit -> ATS Score -> paste JD -> see match analysis
- [ ] Career Learning: open lesson -> take quiz -> see per-question explanations
- [ ] Learning Recommendations: each recommendation has a reason displayed
- [ ] Run `npx jest --no-coverage` from backend -> confirm 0 failures
