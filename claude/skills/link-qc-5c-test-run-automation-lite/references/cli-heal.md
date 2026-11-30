# Automatic playwright-cli healing of a TC that failed in two consecutive commands

Load this file **only** when a `lite stage` output carries `cliHeal { tcs, tool, ref }` — then act **now, before the next
stage, without asking the user anything**. The script decided: the TC FAILED in two consecutive commands of the story run
(any phase or stage; a PASS in between ends the count; a superseded attempt, an older TC definition, an archived run and a
non-verdict never count), playwright-cli is installed, and the TC has had no healing cycle in this story run. No key ⇒
nothing to do: never install, configure or ask for the tool — a missing tool is recorded by the script, silently.

Per TC in `cliHeal.tcs`, one after another (never two at once, never while a stage runs):

1. `lite heal --run-file {run file} --tc {TC}` → `GO`. `SKIP` ⇒ leave this TC, continue the normal flow.
2. **Classify from the evidence** of its two failures (stage payload, `artifacts/diagnostics`, failure screenshots). Only
   an automation defect is healed — locator, wait, step order, data setup, page-object or evidence-call bug. Two failures
   alone prove nothing: an application defect, an environment failure or an unclear cause ⇒
   `lite heal … --result skipped --reason application-defect|environment|inconclusive`. The failure stands, the test is not
   touched, no browser opens, and the normal bug reporting continues.
3. **Look — Chrome only** (`{tool}` = `cliHeal.tool`, session `qa5-heal-{TC}`):
   - `node .claude/skills/link-qc-5c-test-run-automation-lite/engine/scripts/capacity.mjs hold acquire --run-id {run id} --session qa5-heal-{TC} --label "playwright-cli heal {TC}" --wait 10000 --strict`
     → `token`. Exit 1 / 2 ⇒ `--result skipped --reason no-capacity` (never a browser outside the ceiling, never a wait).
   - `{tool} -s=qa5-heal-{TC} open {the TC's start URL} --browser=chrome`, then `capacity.mjs hold track --token {token}`.
     Sign in only by secret **name** from the user-run secrets file (`PLAYWRIGHT_MCP_SECRETS_FILE`); not set up ⇒ close,
     release, `--reason sign-in-unavailable`. Never a password typed, printed or on a command line; never `--persistent`,
     `--profile`, `state-save` / `state-load`.
   - Walk THIS TC only, to the step that failed: `snapshot` before each action, act by its refs. Read-only unless the TC
     already holds the run's data-changes consent.
   - Name the root cause in one sentence (what the page shows vs what the test does). None ⇒ `--reason no-root-cause`.
   - `{tool} -s=qa5-heal-{TC} close`, then `capacity.mjs hold release --token {token} --wait 30000 --strict` (exit 1 ⇒ close
     again, release again) — also before every skip above.
4. **Fix** — the smallest change in test code only (page object or spec), in the project's existing automation structure.
   Never product code, an assertion removed or weakened, an expected result changed, a wait raised to hide a broken step,
   a skip or `test.fail()` added — nothing that turns a real failure into PASS. Then
   `lite heal --run-file {run file} --tc {TC} --result fixed --root-cause "<one sentence>" --files <changed files>`
   (a file outside the automation root is refused).
5. **Validate at once**, the normal path: `lite checkpoint-a` on the changed files → `lite rerun-select` → `lite stage --run
   rerun` for every TC it lists from a stage that already ran — the fix may touch more TCs than this one; burn-in for a
   timing / flaky / race cause. Then go on with the next stage.

**Result.** The script decides from that re-run: PASS ⇒ `Automation healed`; FAIL ⇒ `Healing failed`, reported as it is, no
second cycle. Earlier attempts, errors and screenshots stay on record; the TC's status is always its latest attempt. The
fix counts as one of the test's heal attempts (≤ 2, stage 3 §3) — none left ⇒ `--reason no-heal-iteration`. The Heal Log row of a fixed TC
gains `"investigation": "playwright-cli"`; the report's `Automation healing` bullet is written by the script.
