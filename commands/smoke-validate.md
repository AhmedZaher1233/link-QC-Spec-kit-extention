---
description: "Live validation of the feature's smoke test cases with playwright-cli (skill link-qc-3c-validate-manual-test-cases-cli-lite): only the test cases whose validation is not current. Skipped when Automate Smoke TCs is false. Run by the QC tasks of tasks.md, and as the first after_implement hook."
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
testing. Re-entrant: it runs from the QC tasks of `tasks.md` and again as the after_implement hook,
and walks only what is new or changed.

Follow the skill exactly as written:
`.claude/skills/link-qc-3c-validate-manual-test-cases-cli-lite/SKILL.md`

`{spec-name}` is the folder name of the current feature under `specs/`.
`STATE` is `node .specify/extensions/link-qc/scripts/smoke-state.mjs` (one JSON payload per call).

## Steps

1. Run `STATE sync` (`STATE sync --all` for a full run).
   - `gate` is `MANUAL`: report "Smoke validation: SKIPPED — the smoke TCs are run manually
     (Automate Smoke TCs: false)". When this run comes from a "(link-qc qc)" task, mark that task
     `[X]` and append " — skipped: manual smoke" to its line. Stop.
   - `gate` is `NO_SMOKE_TCS` or `UNFILLED`: report "Smoke validation: NOT RUN — {reason}" and continue
     with the next step of the flow. Nothing needs an approval.

2. Scope = `scope.validate`, minus the test cases whose user stories still have open
   implementation tasks in `tasks.md` (report those as "NOT RUN — story not finished"; a story
   whose tasks are all done is validated without waiting for the other stories).
   - A task of `tasks.md` marked "(link-qc qc)" is a QC task. It is not an implementation task: it
     never keeps a story "not finished".
   - Run from such a task (`/speckit-implement` reached it): the scope is further limited to the
     test cases that task lists. Run as the hook: the whole scope; test cases a task already
     checked have a current result and are not run again.
   - `scope.pendingDependency` and `scope.mocked` are never walked live.
   - Every other smoke test case keeps its validation state and evidence (`scope.keptValidation`).
   - Empty scope: report "Smoke validation: NOT NEEDED — the validation of every smoke test case is
     current" and go to step 4.

3. Run the skill on `qc/{spec-name}/Smoke_TCs.md` with `--tcs {scope}`. It writes the validation
   states into that file, and what it found (potential bugs, open findings) into
   `qc/{spec-name}/Handover.md`: these are the only two documents of the spec. It records what it
   observed with `STATE record`. Do not record again.

4. **Other spec smoke TCs** (`otherSpec` of step 1): waiting test cases of other specs that this
   feature unblocks. Each runs once, under its ORIGINAL spec.
   - Its `dependency` is still `PENDING` in its own file and this feature now delivers what it
     waits for (the tasks that build it are done): in that file, change only the status of its
     `External dependency` field and of its row in "## Cross-Spec Dependencies" from PENDING to
     AVAILABLE, then run `STATE sync` again.
   - `validate: true` → run the skill on `ownerSmokeTcs` with `--tcs {that TC id}`. Results,
     evidence and findings go to the original spec's files.
   - It cannot run (this feature does not deliver the dependency yet, or `ownerGate` is not
     `READY`): leave its row and report it as still waiting. It leaves this feature's file only
     when a replan removes its row; it is then back in the queue for the next feature.
   - In "## Other Spec Smoke TCs" of this feature's file, update only the "Executable now",
     "Mock still required" and "Result" cells of its row.

5. Report the smoke verdict over the scope. **The smoke fails on function only.**
   - PASSED: every walked test case is `validated` or `enhanced`: the function works. Name the
     non-functional potential bugs found on the way (wording, label, message text, format, layout:
     `Kind: non-functional` in `Handover.md`) as "PASSED with {n} non-functional potential bugs";
     they never fail the smoke.
   - FAILED: a walked test case is `discrepancy`: the function did not work (the step could not be
     done, or the outcome of the Expected Result did not happen). List its PB-{n} and the path of
     `Handover.md`.
   - NOT VERIFIED: a walked test case is still `draft` or `not-implemented`, or the skill returned
     BLOCKED; state the reason.
   Then one line each: validated now, kept from earlier runs, pending dependency, mocked (automation
   only), not run, other spec smoke TCs.

6. Run from a "(link-qc qc)" live validation task: mark it `[X]` when the skill ran (whatever the
   verdict); leave it open with the reason when it returned BLOCKED.

## Limits

This command MUST NOT edit `spec.md`, `plan.md` or any source code, and in `tasks.md` nothing but
the checkbox (and the "skipped" note) of a "(link-qc qc)" task. A potential bug is written to
`Handover.md`, never into the smoke TCs file, and is assessed against the specification; it is
never fixed here. It never changes a test case's meaning or the `Automate Smoke TCs` line.
