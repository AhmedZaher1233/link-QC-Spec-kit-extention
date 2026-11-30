# Testing Plan — Smoke — [FEATURE]
**Status:** PENDING HUMAN REVIEW
**Approval:** DEV plan approval only: the one human review of the DEV phase, by the plan reviewer. It is not QC sign-off, and it does not approve the detailed test cases or the feature.
**Plan revision:** R1
**QC sign-off:** not started — QC phase only
**Scope:** High-level grid of every test scenario of `specs/[###-feature-name]/spec.md`; detailed test cases for smoke only (the main success path of each P1 user story).
**Generated:** [DATE]
**Spec:** specs/[###-feature-name]/spec.md
**Implementation status:** not yet checked live
**Requirement IDs covered:** [US1, FR-001, ...]
**High-level scenarios:** [N] — [N] smoke (detailed) / [N] unit or integration / [N] high level only
**Total test cases:** [N]
**MCP validation:** 0 validated / 0 enhanced / 0 inferred / 0 discrepancy / 0 not-implemented / [N] draft — not app-validated / [N] pending dependency
**App validation progress:** 0/[N] TCs observed live (0%)
**Smoke TCs:** [N]
**Automation candidates:** [N of total]
**Cross-spec dependencies:** [N] smoke TCs — [N] pending / [N] mocked / [N] available
**Other spec smoke TCs:** [N] taken from Testing/Blocked_Smoke_TCs
**Test data:** sections 0 to 2 of this file — [N] items · [N] accounts · [N] environment rows
**Automation:** Testing/Smoke_automation (Page Object Model)
**Unit / integration checks:** [N] rows — 0 covered / 0 not covered / [N] planned

<!--
  ACTION REQUIRED (filled by the playwright-test-planner agent, launched by the link-qc `test-plan` step, the after_plan hook):
  The agent writes every part of this file: test data, high-level grid, detailed smoke test cases,
  cross-spec dependencies, other spec smoke TCs, unit and integration coverage.
  - High-Level Test Cases: one row per scenario of spec.md, for every user story: each acceptance
    scenario, plus the negative, edge and boundary cases the spec states. One line each, no steps.
    IDs are HL-01, HL-02 … (never TC-). "Covered by" is exactly one of: "TC-NN" (a detailed smoke
    test case below), "unit / integration: {Check id}" (a row of the coverage section), or
    "high level only". Every detailed smoke test case appears in the grid once.
  - Detailed test cases are smoke only: 3 to 7, the main success path of each P1 user story, taken
    from the acceptance scenarios of spec.md. They add no behaviour and never change the spec.
    "Total test cases" and "Smoke TCs" count these blocks, not the grid rows.
  - One block per test case in the exact shape below; every field present, an empty value is "—".
  - Requirement: cite the acceptance scenario and the requirements the test case really checks
    (US1-AS2, FR-004), not the whole user story (US1). A later change of the spec then marks only
    the test cases that cite the changed text for a new validation; a test case that cites a whole
    story is validated again whenever anything in that story changes.
  - Environment URLs, accounts and records are written as tokens ([E1], [A1], [D1]) that resolve
    to a row of the test data sections (0 to 2) of this file. No URL, username, password, selector or code in this file.
  - Test data: one row per token; plain words only, no password, token or connection string;
    statuses READY, MISSING, IMPOSSIBLE, UNKNOWN, NOT CREATABLE; only a live run writes READY,
    MISSING or NOT CREATABLE.
  - Row E3 (data changes): "not allowed" unless quickstart.md or plan.md of the feature says the
    test environment may be changed by tests; then "allowed for records the run creates". The plan
    reviewer confirms it once with the approval; no run asks for it again.
  - Synthetic data only, never real personal data. A step only a person can do (OTP, real payment) starts with [HUMAN] and
    makes Automation Candidate NO.
  - External dependency: "—" when the test case needs only this feature. When one of its steps needs
    functionality of ANOTHER spec or feature: "{source spec or feature} | {what is needed} | {STATUS} | {note}"
    with STATUS exactly PENDING, MOCKED or AVAILABLE, and one row in "## Cross-Spec Dependencies".
      AVAILABLE  the dependency is implemented and reachable in the environment under test.
      MOCKED     it is not, and a controlled mock lets the test case run: only when the browser itself
                 calls the dependency (a route fixture can answer it). The note names the approach and
                 what the mock does not prove. A mocked run is partial validation, never end to end.
      PENDING    it is not, and it cannot be mocked (a server-side call, a workflow step, data only the
                 other feature creates). The test case does not run; the note says why.
    Validation of a PENDING or MOCKED test case starts "PENDING_DEPENDENCY".
  - Other Spec Smoke TCs: only the cases the launch brief lists (blocked test cases of other specs that
    this feature unblocks). One row each, with the qualified id "{spec-name}/TC-NN"; never copy their
    steps and never give them a TC id of this plan. None in the brief: write "none".
  - Unit and Integration Test Coverage: for every form element the spec has (text, mobile, email,
    text area, rich text, numeric, date, listing filter, upload, selection list), one row per point
    of .claude/skills/form-validation-check/checklist.md that applies, with the checklist's Level.
    No such element in the spec: write "none — no form element in this feature". A point listed
    there is never written as a test case of this file, even when it could be tested end to end.
  - Validation stays "draft — not app-validated" (or "PENDING_DEPENDENCY …"): only the live validation
    (link-qc-3c-validate-manual-test-cases-cli-lite) and plan-state.mjs change it.
  - A human sets Status to APPROVED after ONE review. After that, live validation and smoke runs
    write their results into this file without changing Status. Only a change of the approved scope
    (a test case added, removed or changed, a grid or coverage row, row E3) sets it back to
    PENDING HUMAN REVIEW, as a new plan revision.
  Remove this comment when the file is filled.
-->

## 0. Environment

| ID | What | Value | Status |
|---|---|---|---|
| E1 | application base URL | unknown — asked by the live validation | UNKNOWN |
| E2 | Environment class | unknown (test / staging) | UNKNOWN |
| E3 | Data changes by the smoke run | not allowed | — |

## 1. Accounts

| ID | Role | Username | Status | Used by TCs | Note |
|---|---|---|---|---|---|
| A1 | [role] | unknown | UNKNOWN | TC-01 | — |

## 2. Test data at a glance

| # | Data item (plain name) | Must look like | Used by TCs | Status | Best way to get it |
|---|---|---|---|---|---|
| D1 | [record the test cases need] | [state, key values] | TC-01 | UNKNOWN | [e2e scenario / manual] |

## High-Level Test Cases

Every test scenario of the feature, one line each. Only the smoke rows are detailed under "## Test Cases".
This grid is the baseline the QC phase starts from: QC expands it into detailed test cases in its own files.

| ID | User story | Requirement | Scenario | Type | Priority | Covered by |
|---|---|---|---|---|---|---|
| HL-01 | [US1] | [US1-AS1, FR-001] | [main success path, one line] | happy-path | P1 | TC-01 |
| HL-02 | [US1] | [FR-002] | [mandatory field left empty, one line] | negative | P1 | unit / integration: [TXT-4] |
| HL-03 | [US2] | [FR-005] | [alternative path, one line] | edge | P2 | high level only |

## Summary

Detailed smoke test cases only.

| ID | Type | Locale | Requirement | Stage | Smoke | Automation Candidate | Data effect | Shared data | Tags | Validation | Description |
|---|---|---|---|---|---|---|---|---|---|---|---|
| TC-01 | happy-path | ar | [US1-AS1, FR-001] | @positive | YES | YES | [read-only / creates / modifies / deletes] | — | smoke | draft — not app-validated | [Description] |

## Test Cases

Detailed smoke test cases.

### TC-01 — [Description]
- **Type:** happy-path
- **Locale:** ar
- **Requirement:** [US1-AS1, FR-001]
- **Stage:** @positive
- **Preconditions:**
  1. Logged in as [role] [A1].
  2. [Record the test case needs] [D1] exists.
- **Steps:**
  1. Open the portal [E1] — [what is visible].
  2. [Action] — [what the user sees].
- **Expected Result:** [what the user sees, in the words of the acceptance scenario]
- **Data Oracle:** —
- **Smoke:** YES
- **Automation Candidate:** YES
- **Data effect:** [read-only / creates / modifies / deletes]
- **Shared data:** —
- **External dependency:** —
- **Tags:** smoke
- **Validation:** draft — not app-validated

## Cross-Spec Dependencies

Smoke test cases of this plan that need functionality of another spec or feature. A PENDING or
MOCKED test case also has a record in `Testing/Blocked_Smoke_TCs/` (kept by `plan-state.mjs`), so the
plan of the feature it waits for collects it. A mocked run is reported as "Mocked / Partially
Validated": it never counts as end-to-end validation of the real dependency.

| Smoke TC | Source spec / feature | What is needed | Status | Mock: approach and what it does not prove | Why it blocks |
|---|---|---|---|---|---|

none

## Other Spec Smoke TCs

Blocked smoke test cases of other specs that this feature unblocks, taken from
`Testing/Blocked_Smoke_TCs/`. Their definition, results and evidence stay with their original spec:
they are validated and automated once, under that spec, when this feature is implemented.

| Smoke TC | Original spec / feature | Description | Depends on this feature for | Previous status and reason | Executable now | Mock still required | Result |
|---|---|---|---|---|---|---|---|

none

## Unit and Integration Test Coverage

Form validation points that apply to this feature (checklist of the `form-validation-check` skill).
Each row is covered by a unit or integration test and is not repeated as an end-to-end test case.
Status: `planned` (after planning), then `covered` or `not covered` (written by the skill, which the
reviewer of this plan runs by hand in the review step and again after development); a `Review` row
stays `review`. Development is done only when no row is `not covered`.

| Check | Form element (spec) | Point | Level | Where | Test | Status |
|---|---|---|---|---|---|---|
| [TXT-4] | [field name, FR-001] | [mandatory, does not accept only spaces] | [Unit (frontend + backend)] | [portal / service] | — | planned |

## Enhancement Log

| TC-ID | State | What changed | Why (what the app showed) | Run |
|---|---|---|---|---|

empty until the live validation runs

## Potential Bugs

none — written only by the live validation

## Open Questions

none

## Open Findings for the Human Reviewer

### Requirement / coverage gaps

none

### Application defects (discrepancies)

none — not app-validated

### Pending implementation

none

### Environment blockers

none

### Unclear requirements

none
