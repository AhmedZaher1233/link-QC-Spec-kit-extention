# Smoke TCs — [FEATURE]
**Owner:** the developer who runs /speckit-plan. No review step and no approval: this file is used as written.
**Automate Smoke TCs:** true
**Generated:** [DATE]
**Spec:** specs/[###-feature-name]/spec.md
**Implementation status:** not yet checked live
**Requirement IDs covered:** [US1-AS1, FR-001, ...]
**Total test cases:** [N]
**MCP validation:** 0 validated / 0 enhanced / 0 inferred / 0 discrepancy / 0 not-implemented / [N] draft — not app-validated / [N] pending dependency
**App validation progress:** 0/[N] TCs observed live (0%)
**Smoke TCs:** [N]
**Automation candidates:** [N of total]
**Cross-spec dependencies:** [N] smoke TCs — [N] pending / [N] mocked / [N] available
**Other spec smoke TCs:** [N] waiting test cases of other specs that this feature unblocks
**Test data:** sections 0 to 2 of this file — [N] items · [N] accounts · [N] environment rows
**Automation:** qc/automation (Page Object Model)

<!--
  ACTION REQUIRED (filled by the link-qc-smoke-planner agent, launched by the link-qc `test-plan` step, the after_plan hook):
  The agent writes every part of this file: test data, smoke test cases, cross-spec dependencies,
  other spec smoke TCs. Smoke test cases only: no high-level grid, no unit or integration rows.
  - "Automate Smoke TCs" decides what happens after implementation. Default true: the smoke TCs are
    validated live and automated under qc/automation, as the QC phase of tasks.md. The developer
    who owns this file may set it to false: the smoke TCs are then run by hand, no QC task is added,
    the validation, automation, fix-retest and handover steps are skipped, and no handover file is
    needed. The agent never changes this line on a replan.
  - Detailed test cases are smoke only: 3 to 7, the main success path of each P1 user story, taken
    from the acceptance scenarios of spec.md. They add no behaviour and never change the spec.
    "Total test cases" and "Smoke TCs" count these blocks.
  - One block per test case in the exact shape below; every field present, an empty value is "—".
  - Requirement: cite the acceptance scenario and the requirements the test case really checks
    (US1-AS2, FR-004), not the whole user story (US1). A later change of the spec then marks only
    the test cases that cite the changed text for a new validation.
  - Expected Result: the functional outcome the user gets (saved, sent, shown, moved to a state,
    navigated to). The smoke fails only when that outcome does not happen. Exact wording of a label
    or message is checked too, but a wording difference is a non-functional potential bug, never a
    smoke failure.
  - Environment URLs, accounts and records are written as tokens ([E1], [A1], [D1]) that resolve
    to a row of the test data sections (0 to 2) of this file. No URL, username, password, selector or code in this file.
  - Test data: one row per token; plain words only, no password, token or connection string;
    statuses READY, MISSING, IMPOSSIBLE, UNKNOWN, NOT CREATABLE; only a live run writes READY,
    MISSING or NOT CREATABLE.
  - Row E3 (data changes): "not allowed" unless quickstart.md or plan.md of the feature says the
    test environment may be changed by tests; then "allowed for records the run creates".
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
    steps and never give them a TC id of this file. None in the brief: write "none".
  - Validation stays "draft — not app-validated" (or "PENDING_DEPENDENCY …"): only the live validation
    (link-qc-3c-validate-manual-test-cases-cli-lite) and smoke-state.mjs change it.
  - This file has no section for what the live validation finds. Potential bugs and open
    findings go to Handover.md next to this file, never here.
  - Open Questions: add a "## Open Questions" section at the end ONLY when a smoke test case has a
    question the spec does not answer, one "Q-{n} — TC-NN — {question}" line each. No question: no section.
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

## Summary

| ID | Type | Locale | Requirement | Stage | Smoke | Automation Candidate | Data effect | Shared data | Tags | Validation | Description |
|---|---|---|---|---|---|---|---|---|---|---|---|
| TC-01 | happy-path | ar | [US1-AS1, FR-001] | @positive | YES | YES | [read-only / creates / modifies / deletes] | — | smoke | draft — not app-validated | [Description] |

## Test Cases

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
- **Expected Result:** [the functional outcome the user gets, in the words of the acceptance scenario]
- **Data Oracle:** —
- **Smoke:** YES
- **Automation Candidate:** YES
- **Data effect:** [read-only / creates / modifies / deletes]
- **Shared data:** —
- **External dependency:** —
- **Tags:** smoke
- **Validation:** draft — not app-validated

## Cross-Spec Dependencies

Smoke test cases of this file that need functionality of another spec or feature. A PENDING or
MOCKED test case is in the queue `smoke-state.mjs` reads from this field (nothing else is stored),
so the smoke TCs of the feature it waits for collect it. A mocked run is reported as "Mocked / Partially
Validated": it never counts as end-to-end validation of the real dependency.

| Smoke TC | Source spec / feature | What is needed | Status | Mock: approach and what it does not prove | Why it blocks |
|---|---|---|---|---|---|

none

## Other Spec Smoke TCs

Waiting smoke test cases of other specs that this feature unblocks. A row here is the pick-up:
its first cell is `{original spec}/{TC id}`. Their definition, results and evidence stay with their original spec:
they are validated and automated once, under that spec, when this feature is implemented.

| Smoke TC | Original spec / feature | Description | Depends on this feature for | Previous status and reason | Executable now | Mock still required | Result |
|---|---|---|---|---|---|---|---|

none
