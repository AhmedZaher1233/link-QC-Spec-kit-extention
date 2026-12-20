## Smoke testing (link-qc Spec Kit extension)

Installed in `.specify/extensions/link-qc/`. DEV phase only. It adds no Spec Kit skill: its six steps are files, run by the hooks in `.specify/extensions.yml` and by the QC tasks of `tasks.md`.

**How a step runs.** When a Spec Kit skill emits `EXECUTE_COMMAND: speckit.link-qc.<step>`, or `/speckit-implement` reaches a task marked "(link-qc qc)", there is no skill or slash command of that name: read `.specify/extensions/link-qc/commands/<step>.md` and follow it. The steps are `test-plan`, `test-tasks`, `smoke-validate`, `smoke-automate`, `smoke-fix-retest` and `handover`; to run one by hand the user asks for it by name.

**Two documents per feature, no other.** `qc/{spec-name}/Smoke_TCs.md` (written by `/speckit-plan`, owned by the developer, no review step) and `qc/{spec-name}/Handover.md` (results, potential bugs, fixes and what is left for QC). The line `Automate Smoke TCs` of the first file is `true` by default: the smoke TCs are validated and automated under `qc/automation` and the handover is written. `false` = the developer runs them by hand: every later step skips itself and there is no handover.

The procedure of a step is its file; the conventions for files under `qc/` are in `.claude/rules/link-qc-*.md`. Nothing is repeated here.
