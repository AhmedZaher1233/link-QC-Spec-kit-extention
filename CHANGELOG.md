# Changelog

## 2.0.0 — 2026-12-16

Two documents per feature: the smoke TCs and, with automated smoke, the handover. Owned by the developer, no review step; automation is optional; the smoke fails on function only. Everything the flow does not use is removed, and an install adds nothing that Spec Kit or Playwright already provides. Breaking: files move from `Testing/` to `qc/` (README, "Upgrading a project from 1.x").

- **Smoke TCs, not a testing plan.** The planner writes `qc/{spec-name}/Smoke_TCs.md` (template `smoke-tcs-template.md`, replaces `testing-plan-template.md`): smoke test cases, test data, cross-spec dependencies. No high-level grid, no unit / integration coverage rows. "## Open Questions" only when a smoke TC has one.
- **No review step.** The file is owned by the developer who runs `/speckit-plan`. The `Status`, `Approval`, `Plan revision` and `QC sign-off` lines, the `NOT_APPROVED` gate and the plan approval guard hook (`guard-plan-approval.mjs`) are removed; an upgrade removes the guard from `.claude/settings.json`. A change of the smoke TCs becomes the next revision on its own.
- **Optional automation.** New header line `Automate Smoke TCs: true | false` (default `true`). `true`: `test-tasks` adds the **QC phase** as the last phase of `tasks.md` (set up `qc/automation`, then live validation and smoke automation per user story, marked "(link-qc qc)"); it is the only end-to-end task set of the stories. `false`: no QC task; `smoke-validate`, `smoke-automate`, `smoke-fix-retest` and `handover` report SKIPPED (gate `MANUAL`); there is no handover.
- **One handover, no other file.** `qc/{spec-name}/Handover.md` is the single record of a feature's smoke testing. The live validation and the smoke automation write their findings to its "Potential Bugs" and "Open findings"; fix-retest adds a row per fix to "Fixes and retests"; the `handover` step fills the rest and never deletes those entries. `Bug_report.md`, `Impact_analysis.md`, `qc/{spec-name}/evidence/`, `qc/project-learning.md` and the template `bug-report-template.md` are gone. Screenshots of potential bugs go to `qc/automation/screenshots/{spec-name}/validation/`.
- **`qc/` at the repository root.** `qc/{spec-name}/Smoke_TCs.md`, `Handover.md` and the hidden state `.smoke-state.json`; with automated smoke also `qc/automation/` (Page Object Model) and `qc/qa-manifest.json`. Nothing of the automation is created at plan time.
- **State script.** `plan-state.mjs` → `smoke-state.mjs`: gates `NO_SMOKE_TCS`, `UNFILLED`, `MANUAL`, `READY`; payload `automate`, `revision`, `smokeTcs`, `ownerSmokeTcs`; `handover` gives `handoverNeeded`, `pickedUpBy` and `stillToRun`. New `init [--automation]`: creates the smoke TCs file from its template and, for automated smoke, the automation folders, the wording helper and the manifest; it replaces `setup-testing.ps1`, so no PowerShell is needed and the feature is resolved in one place. `planChanged`: `plan.md` changed since the smoke TCs were last planned ("dependencies only" replan). The switch line is also read as a list bullet; a missing line is `true` with a warning.
- **Cross-spec queue without files.** `qc/Blocked_Smoke_TCs/` is gone. A PENDING or MOCKED test case is in the queue from its `External dependency` field alone; the spec that lists it (`{spec}/{TC}`) under "Other Spec Smoke TCs" has picked it up. `queue` is a read-only listing; `--take` and `--return` are removed.
- **The smoke fails on function only.** A test case fails only when a step cannot be done or the outcome of its Expected Result does not happen. Wording, label, message, format and layout differences are non-functional potential bugs and never fail the smoke. The automation checks wording with the shipped helper `softText()` (`templates/automation/soft-text.ts` → `qc/automation/helpers/soft-text.ts`): a difference is a `potential-bug` annotation on a passing test and a line of `qc/automation/reports/potential-bugs.jsonl`, which `smoke-automate` logs in the handover. Fix-retest fixes functional defects only. No link-qc step requires a unit test.
- **Removed, not used by the flow.** The skills `form-validation-check` and `link-qc-scenario-design` (its recipe is now in the planner agent), the agent `link-qc-reviewer`, the checklists (form validation, smoke review, profile), the rule `link-qc-review.md`, `docs/constitution-amendment.md`, `claude/seed.spec.ts`, the Playwright generator and healer agents, the spreadsheets, and the dead engine script `profile-run.mjs`.
- **Agent.** `playwright-test-planner` → `link-qc-smoke-planner`: plans from documents only (no MCP tool), under a name Playwright's own `init-agents` never writes.
- **Installer: nothing duplicated.** It no longer writes `.mcp.json`, `principles.md`, the rules into the constitution, or `speckit-*` copies of the steps (`--register-commands`, `--no-mcp` are accepted and ignored). Skills are installed without their self-test, fixtures and maintainer notes (81 files instead of 158). An upgrade reads the previous install record and removes what is no longer shipped: retired skills, agents (a `.bak` is put back), rules, checklists, registered steps and a marked constitution section; what it cannot own is named, not touched.
- **Constitution: a reference, not a copy.** The installer writes one marked section into `.specify/memory/constitution.md` (`docs/constitution-snippet.md`): it names the step files and the two rule files, adds no principle and repeats no rule, so the Constitution Check of `/speckit-plan` and `/speckit-analyze` can see the smoke rules. On by default (`--no-constitution` leaves it out); a 1.x section is replaced by it; uninstall removes it and leaves the rest of the file byte for byte.
- **`playwright-cli`: checked early, installed only on request.** New `smoke-state.mjs tools [--install]`: reports whether `playwright-cli` is there and, when it is missing, the command (`npm install -g @playwright/cli@latest`). It runs at install, in `test-tasks` (before `/speckit-tasks`) and in the QC setup task; nothing is installed unless `--tools` is given to the installer or the step. `playwright-cli install` (its workspace set-up) is never run. The BLOCKED message of the live validation names the command.
- **Automation skill (5c).** Reads `qc/qa-manifest.json` first, then `Testing/qa-manifest.json`; finds an existing `qc/automation`; a document with no `Status:` line runs with no approval question. For `qc/{spec-name}/Smoke_TCs.md` the reports are named after the spec folder and `specs/{spec-name}/spec.md` is found as the document's spec; `Status: NOT APPROVED` is no longer read as approved. Skills 3c and 5c are described as steps of the extension, without general trigger phrases. Engine manifest re-recorded.
- **Self-tests.** `selftest-extension.mjs` installs over a simulated 1.5.1 project and checks that every added file is the extension's own, that no Spec Kit or project file changes, and that a second install adds nothing; it then runs the installed `smoke-state.mjs init`. The tool check runs against a fake `playwright-cli` and `npm`, so a test never installs anything on the machine.
- `.mcp.json` of this repository (personal MCP configuration) is ignored by git.

## 1.7.0 — 2026-12-03

What the live validation finds goes to a bug report, not into the testing plan.

- **Bug report** (new): `Testing/Manual_Test/{spec-name}/Bug_report.md`, from `templates/bug-report-template.md`. The live validation (skill 3c) creates it the first time it has something to report and writes there the Potential Bugs (`PB-{n}`, now with the requirement), the Enhancement Log and the Open Findings.
- **Testing plan template.** The sections "Enhancement Log", "Potential Bugs" and "Open Findings for the Human Reviewer" are removed. The plan keeps the Validation state and evidence stamp of each test case, its header counts, the test data statuses and "Open Questions".
- **Existing plans.** A plan written by an earlier version still has the three sections: the next live validation moves their entries to the bug report and deletes them from the plan. This does not change the approved plan.
- `smoke-validate`, `handover`, the handover template and the testing plan rule follow: open defects are read from `Bug_report.md` and from the automation bug report. The bug report of the smoke automation (`BUG-REPORT-{feature}.md`) is unchanged.
- A testing plan template override still has the removed sections: delete them from the override.

## 1.6.0 — 2026-12-02

Each kind of guidance has one home: principles, rules, checklists, skills, agents, and tooling for what a tool can check.

- **Principles.** `docs/constitution-amendment.md` is now seven short, checkable principles with a precedence line: they win over the step files, skills, agents, rules, checklists and the `CLAUDE.md` section. With `--constitution` they go into the constitution; otherwise the installer writes them to `.specify/extensions/link-qc/principles.md`, so a project always has them in exactly one place. A constitution that already carries the link-qc section is kept current on every install.
- **CLAUDE.md section.** Shortened to the step table and pointers; it no longer repeats the rules of the steps.
- **Rules** (new, `.claude/rules/`): `link-qc-smoke-automation.md` for `Testing/Smoke_automation/**/*.ts`, `link-qc-testing-plan.md` for the testing plans, and `link-qc-review.md`, a pointer to the review checklist for edits made outside a link-qc step.
- **Checklists** (new, `.claude/checklists/`): `link-qc-smoke-review.md` (conditional review items) and `link-qc-profile.md` (the project's decisions; created once, never overwritten, kept on uninstall). The form validation checklist moved from `.claude/skills/form-validation-check/checklist.md` to `.claude/checklists/link-qc-form-validation.md`; each group has an "Applies when" condition and skipped groups are reported with their reason. A testing plan template override that names the old path must be updated.
- **Agents.** New `link-qc-reviewer`: read-only (`Read, Grep, Glob`), run by hand. `playwright-test-planner` is thin: its scenario design recipe is the internal skill `link-qc-scenario-design`, read by path.
- **Skill 3c.** The write-back formats moved to `references/write-back.md`; `SKILL.md` went from 228 to 174 lines. No behaviour changed.
- **Plan approval guard** (new): a Claude Code `PreToolUse` hook in `.claude/settings.json` (`scripts/guard-plan-approval.mjs`). An edit that sets `Status: APPROVED` on a testing plan asks the user to confirm. `--no-guard` leaves it out.
- **Tooling.** `npm test` runs the three self-tests: `plan-state`, the Lite engine, and the new `scripts/selftest-extension.mjs` (structure of the tiers, the guard hook, the installer on a throw-away project). `.github/workflows/ci.yml` runs it on push and pull request.

## 1.5.1 — 2026-12-01

The installed folder holds only what a project reads at run time.

- The installer copies `extension.yml`, `commands/`, `templates/` and `scripts/` (without `selftest-*.mjs`) to `.specify/extensions/link-qc/`. `README.md`, `CHANGELOG.md`, `docs/` and `bin/` are no longer copied: the two `docs/` texts are already merged into `CLAUDE.md` and the constitution, and the installer always runs from this repository.
- An upgrade removes those files from a project that has them. No step, skill, hook or template changed.

## 1.5.0 — 2026-11-30

Smoke validation and smoke automation are a task and a hook at the same time.

- The `test-tasks` step also requests one **smoke check task per user story**, last in that story's phase and marked "(link-qc smoke)": it runs the `smoke-validate` and `smoke-automate` steps for the smoke test cases of that story as soon as the story is built.
- The same two steps still run as `after_implement` hooks. Because they keep every current result, a test case the task already checked is not run again by the hook; the hook covers whatever a task could not run.
- A smoke check task is `[X]` when each of its test cases is Passed, Failed, Mocked / Partially Validated or Pending Dependency: it records that the check ran, not that it passed. Not Run or Blocked keeps it open. `smoke-automate` sets that checkbox; it is the only thing the smoke steps may change in `tasks.md`.
- A "(link-qc smoke)" task is not an implementation task and never keeps its own story "not finished".
- Fix and retest, the handover and QC work still never become tasks.

## 1.4.0 — 2026-11-30

The form validation points of the testing plan become test tasks.

- New step `test-tasks` and hook `before_tasks` (`speckit.link-qc.test-tasks`). Before `/speckit-tasks` writes the task list, the step reads the "Unit and Integration Test Coverage" section of the testing plan and hands over one test task per form element, level and place for every row that is `planned` or `not covered`, each naming its Check ids. It edits no file and never blocks task generation.
- This brings back the idea of the 1.0.0 `before_tasks` hook that 1.1.0 removed. `/form-validation-check` stays manual: it now confirms tests that have a task, instead of finding them missing after development.
- Smoke, end-to-end and QC work still never become tasks. The extension has 6 hooks and 6 steps.

## 1.3.0 — 2026-11-30

The extension no longer adds Spec Kit skills: the project's skill list stays as Spec Kit ships it.

- The five steps (`test-plan`, `smoke-validate`, `smoke-automate`, `smoke-fix-retest`, `handover`) are files under `.specify/extensions/link-qc/commands/`. The installer no longer registers them as `speckit-link-qc-*` skills, and an upgrade removes the ones 1.2.0 registered.
- Each hook entry the installer writes carries the instruction to read its step file, and the CLAUDE.md section states the rule once: `EXECUTE_COMMAND: speckit.link-qc.<step>` means "read `commands/<step>.md` and follow it". Nothing in the Spec Kit core skills is changed.
- `--register-commands` brings the `/speckit-link-qc-*` skills back for a project that wants slash commands.
- The step files, templates and `plan-state.mjs` name the steps ("the link-qc `test-plan` step") instead of slash commands. No behaviour of the steps changed.

## 1.2.0 — 2026-11-30

The extension now covers the DEV phase only, explicitly: one human approval, change-aware runs, a handover to QC.

- **One approval.** `Status: APPROVED` on the testing plan is the DEV plan approval, given once by the plan reviewer. Live validation and smoke runs write results, evidence and corrected labels into the approved plan without changing it; no command asks for an approval. Only a change of the approved scope (test case added, removed or changed; grid, coverage or consent row) makes a new plan revision that waits for approval. `QC sign-off` is a separate header line, written only by the QC phase.
- **`scripts/plan-state.mjs`** (new, with `selftest-plan-state.mjs`): the one place that decides what is current. It reuses the automation engine's `tc-hash.mjs` for the test case and hashes the spec text of the requirements each test case cites. Commands: `sync`, `record`, `queue`, `handover`. State in `Testing/Manual_Test/{spec-name}/plan-state.json`.
- **Replan.** `/speckit-link-qc-test-plan` no longer skips an existing plan: when the spec changed it revises the plan in place, and `plan-state.mjs` writes the "Replan impact" section of `Impact_analysis.md` (added, removed, modified, unchanged) and marks every outdated validation as stale.
- **Change-aware validator and automation.** `/speckit-link-qc-smoke-validate` and `/speckit-link-qc-smoke-automate` run only the test cases that are new, changed, or whose requirement text changed; other results and evidence are kept. The validation skill takes `--tcs`, records what it validated, and no longer sets an approved plan back to review.
- **Cross-spec dependencies.** New test case field `External dependency` (PENDING, MOCKED, AVAILABLE), plan sections "Cross-Spec Dependencies" and "Other Spec Smoke TCs", shared queue `Testing/Blocked_Smoke_TCs/`. A blocked test case is collected by the plan of the feature it waits for and runs once, under its original spec. A mocked run is reported as "Mocked / Partially Validated".
- **Handover.** New command and `after_implement` hook `speckit.link-qc.handover` writes `Handover.md` from `templates/handover-template.md`. The extension now has 5 hooks and 5 commands.
- Data changes by the smoke run are answered by row E3 of the plan (approved with it), not asked per run. A smoke retest whose fix is not deployed is reported as pending instead of stopping the flow. Smoke steps run per finished user story.
- Constitution text and CLAUDE.md section follow the new flow.

## 1.1.0 — 2026-11-29

Form validation is now a manual check instead of two hooks.

- Added the `form-validation-check` skill (run by hand by the reviewer of the testing plan, in the plan review step and again after development). Its `checklist.md` replaces `templates/form-validation-checklist.md`.
- Removed the `before_tasks` hook and command `speckit.link-qc.test-tasks`, and the `after_implement` hook and command `speckit.link-qc.form-coverage`. The extension now has 4 hooks and 4 commands.
- Testing plan template, `test-plan` command, CLAUDE.md section and constitution text follow the new flow.
- Installer: an upgrade removes commands that the new version no longer has.

## 1.0.0 — 2026-11-29

First release, extracted from the DS-MOSS Care SpecKit repository.

- Hooks: `after_plan` (testing plan), `before_tasks` (form validation test tasks), `after_implement` (form coverage, live smoke validation, smoke automation, fix and retest).
- Six commands `speckit.link-qc.*`.
- Templates: testing plan, form validation checklist.
- `setup-testing.ps1`, now self-contained (no dependency on the Spec Kit core scripts).
- Skills `link-qc-3c-validate-manual-test-cases-cli-lite` and `link-qc-5c-test-run-automation-lite` 1.10.0; Playwright planner, generator and healer agents.
- Installer `bin/install.mjs` (install, upgrade, uninstall, dry run).
