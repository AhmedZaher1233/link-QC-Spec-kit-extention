---
description: "Fix the functional defects the smoke automation found, log the impact of the fix only in the handover, and re-run the impacted smoke TCs. Skipped when Automate Smoke TCs is false. Third after_implement hook."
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
`STATE` is `node .specify/extensions/link-qc/scripts/smoke-state.mjs` (one JSON payload per call).

## Steps

1. Run `STATE sync`. `gate` is `MANUAL` (Automate Smoke TCs: false): report "Smoke bug fixing:
   SKIPPED — the smoke TCs are run manually" and stop. Then read the BUG-REPORT of the smoke
   automation run (under `qc/automation/reports/`).
   - The automation did not run: report "Smoke bug fixing: NOT RUN — {reason}" and stop.
   - No failed smoke TC is classified `app_bug`: report "Smoke bug fixing: NOT NEEDED" and stop.
   - Only a functional failure is a bug to fix here. A non-functional potential bug (wording,
     label, message text, format, layout: `Kind: non-functional` in `Handover.md`, or a
     `potential-bug` annotation of a passing test) is listed in the report, never fixed here and
     never a reason for a retest.
   - A failed test tagged `@mocked` is assessed like any other, but a defect of the mock itself is
     an automation defect (the skill's heal rules), never a product fix.

2. Assess each bug against `spec.md` (the specification decides):
   - the code does not do what the spec says: implementation defect, fix it (step 3);
   - the spec is wrong or unclear: do not fix it; list it as "not fixed — spec owner" in
     "## Fixes and retests" and the report.

3. Fix: the smallest change in product source code that makes the code do what the spec says,
   following `plan.md` of the feature (and its `architecture-review.md` when the feature has one),
   with a regression test only when the project's own rules require one (unit tests are not
   required by link-qc). Never change a test case, an expected result or an assertion to make a test pass.

4. Impact analysis on the changes only: list the files this fix changed (not the whole feature
   diff). For each file name what it serves (page, API endpoint, service, process) and the smoke
   TCs of `qc/{spec-name}/Smoke_TCs.md` whose steps go through it.
   Selected TCs = the failed TCs of the fixed bugs + every other smoke TC that goes through a
   changed file. A change in shared code (shared component, common library, configuration, process
   helper) or a file that cannot be mapped selects every smoke TC.
   Add one row per fix to the table of "## Fixes and retests" in `qc/{spec-name}/Handover.md`
   (replace its "none"):
   Bug | Root cause | Files changed | Impacted smoke TCs | Why | Retest phase | Result.
   No `Handover.md` yet: create it from
   `.specify/extensions/link-qc/templates/handover-template.md` (or its override), filling only
   `[FEATURE]` and the paths. Never edit an earlier row or any other section: the `handover` step
   writes those. No other file is written for the impact analysis.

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

9. Fill "Retest phase" and "Result" of the rows this run added ("retest pending" when step 6
   stopped it), then report per bug: fixed and retest PASSED / still FAILING / retest pending /
   not fixed (spec owner), every selected TC with its result, the non-functional potential bugs
   left open, and the links (`Handover.md`, run report, automation bug report).

## Limits

This command edits product source code only for an implementation defect of the bug report. It
MUST NOT edit `spec.md`, `plan.md`, `tasks.md` or the test cases of `Smoke_TCs.md`, and never
changes the `Automate Smoke TCs` line.
