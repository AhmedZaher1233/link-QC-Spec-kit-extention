## Smoke Testing (link-qc extension)

Reference only: this section adds no principle, changes none, and repeats no rule. The smoke
testing rules of this project are defined in the files below; where a plan, a task list or an
analysis touches smoke testing, read and apply them from there.

- Steps of the flow: `.specify/extensions/link-qc/commands/*.md`
- Smoke TCs of a feature (`qc/{spec-name}/Smoke_TCs.md`): `.claude/rules/link-qc-smoke-tcs.md`
- Smoke automation (`qc/automation/`): `.claude/rules/link-qc-smoke-automation.md`

Constitution Check: a plan or task list complies when nothing in it contradicts those files.
The smoke TCs are written after the plan (`after_plan` hook): their absence during
`/speckit-plan` is not a violation.
