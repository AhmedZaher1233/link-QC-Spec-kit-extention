---
description: "Write the DEV handover of the feature (Testing/Manual_Test/{spec-name}/Handover.md): approved plan baseline, result of every smoke test case, other spec smoke TCs, open defects and what is left for the QC phase. Last after_implement hook."
---

## User Input

```text
$ARGUMENTS
```

You **MUST** consider the user input before proceeding (if not empty). When this file is read directly
(the hook reads it; it is not registered as a skill), `$ARGUMENTS` is not filled in: the user input
is whatever the user wrote when asking for this step.

## Purpose

Close the DEV phase of the feature with one document for the QC team. It reports; it approves
nothing. DEV plan approval and QC final sign-off are two separate states: this command writes
neither. It runs even when the smoke steps did not run, and says so.

`{spec-name}` is the folder name of the current feature under `specs/`.
`STATE` is `node .specify/extensions/link-qc/scripts/plan-state.mjs` (one JSON payload per call).

## Steps

1. Run `STATE sync`, then `STATE handover`. The second payload holds the result class of every
   smoke test case of this spec (`currentSpec`) and of the other spec smoke TCs this feature
   picked up (`otherSpec`), with their counts. The classes are final:
   Passed · Failed · Pending Dependency · Blocked · Not Run · Mocked / Partially Validated.
   Never reclassify one, and never report a mocked run as Passed.

2. Other spec smoke TCs that did not run and cannot run now (not `Passed`, `validate` and `automate`
   both false, still waiting): `STATE queue --return {id} --reason "{why}"` when it is not already
   back in the active queue. A case that ran is closed by the script as RESOLVED; its record and
   history stay in `Testing/Blocked_Smoke_TCs/`.

3. Write `Testing/Manual_Test/{spec-name}/Handover.md` from the template
   `.specify/extensions/link-qc/templates/handover-template.md` (or its override
   `.specify/templates/overrides/handover-template.md`), replacing the previous version:
   - header: `devPlanApproval` and `qcSignOff` exactly as the payload gives them;
   - "Smoke result — this spec": the six counts and one row per test case from `currentSpec`.
     The Note names the dependency and source of a Pending Dependency case, the limitation of a
     mocked one (from "## Cross-Spec Dependencies"), the PB or bug id of a failed one, and the
     reason of a blocked or not-run one;
   - "Smoke result — other spec smoke TCs": one row per `otherSpec` case with its qualified id,
     original spec, result and queue record;
   - "Open defects": the open entries of "## Potential Bugs" of the plan and of the automation
     bug report, and the bugs listed "not fixed — spec owner";
   - "Changes that still need a run": a plan revision that waits for approval (`gate`
     `NOT_APPROVED` and its `reason`), test cases whose result is not current, fixes not deployed
     ("retest pending" rows of `Impact_analysis.md`);
   - "Unit and integration coverage": the status counts of that section of the plan as they
     stand. This command does not run `/form-validation-check`; when the section still has
     `planned` rows, write "not checked after development";
   - "For the QC phase": grid rows covered "high level only", test cases with a `[HUMAN]` step,
     data the smoke runs left in the environment, open questions;
   - "Evidence": the paths that exist.

4. Report: the handover path, the six counts for this spec and for the other spec smoke TCs, and
   what still needs a person (a plan revision to approve, a fix to deploy, open findings of the
   form validation check). Then: "DEV handover written. QC phase: independent, starts from the
   approved high-level grid."

## Limits

This command MUST NOT edit `spec.md`, `plan.md`, `tasks.md`, source code or the test cases of
`Testing_plans.md`. It never writes the `Status:` line or the `QC sign-off:` line. The QC phase
works in its own files and never reopens the DEV plan approval.
