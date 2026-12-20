# link-qc — Link QC smoke testing extension for Spec Kit

Adds DEV-phase smoke testing to the standard Spec Kit flow (`/speckit-plan` → `/speckit-tasks` → `/speckit-implement`) in any Spec Kit project that uses Claude Code.

It supports the development team; it is not the QC lifecycle. A feature gets **two documents and no other**:

| Document | Written | Holds |
|---|---|---|
| `qc/{spec-name}/Smoke_TCs.md` | always, by `/speckit-plan` | The smoke test cases, their test data, the cross-spec dependencies and the line `Automate Smoke TCs: true \| false`. Owned by the developer; no review or approval step |
| `qc/{spec-name}/Handover.md` | only when `Automate Smoke TCs` is `true` | The result of every smoke TC, the potential bugs, the fixes and their retests, and what is left for the QC phase |

The QC phase is separate: it writes and runs its own test cases in its own files and gives the final sign-off.

| Spec Kit step | Hook | Step | What happens |
|---|---|---|---|
| after `/speckit-plan` (first plan and every replan) | `after_plan` | `test-plan` | The `link-qc-smoke-planner` agent writes `qc/{spec-name}/Smoke_TCs.md`: 3 to 7 smoke test cases (main success path of each P1 story). On a replan it revises the file; it also picks up the waiting smoke TCs of other specs that this feature unblocks |
| before `/speckit-tasks` | `before_tasks` | `test-tasks` | **`Automate Smoke TCs: true`**: hands `/speckit-tasks` the **QC phase**, the last phase of `tasks.md`: a setup task for `qc/automation`, then per user story a live validation task and a smoke automation task (marked "(link-qc qc)"). It is the only end-to-end task set of the stories. **`false`**: adds nothing |
| during `/speckit-implement` | (QC tasks) | `smoke-automate` setup, `smoke-validate`, `smoke-automate` | The QC phase builds `qc/automation` (Page Object Model, Playwright config) and validates and automates each story's smoke TCs |
| after `/speckit-implement` | `after_implement` 1, 2 | `smoke-validate`, `smoke-automate` | Catch-up for whatever has no current result (a replan added a test case, a task could not run). Nothing runs twice |
| | `after_implement` 3 | `smoke-fix-retest` | Fixes functional defects, logs the impact of each fix in the handover, re-runs the impacted smoke TCs |
| | `after_implement` 4 | `handover` | Completes `qc/{spec-name}/Handover.md` |

With `Automate Smoke TCs: false` (manual smoke) the developer runs the smoke TCs by hand: no QC task is added, the four `after_implement` steps report "SKIPPED" and stop, and **there is no handover**. Spec Kit hooks cannot be conditional, so they stay registered and skip themselves.

## What a project gets under `qc/`

```
qc/                                  at the repository root, next to the source folders
  <spec-name>/Smoke_TCs.md           always
  <spec-name>/Handover.md            only when Automate Smoke TCs is true
  <spec-name>/.smoke-state.json      hidden; what the script remembers (which test case changed, which result is current)
  qa-manifest.json                   only with automated smoke: tells the automation skill where the automation lives
  automation/                        only with automated smoke: pages/ tests/ helpers/ fixtures/ (Page Object Model)
                                     and the run output of the automation skill (reports/, screenshots/, logs)
```

There is no bug report file, no impact analysis file, no blocked queue folder and no learning file. A manual-smoke feature has its `Smoke_TCs.md` and the hidden state, nothing else.

The run output under `qc/automation/reports/{spec-name}/` (run report, automation bug report, run state) belongs to the automation skill: its gates read it. The handover summarises it, so nobody has to open it.

## The smoke fails on function only

A smoke test case fails only when the function does not work: a step cannot be done, or the outcome of its Expected Result does not happen (not saved, wrong state or data, wrong page, blocking error). When the function works but a text, label, message, format or layout differs from the spec, the test case **passes** and the difference is a **non-functional potential bug** (`Kind: non-functional` under "Potential Bugs" of `Handover.md`). The automation checks wording with the shipped helper `qc/automation/helpers/soft-text.ts`: a difference is a `potential-bug` annotation on a passing test, and the `smoke-automate` step logs it in the handover. Fix-retest fixes functional defects only.

No link-qc step requires a unit or integration test, and no task is added for one.

## QC task and hook at the same time

Smoke validation and smoke automation are QC tasks and hooks. `/speckit-implement` runs the QC phase last, after every story is built. The `after_implement` hooks then run the same steps for whatever has no current result: a test case a task already checked is skipped, one the task could not run (application down) is picked up. A QC task is `[X]` when its step ran; it records that the check ran, not that it passed. With manual smoke a QC task left from earlier is closed as "skipped: manual smoke".

## How runs stay small

`scripts/smoke-state.mjs` decides what is current. For each smoke test case it keeps three values: the hash of the test case (the automation engine's `tc-hash.mjs`), the hash of the spec text of the requirements it cites, and its dependency status. A live validation or an automation result is kept while all three are unchanged.

| Event | Effect |
|---|---|
| Replan adds a requirement | The new test case is added; only it is validated and automated |
| Replan removes a requirement | Its test case leaves the scope; its results are archived in the state; nothing else runs |
| Replan changes expected behaviour | That test case is marked stale in the smoke TCs file and runs again |
| Replan changes only `plan.md` | Only the dependency fields are revised |
| Replan changes nothing a test case cites | Nothing runs |
| The live validation corrects a label | Automation of that test case runs again; it is not a new revision |

A change of the smoke TCs becomes revision R{n} on its own; nobody approves it. What a replan makes run again is reported by the `test-plan` step and listed under "Changes that still need a run" of the handover.

## Smoke TCs that need another spec

A smoke test case declares it in its `External dependency` field: `{source} | {what is needed} | PENDING, MOCKED or AVAILABLE | {note}`.

- **PENDING**: it cannot run and cannot be mocked. **MOCKED**: the automation runs it against a route fixture; it is reported as "Mocked / Partially Validated", never as passed.
- Nothing is stored for this: the queue is read from the smoke TCs files. `node .specify/extensions/link-qc/scripts/smoke-state.mjs queue` lists every waiting test case.
- When the smoke TCs of the other feature are written, the related test cases get a row (`{original spec}/{TC id}`) in its "Other Spec Smoke TCs" section. That row is the pick-up. After that feature is implemented the test case runs once, under its original spec.

## Nothing duplicated in the project

The installer adds only its own files, all named after the extension, and nothing that Spec Kit or Playwright already provides:

| Path in the project | Content |
|---|---|
| `.specify/extensions/link-qc/` | `extension.yml`, `commands/` (the six steps), `templates/` (smoke TCs, handover, `automation/soft-text.ts`), `scripts/smoke-state.mjs`, `.installed.json` (the install record) |
| `.specify/extensions.yml` | 6 hook entries with `extension: link-qc`, each naming its step file; everything else in the file is left as it is |
| `.claude/skills/link-qc-3c-validate-manual-test-cases-cli-lite/` | Live validation skill (run only by the `smoke-validate` step) |
| `.claude/skills/link-qc-5c-test-run-automation-lite/` | Automation skill with its engine, without its self-test and test fixtures |
| `.claude/agents/link-qc-smoke-planner.md` | The agent that writes the smoke TCs |
| `.claude/rules/link-qc-*.md` | Two path-scoped rules: smoke automation code, smoke TCs |
| `CLAUDE.md` | One marked section, a short pointer, only when the file exists |
| `.specify/memory/constitution.md` | One marked section, a reference: it names the step files and the two rule files and repeats no rule, so the Constitution Check of `/speckit-plan` and `/speckit-analyze` can see them. Only when the file exists; `--no-constitution` leaves it out |

It does **not** write: a Spec Kit template, script, skill or command; a `speckit-*` copy of its steps; a rule or principle in the constitution; `.mcp.json`; an agent with the name of a Playwright agent. It installs no tool unless `--tools` is given. Feature resolution, the project set-up and the state live in one Node script, so no PowerShell or bash script is installed.

Install with the installer only. `specify extension add` would register the six steps a second time as skills.

## Requirements

- A Spec Kit project (`.specify/` exists) with the Claude Code integration. Built and tested on Spec Kit 1.4.0, skills mode.
- Node.js 18 or later. Nothing else to run the steps.
- For the live steps: `playwright-cli`, and `@playwright/test` + TypeScript in the project.

`playwright-cli` is a tool of the machine, so it is never installed on its own. It is checked three times before it is needed: by the installer, by the `test-tasks` step (before `/speckit-tasks`) and by the QC setup task. When it is missing each of them prints the command, `npm install -g @playwright/cli@latest`. To have it installed for you, pass `--tools` to the installer or to one of those steps, or run `node .specify/extensions/link-qc/scripts/smoke-state.mjs tools --install`. `@playwright/test` is added to the project by the QC setup task when it is missing.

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

Then restart Claude Code in the project.

| Option | Effect |
|---|---|
| `--dry-run` | Show what would change, write nothing |
| `--tools` | Install `playwright-cli` when it is missing (`npm install -g @playwright/cli@latest`). Without it nothing is installed: a missing tool is reported with the command |
| `--no-claude-md` | Do not add the smoke testing section to `CLAUDE.md` |
| `--no-constitution` | Do not add the reference section to the constitution (and remove it when it is there) |
| `--uninstall` | Remove the extension |

Running the installer again upgrades in place: it refreshes its own files and adds nothing new. The options of earlier versions (`--register-commands`, `--no-mcp`, `--no-guard`) are accepted and do nothing; `--constitution` is now the default.

The constitution section is the installer's only text in a Spec Kit file. It adds no principle and does not touch the version line: bump the version yourself if your governance rules ask for it. `/speckit-constitution` rewrites the file and may drop the section; run the installer again to put it back.

## Customising

- Templates: copy `.specify/extensions/link-qc/templates/smoke-tcs-template.md` (or `handover-template.md`) to `.specify/templates/overrides/` and edit the copy. The override wins and survives upgrades. Keep the header lines, the field names and the section titles: `smoke-state.mjs` and the steps read them.
- Manual smoke for one feature: set `**Automate Smoke TCs:** false` in `qc/{spec-name}/Smoke_TCs.md`.
- Turn a hook off: set `enabled: false` on its entry in `.specify/extensions.yml`. An upgrade rewrites the link-qc entries, so set it again afterwards.

## Uninstall

```bash
node link-QC-Spec-kit-extention/bin/install.mjs path/to/project --uninstall
```

Removes the extension folder, its skills, agent, rules, Spec Kit hooks, the `CLAUDE.md` section and the constitution section (the rest of both files is left byte for byte). Keeps `qc/` and `playwright-cli`.

## Upgrading a project from 1.x

Run the installer again. It reads what the earlier version recorded and removes what this version no longer ships:

- the skills `form-validation-check` and `link-qc-scenario-design`, the reviewer agent, the checklists and the review rule;
- the Playwright agents 1.x installed (`playwright-test-planner`, `-generator`, `-healer`): a file the project had before (`*.md.bak`) is put back, otherwise the file is removed;
- steps registered as `speckit-link-qc-*` skills, the plan approval guard hook and `principles.md`; a marked link-qc section of the constitution (the 1.x rules) is replaced by the reference section.

It names, and does not touch, what it cannot own: a `playwright-test` server in `.mcp.json`, a `seed.spec.ts` at the project root, link-qc lines written in the constitution outside the marked section, and `.claude/checklists/link-qc-profile.md` (your own notes). Remove them by hand if nothing else uses them.

The files of a feature are not moved. For each feature in progress, run `/speckit-plan` (or the link-qc `test-plan` step) again to get `qc/{spec-name}/Smoke_TCs.md`, and regenerate `tasks.md` with `/speckit-tasks`. A 1.x `Testing/` folder is no longer read.

## Repository layout

```
extension.yml            Spec Kit extension manifest (commands, hooks)
commands/                The six steps (read by the hooks; never registered as skills)
templates/               smoke-tcs-template.md, handover-template.md
templates/automation/    soft-text.ts (non-failing wording check of the smoke automation)
scripts/                 smoke-state.mjs and the two self-tests
claude/skills/           link-qc-3c… (live validation) and link-qc-5c… (automation, with its engine)
claude/rules/            Path-scoped rules (installed to .claude/rules/)
claude/agents/           link-qc-smoke-planner
docs/                    The CLAUDE.md section and the constitution reference section
bin/install.mjs          Installer / uninstaller
.github/workflows/       CI: npm test on push and pull request
```

## Releasing a new version

1. Change the content, then raise `version` in `extension.yml` and `package.json` and add a `CHANGELOG.md` entry. Run `npm test`: `selftest-extension.mjs` fails when a removed file comes back, an instruction names a file that no longer exists, an install adds a file that is not its own, or the versions differ.
2. Tag it with that version (`git tag v2.0.0 && git push --tags`).
3. Projects upgrade by running the install command again.
