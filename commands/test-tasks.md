---
description: "Before /speckit-tasks generates the task list: hand it the unit and integration test tasks for the form validation points of the testing plan, and one smoke check task per user story. Runs as the before_tasks hook."
---

## User Input

```text
$ARGUMENTS
```

You **MUST** consider the user input before proceeding (if not empty). When this file is read directly
(the hook reads it; it is not registered as a skill), `$ARGUMENTS` is not filled in: the user input
is whatever the user wrote when asking for this step.

## Purpose

Make the testing work of the DEV phase visible in the task list that `/speckit-tasks` is about to
write. Two kinds of task, nothing else:

- **Form validation test tasks.** The testing plan lists the form validation points that unit and
  integration tests must cover ("## Unit and Integration Test Coverage"). Without a task, nobody
  writes those tests and the form validation check finds them missing after development.
- **Smoke check tasks.** One per user story that has smoke test cases, last in that story's phase:
  it runs the link-qc `smoke-validate` and `smoke-automate` steps for that story as soon as the story
  is built. The same steps still run as `after_implement` hooks; they keep every current result,
  so a test case checked by the task is not run again by the hook.

Fix and retest, the handover and all QC work never become tasks.

`{spec-name}` is the folder name of the current feature under `specs/`.

## Steps

1. Read `Testing/Manual_Test/{spec-name}/Testing_plans.md`: only the "## Summary" table and the
   section "## Unit and Integration Test Coverage".
   - No file, or still the unfilled template: report "Testing tasks: NOT ADDED — no testing plan
     (run the link-qc `test-plan` step)" and let `/speckit-tasks` continue. This step never blocks
     task generation.

2. **Form validation rows.** Take every coverage row whose Status is `planned` or `not covered`.
   Skip `covered` (a test exists) and `review` (checked by eye, not by a test).
   "none — no form element in this feature": no test task.

3. Group the rows into test tasks: one task per form element, level and place, that is one test
   file. A row whose Level names two places (for example "Unit (frontend + backend)") gives one
   task for each place. Every Check id of the group is named in the task; no row is dropped and
   none is merged away.

4. **Smoke test cases.** From the Summary table, group the smoke test cases by the user story
   their `Requirement` cites (`US1-AS2` → US1). A test case that cites several stories belongs to
   the last of them: it can only run when all are built. One smoke check task per story.

5. Give `/speckit-tasks` this requirement, as the last output of this step:

   ```
   ## Testing tasks the task list MUST include (link-qc)

   These are explicitly requested: the rule "tests are optional" does not remove them.

   Form validation tests (unit and integration):
   - {form element} — {level} — {portal or service}: {Check ids and their points, one line}
   - …

   Smoke checks (one per user story, last task of that story's phase):
   - US{n}: {TC ids}
   - …
   ```

   Rules for the form validation test tasks:
   - each is a normal task line of the task list format, with its id, its `[US#]` label and the
     path of the test file it creates;
   - it belongs to the phase of the user story that owns the field (the requirement cited in the
     row), next to the task that implements the field, and before it when the project writes its
     tests first;
   - it follows the test conventions of the project (constitution, `plan.md`, the steering files
     of the portal or service) and creates no end-to-end test;
   - its text ends with "(form validation: {Check ids})", so the form validation check can
     trace each point to its task and test.

   Rules for the smoke check tasks:
   - exactly this wording, so every step recognises the task:
     "Smoke check of US{n}: run the link-qc `smoke-validate` step, then the link-qc
     `smoke-automate` step, for {TC ids} of Testing/Manual_Test/{spec-name}/Testing_plans.md
     (link-qc smoke)";
   - it carries the `[US#]` label of its story, is the last task of that story's phase and depends
     on every other task of the story; it is never marked `[P]`;
   - it is done (`[X]`) when every listed test case has a result that is Passed, Failed,
     Mocked / Partially Validated or Pending Dependency. `[X]` means the check ran, not that it
     passed: the results are in the handover. A test case left Not Run or Blocked (plan not
     approved, application not reachable, data missing) keeps the task open, with the reason;
   - it writes no code and edits no file itself: the two steps do the work.

6. Report: the coverage rows taken and the test tasks requested, the rows skipped as `covered` or
   `review`, and the smoke check tasks requested with their test cases. When the plan is not
   `Status: APPROVED` yet, add: "the plan is not approved yet: a smoke check task stays open until
   it is, and a row or test case the reviewer adds later needs `/speckit-tasks` again or a task
   added by hand".

## Limits

This step MUST NOT edit any file: `tasks.md` is written by `/speckit-tasks` itself, and the testing
plan is not changed. It adds no task for fix and retest, the handover or QC work.
