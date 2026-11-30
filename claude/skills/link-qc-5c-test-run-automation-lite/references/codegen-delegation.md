# Code-writing delegation — Lite stage 1 (Main plans → Sonnet writes)

Loaded only at stage 1 §6, when code is to be generated and the floor is met — never for inline work, never after stage 1.
Delegation changes who types the code, never a decision or a gate.

## 1. Task
ONE subagent (Agent tool, `subagent_type: "general-purpose"`, `model: "sonnet"` — the alias, never a model id) writes the specs
and page objects from your plan. **Inline instead:** fewer than 3 code files AND fewer than 5 TCs · a fix, heal or small edit ·
the session's model is already Sonnet or Haiku (it writes directly, no plan file) · no Agent tool · "no delegation" in the task input (per run, never persisted).
**Never delegated:** the approval question, `init-run`, `preflight`, `reconcile`, the auth strategy and its probe, the inventory
and selector decisions, a `data-testid` in product code, `lite journey`, every consent (`lite consent`), `lite checkpoint-a`,
every stage run, every heal (`lite heal`, the automatic healing of `references/cli-heal.md`), `lite teardown`, judgements, bug
narratives, `lite finalize`, the ADO close-out, the learning file.

## 2. Before the call
1. **Plan file** `{session scratch folder}/lite-{feature}-plan.md` (never in the repository or a story folder) — every decision,
   so the writer decides nothing:
   - **reuse inventory:** per screen the existing POM / helper / `api/` / `db/` object / fixture to reuse or extend, a new page
     class only where none owns the screen; the base page, the fixture import, ONE existing spec to copy the shape from;
   - **selectors** exactly as confirmed in source, each with its `file:line`; how specs sign in (the recorded auth strategy);
   - **data ledger usage:** per data change the `recordChange` call, its `op` and owner label; the consented TCs;
   - **journeys** (teardown, auth setup): file, annotation, tags;
   - **per-file task list:** path · create / extend · class or spec · members (name, locator, behaviour) · per TC the exact
     title `[TC-ID] …`, tags, each manual step → `step()` + page-object call, data names, the assertion with the exact expected
     value, where `captureEvidence` goes, variants as a literal list, `@unverified-assumption` (no `[HUMAN]` TC)
     · templates to copy (`assets/templates/…` → target).
2. **File state:** `git status --porcelain` at the project root + `git hash-object` of every file it lists; no git → a listing
   of the automation root (path, size, modified time).

## 3. The brief (exactly this, filled)
> Write Playwright automation code from a finished plan. You decide nothing: where the plan is silent, list the doubt.
> - Plan: {plan file}. Read it first, then `.claude/skills/link-qc-5c-test-run-automation-lite/references/stage-1-prepare.md`
>   §6 and `references/lite-rules.md` rules 1-5, 7, 11 and 13, then the shape files the plan names.
> - Targets: {exact files}. Write nothing else, create no other file.
> - Follow the project's existing automation structure exactly as the plan states it — page objects by default, an existing
>   non-POM area kept in its shape. Chrome-only execution and the shared `playwright.config.ts`, `timeouts.ts` and the copied
>   helper templates are not touched. No file outside the automation root, no application / product code, no new config, no
>   secret in any file.
> - The ONE check you may run: the project's `tsc --noEmit` (or `node
>   .claude/skills/link-qc-5c-test-run-automation-lite/engine/scripts/validate-automation.mjs --root . --files {targets}
>   --summary`). Never a Playwright run, `lite stage`, `run-stage.mjs`, a capacity / lease command, an MCP server, a browser, a
>   question to the user or a network call.
> - Return: the paths written, tests / members per file, the check's result, open doubts — never file contents.

## 4. After the call — no review
The code is accepted as written: you do NOT read the diff or correct it.
1. **Scope check:** the file state again, compared with §2.2; allowed = the targets. Anything else changed or created → REJECTED:
   name the files in the return, do not use the output, write inline. Never delete or revert a file you cannot prove this call
   created.
2. **The return:** paths off the task list or a failing check → write inline; an open doubt → decide it, make that ONE edit.
3. `lite journey` for each journey, then stage 2: `lite checkpoint-a` decides as always.

## 5. Fallback
No Agent tool · the call fails or returns nothing usable · a refused write · a rejected scope check → write it yourself. Never a
block, a delay or a question.

## 6. Trace
The return carries one line:
`**Delegation:** code writing: delegated (sonnet) | inline — {reason} · scope check: clean | rejected ({files})`
