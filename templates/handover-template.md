# DEV Handover — [FEATURE]

**Spec:** specs/[###-feature-name]/spec.md
**Written:** [DATE] by the link-qc `handover` step
**DEV plan approval:** [APPROVED — revision R1 | NOT APPROVED — reason]
**QC sign-off:** not started — QC phase only
**Testing plan (handover baseline):** Testing/Manual_Test/[###-feature-name]/Testing_plans.md

This is the developer handover, not a QC result. The smoke test cases are an early feedback
mechanism of development: they do not replace QC testing, and nothing here approves the feature.
The QC phase reuses the approved high-level grid, writes and validates its own detailed test cases
and automation in its own files, and gives the final sign-off. It never reopens the DEV plan approval.

## Smoke result — this spec

| Result | Count |
|---|---|
| Passed | [N] |
| Failed | [N] |
| Pending Dependency | [N] |
| Blocked | [N] |
| Not Run | [N] |
| Mocked / Partially Validated | [N] |

| Smoke TC | Description | Result | Live validation | Automation | Note |
|---|---|---|---|---|---|
| TC-01 | [description] | [one of the six results] | [state and date, or why not current] | [result, phase and date, or why not current] | [dependency, mock limitation, bug id, reason not run] |

## Smoke result — other spec smoke TCs

Blocked test cases of other specs that this feature unblocks. They ran once, under their original
spec; their evidence is in that spec's folder.

| Smoke TC | Original spec / feature | Result | Mock still required | Queue record | Note |
|---|---|---|---|---|---|

none

## Open defects

| Bug | Smoke TC | State | Where |
|---|---|---|---|

none

## Changes that still need a run

Fixes not deployed, plan revisions not approved, test cases whose result is no longer current.

none

## Unit and integration coverage of form validation

[N] rows — [N] covered / [N] not covered / [N] planned / [N] review. Last checked: [date of the last `/form-validation-check` run, or "not run after development"].

## For the QC phase

- Scenarios of the grid with no smoke test case ("high level only"): [N] — [HL ids]
- Test cases that need a person ([HUMAN] steps): [TC ids or none]
- Test data left in the environment by the smoke runs: [records, or none]
- Open questions for the spec owner: [Q ids or none]

## Evidence

- Testing plan: [path]
- Impact analysis (replans and fixes): [path or none]
- Automation run reports: [paths]
- Bug reports: [paths or none]
- Blocked queue records: [paths or none]
