---
description: "Write or revise the feature's smoke testing plan (Testing/Manual_Test/{spec-name}/Testing_plans.md) with the playwright-test-planner agent: new plan, replan with impact analysis, cross-spec dependencies and the blocked test cases of other specs. Runs as the after_plan hook."
---

## User Input

```text
$ARGUMENTS
```

You **MUST** consider the user input before proceeding (if not empty). When this file is read directly
(the hook reads it; it is not registered as a skill), `$ARGUMENTS` is not filled in: the user input
is whatever the user wrote when asking for this step. A feature name or path in
the input is passed to the scripts as `-Feature <name>` / `--feature <name>`.

## Purpose

First testing step of the feature, and the step that runs again on every replan. The plan is
written by an AGENT, not by this session: `.claude/agents/playwright-test-planner.md`, launched with
the Agent tool (subagent_type `playwright-test-planner`). No other skill is used.

The plan gets ONE human approval (DEV plan approval). This command never sets `Status:` and never
asks for an approval: it reports whether one is needed.

`STATE` below is `node .specify/extensions/link-qc/scripts/plan-state.mjs`. It prints one JSON
payload; never read its source.

## Steps

1. Run from the project root

   ```
   .specify/extensions/link-qc/scripts/powershell/setup-testing.ps1 -Json
   ```

   It checks the Testing structure and creates only what is missing: `Testing/qa-manifest.json`,
   `Testing/Manual_Test/{spec-name}/Testing_plans.md` (from the testing plan template or its
   override), `Testing/Smoke_automation/` and `Testing/Blocked_Smoke_TCs/`.
   Keep `TESTING_PLAN`, `FEATURE_SPEC` and `FORM_CHECKLIST` from its output.

2. Run `STATE sync`. Keep `gate`, `specChanged`, `queue.active` and `otherSpec`.

3. **Blocked test cases of other specs.** For each record of `queue.active`, read its `dependsOn`
   and `whatIsNeeded` and decide whether this feature delivers it (the record names this spec or
   feature, or `FEATURE_SPEC` specifies that functionality). Related and not already in `otherSpec`:

   ```
   STATE queue --take {record id} --by {spec-name}
   ```

   The record leaves the active queue as TRANSFERRED and keeps its history. An unrelated record is
   left as it is. Keep the list of taken records for the agent.

4. Choose the mode:
   - `gate` is `UNFILLED` → **New plan** (step 5).
   - The plan is filled and `specChanged` is `true`, or step 3 took a record → **Replan** (step 6).
   - The plan is filled and `specChanged` is `null` (a plan older than this command): Replan when
     `changes.stale` is not empty or a test case has `change: requirement changed`; otherwise run
     `STATE sync --planned` and go to step 8.
   - Otherwise (`specChanged` is `false`, nothing taken): do not launch the agent. The plan already
     matches the spec; go to step 8. A plan is never regenerated.

5. **New plan.** Launch the agent in Static mode (no Playwright MCP, no browser) with this brief:
   - Read `FEATURE_SPEC` first; `quickstart.md` and `plan.md` of the feature only for validation
     scenarios, test users, applications and what the feature needs from other features.
   - Read `TESTING_PLAN` and fill it in place, saving to that same path. Follow the ACTION REQUIRED
     comment inside it and keep its shape exactly: the header lines, the three test data sections,
     the high-level grid, one "### TC-NN — Description" block per smoke test case with every field,
     then the remaining sections in order. The agent writes all of them.
   - High-level grid: comprehensive. One row per scenario of the spec for every user story: each
     acceptance scenario, plus the negative, edge and boundary cases the spec states. One line each,
     no steps, ids HL-01, HL-02 … (never TC-). "Covered by" = the smoke TC id, or
     "unit / integration: {Check id}", or "high level only".
   - Detailed test cases: smoke only, 3 to 7, the main success path of each P1 user story. No
     negative, edge or boundary scenario is detailed. Each detailed test case is one grid row.
     `Requirement` cites the acceptance scenario and requirements the test case checks
     (`US1-AS2, FR-004`), not only the story.
   - **Cross-spec dependencies.** For every smoke test case, check whether a step needs functionality
     that belongs to another spec or feature (an endpoint, a process, a screen or data that this
     feature does not build: `plan.md` and its stub or gate tables name them). If so, fill
     `External dependency` as `{source} | {what is needed} | {PENDING | MOCKED | AVAILABLE} | {note}`
     and add its row to "## Cross-Spec Dependencies". MOCKED only when the browser itself calls the
     dependency, so a route fixture can answer it; write the approach and what the mock does not
     prove. A dependency called on the server side cannot be mocked from the test: PENDING, with
     the reason. Never mark a dependency AVAILABLE on an assumption.
   - **Other Spec Smoke TCs.** One row per record taken in step 3 (give the agent each record's id,
     original spec, description, dependency, reason and status). No record: "none".
   - Unit and integration section: read `FORM_CHECKLIST`. For every form element the spec has add
     one row per checklist point that applies, with the checklist's Level and Status "planned".
     No form element: "none — no form element in this feature". A checklist point is never written
     as a smoke test case.
   - Test cases and test data stay together in this one file. Never write
     `specs/<feature>/test-plan.md` or any other file.
   - Add no behaviour: every test case comes from an acceptance scenario of the spec. A business
     question the spec does not answer goes under "## Open Questions" for the spec owner.
   - Leave `Status:` as it is. Recount the header lines so they equal the test-case blocks.

6. **Replan.** Launch the agent in Static mode with this brief instead:
   - Read `FEATURE_SPEC` and `TESTING_PLAN`. The plan exists and may be approved, validated and
     automated: change only what the change of the spec (or the records taken in step 3) requires.
   - Ids are stable. Never renumber a test case or a grid row. A new one gets the next number
     after the highest ever used; the id of a removed one is never used again.
   - Unchanged test case: leave its block exactly as it is, with its `Validation` line and its
     evidence stamp.
   - Changed behaviour: edit the steps, expected result, requirement or data of that test case only.
     Do not touch its `Validation` line or evidence stamp: `plan-state.mjs` marks what is outdated.
   - Requirement removed: delete its test case block, its Summary row and its grid row.
   - Requirement added: add grid rows; add a smoke test case only when it is the main success path
     of a P1 user story.
   - Apply the same rule to the coverage rows, the cross-spec dependencies and the
     "Other Spec Smoke TCs" rows. Keep the status of every row that did not change.
   - Never write the `Status:` or `Plan revision:` line. Recount the other header lines.

7. Run `STATE sync --planned`. It compares the plan with the approved baseline and with the last
   validated and automated versions, and applies the result:
   - approved scope changed (test case added, removed or changed; grid, coverage, consent or
     other-spec row changed) → `Status: PENDING HUMAN REVIEW`, plan revision R{n};
   - a test case whose validation is no longer current gets its `Validation` set to stale;
   - the "Replan impact" section of `Testing/Manual_Test/{spec-name}/Impact_analysis.md`;
   - one record per PENDING or MOCKED test case in `Testing/Blocked_Smoke_TCs/`.
   Do not repeat any of these by hand.

8. Report:
   - mode (new plan / replan / no change) and what the setup script created;
   - the plan path, the number of high-level scenarios, smoke test cases and unit / integration rows;
   - replan: test cases added, removed, modified and unchanged (`changes`), which of them will be
     validated and automated again after implementation (`scope.validate`, `scope.automate`) and
     which results are kept; the impact analysis path;
   - cross-spec dependencies: each PENDING and MOCKED test case with its source, and its queue record;
   - other spec smoke TCs taken into this plan;
   - open questions and `warnings`;
   - approval: `gate` is `NOT_APPROVED` → "one approval needed: the plan reviewer runs
     `/form-validation-check`, reviews the plan (revision R{n}: {changes}) and sets
     `Status: APPROVED`"; `gate` is `READY` → "no approval needed: the approved scope did not change".

## Limits

The testing plan is never a section of `plan.md`. This command MUST NOT edit `spec.md`, `plan.md`,
`tasks.md` or any source code, and never sets `Status: APPROVED`.
