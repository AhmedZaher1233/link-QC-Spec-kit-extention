## Smoke Testing and Form Validation (link-qc extension)

- Each feature has a smoke testing plan in its own file, `Testing/Manual_Test/{spec-name}/Testing_plans.md`,
  written after planning. After implementation its test cases MUST be validated live against the
  running application and automated with the Page Object Model under `Testing/Smoke_automation`
  (`after_plan` and `after_implement` hooks). A failing smoke test case that is an implementation
  defect is fixed, and the smoke test cases impacted by that fix are re-run. A run that cannot
  happen yet is recorded as not verified. This never changes the specification.
- The development phase has one human approval of testing: the plan reviewer approves the testing
  plan (DEV plan approval). It is separate from QC final sign-off and approves neither the detailed
  test cases nor the feature. Results, evidence and corrections written by live validation and smoke
  runs MUST NOT reopen it; only a change of the approved scope does, as a new plan revision.
- A replan MUST be followed by an impact analysis against the approved baseline. Only the smoke
  test cases that were added or changed, or whose cited requirement text changed, are validated
  and automated again; earlier results and evidence of unchanged test cases are kept, and an
  outdated result MUST NOT remain marked as valid.
- A smoke test case that depends on another specification MUST declare it in the plan. Until the
  dependency is available it is recorded in `Testing/Blocked_Smoke_TCs/`, and the plan of the feature
  it waits for collects it. It is executed once, under its original specification. A run against a
  mock is reported as partial validation, never as end-to-end validation.
- Development ends with a DEV handover (`Testing/Manual_Test/{spec-name}/Handover.md`). Developer smoke
  tests are early feedback and do not replace QC testing; the QC phase works in its own files from
  the approved high-level plan.
- Form validation points that apply to a feature are covered by unit and integration tests and are
  not repeated as end-to-end test cases. The reviewer of the testing plan runs the
  `form-validation-check` skill by hand when reviewing the plan; development of a feature is done
  only when that check has no open finding.
