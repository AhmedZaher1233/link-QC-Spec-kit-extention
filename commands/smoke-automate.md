---
description: "Set up qc/automation, then automate and run the feature's smoke test cases in Page Object Model under qc/automation (skill link-qc-5c-test-run-automation-lite): only the test cases whose automation result is not current. Skipped when Automate Smoke TCs is false. Run by the QC tasks of tasks.md, and as the second after_implement hook."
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

Build and run the feature's smoke automation. Developer smoke tests: light, repeatable and safe.
They are not the QC regression suite and they prove nothing beyond the smoke path. Follow the skill:
`.claude/skills/link-qc-5c-test-run-automation-lite/SKILL.md`

`{spec-name}` is the folder name of the current feature under `specs/`.
`STATE` is `node .specify/extensions/link-qc/scripts/smoke-state.mjs` (one JSON payload per call).

## Steps

1. Run `STATE sync` (`STATE sync --all` for a full run).
   - `gate` is `MANUAL`: report "Smoke automation: SKIPPED — the smoke TCs are run manually
     (Automate Smoke TCs: false)". When this run comes from a "(link-qc qc)" task, mark that task
     `[X]` and append " — skipped: manual smoke" to its line. Stop.
   - `gate` is `NO_SMOKE_TCS` or `UNFILLED`, or the live validation (the link-qc `smoke-validate`
     step) could not reach the application: report "Smoke automation: NOT RUN — {reason}". Nothing
     needs an approval: never ask for one and never pass `--approve` or `--unapproved`.

2. **Setup mode** (run from the "QC setup" task, or `qc/automation` has no Playwright
   configuration yet). Build what the automation needs, and nothing that exists:
   - run `STATE init --automation`. It creates what is missing and lists it under `created`: the
     folders `qc/automation/{pages,tests,helpers,fixtures}`, the wording-check helper
     `qc/automation/helpers/soft-text.ts` (step 6), copied from
     `.specify/extensions/link-qc/templates/automation/soft-text.ts`, and `qc/qa-manifest.json`
     (it tells the automation skill that the automation lives in `qc/automation`);
   - run `STATE tools`. `found` is `false`: install it only when the user input contains `--tools`
     (`STATE tools --install`); otherwise install nothing and report "WARNING: playwright-cli is
     not installed — the live validation will stop as BLOCKED. Install it with
     `npm install -g @playwright/cli@latest`, or run this step again with `--tools`." Never run
     `playwright-cli install`;
   - `@playwright/test` missing from the project: add it as a development dependency with the
     project's package manager, and install the Chromium browser (`npx playwright install chromium`);
   - no Playwright configuration in `qc/automation`: write `qc/automation/playwright.config.ts`
     (`testDir: './tests'`, `baseURL` from the environment variable `BASE_URL`, the HTML reporter
     under `qc/automation/reports/html`, no secret in the file) and `qc/automation/tsconfig.json`.
   Never write `soft-text.ts` by hand: when `warnings` says it could not be created, copy the
   template named above. An existing helper is never replaced.
   Run from the setup task: mark it `[X]` and stop here.

3. Scope = `scope.automate`, minus the test cases whose user stories still have open
   implementation tasks in `tasks.md` ("NOT RUN — story not finished").
   - A task of `tasks.md` marked "(link-qc qc)" is a QC task. It is not an implementation task: it
     never keeps a story "not finished".
   - Run from such a task (`/speckit-implement` reached it): the scope is further limited to the
     test cases that task lists. Run as the hook: the whole scope; test cases a task already
     checked have a current result and are not run again.
   - A test case with a current PASS is not run again (`scope.keptAutomation`): its result,
     report and evidence stay as they are.
   - `scope.pendingDependency` is never run.
   - `changes.removed`: their tests no longer belong to a smoke test case; the skill removes
     them from the spec files (its traceability rule), nothing else changes.
   - Empty scope and nothing removed: report "Smoke automation: NOT NEEDED — every smoke test case
     has a current PASS" and go to step 8.

4. Run the skill as a new phase scoped to those test cases:

   ```
   --tc qc/{spec-name}/Smoke_TCs.md
   --data qc/{spec-name}/Smoke_TCs.md
   --automation-root qc/automation
   --tcs {scope}
   --allow-data-changes {see below}
   ```

   (`--tc` and `--data` are the same file: it holds the test data sections too. The file has no
   `Status:` line: the skill proceeds without an approval question.)
   Data changes are answered by row E3 of the smoke TCs file; never ask:
   - "allowed for records the run creates" → `--allow-data-changes` with the scoped test cases
     whose `Data effect` is not read-only;
   - "not allowed" → `--allow-data-changes none`; those test cases end NOT_RUN with the reason
     "data changes not allowed by the smoke TCs file (row E3)".
   Earlier phases are never rewritten.

5. **Mocked test cases** (`scope.mocked`): the dependency is answered by a route fixture under
   `qc/automation/fixtures/mocks/`, used only by that test. It answers only the calls named in
   "## Cross-Spec Dependencies"; nothing of this feature is ever mocked. The test keeps its
   `[TC-ID]` title and its assertion from the Expected Result, and carries the tag `@mocked`.
   A mocked PASS is "Mocked / Partially Validated", never a pass of the real dependency.

6. **The smoke fails on function only.** Each test hard-asserts the functional outcome of its
   Expected Result (the record is saved, the state changed, the page navigated, the data shown, no
   blocking error). Exact wording of a label or message is checked after it with `softText()` of
   `qc/automation/helpers/soft-text.ts`; the text is read by a page class. A difference never fails
   the test: it adds a `potential-bug` annotation to the test and one line to
   `qc/automation/reports/potential-bugs.jsonl`. A test that failed only on wording is an
   automation defect: heal it to the functional assertion plus `softText()` (the skill's heal
   rules) and run it again. Only a functional failure is FAIL and `app_bug`.

   **Wording differences go to the handover of the spec.** After each run of the skill (this
   spec, and each run of step 8 for its own spec) read `qc/automation/reports/potential-bugs.jsonl`.
   Each line is one difference: `tc`, `what`, `expected`, `actual`. Log it under
   "## Potential Bugs" of `qc/{spec of that run}/Handover.md`, in the `### PB-{n}` entry format of
   `.claude/skills/link-qc-3c-validate-manual-test-cases-cli-lite/references/write-back.md`:
   - `Kind: non-functional`; the id continues after the highest `PB-{n}` of the file;
   - Expected result = the wording of the spec, Actual result = what the application shows;
   - in the `pb-meta` line: `screenshot: none — smoke automation, phase {N}`;
   - the same difference is already open there: update its `last-checked`, add no entry;
   - no `Handover.md` yet: create it from
     `.specify/extensions/link-qc/templates/handover-template.md` (or its override), filling only
     `[FEATURE]` and the paths;
   - recount the `Potential bugs:` header line, then delete `potential-bugs.jsonl`.
   A `potential-bugs.jsonl` found before the run (an earlier run was interrupted) is logged the same
   way first. This is all the automation writes in `Handover.md`: functional failures stay in the
   skill's own bug report (`BUG-REPORT-{spec-name}.md` under `qc/automation/reports/`), which the
   `handover` step summarises.

7. Page Object Model is mandatory: specs under `qc/automation/tests` hold test cases only;
   everything that drives or locates lives in a page class under `qc/automation/pages`. No test
   code anywhere else.

8. **Other spec smoke TCs** (`otherSpec` with `automate: true`): run the skill on `ownerSmokeTcs` with
   `--tc`, `--data` = that file and `--tcs {that TC id}`. It runs once, under its original spec;
   its report and evidence stay in that spec's folders.

9. Record every result the skill returned, per spec:

   ```
   STATE record --kind automated --results TC-01=PASS,TC-02=FAIL,TC-03=NOT_RUN --phase {N}
   STATE record --kind automated --results TC-05=PASS --phase {N} --feature {original spec}
   ```

   Values: PASS, FAIL, BLOCKED, NOT_RUN. Record what happened, never what was expected.

10. **QC tasks.** Run from a "(link-qc qc)" smoke automation task: mark it `[X]` when every test case
    it lists has a result class (`STATE handover`) of Passed, Failed, Mocked / Partially Validated or
    Pending Dependency. `[X]` means the check ran, not that it passed. One of them Not Run or
    Blocked → leave it open and report the reason. This checkbox is the only thing this step
    changes in `tasks.md`.

11. Report the skill's return (AUTOMATION COMPLETE, BLOCKED or ENVIRONMENT_BLOCKED) with its report
    and bug-file links, then one line each: run now, kept from earlier phases, mocked, pending
    dependency, not run, non-functional potential bugs, other spec smoke TCs, QC tasks closed and
    left open.

## Limits

This command MUST NOT edit `spec.md`, `plan.md` or product source code, and in `tasks.md` nothing but
the checkbox (and the "skipped" note) of a "(link-qc qc)" task. It writes only under `qc/` and, in
setup mode, the project's development dependencies. A missing test id in the product is reported,
not added here.
