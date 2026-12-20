---
description: "Write or revise the feature's smoke test cases (qc/{spec-name}/Smoke_TCs.md) with the link-qc-smoke-planner agent: smoke TCs only, the Automate Smoke TCs switch, replan with impact analysis, cross-spec dependencies and the blocked test cases of other specs. Runs as the after_plan hook."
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

First testing step of the feature, and the step that runs again on every replan. It writes the
smoke test cases only, in one file: `qc/{spec-name}/Smoke_TCs.md`. There is no testing plan, no
high-level grid and no unit or integration rows.

The file is owned by the developer who runs `/speckit-plan`. There is no review step and no
approval: the file is used as soon as it is written. This command never asks for a review.

The file holds the switch `**Automate Smoke TCs:** true | false` (default `true`):
- `true`: after implementation the smoke TCs are validated live and automated under
  `qc/automation`, as the QC phase of `tasks.md` (the link-qc `test-tasks` step adds it);
- `false`: the developer runs the smoke TCs by hand. No QC task is added, the validation,
  automation, fix-retest and handover steps skip themselves, and no handover file is needed.

The file is written by an AGENT, not by this session: `.claude/agents/link-qc-smoke-planner.md`,
launched with the Agent tool (subagent_type `link-qc-smoke-planner`). No other skill is used.

`STATE` below is `node .specify/extensions/link-qc/scripts/smoke-state.mjs`. It prints one JSON
payload; never read its source.

## Steps

1. Run `STATE init` from the project root. It creates `qc/{spec-name}/Smoke_TCs.md` from the smoke
   TCs template (or its override) when the file is missing, and nothing else: no automation folder
   is created at plan time. Keep `smokeTcs` (below: `SMOKE_TCS`) and `featureSpec` (below:
   `FEATURE_SPEC`) from its output, and pass on its `warnings`.

2. Run `STATE sync`. Keep `gate`, `specChanged`, `planChanged`, `queue.active`, `otherSpec` and
   `warnings`.

3. **Waiting test cases of other specs.** `queue.active` lists the smoke test cases of other specs
   that wait for another feature (read from their smoke TCs files; nothing is stored). For each,
   read its `dependsOn` and `whatIsNeeded` and decide whether this feature delivers it (the entry
   names this spec or feature, or `FEATURE_SPEC` specifies that functionality). Related and not
   already in `otherSpec`: it is taken. Taking it is nothing but its row under
   "## Other Spec Smoke TCs" of this feature's file, which the agent writes (steps 5 and 6); from
   then on it is out of the active queue. An unrelated entry is left as it is. Keep the list of
   taken entries for the agent.

4. Choose the mode:
   - `gate` is `UNFILLED` → **New smoke TCs** (step 5).
   - The file is filled and `specChanged` is `true`, or step 3 took an entry → **Replan** (step 6).
   - The file is filled, `specChanged` is `false` and `planChanged` is `true` (only `plan.md`
     changed; it names what the feature needs from other features) → **Replan, dependencies only**
     (step 6 with its last bullet).
   - The file is filled and `specChanged` is `null`: Replan when `changes.stale` is not empty, a
     test case has `change: requirement changed` or `planChanged` is `true`; otherwise run
     `STATE sync --planned` and go to step 8.
   - Otherwise (`specChanged` is `false`, `planChanged` is `false` or `null`, nothing taken): do
     not launch the agent. The file already matches the spec and the plan; go to step 8. The file
     is never regenerated. `planChanged` is `null`: run `STATE sync --planned` first, so the next
     change of `plan.md` is seen.

5. **New smoke TCs.** Launch the agent (it plans from the documents; it never opens a browser) with this brief:
   - Read `FEATURE_SPEC` first; `quickstart.md` and `plan.md` of the feature only for validation
     scenarios, test users, applications and what the feature needs from other features.
   - Read `SMOKE_TCS` and fill it in place, saving to that same path. Follow the ACTION REQUIRED
     comment inside it and keep its shape exactly: the header lines, the three test data sections,
     the Summary, one "### TC-NN — Description" block per smoke test case with every field, then
     the remaining sections in order.
   - Smoke test cases only: 3 to 7, the main success path of each P1 user story. No negative, edge
     or boundary scenario, no high-level grid, no unit or integration rows. `Requirement` cites the
     acceptance scenario and requirements the test case checks (`US1-AS2, FR-004`), not only the story.
   - Expected Result: the functional outcome the user gets (saved, sent, shown, moved to a state,
     navigated to), in the words of the acceptance scenario.
   - Keep `**Automate Smoke TCs:** true` as the template has it.
   - **Cross-spec dependencies.** For every smoke test case, check whether a step needs functionality
     that belongs to another spec or feature (an endpoint, a process, a screen or data that this
     feature does not build: `plan.md` and its stub or gate tables name them). If so, fill
     `External dependency` as `{source} | {what is needed} | {PENDING | MOCKED | AVAILABLE} | {note}`
     and add its row to "## Cross-Spec Dependencies". MOCKED only when the browser itself calls the
     dependency, so a route fixture can answer it; write the approach and what the mock does not
     prove. A dependency called on the server side cannot be mocked from the test: PENDING, with
     the reason. Never mark a dependency AVAILABLE on an assumption.
   - **Other Spec Smoke TCs.** One row per entry taken in step 3 (give the agent each entry's id,
     original spec, description, dependency, reason and status). The first cell is the id exactly
     as given, `{original spec}/{TC id}`. No entry: "none".
   - Test cases and test data stay together in this one file. Never write
     `specs/<feature>/test-plan.md` or any other file.
   - Add no behaviour: every test case comes from an acceptance scenario of the spec.
   - **Open Questions only when found.** When a smoke test case depends on a business question the
     spec does not answer, add "## Open Questions" at the end with one line
     "Q-{n} — TC-NN — {question}" per question. No question: no section at all.
   - Recount the header lines so they equal the test-case blocks.

6. **Replan.** Launch the agent with this brief instead:
   - Read `FEATURE_SPEC` and `SMOKE_TCS`, and `plan.md` of the feature for what it needs from other
     features (its stub or gate tables). The file exists and may be validated and automated:
     change only what the change of the spec or of the plan (or the entries taken in step 3) requires.
   - Ids are stable. Never renumber a test case. A new one gets the next number after the highest
     ever used; the id of a removed one is never used again.
   - Unchanged test case: leave its block exactly as it is, with its `Validation` line and its
     evidence stamp.
   - Changed behaviour: edit the steps, expected result, requirement or data of that test case only.
     Do not touch its `Validation` line or evidence stamp: `smoke-state.mjs` marks what is outdated.
   - Requirement removed: delete its test case block and its Summary row.
   - Requirement added: add a smoke test case only when it is the main success path of a P1 user story.
   - Apply the same rule to the cross-spec dependencies and the "Other Spec Smoke TCs" rows. Keep
     the status of every row that did not change. Add one row per entry taken in step 3; remove
     the row of a case this feature will not deliver after all (it goes back to the queue).
   - Open Questions: add or remove `Q-{n}` lines as the changed spec requires; drop the section when
     no question is left.
   - Never change the `Automate Smoke TCs` line: it is the developer's choice. Recount the other
     header lines.
   - **Dependencies only** (only `plan.md` changed): the spec is the same, so no test case is added,
     removed or reworded. Compare the `External dependency` field of each test case and the rows
     of "## Cross-Spec Dependencies" with `plan.md`, and change only those (the rule of step 5,
     "Cross-spec dependencies"). Nothing differs: change nothing.

7. Run `STATE sync --planned` (it also records the `spec.md` and `plan.md` this file was planned
   from). It compares the file with the previous revision and with the last
   validated and automated versions, and applies the result on its own (nobody approves it):
   - a test case added, removed or changed, or row E3 or an other-spec row changed → the next
     revision R{n};
   - a test case whose validation is no longer current gets its `Validation` set to stale;
   - a PENDING or MOCKED test case is in the queue the other specs see, from its
     `External dependency` field alone.
   Do not repeat any of these by hand. The impact of the replan is in the payload (`changes`,
   `scope`, `tcs`): report it in step 8; it is written to no file.

8. Report:
   - mode (new / replan / no change) and what `STATE init` created; its warnings;
   - the file path and the number of smoke test cases;
   - `Automate Smoke TCs`: `true` → "the smoke TCs will be validated and automated as the QC phase
     of tasks.md; set it to false in the file to run them by hand"; `false` → "manual smoke: no QC
     task, no automation, no handover";
   - replan: test cases added, removed, modified and unchanged (`changes`), which of them will be
     validated and automated again after implementation (`scope.validate`, `scope.automate`) and
     which results are kept;
   - cross-spec dependencies: each PENDING and MOCKED test case with its source;
   - other spec smoke TCs taken into this file;
   - open questions (only when the file has them) and `warnings`.

## Limits

The smoke TCs are never a section of `plan.md`. This command MUST NOT edit `spec.md`, `plan.md`,
`tasks.md` or any source code, and never changes the `Automate Smoke TCs` line of an existing file.
