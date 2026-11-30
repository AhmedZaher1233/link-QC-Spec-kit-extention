## Testing workflow (link-qc Spec Kit extension)

Installed in `.specify/extensions/link-qc/`. It adds no Spec Kit skill: its six steps are files, run by the hooks in `.specify/extensions.yml`.

**How a step runs.** When a Spec Kit skill emits `EXECUTE_COMMAND: speckit.link-qc.<step>`, there is no skill or slash command of that name: read `.specify/extensions/link-qc/commands/<step>.md` and follow it. To run a step by hand, the user asks for it by name ("run the link-qc smoke-validate step"); do the same.

This is the DEV phase only. It has ONE human step: the plan reviewer reviews the testing plan and sets `Status: APPROVED` (DEV plan approval). No hook asks for an approval, and results written after it never reopen it. QC final sign-off is a separate state of the QC phase, which works in its own files from the approved high-level grid.

| Step | When | Purpose |
|---|---|---|
| `test-plan` | `after_plan` hook | Runs `setup-testing.ps1` (creates the `Testing/` structure), then the `playwright-test-planner` agent writes `Testing/Manual_Test/{spec-name}/Testing_plans.md`: high-level grid of every scenario, detailed smoke test cases, test data, cross-spec dependencies, unit and integration coverage. On a replan it revises the plan in place and `plan-state.mjs` writes the "Replan impact" (added, removed, modified, unchanged test cases). It also takes the blocked smoke TCs of other specs that this feature unblocks into "Other Spec Smoke TCs" |
| `test-tasks` | `before_tasks` hook | Hands `/speckit-tasks` two kinds of task and edits no file: (1) one unit or integration test task per form element, level and place for every `planned` or `not covered` row of the "Unit and Integration Test Coverage" section, each naming its Check ids; (2) one smoke check task per user story, last in its phase and marked "(link-qc smoke)", that runs `smoke-validate` then `smoke-automate` for that story's smoke TCs |
| `/form-validation-check` (skill) | Manual, no hook | The plan reviewer runs it in the plan review step and again after development. It lists the form validation points that unit and integration tests must cover and records the uncovered ones as findings; development is done only when none is open |
| `smoke-validate` | `after_implement` hook 1 | Live validation with playwright-cli of the smoke test cases that are new or changed since their last validation (skill `link-qc-3c-validate-manual-test-cases-cli-lite`) |
| `smoke-automate` | `after_implement` hook 2 | Smoke automation (Playwright, Page Object Model) under `Testing/Smoke_automation` of the test cases with no current PASS (skill `link-qc-5c-test-run-automation-lite`) |
| `smoke-fix-retest` | `after_implement` hook 3 | Fixes the implementation defects the automation found, appends the fix impact to `Impact_analysis.md` and re-runs the impacted smoke TCs as a new phase |
| `handover` | `after_implement` hook 4 | Writes `Testing/Manual_Test/{spec-name}/Handover.md`: every smoke TC as Passed, Failed, Pending Dependency, Blocked, Not Run or Mocked / Partially Validated, open defects, and what is left for QC |

Rules the steps share:

- Smoke validation and automation are a task and a hook at the same time. The "(link-qc smoke)" task of a story runs them when `/speckit-implement` reaches it; the `after_implement` hooks run them again for whatever is not current, so nothing runs twice. That task is `[X]` when each of its test cases is Passed, Failed, Mocked / Partially Validated or Pending Dependency (the check ran; it need not have passed), and stays open on Not Run or Blocked. It is not an implementation task.
- `node .specify/extensions/link-qc/scripts/plan-state.mjs` decides what is current. A result is kept while the test case, the spec text of the requirements it cites and its dependency status are unchanged; only what changed is validated and automated again. State: `Testing/Manual_Test/{spec-name}/plan-state.json`.
- A change of the approved scope (test case added, removed or changed; grid, coverage or consent row) makes a new plan revision that needs the reviewer's approval. Results, evidence and corrected labels do not.
- A smoke TC that needs another spec declares it in `External dependency` (PENDING, MOCKED or AVAILABLE). PENDING and MOCKED cases have a record in `Testing/Blocked_Smoke_TCs/`; the plan of the feature they wait for collects them. They run once, under their original spec. A mocked run is never reported as passed.
- Data changes by the smoke run are allowed only when row E3 of the plan says so.

End-to-end tests run with `npx playwright test` from `Testing/Smoke_automation`.
