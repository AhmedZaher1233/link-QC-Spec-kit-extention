---
description: "Before /speckit-tasks generates the task list: when Automate Smoke TCs is true, hand it the QC phase (set up qc/automation, then live validation and smoke automation per user story). When it is false, add nothing: the smoke TCs are run by hand. Runs as the before_tasks hook."
---

## User Input

```text
$ARGUMENTS
```

You **MUST** consider the user input before proceeding (if not empty). When this file is read directly
(the hook reads it; it is not registered as a skill), `$ARGUMENTS` is not filled in: the user input
is whatever the user wrote when asking for this step.

## Purpose

Make the QC work of the feature part of the task list that `/speckit-tasks` is about to write, so
that `/speckit-implement` builds and runs the smoke automation like any other task. One kind of
task only: the **QC phase**, the last phase of `tasks.md`. Unit tests, form validation tests, fix
and retest and the handover never become tasks of this step.

`{spec-name}` is the folder name of the current feature under `specs/`.
`STATE` is `node .specify/extensions/link-qc/scripts/smoke-state.mjs` (one JSON payload per call).

## Steps

1. Run `STATE sync`.
   - `gate` is `NO_SMOKE_TCS` or `UNFILLED`: report "QC phase: NOT ADDED — no smoke TCs (run the
     link-qc `test-plan` step)" and let `/speckit-tasks` continue. This step never blocks task
     generation.
   - `gate` is `MANUAL` (`Automate Smoke TCs: false`): report "QC phase: NOT ADDED — the smoke TCs
     are run manually (Automate Smoke TCs: false)" and stop. Nothing is handed to `/speckit-tasks`.

   - `gate` is `READY`: check the tool of the live validation now, before anything is implemented.
     Run `STATE tools`. `found` is `false`:
     - the user input of this step contains `--tools`: run `STATE tools --install` and report its
       result (`installed`, or the `reason` of its error);
     - otherwise install nothing and make this the first line of the report of step 4:
       "WARNING: playwright-cli is not installed — the live validation of the QC phase will stop as
       BLOCKED. Install it with `npm install -g @playwright/cli@latest`, or run this step again
       with `--tools`."
     Either way continue: a missing tool never blocks task generation.

2. Read `qc/{spec-name}/Smoke_TCs.md`: only the "## Summary" table. Group the smoke test cases by the
   user story their `Requirement` cites (`US1-AS2` → US1). A test case that cites several stories
   belongs to the last of them: it can only run when all are built. Leave out the test cases in
   `scope.pendingDependency` (they wait for another feature) and name them in the report.

3. Give `/speckit-tasks` this requirement, as the last output of this step:

   ```
   ## QC phase the task list MUST include (link-qc)

   Automate Smoke TCs is true for this feature: these tasks are explicitly requested; the rule
   "tests are optional" does not remove them. They form the LAST phase, "Phase N: QC — Smoke automation".

   - QC setup: qc/automation structure and Playwright setup
   - US{n}: live validation of {TC ids}
   - US{n}: smoke automation of {TC ids}
   - …
   ```

   Rules for the QC tasks:
   - the QC phase is the only end-to-end and Playwright work of these user stories in `tasks.md`:
     `/speckit-tasks` adds no other task that automates or re-runs their end-to-end scenarios
     (the scenarios of `quickstart.md` are the source of the smoke TCs, not a second task set);
   - the phase is the last phase of `tasks.md`, after every user story phase and after Polish;
     every task depends on the tasks of the user stories it checks; none is marked `[P]`;
   - every task carries the `[US#]` label of its story (the setup task has none) and its text ends
     with "(link-qc qc)", so every step recognises it;
   - exactly this wording:
     - "QC setup: run the link-qc `smoke-automate` step in setup mode — create the qc/automation
       structure (pages, tests, helpers, fixtures) and its Playwright configuration when missing (link-qc qc)";
     - "US{n} live validation: run the link-qc `smoke-validate` step for {TC ids} of
       qc/{spec-name}/Smoke_TCs.md (link-qc qc)";
     - "US{n} smoke automation: run the link-qc `smoke-automate` step for {TC ids} of
       qc/{spec-name}/Smoke_TCs.md — page objects under qc/automation/pages, specs under
       qc/automation/tests, run and record (link-qc qc)";
   - a task is done (`[X]`) when its step ran: `[X]` means the check ran, not that it passed; the
     results are in the run report and the handover. A step that could not run (application not
     reachable, data missing) leaves its task open, with the reason;
   - the step files do the work; the task itself names no other file.

4. Report: the QC tasks requested with their test cases, and the test cases left out as pending
   dependency. Add: "set `Automate Smoke TCs: false` in qc/{spec-name}/Smoke_TCs.md to run the smoke
   TCs by hand instead; the QC tasks then close themselves as skipped".

## Limits

This step MUST NOT edit any file: `tasks.md` is written by `/speckit-tasks` itself, and the smoke TCs
file is not changed. It adds no unit test, form validation, fix-and-retest or handover task.
It installs nothing on its own: `playwright-cli` is installed only when the user input contains
`--tools`, and only through `STATE tools --install`. It never runs `playwright-cli install`.
