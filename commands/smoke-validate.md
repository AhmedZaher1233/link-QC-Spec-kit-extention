---
description: "Live validation of the feature's smoke test cases with playwright-cli (skill link-qc-3c-validate-manual-test-cases-cli-lite): only the test cases whose validation is not current. First after_implement hook."
---

## User Input

```text
$ARGUMENTS
```

You **MUST** consider the user input before proceeding (if not empty). When this file is read directly
(the hook reads it; it is not registered as a skill), `$ARGUMENTS` is not filled in: the user input
is whatever the user wrote when asking for this step. "full run" or `--all` in
the input validates every smoke test case again; anything else keeps the change-aware scope.

## Purpose

Validate the feature's smoke test cases live after implementation. Developer feedback, not QC
testing. Re-entrant: it runs after every implementation cycle and every replan, and walks only what
is new or changed.

Follow the skill exactly as written:
`.claude/skills/link-qc-3c-validate-manual-test-cases-cli-lite/SKILL.md`

`{spec-name}` is the folder name of the current feature under `specs/`.
`STATE` is `node .specify/extensions/link-qc/scripts/plan-state.mjs` (one JSON payload per call).

## Steps

1. Run `STATE sync` (`STATE sync --all` for a full run). When `gate` is not `READY`, do not run the
   skill: report "Smoke validation: NOT RUN — {reason}" and continue. The plan has one approval,
   given by the plan reviewer: never ask for it here, and never write the `Status:` line.

2. Scope = `scope.validate`, minus the test cases whose user stories still have open
   implementation tasks in `tasks.md` (report those as "NOT RUN — story not finished"; a story
   whose tasks are all done is validated without waiting for the other stories).
   - A task of `tasks.md` marked "(link-qc smoke)" is the smoke check of its story. It is not an
     implementation task: it never keeps its own story "not finished".
   - Run from such a task (`/speckit-implement` reached it): the scope is further limited to the
     test cases that task lists. Run as the hook: the whole scope; test cases a task already
     checked have a current result and are not run again.
   - `scope.pendingDependency` and `scope.mocked` are never walked live.
   - Every other smoke test case keeps its validation state and evidence (`scope.keptValidation`).
   - Empty scope: report "Smoke validation: NOT NEEDED — the validation of every smoke test case is
     current" and go to step 4.

3. Run the skill on `Testing/Manual_Test/{spec-name}/Testing_plans.md` with `--tcs {scope}`. It
   writes results only into that file and the learning file, keeps `Status: APPROVED`, and records
   what it observed with `STATE record`. Do not record again.

4. **Other spec smoke TCs** (`otherSpec` of step 1): blocked test cases of other specs that this
   feature unblocks. Each runs once, under its ORIGINAL spec.
   - Its `dependency` is still `PENDING` in its own plan and this feature now delivers what it
     waits for (the tasks that build it are done): in that plan, change only the status of its
     `External dependency` field and of its row in "## Cross-Spec Dependencies" from PENDING to
     AVAILABLE, then run `STATE sync` again.
   - `validate: true` → run the skill on `ownerPlan` with `--tcs {that TC id}`. Results and
     evidence go to the original spec's files.
   - It cannot run (this feature does not deliver the dependency yet, or `ownerGate` is not
     `READY`): `STATE queue --return {id} --reason "{why}"`. It goes back to the active queue.
   - In "## Other Spec Smoke TCs" of this feature's plan, update only the "Executable now",
     "Mock still required" and "Result" cells of its row.

5. Report the smoke verdict over the scope:
   - PASSED: every walked test case is `validated` or `enhanced`.
   - FAILED: a walked test case is `discrepancy`; list its PB-{n}.
   - NOT VERIFIED: a walked test case is still `draft` or `not-implemented`, or the skill returned
     BLOCKED; state the reason.
   Then one line each: validated now, kept from earlier runs, pending dependency, mocked (automation
   only), not run, other spec smoke TCs.

## Limits

This command MUST NOT edit `spec.md`, `plan.md` or any source code, and in `tasks.md` nothing but
the checkbox of a "(link-qc smoke)" task (the link-qc `smoke-automate` step sets it). A discrepancy is a
Potential Bug in the testing plan, assessed against the specification; it is never fixed here. It
never changes a test case's meaning, the `Status:` line or the `QC sign-off:` line.
