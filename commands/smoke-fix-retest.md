---
description: "Fix the implementation defects the smoke automation found, write the impact analysis of the fix only, and re-run the impacted smoke TCs. Third after_implement hook."
---

## User Input

```text
$ARGUMENTS
```

You **MUST** consider the user input before proceeding (if not empty). When this file is read directly
(the hook reads it; it is not registered as a skill), `$ARGUMENTS` is not filled in: the user input
is whatever the user wrote when asking for this step.

## Purpose

Close the loop after the smoke automation (the link-qc `smoke-automate` step): fix the bugs it
found, analyse the impact of the fix only, then re-run the impacted smoke test cases. No new skill:
the retest is a new phase of
`.claude/skills/link-qc-5c-test-run-automation-lite/SKILL.md`

`{spec-name}` is the folder name of the current feature under `specs/`.
`STATE` is `node .specify/extensions/link-qc/scripts/plan-state.mjs` (one JSON payload per call).

## Steps

1. Read the BUG-REPORT of the smoke automation run.
   - The automation did not run: report "Smoke bug fixing: NOT RUN — {reason}" and stop.
   - No failed smoke TC is classified `app_bug`: report "Smoke bug fixing: NOT NEEDED" and stop.
   - A failed test tagged `@mocked` is assessed like any other, but a defect of the mock itself is
     an automation defect (the skill's heal rules), never a product fix.

2. Assess each bug against `spec.md` (the specification decides, as the project constitution
   requires when it has testing rules):
   - the code does not do what the spec says: implementation defect, fix it (step 3);
   - the spec is wrong or unclear: do not fix it; list it as "not fixed — spec owner" in the impact
     analysis and the report.

3. Fix: the smallest change in product source code that makes the code do what the spec says,
   following `plan.md` of the feature (and its `architecture-review.md` when the feature has one),
   with the regression test the project's rules require (developer test of that service or
   application). Never change a test case, an expected result or an assertion to make a test pass.

4. Impact analysis on the changes only: list the files this fix changed (not the whole feature
   diff). For each file name what it serves (page, API endpoint, service, process) and the smoke
   TCs of `Testing_plans.md` whose steps go through it.
   Selected TCs = the failed TCs of the fixed bugs + every other smoke TC that goes through a
   changed file. A change in shared code (shared component, common library, configuration, process
   helper) or a file that cannot be mapped selects every smoke TC.
   Append it to `Testing/Manual_Test/{spec-name}/Impact_analysis.md` under its own heading
   "## Fix impact — {date}", one row per fix:
   Bug | Root cause | Files changed | Impacted smoke TCs | Why | Retest phase | Result.
   The file may already hold "Replan impact" sections written by `plan-state.mjs`: never edit them.

5. A selected TC that passed before the fix no longer has a current result. Record that, so no
   later run treats the old PASS as valid:

   ```
   STATE record --kind automated --results {each such TC}=NOT_RUN
   ```

6. The fix must be running in the environment under test before the retest (rebuild / restart as
   `quickstart.md` describes). If that cannot be done from here: report
   "Smoke retest: PENDING — fix not deployed" with the selected TCs and stop. They stay in the
   scope of the next smoke automation run and are listed in the handover under
   "Changes that still need a run". Nobody is asked to approve anything.

7. Retest: run the skill again as a new phase scoped to the selected TCs: the same `--tc`, `--data`,
   `--automation-root` and `--allow-data-changes` as the smoke automation, plus
   `--tcs {selected TC ids}` on init-run. Only the selected TCs run. Earlier phases are never
   rewritten, and the skill's own rule for a new phase after a BLOCKED one (handoff to a fresh
   session) applies. Automation code changes only through the skill's heal rules. Then record:

   ```
   STATE record --kind automated --results TC-02=PASS,TC-04=FAIL --phase {N}
   ```

8. A selected TC still fails as `app_bug`: one more round of steps 2 to 7 for that bug, two rounds
   at most; after that it stays an open bug and is reported as failing.

9. Fill "Retest phase" and "Result" in `Impact_analysis.md`, then report per bug: fixed and retest
   PASSED / still FAILING / retest pending / not fixed (spec owner), every selected TC with its
   result, and the links (`Impact_analysis.md`, run report, bug report).

## Limits

This command edits product source code only for an implementation defect of the bug report. It
MUST NOT edit `spec.md`, `plan.md`, `tasks.md` or the test cases of `Testing_plans.md`, and never
writes the `Status:` line.
