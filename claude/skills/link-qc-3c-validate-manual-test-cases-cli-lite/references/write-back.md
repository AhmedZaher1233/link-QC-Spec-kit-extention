# Write back — formats of skill 3c (§5)

In place, nothing else. `STATE` and `{pw}` are the ones of `SKILL.md`. Two documents and no third:
the smoke TCs file keeps the state of each test case; the handover holds what the walk found.

**Smoke_TCs.md** (`qc/{spec-name}/Smoke_TCs.md`)
- Per walked TC: `Validation` (section field + summary cell), corrected wording, and this stamp
  right after the `Validation` line:
  ```
  <!-- tc-evidence
  validated-on: YYYY-MM-DD
  env: {environment name}
  build: {version | unknown}
  scope: full-tail
  tool: cli
  outcome-check: {what was looked at → what it showed | human step pending | api/db step — automation only}
  content-sha256: .smoke-state.json
  req-sha256: .smoke-state.json
  open-questions: {Q-ids | —}
  checked-in-run: YYYY-MM-DD
  -->
  ```
  Add `data: prepared this run (e2e scenario)` when the TC used data you created. Remove the stamp
  of a TC that ends unobserved.
- Header: `Implementation status:` {Implemented | Partially implemented | Not implemented |
  Cannot be validated} — probe {date} · {answer}; `MCP validation:` {v} validated / {e} enhanced /
  0 inferred / {d} discrepancy / {ni} not-implemented / {dr} draft — not app-validated / {pd} pending
  dependency — by 3c on {date}, env {name}, scope {full | TC ids}, tool cli; `App validation progress:`
  {v+e+d}/{N} TCs observed live ({pct}%). The counts cover every TC of the document, walked or kept.
  Never change `Total test cases`, smoke or automation counts, nor the `Owner:` and
  `Automate Smoke TCs:` lines.
- `## Open Questions`: only when there is a question — create the section at the end of the file
  if it is missing, add `Q-{n} — TC-NN — {question}` lines. Never remove another skill's lines.
- Every header count must equal the TC states — count once more before saving.
- Nothing else goes into the smoke TCs file: no potential bug and no finding.

**Handover.md** (`qc/{spec-name}/Handover.md`, next to the smoke TCs) — everything the walk
found. Missing and there is something to write → create it from
`.specify/extensions/link-qc/templates/handover-template.md` (override:
`.specify/templates/overrides/handover-template.md`): fill `[FEATURE]` and the paths, leave every
other section as the template has it (the link-qc `handover` step fills them). Nothing to write
and no file → do not create it. Write only these parts of the file:
- `## Potential Bugs`: one entry per discrepancy (functional) and per wording / label / message /
  format / layout difference of a TC whose function works (non-functional), replace "none", exactly:
  ```
  ### PB-{n} — {short title}
  - **Kind:** {functional | non-functional}
  - **Test case:** TC-…
  - **Requirement:** {copied from the TC}
  - **Steps to reproduce:**
    1. …
  - **Expected result:** {copied from the TC}
  - **Actual result:** {what the app did}
  <!-- pb-meta: first-seen: {date}; last-checked: {date}; env: {name}; build: {b}; status: open; screenshot: qc/automation/screenshots/{spec-name}/validation/PB-{n}-{date}.png -->
  ```
  No cause, no analysis. `PB-{n}` continues after the highest id of the file; an id is never reused.
  The same discrepancy seen again → update `last-checked` of its entry, no new entry. A PB retested
  and now matching → `status: resolved {date}`; kept as history, never deleted.
- `### Open findings` (under "## For the QC phase"): one line each, starting with its kind —
  `Coverage gap:`, `Pending implementation:`, `Environment blocker:` or `Unclear requirement:`
  (replace "none"). Remove a line only when this run observed that it no longer holds.
- Header: `Potential bugs:` {open} open ({f} functional / {nf} non-functional) / {resolved} resolved;
  `Open findings:` {lines}. Count once more before saving.

A label you corrected in a test case is not logged anywhere: the smoke TCs file shows it.

**Test data sections of the smoke TCs file** — §0 `Value` + `READY` for the base URL you were given; §1 usernames
you were given (never a password); §2 item statuses `READY` / `MISSING` / `UNKNOWN` / `NOT
CREATABLE` with "seen live {date}"; items created this run noted in their §2 row; the `Test data:` header line recomputed.

No URLs, usernames, selectors, locators or code inside the test-case steps (a base URL and a username live only in the §0 / §1 tables).

**Record — last write, after both documents are saved.** One call with every TC of the walk:
`STATE record --feature {spec-name} --kind validated --results TC-01=validated,TC-02=enhanced,TC-03=discrepancy,TC-04=draft`
Values: `validated` · `enhanced` · `discrepancy` · `not-implemented` · `draft` (not observed) · `blocked` (environment,
login, data or another feature stopped it). It stores the version of each TC you validated, so the next run walks
only what changed after it, and a label you corrected is not mistaken for a change of the smoke TCs. Record what
you saw, never what was expected; a TC you did not reach is `draft` or `blocked`, never left out.
