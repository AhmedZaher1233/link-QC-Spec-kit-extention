---
description: "Automate and run the feature's smoke test cases in Page Object Model under Testing/Smoke_automation (skill link-qc-5c-test-run-automation-lite): only the test cases whose automation result is not current. Second after_implement hook."
---

## User Input

```text
$ARGUMENTS
```

You **MUST** consider the user input before proceeding (if not empty). When this file is read directly
(the hook reads it; it is not registered as a skill), `$ARGUMENTS` is not filled in: the user input
is whatever the user wrote when asking for this step. "full run" or `--all` in
the input runs every smoke test case again; anything else keeps the change-aware scope.

## Purpose

Automate and run the feature's smoke test cases. Developer smoke tests: light, repeatable and safe.
They are not the QC automation and they prove nothing beyond the smoke path. Follow the skill:
`.claude/skills/link-qc-5c-test-run-automation-lite/SKILL.md`

`{spec-name}` is the folder name of the current feature under `specs/`.
`STATE` is `node .specify/extensions/link-qc/scripts/plan-state.mjs` (one JSON payload per call).

## Steps

1. Run `STATE sync` (`STATE sync --all` for a full run). Do not run the skill, and report
   "Smoke automation: NOT RUN — {reason}", when `gate` is not `READY` or when the smoke validation
   (the link-qc `smoke-validate` step) could not reach the application. The plan is approved once
   by the plan reviewer: never ask for an approval, never pass `--approve` or `--unapproved`, and
   never write the `Status:` line.

2. Scope = `scope.automate`, minus the test cases whose user stories still have open
   implementation tasks in `tasks.md` ("NOT RUN — story not finished").
   - A task of `tasks.md` marked "(link-qc smoke)" is the smoke check of its story. It is not an
     implementation task: it never keeps its own story "not finished".
   - Run from such a task (`/speckit-implement` reached it): the scope is further limited to the
     test cases that task lists. Run as the hook: the whole scope; test cases a task already
     checked have a current result and are not run again.
   - A test case with a current PASS is not run again (`scope.keptAutomation`): its result,
     report and evidence stay as they are.
   - `scope.pendingDependency` is never run.
   - `changes.removed`: their tests no longer belong to an approved test case; the skill removes
     them from the spec files (its traceability rule), nothing else changes.
   - Empty scope and nothing removed: report "Smoke automation: NOT NEEDED — every smoke test case
     has a current PASS" and go to step 6, then step 8.

3. Run the skill as a new phase scoped to those test cases:

   ```
   --tc Testing/Manual_Test/{spec-name}/Testing_plans.md
   --data Testing/Manual_Test/{spec-name}/Testing_plans.md
   --automation-root Testing/Smoke_automation
   --tcs {scope}
   --allow-data-changes {see below}
   ```

   (`--tc` and `--data` are the same file: it holds the test data sections too.)
   Data changes are answered by row E3 of the plan, which the reviewer approved; never ask:
   - "allowed for records the run creates" → `--allow-data-changes` with the scoped test cases
     whose `Data effect` is not read-only;
   - "not allowed" → `--allow-data-changes none`; those test cases end NOT_RUN with the reason
     "data changes not allowed by the plan (row E3)".
   Earlier phases are never rewritten.

4. **Mocked test cases** (`scope.mocked`): the dependency is answered by a route fixture under
   `Testing/Smoke_automation/fixtures/mocks/`, used only by that test. It answers only the calls
   named in "## Cross-Spec Dependencies"; nothing of this feature is ever mocked. The test keeps its
   `[TC-ID]` title and its assertion from the Expected Result, and carries the tag `@mocked`.
   A mocked PASS is "Mocked / Partially Validated", never a pass of the real dependency.

5. Page Object Model is mandatory: specs under `Testing/Smoke_automation/tests` hold test cases
   only; everything that drives or locates lives in a page class under
   `Testing/Smoke_automation/pages`. No test code anywhere else.

6. **Other spec smoke TCs** (`otherSpec` with `automate: true`): run the skill on `ownerPlan` with
   `--tc`, `--data` = that plan and `--tcs {that TC id}`. It runs once, under its original spec;
   its report and evidence stay in that spec's folders.

7. Record every result the skill returned, per plan:

   ```
   STATE record --kind automated --results TC-01=PASS,TC-02=FAIL,TC-03=NOT_RUN --phase {N}
   STATE record --kind automated --results TC-05=PASS --phase {N} --feature {original spec}
   ```

   Values: PASS, FAIL, BLOCKED, NOT_RUN. Record what happened, never what was expected.

8. **Smoke check tasks.** Run `STATE handover` and, for every "(link-qc smoke)" task of `tasks.md`,
   look at the result class of the test cases it lists:
   - all of them Passed, Failed, Mocked / Partially Validated or Pending Dependency → mark that task
     `[X]`. It means the check ran, not that it passed;
   - one of them Not Run or Blocked → leave it open and report the reason.
   This checkbox is the only thing this step changes in `tasks.md`.

9. Report the skill's return (AUTOMATION COMPLETE, BLOCKED or ENVIRONMENT_BLOCKED) with its report
   and bug-file links, then one line each: run now, kept from earlier phases, mocked, pending
   dependency, not run, other spec smoke TCs, smoke check tasks closed and left open.

## Limits

This command MUST NOT edit `spec.md`, `plan.md` or product source code, and in `tasks.md` nothing but
the checkbox of a "(link-qc smoke)" task (step 8). A missing test
id in the product is reported, not added here.
