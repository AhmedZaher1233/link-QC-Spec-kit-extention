# DEV Handover — [FEATURE]

**Spec:** specs/[###-feature-name]/spec.md
**Smoke TCs:** qc/[###-feature-name]/Smoke_TCs.md — revision R[N], owned by the developer (no review step)
**Automate Smoke TCs:** true
**Handover written:** not yet — the link-qc `handover` step fills the result sections
**Potential bugs:** 0 open (0 functional / 0 non-functional) / 0 resolved
**Open findings:** 0

The one record of the smoke testing of this feature, next to its smoke TCs. It is the developer
handover, not a QC result: the smoke test cases are an early feedback mechanism of development,
they do not replace QC testing, and nothing here approves the feature. The QC phase works in its
own files. This file exists only when Automate Smoke TCs is true; with manual smoke the feature is
ready without one.

Who writes what: the live validation and the smoke automation add entries to "Potential Bugs" and
"Open findings"; the fix step adds rows to "Fixes and retests"; the `handover` step rewrites every
other section. An entry of "Potential Bugs" and a row of "Fixes and retests" are history: they are
never deleted. No password, token or connection string anywhere in this file.

## Smoke result — this spec

The smoke fails on function only. Wording, label, message text, format and layout differences are
non-functional potential bugs: they are listed below and never count as Failed.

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
| TC-01 | [description] | [one of the six results] | [state and date, or why not current] | [result, phase and date, or why not current] | [dependency and who picked it up, mock limitation, bug id, reason not run] |

## Smoke result — other spec smoke TCs

Waiting test cases of other specs that this feature unblocks. They ran once, under their original
spec; their results and evidence are in that spec's files.

| Smoke TC | Original spec / feature | Result | Mock still required | Note |
|---|---|---|---|---|

none

## Open defects

Every open entry, functional first. A functional defect failed the smoke; a non-functional one did not.

| Id | Kind | Smoke TC | What | Where |
|---|---|---|---|---|

none

## Potential Bugs

Findings against the specification, one `### PB-{n}` entry each, with `Kind: functional` (the
function did not work: the smoke test case failed) or `Kind: non-functional` (the function works;
text, a label, a message, a format or the layout differs from the spec). No cause and no analysis.

none

## Fixes and retests

One row per fix of a functional defect: what changed, which smoke TCs it touches, their retest.

| Bug | Root cause | Files changed | Impacted smoke TCs | Why | Retest phase | Result |
|---|---|---|---|---|---|---|

none

## Changes that still need a run

Test cases whose result is no longer current, fixes not deployed.

none

## For the QC phase

- Test cases that need a person ([HUMAN] steps): [TC ids or none]
- Test data left in the environment by the smoke runs: [records, or none]
- Open questions for the spec owner: [Q ids or none]

### Open findings

What the live validation saw and no test case covers: requirement / coverage gaps, pending
implementation, environment blockers, unclear requirements.

none

## Evidence

- Smoke TCs: [path]
- Automation run reports: [paths, or none]
- Automation bug report: [path, or none]
- Screenshots: [paths, or none]
