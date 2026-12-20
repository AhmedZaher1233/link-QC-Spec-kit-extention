#!/usr/bin/env node
// Self-test of smoke-state.mjs: builds a throw-away Spec Kit project in the temp folder and walks the
// acceptance scenarios (no approval, the Automate Smoke TCs switch, replan changes, change-aware validation,
// cross-spec dependencies and their derived queue, init).
// Usage: node selftest-smoke-state.mjs [--keep]      Exit 0 = every check passed.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, 'smoke-state.mjs');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'link-qc-smoke-state-'));
const A = '001-alpha';
const B = '002-beta';
let failed = 0;
let passed = 0;

const run = (...args) => {
  const out = execFileSync(process.execPath, [SCRIPT, ...args, '--root', ROOT], { encoding: 'utf8' });
  return JSON.parse(out);
};
/** A call that must fail: its { gate: 'ERROR', reason } payload, or null when it did not fail. No feature context is inherited. */
const runFail = (...args) => {
  const env = { ...process.env };
  for (const k of ['SPECIFY_FEATURE', 'SPECIFY_FEATURE_DIRECTORY']) delete env[k];
  try { execFileSync(process.execPath, [SCRIPT, ...args, '--root', ROOT], { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'ignore'] }); return null; }
  catch (e) { try { return JSON.parse(String(e.stdout)); } catch { return { gate: 'UNREADABLE', reason: String(e.stdout) }; } }
};
const check =(name, ok, detail) => {
  if (ok) { passed++; process.stdout.write(`  ok    ${name}\n`); }
  else { failed++; process.stdout.write(`  FAIL  ${name}${detail === undefined ? '' : ' — ' + JSON.stringify(detail)}\n`); }
};
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const write = (rel, text) => { const f = path.join(ROOT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text, 'utf8'); };
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const planFile = (spec) => `qc/${spec}/Smoke_TCs.md`;
const qcFile = (spec, name) => `qc/${spec}/${name}`;
const setAutomate = (spec, value) => write(planFile(spec), read(planFile(spec)).replace(/^\*\*Automate Smoke TCs:\*\* .*$/m, `**Automate Smoke TCs:** ${value}`));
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

const planText = (spec, tcs, other = []) => `# Smoke TCs — Feature ${spec}
**Owner:** the developer who runs /speckit-plan. No review step and no approval: this file is used as written.
**Automate Smoke TCs:** true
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
`;

const reqsV1 = { 'FR-001': 'The page MUST show the list.', 'FR-002': 'Saving MUST show a success message.', 'FR-003': 'The list MUST show data from the beta service.' };
const tc1 = { id: 'TC-01', title: 'List is shown', req: 'US1-AS1, FR-001', expected: 'The list is shown.' };
const tc2 = { id: 'TC-02', title: 'Save works', req: 'US1-AS2, FR-002', expected: 'A success message is shown.' };
const tc3 = { id: 'TC-03', title: 'Beta data is listed', req: 'FR-003', expected: 'Beta rows are shown.', dep: `${B} | list endpoint of beta | PENDING | server-side call, cannot be mocked in the browser` };

fs.mkdirSync(path.join(ROOT, '.specify'), { recursive: true });
write(`specs/${A}/spec.md`, specText(reqsV1));
write(`specs/${B}/spec.md`, specText({ 'FR-001': 'Beta MUST expose the list endpoint.' }));

/* ---------------- scenarios ---------------- */
process.stdout.write(`smoke-state self-test in ${ROOT}\n\nGate: no review, no approval\n`);
let r = run('sync', '--feature', A);
check('no smoke TCs file → NO_SMOKE_TCS', r.gate === 'NO_SMOKE_TCS', r.gate);

write(planFile(A), planText(A, [tc1, tc2, tc3]));
r = run('sync', '--feature', A, '--planned');
check('filled file → READY at once, no approval, baseline R1', r.gate === 'READY' && r.revision === 1 && r.automate === true && !('approvedRevision' in r) && !('status' in r), r);
check('the file gets no Status or Plan revision line', !/^\*\*(Status|Plan revision):/m.test(read(planFile(A))));
check('first scope = the runnable smoke TCs', same(r.scope.validate, ['TC-01', 'TC-02']) && same(r.scope.automate, ['TC-01', 'TC-02']), r.scope);

process.stdout.write('\nCross-spec dependency (AC 5, 7)\n');
check('AC5 dependency is explicit in the result', r.tcs['TC-03'].dependency === 'PENDING' && r.tcs['TC-03'].dependsOn === B && same(r.scope.pendingDependency, ['TC-03']), r.tcs['TC-03']);
check('AC5 plan marks the TC PENDING_DEPENDENCY', /\*\*Validation:\*\* PENDING_DEPENDENCY — waits for 002-beta/.test(read(planFile(A))));
let q = run('queue');
const q3 = q.active.find((e) => e.id === `${A}/TC-03`);
check('AC7 unresolved dependency is in the queue, derived from the file (no queue folder)', !!q3 && q3.status === 'BLOCKED' && !fs.existsSync(path.join(ROOT, 'qc', 'Blocked_Smoke_TCs')), q.active);
check('AC7 the entry keeps spec, dependency, reason and where the test case is defined', !!q3 && q3.spec === A && q3.dependsOn === B && /cannot be mocked/.test(q3.reason) && /section "### TC-03"/.test(q3.definition) && /never run/.test(q3.executionStatus), q3);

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
check('AC4 no validation, no automation, gate unchanged', r.gate === 'READY' && !r.scope.validate.length && !r.scope.automate.length && !r.changes.stale.length, r.scope);

process.stdout.write('\nRequirement text changed, plan unchanged\n');
write(`specs/${A}/spec.md`, specText({ ...reqsV1, 'FR-001': 'The page MUST show the list sorted by name.' }));
r = run('sync', '--feature', A);
check('only the test case citing it is validated and automated again', same(r.scope.validate, ['TC-01']) && same(r.scope.automate, ['TC-01']) && r.gate === 'READY', r.scope);
check('its old validation no longer reads as valid', r.marked.includes('TC-01') && /### TC-01[\s\S]*?\*\*Validation:\*\* draft — not app-validated \(stale — requirement text changed/.test(read(planFile(A))));
check('a requirement text change is not a new revision of the file', r.revision === 1, r.revision);
validated(A, 'TC-01=validated');
run('record', '--feature', A, '--kind', 'automated', '--results', 'TC-01=PASS', '--phase', '2');

process.stdout.write('\nAC1 replan adds a requirement\n');
const reqsV2 = { ...reqsV1, 'FR-001': 'The page MUST show the list sorted by name.', 'FR-004': 'The page MUST allow export.' };
const tc4 = { id: 'TC-04', title: 'Export works', req: 'FR-004', expected: 'A file is downloaded.' };
write(`specs/${A}/spec.md`, specText(reqsV2));
const withBlock = (text, tc, n) => text
  .replace(/(\n## Summary\n[\s\S]*?)(\n\n## Test Cases)/, `$1\n| ${tc.id} | happy-path | ar | ${tc.req} | @positive | YES | YES | read-only | — | smoke | draft — not app-validated | ${tc.title} |$2`)
  .replace('## Other Spec Smoke TCs', tcBlock(tc) + '\n## Other Spec Smoke TCs');
write(planFile(A), withBlock(read(planFile(A)), tc4, '04'));
r = run('sync', '--feature', A, '--planned');
check('AC1 the added test case is identified', same(r.changes.added, ['TC-04']) && !r.changes.modified.length && !r.changes.removed.length, r.changes);
check('AC1 the change becomes revision R2 on its own, nobody approves it', r.gate === 'READY' && r.revision === 2 && r.event && r.event.event === 'revision', [r.gate, r.revision, r.event]);
check('AC1 the impact is in the payload: what changed, what is kept', r.tcs['TC-04'].change === 'added' && r.tcs['TC-01'].change === 'unchanged' && /^validated on /.test(r.tcs['TC-01'].validationKept || ''), [r.tcs['TC-04'], r.tcs['TC-01']]);
check('AC1 no impact file is written', !('impact' in r) && !fs.existsSync(path.join(ROOT, qcFile(A, 'Impact_analysis.md'))));
r = run('sync', '--feature', A);
check('AC1 only the new test case is in scope', r.gate === 'READY' && r.revision === 2 && same(r.scope.validate, ['TC-04']) && same(r.scope.automate, ['TC-04']), r.scope);
check('AC11 results and evidence of unchanged test cases are kept', same(r.scope.keptValidation, ['TC-01', 'TC-02']) && same(r.scope.keptAutomation, ['TC-01', 'TC-02']), r.scope);
const stateOnce = read(qcFile(A, '.smoke-state.json'));
const planOnce = read(planFile(A));
r = run('sync', '--feature', A);
check('sync is idempotent (same state, same file, no new revision)', read(qcFile(A, '.smoke-state.json')) === stateOnce && read(planFile(A)) === planOnce && r.revision === 2);
validated(A, 'TC-04=validated');
run('record', '--feature', A, '--kind', 'automated', '--results', 'TC-04=PASS', '--phase', '3');

process.stdout.write('\nAC3 replan modifies expected behaviour\n');
write(`specs/${A}/spec.md`, specText({ ...reqsV2, 'FR-002': 'Saving MUST show a success message and close the form.' }));
write(planFile(A), read(planFile(A)).replace('- **Expected Result:** A success message is shown.', '- **Expected Result:** A success message is shown and the form closes.'));
r = run('sync', '--feature', A, '--planned');
check('AC3 the modified test case is identified', same(r.changes.modified, ['TC-02']) && !r.changes.added.length, r.changes);
check('AC3 its outdated validation is not left as valid', /### TC-02[\s\S]*?\*\*Validation:\*\* draft — not app-validated \(stale — test case changed/.test(read(planFile(A))) && /\| TC-02 \|[^\n]*stale — test case changed/.test(read(planFile(A))));
check('AC3 header counts follow', /\*\*MCP validation:\*\* 2 validated \/ 0 enhanced \/ 0 inferred \/ 0 discrepancy \/ 0 not-implemented \/ 1 draft — not app-validated \/ 1 pending dependency/.test(read(planFile(A))), read(planFile(A)).match(/^\*\*MCP validation:.*$/m));
r = run('sync', '--feature', A);
check('AC3 only the modified test case is validated and automated again', r.revision === 3 && same(r.scope.validate, ['TC-02']) && same(r.scope.automate, ['TC-02']), r.scope);
validated(A, 'TC-02=validated');
run('record', '--feature', A, '--kind', 'automated', '--results', 'TC-02=PASS', '--phase', '4');

process.stdout.write('\nValidator corrections are not a new revision\n');
write(planFile(A), read(planFile(A)).replace('  2. Open the list — the list is shown.\n- **Expected Result:** The list is shown.', '  2. Open the list from the side menu — the list is shown.\n- **Expected Result:** The list is shown.'));
validated(A, 'TC-01=enhanced');
r = run('sync', '--feature', A);
check('a label corrected by the live validation keeps the revision', r.gate === 'READY' && r.revision === 3, [r.gate, r.revision]);
check('the corrected test case is automated again, not validated again', same(r.scope.automate, ['TC-01']) && !r.scope.validate.length, r.scope);
run('record', '--feature', A, '--kind', 'automated', '--results', 'TC-01=PASS', '--phase', '5');

process.stdout.write('\nAC2 replan removes a requirement\n');
const { 'FR-004': dropped, ...reqsV3 } = { ...reqsV2, 'FR-002': 'Saving MUST show a success message and close the form.' };
write(`specs/${A}/spec.md`, specText(reqsV3));
write(planFile(A), read(planFile(A)).replace(/### TC-04 —[\s\S]*?(?=\n## Other Spec Smoke TCs)/, '').replace(/\n\| TC-04 \|[^\n]*/, ''));
r = run('sync', '--feature', A, '--planned');
check('AC2 the removed test case is identified', same(r.changes.removed, ['TC-04']) && r.gate === 'READY' && r.revision === 4, r.changes);
r = run('sync', '--feature', A);
check('AC2 nothing unrelated is run again', r.gate === 'READY' && !r.scope.validate.length && !r.scope.automate.length && !('TC-04' in r.tcs), r.scope);
const stateA = JSON.parse(read(qcFile(A, '.smoke-state.json')));
check('AC2 its results are archived, not deleted', stateA.removed['TC-04'] && stateA.removed['TC-04'].automated.result === 'PASS' && !stateA.automated['TC-04']);
check('AC11 earlier results are still on record', stateA.validated['TC-02'].state === 'validated' && stateA.automated['TC-01'].phase === '5');
check('the spec folder holds the smoke TCs and the hidden state, nothing else', same(fs.readdirSync(path.join(ROOT, 'qc', A)), ['.smoke-state.json', 'Smoke_TCs.md']) && same(fs.readdirSync(path.join(ROOT, 'qc')), [A]), fs.readdirSync(path.join(ROOT, 'qc', A)));

process.stdout.write('\nAC6 a dependency that can be mocked\n');
const tc5 = { id: 'TC-05', title: 'Beta badge is shown', req: 'FR-003', expected: 'The badge is shown.', dep: `${B} | badge endpoint of beta | MOCKED | browser route fixture answers the badge call; does not prove the real endpoint` };
write(planFile(A), withBlock(read(planFile(A)), tc5, '05'));
run('sync', '--feature', A, '--planned');
r = run('sync', '--feature', A);
check('AC6 mocked test case: automation only, never live validation', same(r.scope.mocked, ['TC-05']) && same(r.scope.automate, ['TC-05']) && !r.scope.validate.includes('TC-05'), r.scope);
r = run('record', '--feature', A, '--kind', 'automated', '--results', 'TC-05=PASS', '--phase', '6');
check('AC6 recorded as mocked', /mocked — partial validation/.test(r.recorded['TC-05']), r.recorded);
r = run('handover', '--feature', A);
const cls = Object.fromEntries(r.currentSpec.tcs.map((t) => [t.id, t.class]));
check('AC6 a mocked pass is never reported as Passed', cls['TC-05'] === 'Mocked / Partially Validated' && r.currentSpec.counts.Passed === 2, cls);
check('handover separates Pending Dependency, carries no approval', cls['TC-03'] === 'Pending Dependency' && r.handoverNeeded === true && r.automate === true && !('devPlanApproval' in r) && !('qcSignOff' in r), cls);
check('AC6 the plan still says the real dependency is awaited', /### TC-05[\s\S]*?\*\*Validation:\*\* PENDING_DEPENDENCY — mocked in automation only/.test(read(planFile(A))));
q = run('queue');
const q5 = q.active.find((e) => e.id === `${A}/TC-05`);
check('AC6 the queue entry is MOCKED, with its limitation and its run', !!q5 && q5.status === 'MOCKED' && /does not prove the real endpoint/.test(q5.mock) && /automation PASS with a mock/.test(q5.executionStatus), q5);

process.stdout.write('\nAC8-10 a related feature collects the blocked test cases\n');
r = run('sync', '--feature', B);
check('AC8 a new feature sees the active blocked queue', r.gate === 'NO_SMOKE_TCS' && same(r.queue.active.map((e) => e.id), [`${A}/TC-03`, `${A}/TC-05`]), r.queue.active.map((e) => e.id));
const tcB = { id: 'TC-01', title: 'Beta list endpoint answers', req: 'FR-001', expected: 'Rows are returned.' };
write(planFile(B), planText(B, [tcB], [`${A}/TC-03`]));
r = run('sync', '--feature', B, '--planned');
q = run('queue');
check('AC10 the row in the other spec\'s file is the pick-up: the case leaves the active queue', !q.active.some((e) => e.id === `${A}/TC-03`) && q.pickedUp.some((e) => e.id === `${A}/TC-03` && e.pickedUpBy === B && e.status === 'TRANSFERRED'), q);
check('its own spec sees who picked it up', run('handover', '--feature', A).currentSpec.tcs.find((t) => t.id === 'TC-03').pickedUpBy === B);
check('AC8 the case is part of the new plan, apart from its own TCs', r.gate === 'READY' && r.otherSpec.length === 1 && r.otherSpec[0].id === `${A}/TC-03` && same(r.scope.validate, ['TC-01']), r.otherSpec);
check('no duplicate TC id: the other spec keeps its qualified id', !('TC-03' in r.tcs) && r.otherSpec[0].spec === A);
check('still PENDING in its own plan → not executable yet', r.otherSpec[0].validate === false && /still PENDING/.test(r.otherSpec[0].note || ''), r.otherSpec[0]);

write(planFile(A), read(planFile(A)).replace(/(\*\*External dependency:\*\* 002-beta \| list endpoint of beta \| )PENDING( \|)/, '$1AVAILABLE$2'));
r = run('sync', '--feature', B);
check('AC9 once available it enters the validator and automation scope', r.otherSpec[0].validate === true && r.otherSpec[0].automate === true, r.otherSpec[0]);
check('a dependency status change adds no Status line', !/^\*\*Status:/m.test(read(planFile(A))));
validated(A, 'TC-03=validated');
run('record', '--feature', A, '--kind', 'automated', '--results', 'TC-03=PASS', '--phase', '7');
q = run('queue');
check('AC10 resolved: out of the queue, still listed by the spec that picked it up', ![...q.active, ...q.pickedUp].some((e) => e.id === `${A}/TC-03`), q);
check('evidence stays with the original spec', JSON.parse(read(qcFile(A, '.smoke-state.json'))).automated['TC-03'].result === 'PASS' && !('TC-03' in JSON.parse(read(qcFile(B, '.smoke-state.json'))).automated));
r = run('sync', '--feature', B);
check('the spec that picked it up reports it RESOLVED', r.otherSpec[0].status === 'RESOLVED' && r.otherSpec[0].pickedUpBy === B, r.otherSpec[0]);
check('not executed twice: out of the dependent plan\'s scope after its run', r.otherSpec[0].validate === false && r.otherSpec[0].automate === false && r.otherSpec[0].class === 'Passed', r.otherSpec[0]);
r = run('sync', '--feature', A);
check('not executed twice: out of its own plan\'s scope too', !r.scope.validate.includes('TC-03') && !r.scope.automate.includes('TC-03'), r.scope);
r = run('handover', '--feature', B);
check('handover lists it under the other-spec cases', r.otherSpec.counts.Passed === 1 && r.currentSpec.counts['Not Run'] === 1, [r.otherSpec.counts, r.currentSpec.counts]);

process.stdout.write('\nA picked-up case that is still blocked goes back to the queue\n');
write(planFile(B), planText(B, [tcB], [`${A}/TC-03`, `${A}/TC-05`]));
r = run('sync', '--feature', B);
check('picked up while mocked: listed, the mock is still required', r.otherSpec.length === 2 && r.otherSpec[1].status === 'TRANSFERRED' && r.otherSpec[1].mockStillRequired === true && !run('queue').active.some((e) => e.id === `${A}/TC-05`), r.otherSpec[1]);
write(planFile(B), planText(B, [tcB], [`${A}/TC-03`]));
run('sync', '--feature', B);
q = run('queue');
check('its row removed from the other spec → active again', q.active.some((e) => e.id === `${A}/TC-05` && e.status === 'MOCKED' && e.pickedUpBy === null) && !q.pickedUp.length, q);
check('no queue folder was ever written', !fs.existsSync(path.join(ROOT, 'qc', 'Blocked_Smoke_TCs')) && same(fs.readdirSync(path.join(ROOT, 'qc')), [A, B]));

process.stdout.write('\nAutomate Smoke TCs switch (manual smoke)\n');
setAutomate(A, 'false');
r = run('sync', '--feature', A);
check('false → gate MANUAL, the steps skip themselves', r.gate === 'MANUAL' && r.automate === false && /run manually/.test(r.reason || ''), [r.gate, r.reason]);
r = run('handover', '--feature', A);
check('manual smoke → no handover needed', r.handoverNeeded === false && r.gate === 'MANUAL', r);
setAutomate(A, 'maybe');
r = run('sync', '--feature', A);
check('an unreadable value counts as true, with a warning', r.gate === 'READY' && r.automate === true && r.warnings.some((w) => /Automate Smoke TCs/.test(w)), [r.gate, r.warnings]);
write(planFile(A), read(planFile(A)).replace(/^\*\*Automate Smoke TCs:\*\* .*$/m, '- **Automate Smoke TCs**: false'));
r = run('sync', '--feature', A);
check('a bulleted switch line is read (false → MANUAL)', r.gate === 'MANUAL' && r.automate === false && r.automateDeclared === true, [r.gate, r.warnings]);
write(planFile(A), read(planFile(A)).replace(/^- \*\*Automate Smoke TCs\*\*: false\r?\n/m, ''));
r = run('sync', '--feature', A);
check('no switch line → true (the default), with a warning', r.gate === 'READY' && r.automate === true && r.automateDeclared === false && r.warnings.some((w) => /no "Automate Smoke TCs:" line/.test(w)), [r.gate, r.warnings]);
check('the switch is never a revision of the smoke TCs', r.revision === 5, r.revision);

process.stdout.write('\ninit: creates only what is missing\n');
const C = '003-gamma';
write(`specs/${C}/spec.md`, specText(reqsV1));
r = run('init', '--feature', C);
check('init creates the smoke TCs file and nothing else', same(r.created, [planFile(C)]) && r.spec === C && r.smokeTcs === planFile(C) && r.featureSpec === `specs/${C}/spec.md`
  && same(fs.readdirSync(path.join(ROOT, 'qc', C)), ['Smoke_TCs.md']) && !fs.existsSync(path.join(ROOT, 'qc', 'automation')) && !fs.existsSync(path.join(ROOT, 'qc', 'qa-manifest.json')), r);
const createdText = read(planFile(C));
check('the template is filled with the spec name and the date, without a BOM', createdText.includes(C) && !createdText.includes('[###-feature-name]') && !createdText.includes('[DATE]') && createdText.charCodeAt(0) !== 0xFEFF);
check('a file fresh from the template is UNFILLED', run('sync', '--feature', C).gate === 'UNFILLED');
r = run('init', '--feature', C, '--automation');
check('--automation adds the Playwright tree, the wording helper and the manifest',
  same(r.created, ['qc/automation/pages/', 'qc/automation/tests/', 'qc/automation/helpers/', 'qc/automation/fixtures/', 'qc/automation/helpers/soft-text.ts', 'qc/qa-manifest.json'])
  && JSON.parse(read('qc/qa-manifest.json')).paths.automationRoot === 'qc/automation' && r.automationRoot === 'qc/automation', r);
check('the helper equals the shipped template', read('qc/automation/helpers/soft-text.ts') === fs.readFileSync(path.join(HERE, '..', 'templates', 'automation', 'soft-text.ts'), 'utf8'));
r = run('init', '--feature', C, '--automation');
check('a second run creates and changes nothing', r.created.length === 0 && !r.warnings.length && read(planFile(C)) === createdText, r);
write('qc/qa-manifest.json', JSON.stringify({ paths: { automationRoot: 'tests/e2e' } }));
r = run('init', '--feature', C, '--automation');
check('a manifest that names another automation root is reported, never changed', r.warnings.some((w) => /tests\/e2e/.test(w)) && JSON.parse(read('qc/qa-manifest.json')).paths.automationRoot === 'tests/e2e', r.warnings);
fs.rmSync(path.join(ROOT, 'qc', 'qa-manifest.json'));
const E = '005-epsilon';
write(`specs/${E}/spec.md`, specText(reqsV1));
write('.specify/templates/overrides/smoke-tcs-template.md', '# Override — [###-feature-name]\n');
run('init', '--feature', E);
check('a project override of the template wins', read(planFile(E)) === `# Override — ${E}\n`, read(planFile(E)));
fs.rmSync(path.join(ROOT, '.specify', 'templates'), { recursive: true });
fs.rmSync(path.join(ROOT, 'qc', E), { recursive: true });
let bad = runFail('init');
check('several specs and no feature context → error, nothing created', !!bad && bad.gate === 'ERROR' && /--feature/.test(bad.reason) && !fs.existsSync(path.join(ROOT, 'qc', E)), bad);
fs.mkdirSync(path.join(ROOT, 'specs', '006-empty'), { recursive: true });
bad = runFail('init', '--feature', '006-empty');
check('a feature without spec.md → error', !!bad && bad.gate === 'ERROR' && /spec\.md not found/.test(bad.reason), bad);
fs.rmSync(path.join(ROOT, 'specs', '006-empty'), { recursive: true });

process.stdout.write('\nReplan that changes only plan.md\n');
const D = '004-delta';
write(`specs/${D}/spec.md`, specText(reqsV1));
write(planFile(D), planText(D, [tc1]));
r = run('sync', '--feature', D, '--planned');
check('no plan.md → planChanged is not known', r.planChanged === null && r.specChanged === false, [r.planChanged, r.specChanged]);
write(`specs/${D}/plan.md`, '# Plan\n\nNo dependency on another feature.\n');
r = run('sync', '--feature', D);
check('plan.md written after the smoke TCs → planChanged', r.planChanged === true && r.specChanged === false, [r.planChanged, r.specChanged]);
run('sync', '--feature', D, '--planned');
r = run('sync', '--feature', D);
check('planned with this plan.md → no change', r.planChanged === false, r.planChanged);
write(`specs/${D}/plan.md`, '# Plan\n\nNeeds the list endpoint of 002-beta (stub until delivered).\n');
r = run('sync', '--feature', D);
check('plan.md alone changed → planChanged, spec unchanged', r.planChanged === true && r.specChanged === false, [r.planChanged, r.specChanged]);
const stateD = JSON.parse(read(qcFile(D, '.smoke-state.json')));
delete stateD.planned.planSha;
write(qcFile(D, '.smoke-state.json'), JSON.stringify(stateD));
r = run('sync', '--feature', D);
check('a state planned before plan.md was tracked → planChanged is not known', r.planChanged === null, r.planChanged);

/* ---------------- tools: playwright-cli is reported, and installed only on --install ---------------- */
process.stdout.write('\ntools: playwright-cli\n');
// A fake playwright-cli, npx and npm, first on PATH: the check never depends on, or changes, this machine.
// playwright-cli answers only when installed.flag is there; the fake npm writes its arguments and creates that flag,
// unless npm-fails.flag tells it to fail.
const SHIMS = path.join(ROOT, '.shims');
const shim = (name) => path.join(SHIMS, name);
fs.mkdirSync(SHIMS, { recursive: true });
if (process.platform === 'win32') {
  fs.writeFileSync(shim('playwright-cli.cmd'), '@echo off\r\nif exist "%~dp0installed.flag" (\r\n  echo 9.9.9\r\n  exit /b 0\r\n)\r\nexit /b 1\r\n');
  fs.writeFileSync(shim('npx.cmd'), '@exit /b 1\r\n');
  fs.writeFileSync(shim('npm.cmd'), '@echo off\r\necho %*> "%~dp0npm-args.txt"\r\nif exist "%~dp0npm-fails.flag" (\r\n  echo registry not reachable 1>&2\r\n  exit /b 1\r\n)\r\ntype nul > "%~dp0installed.flag"\r\nexit /b 0\r\n');
} else {
  const sh = (name, body) => fs.writeFileSync(shim(name), `#!/bin/sh\nHERE=$(dirname "$0")\n${body}\n`, { mode: 0o755 });
  sh('playwright-cli', '[ -f "$HERE/installed.flag" ] && { echo 9.9.9; exit 0; }\nexit 1');
  sh('npx', 'exit 1');
  sh('npm', 'echo "$@" > "$HERE/npm-args.txt"\n[ -f "$HERE/npm-fails.flag" ] && { echo "registry not reachable" >&2; exit 1; }\n: > "$HERE/installed.flag"');
}
const PATH_KEY = Object.keys(process.env).find((k) => k.toLowerCase() === 'path') ?? 'PATH';
const shimEnv = { ...process.env, [PATH_KEY]: SHIMS + path.delimiter + (process.env[PATH_KEY] ?? '') };
const INSTALL_LINE = 'npm install -g @playwright/cli@latest';
const npmArgs = () => (fs.existsSync(shim('npm-args.txt')) ? fs.readFileSync(shim('npm-args.txt'), 'utf8').trim() : null);
const tools = (...args) => {
  try { return { status: 0, json: JSON.parse(execFileSync(process.execPath, [SCRIPT, 'tools', ...args, '--root', ROOT], { encoding: 'utf8', env: shimEnv, stdio: ['ignore', 'pipe', 'ignore'] })) }; }
  catch (e) { try { return { status: e.status, json: JSON.parse(String(e.stdout)) }; } catch { return { status: e.status, json: {} }; } }
};

let t = tools();
check('missing: found false, exit 0, the warning holds the exact install command', t.status === 0 && t.json.found === false && t.json.installCommand === INSTALL_LINE && String(t.json.warning).includes(INSTALL_LINE), t);
check('missing: the check installs nothing', npmArgs() === null && !fs.existsSync(shim('installed.flag')));
t = tools('--install', '--dry-run');
check('--install --dry-run: says what it would run and runs nothing', t.status === 0 && t.json.wouldRun === INSTALL_LINE && t.json.found === false && npmArgs() === null, t);
fs.writeFileSync(shim('npm-fails.flag'), '');
t = tools('--install');
check('--install that fails: an ERROR payload with the reason, exit 2', t.status === 2 && t.json.gate === 'ERROR' && /did not make playwright-cli available/.test(t.json.reason) && /registry not reachable/.test(t.json.reason), t);
fs.rmSync(shim('npm-fails.flag'));
fs.rmSync(shim('npm-args.txt'), { force: true });
t = tools('--install');
check('--install: runs exactly the install command, then reports the tool', t.status === 0 && npmArgs() === 'install -g @playwright/cli@latest' && t.json.installed === true && t.json.found === true && t.json.version === '9.9.9' && t.json.prefix === 'playwright-cli' && !('warning' in t.json), [t, npmArgs()]);
fs.rmSync(shim('npm-args.txt'), { force: true });
t = tools('--install');
check('found: no warning, and --install does nothing', t.status === 0 && t.json.found === true && !('installed' in t.json) && !('warning' in t.json) && npmArgs() === null, t);
check('the workspace command of playwright-cli is never part of the script', !/playwright-cli install(?!-browser)/.test(fs.readFileSync(SCRIPT, 'utf8').replace(/^\s*\/\/.*$/gm, '')));

process.stdout.write(`\n${passed} passed, ${failed} failed\n`);
if (process.argv.includes('--keep')) process.stdout.write(`kept: ${ROOT}\n`); else fs.rmSync(ROOT, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
