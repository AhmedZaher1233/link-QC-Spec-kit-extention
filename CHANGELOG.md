# Changelog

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
