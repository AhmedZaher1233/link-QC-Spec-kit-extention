---
description: "Write the DEV handover of the feature (qc/{spec-name}/Handover.md): result of every smoke test case, other spec smoke TCs, functional defects, non-functional potential bugs and what is left for the QC phase. Only when Automate Smoke TCs is true; with manual smoke no handover is needed. Last after_implement hook."
---

## User Input

```text
$ARGUMENTS
```

You **MUST** consider the user input before proceeding (if not empty). When this file is read directly
(the hook reads it; it is not registered as a skill), `$ARGUMENTS` is not filled in: the user input
is whatever the user wrote when asking for this step.

## Purpose

Close the DEV phase of the feature with one document for the QC team:
`qc/{spec-name}/Handover.md`, the only document of the spec besides its smoke TCs. It reports; it
approves nothing. The earlier steps may already have created the file and logged their findings in
it ("## Potential Bugs", "### Open findings", "## Fixes and retests"); this step fills every other
section and never deletes one of those entries. When the smoke TCs are filled it is written even
if the validation and automation steps did not run: every test case is then reported "Not Run".
With no smoke TCs file, or an unfilled one, nothing is written.

With `Automate Smoke TCs: false` the developer runs the smoke TCs by hand: no handover file is
written or expected, and the feature is ready without one.

`{spec-name}` is the folder name of the current feature under `specs/`.
`STATE` is `node .specify/extensions/link-qc/scripts/smoke-state.mjs` (one JSON payload per call).

## Steps

1. Run `STATE sync`, then `STATE handover`.
   - `handoverNeeded` is `false` with `gate` `MANUAL`: report "DEV handover: NOT NEEDED — the smoke
     TCs are run manually (Automate Smoke TCs: false); the feature is ready without a handover" and
     stop. Write no file.
   - `gate` `NO_SMOKE_TCS` or `UNFILLED`: report "DEV handover: NOT WRITTEN — {reason}" and stop.
   - Otherwise the payload holds the result class of every smoke test case of this spec
     (`currentSpec`) and of the other spec smoke TCs this feature picked up (`otherSpec`), with
     their counts. The classes are final:
     Passed · Failed · Pending Dependency · Blocked · Not Run · Mocked / Partially Validated.
     Never reclassify one, and never report a mocked run as Passed.

2. Open `qc/{spec-name}/Handover.md` (the `handover` path of the payload). Missing: create it from
   the template `.specify/extensions/link-qc/templates/handover-template.md` (or its override
   `.specify/templates/overrides/handover-template.md`). Existing: keep, exactly as they are, every
   `### PB-{n}` entry of "## Potential Bugs", every line of "### Open findings" and every row of
   "## Fixes and retests"; rewrite the rest:
   - header: the smoke TCs path and `revision` from the payload; "Handover written:" today's date;
     recount "Potential bugs:" and "Open findings:" from the entries;
   - "Smoke result — this spec": the six counts and one row per test case from `currentSpec`.
     The Note names the dependency and source of a Pending Dependency case and the spec that
     picked it up (`pickedUpBy`), the limitation of a mocked one (from "## Cross-Spec
     Dependencies"), the PB or bug id of a failed one, the non-functional potential bugs of a
     passed one, and the reason of a blocked or not-run one;
   - "Smoke result — other spec smoke TCs": one row per `otherSpec` case with its qualified id,
     original spec, result and note. A case that could not run yet stays listed as still waiting;
   - "Open defects": one row per open entry, functional first — the open `PB-{n}` of
     "## Potential Bugs" with their Kind (no Kind = functional), the open bugs of the automation
     bug report (`BUG-REPORT-{spec-name}.md` under `qc/automation/reports/`, functional), and the
     bugs listed "not fixed — spec owner". A `qc/automation/reports/potential-bugs.jsonl` that
     still exists was not logged yet: list its lines too, marked "not logged yet";
   - "Changes that still need a run": the test cases of `stillToRun.validate` and
     `stillToRun.automate` with their reason (`stillToRun.stale`, or "not run yet"), and the rows
     of "## Fixes and retests" whose Result is "retest pending";
   - "For the QC phase": test cases with a `[HUMAN]` step, data the smoke runs left in the
     environment, open questions (only when the smoke TCs file has them);
   - "Evidence": the paths that exist.
   This step writes no other file.

3. Report: the handover path, the six counts for this spec and for the other spec smoke TCs, the
   number of open functional and non-functional potential bugs, and what still needs a person (a
   fix to deploy, an open question). Then: "DEV handover written. QC phase: independent."

## Limits

This command MUST NOT edit `spec.md`, `plan.md`, `tasks.md`, source code or the test cases of
`Smoke_TCs.md`. It never changes the `Automate Smoke TCs` line. The QC phase works in its own files.
