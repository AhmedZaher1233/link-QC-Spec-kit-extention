# link-qc — Link QC testing extension for Spec Kit

Adds the DEV-phase testing track to the standard Spec Kit flow (`/speckit-plan` → `/speckit-tasks` → `/speckit-implement`) in any Spec Kit project that uses Claude Code.

It supports the development team; it is not the QC lifecycle. The DEV phase has one human step, the review and approval of the testing plan. Developer smoke tests are early feedback. The QC phase is separate: it starts from the DEV handover and the approved high-level grid, writes and runs its own test cases in its own files, and gives the final sign-off.

| Spec Kit step | Hook | Step | What happens |
|---|---|---|---|
| after `/speckit-plan` (first plan and every replan) | `after_plan` | `test-plan` | Creates the `Testing/` structure, then the `playwright-test-planner` agent writes `Testing/Manual_Test/{spec-name}/Testing_plans.md`: high-level grid of every scenario, detailed smoke test cases, test data, cross-spec dependencies, and the unit / integration coverage rows from the form validation checklist. On a replan it revises the plan and writes the replan impact; it also collects the blocked smoke TCs of other specs that this feature unblocks |
| before `/speckit-tasks` | `before_tasks` | `test-tasks` | Hands `/speckit-tasks` the unit and integration test tasks for the form validation points of the plan (`planned` and `not covered` rows), and one smoke check task per user story that runs `smoke-validate` and `smoke-automate` for that story when it is built. Fix-retest, handover and QC work never become tasks |
| plan review | none (human) | — | **The one approval of the DEV phase**: the plan reviewer sets `Status: APPROVED`. Needed again only when a replan changes the approved scope |
| plan review, and again after development | none (manual) | `/form-validation-check` | The reviewer of the testing plan runs it by hand: it lists the form validation points that unit and integration tests must cover and records the uncovered ones as findings. Development is done only when none is open |
| after `/speckit-implement` | `after_implement` 1 | `smoke-validate` | Live validation with playwright-cli of the smoke test cases that are new or changed |
| | `after_implement` 2 | `smoke-automate` | Playwright automation, Page Object Model, under `Testing/Smoke_automation`, of the test cases with no current PASS |
| | `after_implement` 3 | `smoke-fix-retest` | Fixes implementation defects, appends the fix impact to `Impact_analysis.md`, re-runs the impacted smoke TCs |
| | `after_implement` 4 | `handover` | Writes `Handover.md`: result of every smoke TC, open defects, what is left for QC |

The six hooks are mandatory (`optional: false`): they run automatically and none of them asks for an approval. No hook runs `/form-validation-check`.

## Task and hook at the same time

Smoke validation and smoke automation are in the task list and are hooks. The task of a user story (marked "(link-qc smoke)", last in its phase) runs the two steps for that story as soon as `/speckit-implement` has built it, which gives feedback per story instead of at the end. The `after_implement` hooks then run the same steps for whatever has no current result: a test case the task already checked is skipped, one the task could not run (plan not approved, application down) is picked up. A smoke check task is `[X]` when each of its test cases has a result of Passed, Failed, Mocked / Partially Validated or Pending Dependency; it records that the check ran, not that it passed.

## No new Spec Kit skills

The extension adds no `speckit-*` skill and changes no Spec Kit core skill, so the Spec Kit command list stays as shipped. Each step is a file, `.specify/extensions/link-qc/commands/<step>.md`. The hook entry in `.specify/extensions.yml` and the CLAUDE.md section both tell Claude to read that file when a Spec Kit skill emits `EXECUTE_COMMAND: speckit.link-qc.<step>`. To run a step by hand, ask for it by name ("run the link-qc smoke-validate step").

A project that prefers slash commands installs with `--register-commands`: the steps are then also registered as `/speckit-link-qc-*` skills.

## How runs stay small

`scripts/plan-state.mjs` decides what is current. For each smoke test case it keeps three values: the hash of the test case (the automation engine's `tc-hash.mjs`), the hash of the spec text of the requirements it cites, and its dependency status. A live validation or an automation result is kept while all three are unchanged.

| Event | Effect |
|---|---|
| Replan adds a requirement | The new test case is added; only it is validated and automated |
| Replan removes a requirement | Its test case leaves the scope; its results are archived in `plan-state.json`; nothing else runs |
| Replan changes expected behaviour | That test case is marked stale in the plan and runs again |
| Replan changes nothing a test case cites | Nothing runs |
| The live validation corrects a label | Automation of that test case runs again; the approval is untouched |

A change of the approved scope makes plan revision R{n}, which the reviewer approves once. `node scripts/selftest-plan-state.mjs` walks these scenarios in a throw-away project.

## Smoke TCs that need another spec

A smoke test case declares it in its `External dependency` field: `{source} | {what is needed} | PENDING, MOCKED or AVAILABLE | {note}`.

- **PENDING**: it cannot run and cannot be mocked. It is recorded in `Testing/Blocked_Smoke_TCs/`.
- **MOCKED**: the automation runs it against a route fixture. It is reported as "Mocked / Partially Validated", never as passed, and also has a queue record.
- When the plan of the other feature is written, the related records are taken into its "Other Spec Smoke TCs" section. After that feature is implemented the test case runs once, under its original spec, and its record is closed as RESOLVED with its history.

## Requirements

- A Spec Kit project (`.specify/` exists) with the Claude Code integration. Built and tested on Spec Kit 1.4.0, skills mode.
- Node.js 18 or later (installer and the automation skill).
- PowerShell: Windows PowerShell 5.1 or PowerShell 7+ (`setup-testing.ps1`).
- For the live steps: `playwright-cli`, and `@playwright/test` + TypeScript in the project.

## Install

Repository: <https://github.com/AhmedZaher1233/link-QC-Spec-kit-extention>

**From GitHub, nothing to clone.** Run from the root of the target project (the folder that contains `.specify/`):

```bash
npx github:AhmedZaher1233/link-QC-Spec-kit-extention
```

To install into another folder, or to pass options, add them after the repository:

```bash
npx github:AhmedZaher1233/link-QC-Spec-kit-extention path/to/project --dry-run
```

**From a local clone:**

```bash
git clone https://github.com/AhmedZaher1233/link-QC-Spec-kit-extention.git
node link-QC-Spec-kit-extention/bin/install.mjs path/to/project
```

**Many projects at once (PowerShell):**

```powershell
"D:\work\project-a", "D:\work\project-b" | ForEach-Object { node D:\link-QC-Spec-kit-extention\bin\install.mjs $_ }
```

Then restart Claude Code in the project.

### Options

| Option | Effect |
|---|---|
| `--dry-run` | Show what would change, write nothing |
| `--register-commands` | Also register the steps as `/speckit-link-qc-*` skills (default: not registered; the hooks read the step files) |
| `--constitution` | Also append the testing rules to `.specify/memory/constitution.md` (off by default: a constitution is amended on purpose; bump its version yourself) |
| `--no-claude-md` | Do not add the testing workflow section to `CLAUDE.md` |
| `--no-mcp` | Do not add the `playwright-test` server to `.mcp.json` |
| `--uninstall` | Remove the extension |

Running the installer again upgrades in place. It is idempotent.

### With the Spec Kit CLI

The repository is laid out as a Spec Kit extension (`extension.yml`, `commands/`), so the CLI can register the commands and hooks:

```bash
specify extension add link-qc --from https://github.com/AhmedZaher1233/link-QC-Spec-kit-extention/archive/refs/heads/main.zip
```

The CLI does not install Claude skills, agents or the MCP server, so run the installer afterwards as well (it replaces the CLI's hook entries with its own, no duplicates). This path was not tested; the installer path above was.

## What is installed

| Path in the project | Content |
|---|---|
| `.specify/extensions/link-qc/` | Only what the project reads at run time: `extension.yml`, `commands/`, `templates/` (testing plan, handover), `scripts/` (`plan-state.mjs`, `powershell/setup-testing.ps1`) and `.installed.json` (the install record). `README.md`, `CHANGELOG.md`, `docs/`, `bin/` and the self-test stay in this repository |
| `.specify/extensions.yml` | 6 hook entries with `extension: link-qc`, each naming its step file; everything else in the file is left as it is |
| `.claude/skills/speckit-link-qc-*/` | Nothing by default. Only with `--register-commands`: the steps as Claude skills |
| `.claude/skills/form-validation-check/` | Manual form validation check skill with its `checklist.md` |
| `.claude/skills/link-qc-3c-validate-manual-test-cases-cli-lite/` | Live validation skill |
| `.claude/skills/link-qc-5c-test-run-automation-lite/` | Automation skill with its engine |
| `.claude/agents/playwright-test-{planner,generator,healer}.md` | Playwright agents. An existing different file is kept as `*.md.bak` |
| `.mcp.json` | `playwright-test` server, only when missing |
| `CLAUDE.md` | A marked section describing the workflow, only when the file exists |

Created later, per feature, by `setup-testing.ps1`:

```
Testing/
  qa-manifest.json
  Manual_Test/<spec-name>/Testing_plans.md      the plan (DEV approval baseline)
                          plan-state.json       what was approved, validated and automated
                          Impact_analysis.md    after a replan or a fix
                          Handover.md           after implementation
  Smoke_automation/  pages/ tests/ helpers/ fixtures/
  Blocked_Smoke_TCs/ <spec-name>--TC-NN.md      shared queue of cross-spec blocked smoke TCs
```

## Customising

- Templates: copy `.specify/extensions/link-qc/templates/testing-plan-template.md` (or `handover-template.md`) to `.specify/templates/overrides/` and edit the copy. The override wins and survives upgrades. Keep the header lines, the field names and the section titles of the testing plan: `plan-state.mjs` and the skills read them.
- Turn a hook off: set `enabled: false` on its entry in `.specify/extensions.yml`. An upgrade rewrites the link-qc entries, so set it again afterwards.
- `claude/seed.spec.ts` is the Playwright agents' seed test. Copy it into the project only if you use the planner in live mode or the generator agent.

## Uninstall

```bash
node link-QC-Spec-kit-extention/bin/install.mjs path/to/project --uninstall
```

Removes the extension folder, its skills, hooks and marked sections. Keeps the Playwright agents, the `.mcp.json` entry and `Testing/`.

## Migrating a project that already has the hand-made setup

A project that got these hooks by hand (the DS-MOSS Care SpecKit repository this extension was extracted from) should remove the old copies after installing, otherwise each step runs twice:

- in `.specify/extensions.yml`: the old `after_plan` and `after_implement` entries whose `command` is `playwright-test-planner`, `link-qc-3c-validate-manual-test-cases-cli-lite` or `link-qc-5c-test-run-automation-lite`;
- `.specify/scripts/powershell/setup-testing.ps1` and `.specify/templates/testing-plan-template.md`.

The installer never touches those. It does replace the three skills of the same name under `.claude/skills/` with its own copies.

## Repository layout

```
extension.yml            Spec Kit extension manifest (commands, hooks)
commands/                The six steps (read by the hooks; not registered as skills by default)
templates/               testing-plan-template.md, handover-template.md
scripts/                 plan-state.mjs, selftest-plan-state.mjs
scripts/powershell/      setup-testing.ps1
claude/skills/           form-validation-check, link-qc-3c… and link-qc-5c… skills
claude/agents/           Playwright planner, generator, healer agents
claude/seed.spec.ts      Seed test of the Playwright agents
docs/                    CLAUDE.md section, constitution amendment
reference/               Source spreadsheets of the form validation checklist
bin/install.mjs          Installer / uninstaller
```

## Releasing a new version

1. Change the content, then raise `version` in `extension.yml` and `package.json` and add a `CHANGELOG.md` entry.
2. Tag it (`git tag v1.1.0 && git push --tags`).
3. Projects upgrade by running the install command again.
