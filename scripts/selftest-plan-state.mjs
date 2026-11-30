#!/usr/bin/env node
// Self-test of plan-state.mjs: builds a throw-away Spec Kit project in the temp folder and walks the
// acceptance scenarios (replan impact, change-aware validation, cross-spec dependencies, blocked queue).
// Usage: node selftest-plan-state.mjs [--keep]      Exit 0 = every check passed.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'plan-state.mjs');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'link-qc-plan-state-'));
const A = '001-alpha';
const B = '002-beta';
let failed = 0;
let passed = 0;

const run = (...args) => {
  const out = execFileSync(process.execPath, [SCRIPT, ...args, '--root', ROOT], { encoding: 'utf8' });
  return JSON.parse(out);
};
const check = (name, ok, detail) => {
  if (ok) { passed++; process.stdout.write(`  ok    ${name}\n`); }
  else { failed++; process.stdout.write(`  FAIL  ${name}${detail === undefined ? '' : ' — ' + JSON.stringify(detail)}\n`); }
};
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const write = (rel, text) => { const f = path.join(ROOT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text, 'utf8'); };
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const planFile = (spec) => `Testing/Manual_Test/${spec}/Testing_plans.md`;
const approve = (spec) => write(planFile(spec), read(planFile(spec)).replace(/^\*\*Status:\*\* .*$/m, '**Status:** APPROVED'));
const statusOf = (spec) => read(planFile(spec)).match(/^\*\*Status:\*\* (.*)$/m)[1];
/** What the live validation does: it writes the state into the plan (field and summary cell), then records it. */
const validated = (spec, results) => {
  let text = read(planFile(spec));
  for (const [id, state] of results.split(',').map((p) => p.split('='))) {
    text = text
      .replace(new RegExp(`(### ${id} —[\\s\\S]*?\\*\\*Validation:\\*\\* )[^\\n]*`), `$1${state}`)
      .replace(new RegExp(`(\\| ${id} \\|(?:[^|\\n]*\\|){9})[^|\\n]*(\\|)`), `$1 ${state} $2`);
  }
  write(planFile(spec), text);
  return run('record', '--feature', spec, '--kind', 'validated', '--results', results);
};

/* ---------------- fixtures ---------------- */
const specText = (reqs, extra = '') => `# Feature

## User Scenarios & Testing

### User Story 1 - Do the thing (Priority: P1)

**Acceptance Scenarios**:

1. **Given** a user, **When** they open the page, **Then** the list is shown.
2. **Given** a list, **When** they save, **Then** a success message is shown.

## Requirements

${Object.entries(reqs).map(([id, text]) => `- **${id}**: ${text}`).join('\n')}

## Assumptions

${extra}
`;

const tcBlock = (tc) => `### ${tc.id} — ${tc.title}
- **Type:** happy-path
- **Locale:** ar
- **Requirement:** [${tc.req}]
- **Stage:** @positive
- **Preconditions:**
  1. Logged in as manager [A1].
- **Steps:**
  1. Open the portal [E1] — the home page is visible.
  2. ${tc.step || 'Open the list'} — the list is shown.
- **Expected Result:** ${tc.expected}
- **Data Oracle:** —
- **Smoke:** YES
- **Automation Candidate:** YES
- **Data effect:** read-only
- **Shared data:** —
- **External dependency:** ${tc.dep || '—'}
- **Tags:** smoke
- **Validation:** draft — not app-validated
`;

const planText = (spec, tcs, other = []) => `# Testing Plan — Smoke — Feature ${spec}
**Status:** PENDING HUMAN REVIEW
**Plan revision:** R1
**QC sign-off:** not started — QC phase only
**MCP validation:** 0 validated / 0 enhanced / 0 inferred / 0 discrepancy / 0 not-implemented / ${tcs.length} draft — not app-validated / 0 pending dependency
**App validation progress:** 0/${tcs.length} TCs observed live (0%)

## 0. Environment

| ID | What | Value | Status |
|---|---|---|---|
| E1 | application base URL | unknown | UNKNOWN |
| E3 | Data changes by the smoke run | not allowed | — |

## 1. Accounts

| ID | Role | Username | Status | Used by TCs | Note |
|---|---|---|---|---|---|
| A1 | manager | unknown | UNKNOWN | TC-01 | — |

## 2. Test data at a glance

| # | Data item (plain name) | Must look like | Used by TCs | Status | Best way to get it |
|---|---|---|---|---|---|

## High-Level Test Cases

| ID | User story | Requirement | Scenario | Type | Priority | Covered by |
|---|---|---|---|---|---|---|
${tcs.map((tc, n) => `| HL-${String(n + 1).padStart(2, '0')} | US1 | ${tc.req} | ${tc.title} | happy-path | P1 | ${tc.id} |`).join('\n')}

## Summary

| ID | Type | Locale | Requirement | Stage | Smoke | Automation Candidate | Data effect | Shared data | Tags | Validation | Description |
|---|---|---|---|---|---|---|---|---|---|---|---|
${tcs.map((tc) => `| ${tc.id} | happy-path | ar | ${tc.req} | @positive | YES | YES | read-only | — | smoke | draft — not app-validated | ${tc.title} |`).join('\n')}

## Test Cases

${tcs.map(tcBlock).join('\n')}
## Other Spec Smoke TCs

${other.length ? `| Smoke TC | Original spec / feature | Description | Depends on this feature for | Previous status and reason | Executable now | Mock still required | Result |
|---|---|---|---|---|---|---|---|
${other.map((o) => `| ${o} | 001-alpha | case | the API | BLOCKED | after implementation | no | — |`).join('\n')}` : 'none'}

## Unit and Integration Test Coverage

none — no form element in this feature

## Potential Bugs

none
`;

const reqsV1 = { 'FR-001': 'The page MUST show the list.', 'FR-002': 'Saving MUST show a success message.', 'FR-003': 'The list MUST show data from the beta service.' };
const tc1 = { id: 'TC-01', title: 'List is shown', req: 'US1-AS1, FR-001', expected: 'The list is shown.' };
const tc2 = { id: 'TC-02', title: 'Save works', req: 'US1-AS2, FR-002', expected: 'A success message is shown.' };
const tc3 = { id: 'TC-03', title: 'Beta data is listed', req: 'FR-003', expected: 'Beta rows are shown.', dep: `${B} | list endpoint of beta | PENDING | server-side call, cannot be mocked in the browser` };

fs.mkdirSync(path.join(ROOT, '.specify'), { recursive: true });
write(`specs/${A}/spec.md`, specText(reqsV1));
write(`specs/${B}/spec.md`, specText({ 'FR-001': 'Beta MUST expose the list endpoint.' }));

/* ---------------- scenarios ---------------- */
process.stdout.write(`plan-state self-test in ${ROOT}\n\nGate and first approval\n`);
let r = run('sync', '--feature', A);
check('no plan → NO_PLAN', r.gate === 'NO_PLAN', r.gate);

write(planFile(A), planText(A, [tc1, tc2, tc3]));
r = run('sync', '--feature', A, '--planned');
check('unapproved plan → NOT_APPROVED, nothing recorded as approved', r.gate === 'NOT_APPROVED' && r.approvedRevision === null, r);

approve(A);
r = run('sync', '--feature', A);
check('approved once → READY, baseline R1', r.gate === 'READY' && r.approvedRevision === 1, r.gate);
check('first scope = the runnable smoke TCs', same(r.scope.validate, ['TC-01', 'TC-02']) && same(r.scope.automate, ['TC-01', 'TC-02']), r.scope);

process.stdout.write('\nCross-spec dependency (AC 5, 7)\n');
check('AC5 dependency is explicit in the result', r.tcs['TC-03'].dependency === 'PENDING' && r.tcs['TC-03'].dependsOn === B && same(r.scope.pendingDependency, ['TC-03']), r.tcs['TC-03']);
check('AC5 plan marks the TC PENDING_DEPENDENCY', /\*\*Validation:\*\* PENDING_DEPENDENCY — waits for 002-beta/.test(read(planFile(A))));
const recordA3 = `Testing/Blocked_Smoke_TCs/${A}--TC-03.md`;
check('AC7 unresolved dependency saved in the shared blocked folder', fs.existsSync(path.join(ROOT, recordA3)) && /\*\*Status:\*\* BLOCKED/.test(read(recordA3)));
check('AC7 record keeps spec, dependency and reason', /\*\*Original spec:\*\* 001-alpha/.test(read(recordA3)) && /\*\*Depends on:\*\* 002-beta/.test(read(recordA3)) && /cannot be mocked/.test(read(recordA3)));

process.stdout.write('\nRe-entrant validator: results are recorded, nothing runs twice\n');
r = validated(A, 'TC-01=validated,TC-02=enhanced');
check('validation recorded', r.recorded['TC-01'] === 'validated' && !r.rejected.length, r);
r = run('record', '--feature', A, '--kind', 'automated', '--results', 'TC-01=PASS,TC-02=PASS', '--phase', '1');
r = run('sync', '--feature', A);
check('second run has an empty scope', !r.scope.validate.length && !r.scope.automate.length && same(r.scope.keptValidation, ['TC-01', 'TC-02']), r.scope);
r = run('record', '--feature', A, '--kind', 'automated', '--results', 'TC-03=PASS');
check('a PENDING test case cannot be recorded as run', r.rejected.length === 1, r);

process.stdout.write('\nAC4 replan with no validation-relevant change\n');
write(`specs/${A}/spec.md`, specText(reqsV1, 'A new assumption that no test case cites.'));
r = run('sync', '--feature', A);
check('AC4 spec changed is reported', r.specChanged === true, r.specChanged);
check('AC4 no validation, no automation, approval untouched', r.gate === 'READY' && !r.scope.validate.length && !r.scope.automate.length && r.impact === null, r.scope);

process.stdout.write('\nRequirement text changed, plan unchanged\n');
write(`specs/${A}/spec.md`, specText({ ...reqsV1, 'FR-001': 'The page MUST show the list sorted by name.' }));
r = run('sync', '--feature', A);
check('only the test case citing it is validated and automated again', same(r.scope.validate, ['TC-01']) && same(r.scope.automate, ['TC-01']) && r.gate === 'READY', r.scope);
check('its old validation no longer reads as valid', r.marked.includes('TC-01') && /### TC-01[\s\S]*?\*\*Validation:\*\* draft — not app-validated \(stale — requirement text changed/.test(read(planFile(A))));
check('approval is not reopened by a result change', statusOf(A) === 'APPROVED');
validated(A, 'TC-01=validated');
run('record', '--feature', A, '--kind', 'automated', '--results', 'TC-01=PASS', '--phase', '2');

process.stdout.write('\nAC1 replan adds a requirement\n');
const reqsV2 = { ...reqsV1, 'FR-001': 'The page MUST show the list sorted by name.', 'FR-004': 'The page MUST allow export.' };
const tc4 = { id: 'TC-04', title: 'Export works', req: 'FR-004', expected: 'A file is downloaded.' };
write(`specs/${A}/spec.md`, specText(reqsV2));
const withBlock = (text, tc, n) => text
  .replace(/(\n## Summary\n[\s\S]*?)(\n\n## Test Cases)/, `$1\n| ${tc.id} | happy-path | ar | ${tc.req} | @positive | YES | YES | read-only | — | smoke | draft — not app-validated | ${tc.title} |$2`)
  .replace(/(\n## High-Level Test Cases\n[\s\S]*?)(\n\n## Summary)/, `$1\n| HL-${n} | US1 | ${tc.req} | ${tc.title} | happy-path | P1 | ${tc.id} |$2`)
  .replace('## Other Spec Smoke TCs', tcBlock(tc) + '\n## Other Spec Smoke TCs');
write(planFile(A), withBlock(read(planFile(A)), tc4, '04'));
r = run('sync', '--feature', A, '--planned');
check('AC1 the added test case is identified', same(r.changes.added, ['TC-04']) && !r.changes.modified.length && !r.changes.removed.length, r.changes);
check('AC1 approved scope changed → one plan revision waits for approval', r.gate === 'NOT_APPROVED' && r.revision === 2 && statusOf(A) === 'PENDING HUMAN REVIEW', [r.gate, statusOf(A)]);
check('AC1 impact analysis written', !!r.impact && /\| TC-04 \| added \|/.test(read(`Testing/Manual_Test/${A}/Impact_analysis.md`)) && /\| TC-01 \| unchanged \| kept — validated/.test(read(`Testing/Manual_Test/${A}/Impact_analysis.md`)));
approve(A);
r = run('sync', '--feature', A);
check('AC1 after approval only the new test case is in scope', r.gate === 'READY' && r.approvedRevision === 2 && same(r.scope.validate, ['TC-04']) && same(r.scope.automate, ['TC-04']), r.scope);
check('AC11 results and evidence of unchanged test cases are kept', same(r.scope.keptValidation, ['TC-01', 'TC-02']) && same(r.scope.keptAutomation, ['TC-01', 'TC-02']), r.scope);
const impactOnce = read(`Testing/Manual_Test/${A}/Impact_analysis.md`);
r = run('sync', '--feature', A);
check('sync is idempotent (no second impact section, no new revision)', read(`Testing/Manual_Test/${A}/Impact_analysis.md`) === impactOnce && r.revision === 2 && r.impact === null);
validated(A, 'TC-04=validated');
run('record', '--feature', A, '--kind', 'automated', '--results', 'TC-04=PASS', '--phase', '3');

process.stdout.write('\nAC3 replan modifies expected behaviour\n');
write(`specs/${A}/spec.md`, specText({ ...reqsV2, 'FR-002': 'Saving MUST show a success message and close the form.' }));
write(planFile(A), read(planFile(A)).replace('- **Expected Result:** A success message is shown.', '- **Expected Result:** A success message is shown and the form closes.'));
r = run('sync', '--feature', A, '--planned');
check('AC3 the modified test case is identified', same(r.changes.modified, ['TC-02']) && !r.changes.added.length, r.changes);
check('AC3 its outdated validation is not left as valid', /### TC-02[\s\S]*?\*\*Validation:\*\* draft — not app-validated \(stale — test case changed/.test(read(planFile(A))) && /\| TC-02 \|[^\n]*stale — test case changed/.test(read(planFile(A))));
check('AC3 header counts follow', /\*\*MCP validation:\*\* 2 validated \/ 0 enhanced \/ 0 inferred \/ 0 discrepancy \/ 0 not-implemented \/ 1 draft — not app-validated \/ 1 pending dependency/.test(read(planFile(A))), read(planFile(A)).match(/^\*\*MCP validation:.*$/m));
approve(A);
r = run('sync', '--feature', A);
check('AC3 only the modified test case is validated and automated again', r.approvedRevision === 3 && same(r.scope.validate, ['TC-02']) && same(r.scope.automate, ['TC-02']), r.scope);
validated(A, 'TC-02=validated');
run('record', '--feature', A, '--kind', 'automated', '--results', 'TC-02=PASS', '--phase', '4');

process.stdout.write('\nValidator corrections do not reopen the approval\n');
write(planFile(A), read(planFile(A)).replace('  2. Open the list — the list is shown.\n- **Expected Result:** The list is shown.', '  2. Open the list from the side menu — the list is shown.\n- **Expected Result:** The list is shown.'));
validated(A, 'TC-01=enhanced');
r = run('sync', '--feature', A);
check('a label corrected by the live validation keeps Status APPROVED', r.gate === 'READY' && statusOf(A) === 'APPROVED' && r.revision === 3, [r.gate, r.revision]);
check('the corrected test case is automated again, not validated again', same(r.scope.automate, ['TC-01']) && !r.scope.validate.length, r.scope);
run('record', '--feature', A, '--kind', 'automated', '--results', 'TC-01=PASS', '--phase', '5');

process.stdout.write('\nAC2 replan removes a requirement\n');
const { 'FR-004': dropped, ...reqsV3 } = { ...reqsV2, 'FR-002': 'Saving MUST show a success message and close the form.' };
write(`specs/${A}/spec.md`, specText(reqsV3));
write(planFile(A), read(planFile(A)).replace(/### TC-04 —[\s\S]*?(?=\n## Other Spec Smoke TCs)/, '').replace(/\n\| TC-04 \|[^\n]*/, '').replace(/\n\| HL-04 \|[^\n]*/, ''));
r = run('sync', '--feature', A, '--planned');
check('AC2 the removed test case is identified', same(r.changes.removed, ['TC-04']) && r.gate === 'NOT_APPROVED', r.changes);
check('AC2 impact lists it as obsolete', /\| TC-04 \| removed \| obsolete/.test(read(`Testing/Manual_Test/${A}/Impact_analysis.md`)));
approve(A);
r = run('sync', '--feature', A);
check('AC2 nothing unrelated is run again', r.gate === 'READY' && !r.scope.validate.length && !r.scope.automate.length && !('TC-04' in r.tcs), r.scope);
const stateA = JSON.parse(read(`Testing/Manual_Test/${A}/plan-state.json`));
check('AC2 its results are archived, not deleted', stateA.removed['TC-04'] && stateA.removed['TC-04'].automated.result === 'PASS' && !stateA.automated['TC-04']);
check('AC11 earlier results are still on record', stateA.validated['TC-02'].state === 'validated' && stateA.automated['TC-01'].phase === '5');

process.stdout.write('\nAC6 a dependency that can be mocked\n');
const tc5 = { id: 'TC-05', title: 'Beta badge is shown', req: 'FR-003', expected: 'The badge is shown.', dep: `${B} | badge endpoint of beta | MOCKED | browser route fixture answers the badge call; does not prove the real endpoint` };
write(planFile(A), withBlock(read(planFile(A)), tc5, '05'));
run('sync', '--feature', A, '--planned');
approve(A);
r = run('sync', '--feature', A);
check('AC6 mocked test case: automation only, never live validation', same(r.scope.mocked, ['TC-05']) && same(r.scope.automate, ['TC-05']) && !r.scope.validate.includes('TC-05'), r.scope);
r = run('record', '--feature', A, '--kind', 'automated', '--results', 'TC-05=PASS', '--phase', '6');
check('AC6 recorded as mocked', /mocked — partial validation/.test(r.recorded['TC-05']), r.recorded);
r = run('handover', '--feature', A);
const cls = Object.fromEntries(r.currentSpec.tcs.map((t) => [t.id, t.class]));
check('AC6 a mocked pass is never reported as Passed', cls['TC-05'] === 'Mocked / Partially Validated' && r.currentSpec.counts.Passed === 2, cls);
check('handover separates Pending Dependency', cls['TC-03'] === 'Pending Dependency' && r.qcSignOff.startsWith('not started'), cls);
check('AC6 the plan still says the real dependency is awaited', /### TC-05[\s\S]*?\*\*Validation:\*\* PENDING_DEPENDENCY — mocked in automation only/.test(read(planFile(A))));
check('AC6 queue record is MOCKED, with its limitation', /\*\*Status:\*\* MOCKED/.test(read(`Testing/Blocked_Smoke_TCs/${A}--TC-05.md`)) && /does not prove the real endpoint/.test(read(`Testing/Blocked_Smoke_TCs/${A}--TC-05.md`)));

process.stdout.write('\nAC8-10 a related feature collects the blocked test cases\n');
r = run('sync', '--feature', B);
check('AC8 a new plan sees the active blocked queue', r.gate === 'NO_PLAN' && same(r.queue.active.map((q) => q.id), [`${A}/TC-03`, `${A}/TC-05`]), r.queue.active.map((q) => q.id));
r = run('queue', '--take', `${A}/TC-03`, '--by', B);
check('AC10 taken case leaves the active queue, record kept', r.change.status === 'TRANSFERRED' && !r.active.some((q) => q.id === `${A}/TC-03`) && fs.existsSync(path.join(ROOT, recordA3)), r.change);
const tcB = { id: 'TC-01', title: 'Beta list endpoint answers', req: 'FR-001', expected: 'Rows are returned.' };
write(planFile(B), planText(B, [tcB], [`${A}/TC-03`]));
approve(B);
r = run('sync', '--feature', B, '--planned');
check('AC8 the case is part of the new plan, apart from its own TCs', r.gate === 'READY' && r.otherSpec.length === 1 && r.otherSpec[0].id === `${A}/TC-03` && same(r.scope.validate, ['TC-01']), r.otherSpec);
check('no duplicate TC id: the other spec keeps its qualified id', !('TC-03' in r.tcs) && r.otherSpec[0].spec === A);
check('still PENDING in its own plan → not executable yet', r.otherSpec[0].validate === false && /still PENDING/.test(r.otherSpec[0].note || ''), r.otherSpec[0]);

write(planFile(A), read(planFile(A)).replace(/(\*\*External dependency:\*\* 002-beta \| list endpoint of beta \| )PENDING( \|)/, '$1AVAILABLE$2'));
r = run('sync', '--feature', B);
check('AC9 once available it enters the validator and automation scope', r.otherSpec[0].validate === true && r.otherSpec[0].automate === true, r.otherSpec[0]);
check('its own plan approval is not reopened by a status change', statusOf(A) === 'APPROVED');
validated(A, 'TC-03=validated');
run('record', '--feature', A, '--kind', 'automated', '--results', 'TC-03=PASS', '--phase', '7');
const rec = read(recordA3);
check('AC10 resolved with full history, not deleted', /\*\*Status:\*\* RESOLVED/.test(rec) && (rec.match(/^- \d{4}-\d{2}-\d{2} — /gm) || []).length >= 3 && /\*\*Picked up by:\*\* 002-beta/.test(rec), rec);
check('evidence stays with the original spec', /automation PASS \(phase 7/.test(rec) && JSON.parse(read(`Testing/Manual_Test/${A}/plan-state.json`)).automated['TC-03'].result === 'PASS');
r = run('sync', '--feature', B);
check('not executed twice: out of the dependent plan\'s scope after its run', r.otherSpec[0].validate === false && r.otherSpec[0].automate === false && r.otherSpec[0].class === 'Passed', r.otherSpec[0]);
r = run('sync', '--feature', A);
check('not executed twice: out of its own plan\'s scope too', !r.scope.validate.includes('TC-03') && !r.scope.automate.includes('TC-03'), r.scope);
r = run('handover', '--feature', B);
check('handover lists it under the other-spec cases', r.otherSpec.counts.Passed === 1 && r.currentSpec.counts['Not Run'] === 1, [r.otherSpec.counts, r.currentSpec.counts]);

process.stdout.write('\nA picked-up case that is still blocked goes back to the queue\n');
run('queue', '--take', `${A}/TC-05`, '--by', B);
r = run('queue', '--return', `${A}/TC-05`, '--reason', 'beta badge endpoint not delivered in this release');
check('returned with its reason, active again', r.change.status === 'MOCKED' && r.active.some((q) => q.id === `${A}/TC-05`) && /not delivered in this release/.test(read(`Testing/Blocked_Smoke_TCs/${A}--TC-05.md`)), r.change);

process.stdout.write(`\n${passed} passed, ${failed} failed\n`);
if (process.argv.includes('--keep')) process.stdout.write(`kept: ${ROOT}\n`); else fs.rmSync(ROOT, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
