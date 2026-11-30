#!/usr/bin/env node
// plan-state.mjs — the one place that knows whether a smoke testing plan, its live validation and its
// automation results are still current. Node >= 18, zero dependencies. Every call prints ONE JSON payload.
//
//   node plan-state.mjs sync     [--feature <spec>] [--planned] [--all]      detect changes, apply them, return the scopes
//   node plan-state.mjs record   --kind validated|automated --results TC-01=validated,TC-02=discrepancy [--phase N] [--feature <spec>]
//   node plan-state.mjs queue    [--take <spec>/<TC> --by <spec>] [--return <spec>/<TC> --reason "<why>"]
//   node plan-state.mjs handover [--feature <spec>]                          result class of every smoke TC, read-only
//   (all: [--root <project>] [--pretty])
//
// What "changed" means — one definition, shared with the automation runner:
//   content = tc-hash of the test case (link-qc-5c engine: behaviour fields + the data rows it references)
//   req     = sha256 of the spec.md text of every requirement the test case cites (FR-001, US1, US1-AS2)
//   dep     = status of its "External dependency" field (NONE | PENDING | MOCKED | AVAILABLE)
// A result (live validation, automation) is kept only while all three equal the values it was recorded with.
//
// State: Testing/Manual_Test/<spec>/plan-state.json
//   approved   the baseline of the ONE human approval (DEV plan approval): test cases, grid rows, coverage rows, consent
//   pending    a plan revision that changed the approved scope and waits for that approval again
//   validated  per test case: the hashes and state of its last live validation
//   automated  per test case: the hashes and result of its last automation run
//
// sync writes, and only these: the Status and Plan revision header lines (approved scope changed), the Validation
// line / summary cell / two count lines of a test case whose live validation is no longer current, the
// "Replan impact" section of Impact_analysis.md, the records of Testing/Blocked_Smoke_TCs/, and the state file.
// It never edits a test case's steps or expected result, the spec, or product code.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCHEMA = 'link-qc-plan-state/1';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const HASH_REL = '.claude/skills/link-qc-5c-test-run-automation-lite/engine/scripts/tc-hash.mjs';
const QUEUE_REL = 'Testing/Blocked_Smoke_TCs';
const NO_VALUE = /^(?:—|–|-|none|n\/a)?$/i;
const OBSERVED = ['validated', 'enhanced'];
const VALID_STATES = ['validated', 'enhanced', 'discrepancy', 'not-implemented', 'draft', 'blocked'];
const RUN_RESULTS = ['PASS', 'FAIL', 'BLOCKED', 'NOT_RUN'];

/* ---------------- small helpers ---------------- */
const sha = (s) => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const exists = (p) => { try { fs.accessSync(p); return true; } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const relTo = (root, p) => path.relative(root, p).split(path.sep).join('/');
const eolOf = (text) => (text.includes('\r\n') ? '\r\n' : '\n');
const splitLines = (text) => text.replace(/\r\n?/g, '\n').split('\n');
const writeText = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text, 'utf8'); };
const cellsOf = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { args._.push(a); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) args[key] = true; else { args[key] = next; i++; }
  }
  return args;
}

function fail(reason) { process.stdout.write(JSON.stringify({ gate: 'ERROR', reason }) + '\n'); process.exit(2); }

function findRoot(arg) {
  if (arg) { const r = path.resolve(String(arg)); if (!isDir(path.join(r, '.specify'))) fail(`no .specify folder in ${r}`); return r; }
  for (const start of [HERE, process.cwd()]) {
    let dir = start;
    for (;;) {
      if (isDir(path.join(dir, '.specify'))) return dir;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return fail('no .specify folder found above this script or the current directory');
}

/** Same order as setup-testing.ps1: --feature, the Spec Kit feature context, the git branch, the only specs/* folder. */
function resolveFeature(root, arg) {
  const candidate = (value) => {
    if (!value) return null;
    for (const c of [String(value), path.join(root, String(value)), path.join(root, 'specs', String(value))]) if (isDir(c)) return path.resolve(c);
    return null;
  };
  if (arg) { const d = candidate(arg); if (!d) fail(`feature directory '${arg}' not found`); return d; }
  let dir = candidate(process.env.SPECIFY_FEATURE_DIRECTORY);
  if (!dir) { try { dir = candidate(JSON.parse(fs.readFileSync(path.join(root, '.specify', 'feature.json'), 'utf8')).feature_directory); } catch { /* no feature context */ } }
  if (!dir) dir = candidate(process.env.SPECIFY_FEATURE);
  if (!dir) { try { dir = candidate(execFileSync('git', ['-C', root, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch { /* not a git repository */ } }
  if (!dir) {
    const specs = path.join(root, 'specs');
    const dirs = isDir(specs) ? fs.readdirSync(specs, { withFileTypes: true }).filter((e) => e.isDirectory()) : [];
    if (dirs.length === 1) dir = path.join(specs, dirs[0].name);
    else fail(`cannot tell which feature to use (${dirs.length} folders under specs/). Pass --feature <name>.`);
  }
  return dir;
}

async function loadHashLib(root) {
  // The project's installed skill; then (extension repository, self-test) the copy next to this script or in the project it is installed in.
  const candidates = [path.join(root, HASH_REL), path.resolve(HERE, '..', 'claude', 'skills', 'link-qc-5c-test-run-automation-lite', 'engine', 'scripts', 'tc-hash.mjs')];
  for (let dir = HERE; ; dir = path.dirname(dir)) {
    if (isDir(path.join(dir, '.specify'))) { candidates.push(path.join(dir, HASH_REL)); break; }
    if (path.dirname(dir) === dir) break;
  }
  for (const file of candidates) {
    if (exists(file)) return import(pathToFileURL(file).href);
  }
  return fail(`test-case hash script not found (${HASH_REL}); the automation skill is not installed`);
}

/* ---------------- the plan document ---------------- */
function fieldOf(tc, name) {
  const key = Object.keys(tc.fields || {}).find((k) => k.toLowerCase() === name.toLowerCase());
  const f = key ? tc.fields[key] : null;
  return { value: f ? String(f.value || '').trim() : '', items: (f && f.items) || [] };
}

function depOf(tc) {
  const value = fieldOf(tc, 'External dependency').value;
  if (NO_VALUE.test(value)) return { status: 'NONE' };
  const parts = value.split('|').map((s) => s.trim());
  const status = (parts[2] || '').toUpperCase().match(/^(PENDING|MOCKED|AVAILABLE)\b/);
  // An unreadable status is treated as PENDING: a test case is never run on a dependency nobody confirmed.
  return { source: parts[0] || '?', what: parts[1] || '', status: status ? status[1] : 'PENDING', note: parts[3] || '', unreadable: !status };
}

function sectionRange(lines, re) {
  const start = lines.findIndex((l) => re.test(l));
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length && !/^##\s/.test(lines[end])) end++;
  return [start, end];
}

/** First table of a section: { header: [lowercase cells], rows: [{ line, cells }] }. */
function tableOf(lines, range) {
  const table = { header: null, headerLine: -1, rows: [] };
  if (!range) return table;
  for (let i = range[0] + 1; i < range[1]; i++) {
    if (!/^\|/.test(lines[i].trim())) { if (table.header) break; continue; }
    const cells = cellsOf(lines[i]);
    if (!table.header) { table.header = cells.map((c) => c.toLowerCase()); table.headerLine = i; continue; }
    if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
    table.rows.push({ line: i, cells });
  }
  return table;
}

/** Approved plan items that are not test cases: grid rows, coverage rows, the data-change consent, other-spec rows. */
function planItems(lines) {
  const items = {};
  for (const row of tableOf(lines, sectionRange(lines, /^##\s+High-Level Test Cases/i)).rows) {
    if (/^HL-\d+/i.test(row.cells[0])) items[row.cells[0].toUpperCase()] = sha(norm(row.cells.join('|')));
  }
  const coverage = tableOf(lines, sectionRange(lines, /^##\s+Unit and Integration Test Coverage/i));
  if (coverage.header) {
    const col = (name) => coverage.header.findIndex((h) => h.startsWith(name));
    const [check, element, point, level] = ['check', 'form element', 'point', 'level'].map(col);
    for (const row of coverage.rows) {
      const key = [check, element, point].map((i) => norm(row.cells[i] ?? '')).join(' | ');
      if (key.replace(/[| ]/g, '') === '') continue;
      // Where, Test and Status are filled by the form validation check after approval: results, not scope.
      items['COV: ' + key] = sha(norm(row.cells[level] ?? ''));
    }
  }
  for (const row of tableOf(lines, sectionRange(lines, /^##\s*0\.\s*Environment/i)).rows) {
    if (row.cells.some((c) => /data changes/i.test(c))) items['ENV: data changes'] = sha(norm(row.cells.slice(1, 3).join('|')));
  }
  for (const row of tableOf(lines, sectionRange(lines, /^##\s+Other Spec Smoke TCs/i)).rows) {
    if (/^[^\s|]+\/[A-Z][A-Z0-9]*-/.test(row.cells[0])) items['OTHER: ' + row.cells[0]] = sha('listed');
  }
  return items;
}

/* ---------------- requirement text of spec.md ---------------- */
function reqText(lines, id) {
  if (!lines) return '?';
  const story = id.match(/^US(\d+)(?:-AS(\d+))?$/);
  if (story) {
    const start = lines.findIndex((l) => new RegExp('^#{2,4}\\s+User Story\\s+' + story[1] + '\\b', 'i').test(l));
    if (start < 0) return '?';
    let end = start + 1;
    while (end < lines.length && !/^#{1,3}\s/.test(lines[end])) end++;
    const section = lines.slice(start, end);
    if (!story[2]) return section.join('\n');
    const head = section.findIndex((l) => /Acceptance Scenarios/i.test(l));
    const first = section.findIndex((l, n) => n > head && head >= 0 && new RegExp('^\\s*' + story[2] + '[.)]\\s').test(l));
    if (first < 0) return '?';
    let last = first + 1;
    while (last < section.length && !/^\s*\d+[.)]\s/.test(section[last]) && !/^(#{1,6}\s|---)/.test(section[last])) last++;
    return section.slice(first, last).join('\n');
  }
  const re = new RegExp('\\*\\*' + id.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&') + '\\*\\*');
  let at = lines.findIndex((l) => re.test(l) && /^\s*[-*]\s/.test(l));
  if (at < 0) at = lines.findIndex((l) => re.test(l));
  if (at < 0) return '?';
  let end = at + 1;
  while (end < lines.length && lines[end].trim() !== '' && !/^\s*[-*]\s+\*\*/.test(lines[end]) && !/^#{1,6}\s/.test(lines[end])) end++;
  return lines.slice(at, end).join('\n');
}

function reqHash(tc, specLines) {
  const ids = [...new Set(fieldOf(tc, 'Requirement').value.match(/\b(?:US\d+(?:-AS\d+)?|[A-Z]{2,6}-\d+[A-Za-z]?)\b/g) || [])].sort();
  if (!ids.length) return { hash: sha('no requirement cited'), missing: [] };
  const texts = ids.map((id) => [id, norm(reqText(specLines, id))]);
  return { hash: sha(texts.map(([id, t]) => id + '=' + t).join('\n')), missing: texts.filter(([, t]) => t === '?').map(([id]) => id) };
}

/* ---------------- state ---------------- */
function loadState(file, spec) {
  let state = null;
  try { state = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first run */ }
  return { schema: SCHEMA, spec, approved: null, pending: null, planned: null, validated: {}, automated: {}, removed: {}, impactSig: null, history: [], ...(state || {}) };
}
const saveState = (file, state) => writeText(file, JSON.stringify(state, null, 2) + '\n');
const logEvent = (state, event, detail) => { state.history.push({ date: today(), event, ...detail }); if (state.history.length > 200) state.history.splice(0, state.history.length - 200); };
const sameRecord = (rec, cur) => !!rec && rec.content === cur.content && rec.req === cur.req && rec.dep === cur.dep;

/* ---------------- shared blocked queue ---------------- */
const recordFile = (root, spec, tc) => path.join(root, QUEUE_REL, `${spec}--${tc}.md`);

function readRecord(file) {
  const lines = splitLines(fs.readFileSync(file, 'utf8'));
  const fields = {};
  const history = [];
  let inHistory = false;
  for (const l of lines) {
    if (/^##\s+History/i.test(l)) { inHistory = true; continue; }
    if (inHistory) { if (/^\s*-\s/.test(l)) history.push(l.replace(/^\s*-\s+/, '')); continue; }
    const m = l.match(/^-\s+\*\*([^*]+?):\*\*\s*(.*)$/);
    if (m) fields[m[1].trim()] = m[2].trim();
  }
  return { file, fields, history };
}

const RECORD_FIELDS = ['Status', 'Original spec', 'Feature', 'Smoke TC', 'Definition', 'Depends on', 'What is needed', 'Reason blocked', 'Mock', 'Execution status', 'Picked up by', 'Updated'];
function renderRecord(rec) {
  return [
    `# Blocked smoke TC — ${rec.fields['Original spec']}/${String(rec.fields['Smoke TC'] || '').split(' — ')[0]}`,
    '',
    'Kept by `plan-state.mjs`: do not edit by hand. Statuses: BLOCKED and MOCKED are the active queue;',
    'TRANSFERRED = taken into the plan named under "Picked up by"; RESOLVED = the dependency is available.',
    '',
    ...RECORD_FIELDS.map((k) => `- **${k}:** ${rec.fields[k] || '—'}`),
    '',
    '## History',
    '',
    ...rec.history.map((h) => `- ${h}`),
    '',
  ].join('\n');
}

function listRecords(root) {
  const dir = path.join(root, QUEUE_REL);
  if (!isDir(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /--[^/]+\.md$/.test(f)).sort().map((f) => readRecord(path.join(dir, f)));
}

const recordSummary = (root, rec) => ({
  id: `${rec.fields['Original spec']}/${String(rec.fields['Smoke TC'] || '').split(' — ')[0]}`,
  status: rec.fields.Status, spec: rec.fields['Original spec'], feature: rec.fields.Feature, tc: rec.fields['Smoke TC'],
  dependsOn: rec.fields['Depends on'], whatIsNeeded: rec.fields['What is needed'], reason: rec.fields['Reason blocked'], mock: rec.fields.Mock,
  executionStatus: rec.fields['Execution status'], pickedUpBy: rec.fields['Picked up by'], record: relTo(root, rec.file),
});

function executionStatus(info, state) {
  const a = state.automated[info.id];
  const v = state.validated[info.id];
  const parts = [];
  if (v && sameRecord(v, info)) parts.push(`live validation ${v.state} (${v.date})`);
  if (a && sameRecord(a, info)) parts.push(`automation ${a.result}${a.mocked ? ' with a mock — partial validation' : ''} (phase ${a.phase ?? '?'}, ${a.date})`);
  if (parts.length) return parts.join(' · ');
  return info.dep === 'PENDING' ? 'PENDING_DEPENDENCY — never run' : 'not run yet';
}

/** Keeps the queue records of one spec equal to the dependency fields of its plan. Returns what it changed. */
function syncQueue(root, spec, feature, infos, state, revision) {
  const changed = [];
  const own = listRecords(root).filter((r) => r.fields['Original spec'] === spec);
  const byTc = new Map(own.map((r) => [String(r.fields['Smoke TC'] || '').split(' — ')[0], r]));
  const stamp = today();
  const withoutDate = (text) => text.replace(/^- \*\*Updated:\*\*.*$/m, '');
  const save = (rec, note) => {
    if (note) rec.history.push(`${stamp} — ${rec.fields.Status} — ${note}`);
    const before = exists(rec.file) ? fs.readFileSync(rec.file, 'utf8').replace(/\r\n/g, '\n') : null;
    if (!note && before !== null && withoutDate(before) === withoutDate(renderRecord(rec))) return;
    rec.fields.Updated = stamp;
    writeText(rec.file, renderRecord(rec));
    changed.push({ record: relTo(root, rec.file), status: rec.fields.Status, note: note || 'details updated' });
  };
  for (const info of infos) {
    const waiting = info.dep === 'PENDING' || info.dep === 'MOCKED';
    let rec = byTc.get(info.id);
    if (!waiting && !rec) continue;
    if (!rec) rec = { file: recordFile(root, spec, info.id), fields: { 'Picked up by': '—' }, history: [] };
    byTc.delete(info.id);
    const active = info.dep === 'MOCKED' ? 'MOCKED' : 'BLOCKED';
    let note = null;
    const was = rec.fields.Status;
    if (waiting) {
      if (!was) { rec.fields.Status = active; note = `created from plan revision R${revision}: waits for ${info.depInfo.source}`; }
      else if (was === 'RESOLVED') { rec.fields.Status = active; note = `blocked again in plan revision R${revision}`; }
      else if (was !== 'TRANSFERRED' && was !== active) { rec.fields.Status = active; note = active === 'MOCKED' ? 'now runs with a mock; still waits for the real dependency' : 'the mock was dropped; blocked'; }
    } else if (was && was !== 'RESOLVED') {
      rec.fields.Status = 'RESOLVED';
      note = `dependency ${info.dep === 'AVAILABLE' ? 'available' : 'no longer declared'} in plan revision R${revision}`;
    }
    Object.assign(rec.fields, {
      'Original spec': spec, Feature: feature, 'Smoke TC': `${info.id} — ${info.title}`,
      Definition: `Testing/Manual_Test/${spec}/Testing_plans.md, section "### ${info.id}" (single source; never copied)`,
      'Execution status': executionStatus(info, state),
    });
    if (waiting) {
      Object.assign(rec.fields, {
        'Depends on': info.depInfo.source, 'What is needed': info.depInfo.what || '—',
        'Reason blocked': info.dep === 'MOCKED' ? 'the real dependency is not available; the automation runs with a mock' : (info.depInfo.note || 'the dependency is not available and cannot be mocked'),
        Mock: info.dep === 'MOCKED' ? (info.depInfo.note || 'yes — see "Cross-Spec Dependencies" in the plan') : 'no',
      });
    }
    save(rec, note);
  }
  for (const rec of byTc.values()) { // the test case left the plan
    if (rec.fields.Status === 'RESOLVED') continue;
    rec.fields.Status = 'RESOLVED';
    rec.fields['Execution status'] = 'test case removed from its plan';
    save(rec, `test case removed from the plan in revision R${revision}`);
  }
  return changed;
}

/* ---------------- result class of a test case (handover) ---------------- */
function classify(info, state) {
  if (info.dep === 'PENDING') return 'Pending Dependency';
  const a = sameRecord(state.automated[info.id], info) ? state.automated[info.id] : null;
  const v = sameRecord(state.validated[info.id], info) ? state.validated[info.id] : null;
  if (v && v.state === 'discrepancy') return 'Failed';
  if (a) {
    if (a.result === 'FAIL') return 'Failed';
    if (a.result === 'PASS') return a.mocked ? 'Mocked / Partially Validated' : 'Passed';
    if (a.result === 'BLOCKED') return 'Blocked';
    return 'Not Run';
  }
  if (v) {
    if (OBSERVED.includes(v.state)) return info.candidate ? 'Not Run' : 'Passed';
    if (v.state === 'blocked') return 'Blocked';
  }
  return 'Not Run';
}

/* ---------------- analysis of one spec's plan ---------------- */
function analyze(ctx, spec, opt = {}) {
  const { root, lib } = ctx;
  if (ctx.cache.has(spec) && !opt.write) return ctx.cache.get(spec);
  const dir = path.join(root, 'Testing', 'Manual_Test', spec);
  const planPath = path.join(dir, 'Testing_plans.md');
  const statePath = path.join(dir, 'plan-state.json');
  const base = { spec, plan: relTo(root, planPath), stateFile: relTo(root, statePath) };
  if (!exists(planPath)) return { ...base, gate: 'NO_PLAN', reason: 'the testing plan does not exist — run the link-qc `test-plan` step', tcs: {} };

  let text = fs.readFileSync(planPath, 'utf8');
  const eol = eolOf(text);
  let lines = splitLines(text);
  if (/ACTION REQUIRED \(filled by/.test(text) || /^###\s+TC-\d+\s+—\s+\[Description\]/m.test(text)) {
    return { ...base, gate: 'UNFILLED', reason: 'the testing plan is still the unfilled template — run the link-qc `test-plan` step', tcs: {} };
  }

  const specFile = path.join(opt.featureDir || path.join(root, 'specs', spec), 'spec.md');
  const specText = exists(specFile) ? fs.readFileSync(specFile, 'utf8') : null;
  const specLines = specText === null ? null : splitLines(specText);
  const state = loadState(statePath, spec);
  const feature = norm((lines.find((l) => /^#\s/.test(l)) || spec).replace(/^#\s+/, '').replace(/^Testing Plan\s*—\s*Smoke\s*—\s*/i, ''));
  const data = lib.parseTestData(text);
  const warnings = [];

  const infos = lib.parseTcDocument(text).map((tc) => {
    const depInfo = depOf(tc);
    const req = reqHash(tc, specLines);
    if (depInfo.unreadable) warnings.push(`${tc.id}: "External dependency" has no readable status (PENDING | MOCKED | AVAILABLE); treated as PENDING`);
    if (req.missing.length && specLines) warnings.push(`${tc.id}: requirement ${req.missing.join(', ')} not found in spec.md`);
    const human = ['Steps', 'Expected Result'].flatMap((n) => { const f = fieldOf(tc, n); return [f.value, ...f.items]; }).some((l) => /^\s*\[HUMAN\]/.test(String(l)));
    return {
      id: tc.id, title: tc.title, content: lib.tcHash(tc, data), req: req.hash, dep: depInfo.status, depInfo,
      smoke: /^YES\b/i.test(fieldOf(tc, 'Smoke').value), candidate: /^YES\b/i.test(fieldOf(tc, 'Automation Candidate').value) && !human,
      validation: fieldOf(tc, 'Validation').value,
    };
  });
  const cur = Object.fromEntries(infos.map((i) => [i.id, i]));
  const items = planItems(lines);

  /* --- approval: one human act, recorded here --- */
  const statusLine = lines.findIndex((l) => /^\*{0,2}Status:/.test(l));
  const statusValue = statusLine < 0 ? '' : lines[statusLine].replace(/^\*{0,2}Status:\*{0,2}\s*/, '').trim();
  let isApproved = /^APPROVED\b/i.test(statusValue);
  const snapshot = () => ({ tcs: Object.fromEntries(infos.map((i) => [i.id, { content: i.content, req: i.req }])), items: { ...items } });
  const diffAgainst = (approved) => {
    const d = { added: [], removed: [], modified: [], items: [] };
    for (const i of infos) {
      const was = approved.tcs[i.id];
      if (!was) d.added.push(i.id);
      else if (was.content !== i.content && state.validated[i.id]?.content !== i.content) d.modified.push(i.id);
    }
    for (const id of Object.keys(approved.tcs)) if (!cur[id]) d.removed.push(id);
    for (const k of new Set([...Object.keys(approved.items || {}), ...Object.keys(items)])) if ((approved.items || {})[k] !== items[k]) d.items.push(k);
    return d;
  };
  const isEmpty = (d) => !d.added.length && !d.removed.length && !d.modified.length && !d.items.length;
  const describe = (d) => [...d.added.map((x) => '+' + x), ...d.modified.map((x) => '~' + x), ...d.removed.map((x) => '−' + x), ...(d.items.length ? [`${d.items.length} plan row(s)`] : [])].join(', ');

  let planEdited = false;
  let flipped = false;
  let diff = { added: [], removed: [], modified: [], items: [] };
  let event = null;
  const setHeader = (re, value, after) => {
    const at = lines.findIndex((l) => re.test(l));
    if (at >= 0) { if (lines[at] !== value) { lines[at] = value; planEdited = true; } return; }
    if (after >= 0) { lines.splice(after + 1, 0, value); planEdited = true; }
  };
  const revisionLine = (textValue) => setHeader(/^\*{0,2}Plan revision:/, `**Plan revision:** ${textValue}`, lines.findIndex((l) => /^\*{0,2}Status:/.test(l)));
  const capture = (revision) => {
    const previous = state.approved;
    state.approved = { revision, date: today(), changes: previous ? diff : null, ...snapshot() };
    state.pending = null;
    event = { event: 'approved', revision };
    logEvent(state, 'approved', { revision, changes: previous ? describe(diff) : 'first approval' });
    if (opt.write) revisionLine(`R${revision} — approved ${today()}`);
  };

  if (!state.approved) {
    if (isApproved && opt.write) capture(state.pending?.revision ?? 1);
  } else {
    diff = diffAgainst(state.approved);
    if (opt.write) {
      if (isApproved && state.pending) { capture(state.pending.revision); diff = { added: [], removed: [], modified: [], items: [] }; }
      else if (!isEmpty(diff)) {
        const revision = state.approved.revision + 1;
        const summary = describe(diff);
        if (!state.pending || state.pending.summary !== summary) {
          state.pending = { revision, date: today(), summary, changes: diff };
          event = { event: 'revision-pending', revision, summary };
          logEvent(state, 'revision-pending', { revision, changes: summary });
        }
        if (isApproved) { // the approved scope changed after the approval: that approval no longer covers the plan
          lines[statusLine] = lines[statusLine].replace(/^(\*{0,2}Status:\*{0,2}\s*).*$/, '$1PENDING HUMAN REVIEW');
          planEdited = true;
          flipped = true;
          isApproved = false;
        }
        revisionLine(`R${revision} — pending approval (changed since R${state.approved.revision}: ${summary})`);
      } else if (state.pending && !isApproved) {
        state.pending = { ...state.pending, summary: 'no difference left', changes: diff };
      }
    }
  }
  const revision = state.pending?.revision ?? state.approved?.revision ?? 1;
  // What this revision changed: the open difference, or (once approved) the difference that revision was approved with.
  const shown = !isEmpty(diff) ? diff : (state.approved?.changes || diff);

  /* --- removed test cases: their results leave the active state, with their history --- */
  if (opt.write && state.approved) {
    for (const id of new Set([...Object.keys(state.validated), ...Object.keys(state.automated)])) {
      if (cur[id]) continue;
      state.removed[id] = { removedIn: revision, date: today(), validated: state.validated[id] || null, automated: state.automated[id] || null };
      delete state.validated[id];
      delete state.automated[id];
    }
  }

  /* --- per test case: what is still current --- */
  const whyStale = (rec, info) => (rec.content !== info.content ? 'test case changed' : rec.req !== info.req ? 'requirement text changed' : 'dependency status changed');
  const tcs = {};
  const scope = { validate: [], automate: [], mocked: [], pendingDependency: [], keptValidation: [], keptAutomation: [], notCandidates: [] };
  const stale = [];
  for (const info of infos) {
    const v = state.validated[info.id];
    const a = state.automated[info.id];
    const base0 = state.approved?.tcs[info.id];
    // Requirement text: compared with what the last results were recorded with, else with the approved baseline.
    const records = [v, a].filter(Boolean);
    const reqMoved = records.length ? records.some((r) => r.req !== info.req) : !!base0 && base0.req !== info.req;
    const change = !state.approved ? 'new' : (!base0 || shown.added.includes(info.id)) ? 'added' : shown.modified.includes(info.id) ? 'modified' : reqMoved ? 'requirement changed' : 'unchanged';
    const entry = { title: info.title, change, dependency: info.dep, smoke: info.smoke, candidate: info.candidate };
    if (info.dep !== 'NONE') entry.dependsOn = info.depInfo.source;

    const liveEligible = info.smoke && (info.dep === 'NONE' || info.dep === 'AVAILABLE');
    const vCurrent = sameRecord(v, info);
    if (v && !vCurrent) stale.push({ id: info.id, kind: 'validation', why: whyStale(v, info), was: `${v.state} on ${v.date}` });
    if (liveEligible && (opt.all || !(vCurrent && OBSERVED.includes(v.state)))) {
      entry.validate = !v ? 'not validated yet' : !vCurrent ? whyStale(v, info) : opt.all && OBSERVED.includes(v.state) ? 'full run requested' : `last state: ${v.state}`;
      scope.validate.push(info.id);
    } else if (vCurrent) { entry.validationKept = `${v.state} on ${v.date}`; scope.keptValidation.push(info.id); }

    const runEligible = info.smoke && info.candidate && info.dep !== 'PENDING';
    const aCurrent = sameRecord(a, info);
    if (a && !aCurrent) stale.push({ id: info.id, kind: 'automation', why: whyStale(a, info), was: `${a.result} on ${a.date}` });
    if (runEligible && (opt.all || !(aCurrent && a.result === 'PASS'))) {
      entry.automate = !a ? 'not automated yet' : !aCurrent ? whyStale(a, info) : opt.all && a.result === 'PASS' ? 'full run requested' : `last result: ${a.result}`;
      scope.automate.push(info.id);
    } else if (aCurrent) { entry.automationKept = `${a.result} on ${a.date}`; scope.keptAutomation.push(info.id); }

    if (info.dep === 'PENDING') scope.pendingDependency.push(info.id);
    if (info.dep === 'MOCKED') scope.mocked.push(info.id);
    if (info.smoke && !info.candidate) scope.notCandidates.push(info.id);
    entry.class = classify(info, state);
    tcs[info.id] = entry;
  }

  /* --- a result that is no longer current must not read as valid in the plan --- */
  const marked = [];
  if (opt.write) {
    const summary = tableOf(lines, sectionRange(lines, /^##\s+Summary/i));
    const validationCol = summary.header ? summary.header.indexOf('validation') : -1;
    for (const info of infos) {
      const v = state.validated[info.id];
      const outdated = v && !sameRecord(v, info) && /^(validated|enhanced|discrepancy)\b/i.test(info.validation);
      const waitText = info.dep === 'PENDING' ? `PENDING_DEPENDENCY — waits for ${info.depInfo.source}${info.depInfo.what ? ': ' + info.depInfo.what : ''}`
        : info.dep === 'MOCKED' ? `PENDING_DEPENDENCY — mocked in automation only; waits for the real ${info.depInfo.source}` : null;
      const waits = waitText !== null && info.validation !== waitText;
      const released = waitText === null && /^PENDING_DEPENDENCY\b/.test(info.validation);
      if (!outdated && !waits && !released) continue;
      const value = waits ? waitText
        : outdated ? `draft — not app-validated (stale — ${whyStale(v, info)} in plan revision R${revision}; was ${v.state} on ${v.date})`
        : 'draft — not app-validated';
      const head = lines.findIndex((l) => new RegExp('^###\\s+' + info.id + '(\\s|$)').test(l));
      if (head < 0) continue;
      let end = head + 1;
      while (end < lines.length && !/^#{1,3}\s/.test(lines[end])) end++;
      for (let i = head + 1; i < end; i++) {
        const m = lines[i].match(/^(\s{0,1}[-*]\s+\*\*Validation:\*\*\s*).*$/);
        if (m) { lines[i] = m[1] + value; break; }
      }
      const row = summary.rows.find((r) => r.cells[0] === info.id);
      if (row && validationCol >= 0) { row.cells[validationCol] = value; lines[row.line] = '| ' + row.cells.join(' | ') + ' |'; }
      info.validation = value;
      marked.push(info.id);
      planEdited = true;
    }
    if (marked.length) {
      const count = { validated: 0, enhanced: 0, discrepancy: 0, 'not-implemented': 0, pending: 0, draft: 0 };
      for (const info of infos) {
        const s = info.validation.toLowerCase();
        const key = s.startsWith('validated') ? 'validated' : s.startsWith('enhanced') ? 'enhanced' : s.startsWith('discrepancy') ? 'discrepancy' : s.startsWith('not-implemented') ? 'not-implemented' : s.startsWith('pending_dependency') ? 'pending' : 'draft';
        count[key]++;
      }
      const observed = count.validated + count.enhanced + count.discrepancy;
      const at = lines.findIndex((l) => /^\*{0,2}MCP validation:/.test(l));
      if (at >= 0) {
        const tail = (lines[at].match(/\s—\sby\s.*$/) || [''])[0];
        lines[at] = `**MCP validation:** ${count.validated} validated / ${count.enhanced} enhanced / 0 inferred / ${count.discrepancy} discrepancy / ${count['not-implemented']} not-implemented / ${count.draft} draft — not app-validated / ${count.pending} pending dependency${tail}`;
      }
      const progress = lines.findIndex((l) => /^\*{0,2}App validation progress:/.test(l));
      if (progress >= 0) lines[progress] = `**App validation progress:** ${observed}/${infos.length} TCs observed live (${infos.length ? Math.round((observed / infos.length) * 100) : 0}%)`;
    }
  }

  /* --- replan impact: written once per detected change set, never rewritten afterwards --- */
  let impact = null;
  if (opt.write && (state.approved || stale.length)) {
    const reqChanged = infos.filter((i) => tcs[i.id].change === 'requirement changed').map((i) => i.id + ':' + i.req.slice(0, 12));
    const depChanged = stale.filter((s) => s.why === 'dependency status changed').map((s) => s.id + s.kind);
    const sig = isEmpty(shown) && !reqChanged.length && !depChanged.length ? null : sha(JSON.stringify([revision, shown, reqChanged, depChanged]));
    if (sig && sig !== state.impactSig) {
      const file = path.join(dir, 'Impact_analysis.md');
      const title = `## Replan impact — R${revision} — ${today()}`;
      const waitsApproval = !isApproved ? ` — waits for the approval of plan revision R${revision}` : '';
      const rerun = (id, kind) => {
        const e = tcs[id];
        const why = kind === 'validation' ? e.validate : e.automate;
        const kept = kind === 'validation' ? e.validationKept : e.automationKept;
        if (why) return `${why.startsWith('not ') ? 'run' : 're-run'} — ${why}${waitsApproval}`;
        if (kept) return `kept — ${kept}`;
        if (e.dependency === 'PENDING') return 'not run — pending dependency';
        if (kind === 'validation' && e.dependency === 'MOCKED') return 'not run live — mocked in automation only';
        if (kind === 'automation' && !e.candidate) return 'not automated — not a candidate';
        return 'not run';
      };
      const rows = infos.map((i) => `| ${i.id} | ${tcs[i.id].change} | ${rerun(i.id, 'validation')} | ${rerun(i.id, 'automation')} |`);
      for (const id of shown.removed) rows.push(`| ${id} | removed | obsolete — results archived in plan-state.json | obsolete — its spec file is no longer in scope |`);
      const block = [
        title, '',
        `What plan revision R${revision} changed against the baseline approved before it, and what that makes run again. Only the rows marked "run" or "re-run" are validated and automated; every other result and its evidence is kept as it is.`,
        ...(shown.items.length ? ['', `Plan rows changed (grid, coverage, consent, other-spec rows): ${shown.items.join('; ')}`] : []),
        '', '| Smoke TC | Change | Live validation | Automation |', '|---|---|---|---|', ...rows, '',
      ];
      const old = exists(file) ? splitLines(fs.readFileSync(file, 'utf8')) : [`# Impact analysis — ${spec}`, '', 'What must be run again, and why. Replan impact is written by `plan-state.mjs`; fix impact by the link-qc `smoke-fix-retest` step.', ''];
      const at = old.findIndex((l) => l.startsWith(`## Replan impact — R${revision} —`));
      if (at >= 0) { let end = at + 1; while (end < old.length && !/^##\s/.test(old[end])) end++; old.splice(at, end - at, ...block); }
      else { while (old.length && old[old.length - 1].trim() === '') old.pop(); old.push('', ...block); }
      writeText(file, old.join('\n'));
      state.impactSig = sig;
      impact = { file: relTo(root, file), section: title };
    }
    if (!sig) state.impactSig = null;
  }

  /* --- shared blocked queue + what this spec picked up from other specs --- */
  const queueChanges = opt.write ? syncQueue(root, spec, feature, infos, state, revision) : [];
  if (opt.write) {
    if (opt.planned && specText !== null) state.planned = { specSha: sha(specText), date: today() };
    if (planEdited) writeText(planPath, lines.join(eol));
    saveState(statePath, state);
  }

  let gate = 'READY';
  let reason = null;
  if (!isApproved) {
    gate = 'NOT_APPROVED';
    reason = state.approved
      ? `plan revision R${revision} changed the approved scope (${state.pending?.summary || describe(diff) || 'see the plan'}) and waits for the plan reviewer's approval`
      : 'the plan was not approved yet (Status is not APPROVED)';
  }
  const result = {
    ...base, gate, reason, status: isApproved ? 'APPROVED' : flipped ? 'PENDING HUMAN REVIEW' : statusValue, feature, revision,
    approvedRevision: state.approved?.revision ?? null, event,
    specChanged: specText === null ? null : state.planned ? state.planned.specSha !== sha(specText) : null,
    changes: { ...shown, open: !isEmpty(diff), stale }, marked, impact, scope, tcs, queueChanges, warnings,
    items: { grid: Object.keys(items).filter((k) => k.startsWith('HL-')).length, coverage: Object.keys(items).filter((k) => k.startsWith('COV: ')).length },
  };
  ctx.cache.set(spec, result);
  return result;
}

/** Records another spec's plan lists under "Picked up by": executed and recorded under their own spec, never twice. */
function otherSpecOf(ctx, spec) {
  const out = [];
  for (const rec of listRecords(ctx.root)) {
    const s = recordSummary(ctx.root, rec);
    if (!String(s.pickedUpBy || '').startsWith(spec + ' ') && s.pickedUpBy !== spec) continue;
    const tcId = String(s.tc || '').split(' — ')[0];
    const owner = analyze(ctx, s.spec, { write: false });
    const tc = owner.tcs[tcId];
    const ownerReady = owner.gate === 'READY';
    out.push({
      ...s, ownerPlan: owner.plan, ownerGate: owner.gate, dependency: tc ? tc.dependency : 'removed',
      validate: !!(tc && ownerReady && tc.dependency === 'AVAILABLE' && owner.scope.validate.includes(tcId)),
      automate: !!(tc && ownerReady && tc.dependency !== 'PENDING' && owner.scope.automate.includes(tcId)),
      mockStillRequired: tc ? tc.dependency === 'MOCKED' : false,
      class: tc ? tc.class : 'Not Run',
      note: !tc ? 'the test case is no longer in its plan' : !ownerReady ? `its own plan is ${owner.gate}` : tc.dependency === 'PENDING' ? 'still PENDING in its own plan: set its "External dependency" to AVAILABLE there once this feature delivers it' : null,
    });
  }
  return out;
}

/* ---------------- commands ---------------- */
const args = parseArgs(process.argv.slice(2));
const command = args._[0] || 'sync';
const root = findRoot(args.root);
const ctx = { root, lib: await loadHashLib(root), cache: new Map() };
const print = (payload) => process.stdout.write((args.pretty ? JSON.stringify(payload, null, 2) : JSON.stringify(payload)) + '\n');
const featureOf = () => { const dir = resolveFeature(root, typeof args.feature === 'string' ? args.feature : null); return { dir, spec: path.basename(dir) }; };
const activeQueue = (exceptSpec) => listRecords(root).map((r) => recordSummary(root, r)).filter((r) => (r.status === 'BLOCKED' || r.status === 'MOCKED') && r.spec !== exceptSpec);

if (command === 'sync') {
  const { dir, spec } = featureOf();
  const result = analyze(ctx, spec, { write: true, featureDir: dir, planned: !!args.planned, all: !!args.all });
  print({ ...result, otherSpec: otherSpecOf(ctx, spec), queue: { folder: QUEUE_REL, active: activeQueue(spec) } });
} else if (command === 'record') {
  const { dir, spec } = featureOf();
  const kind = String(args.kind || '');
  if (!['validated', 'automated'].includes(kind)) fail('--kind validated|automated is required');
  const allowed = kind === 'validated' ? VALID_STATES : RUN_RESULTS;
  const pairs = String(args.results || '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => s.split('='));
  if (!pairs.length) fail('--results TC-01=<value>,… is required');
  const before = analyze(ctx, spec, { write: false, featureDir: dir });
  if (before.gate === 'NO_PLAN' || before.gate === 'UNFILLED') fail(before.reason);
  const statePath = path.join(root, before.stateFile);
  const state = loadState(statePath, spec);
  const lib = ctx.lib;
  const planText = fs.readFileSync(path.join(root, before.plan), 'utf8');
  const specFile = path.join(dir, 'spec.md');
  const specLines = exists(specFile) ? splitLines(fs.readFileSync(specFile, 'utf8')) : null;
  const data = lib.parseTestData(planText);
  const byId = Object.fromEntries(lib.parseTcDocument(planText).map((tc) => [tc.id, tc]));
  const recorded = {};
  const rejected = [];
  for (const [id, raw] of pairs) {
    const value = kind === 'validated' ? String(raw || '').toLowerCase() : String(raw || '').toUpperCase();
    const tc = byId[id];
    if (!tc) { rejected.push(`${id}: not a test case of ${before.plan}`); continue; }
    if (!allowed.includes(value)) { rejected.push(`${id}: '${raw}' is not one of ${allowed.join(' | ')}`); continue; }
    const hashes = { content: lib.tcHash(tc, data), req: reqHash(tc, specLines).hash, dep: depOf(tc).status };
    if (hashes.dep === 'PENDING' && value !== (kind === 'validated' ? 'draft' : 'NOT_RUN')) { rejected.push(`${id}: its dependency is PENDING, it cannot have been run`); continue; }
    if (kind === 'validated') state.validated[id] = { ...hashes, state: value, date: today(), revision: before.revision };
    else state.automated[id] = { ...hashes, result: value, mocked: hashes.dep === 'MOCKED', phase: args.phase === undefined || args.phase === true ? null : String(args.phase), date: today(), revision: before.revision };
    recorded[id] = value + (kind === 'automated' && hashes.dep === 'MOCKED' ? ' (mocked — partial validation)' : '');
  }
  if (Object.keys(recorded).length) { logEvent(state, kind, { results: recorded }); saveState(statePath, state); }
  ctx.cache.clear();
  const after = analyze(ctx, spec, { write: true, featureDir: dir });
  print({ spec, kind, recorded, rejected, gate: after.gate, scope: after.scope, queueChanges: after.queueChanges });
} else if (command === 'queue') {
  const find = (ref) => {
    const [spec, tc] = String(ref).split('/');
    const file = recordFile(root, spec, tc);
    if (!exists(file)) fail(`no queue record for ${ref} (${relTo(root, file)})`);
    return readRecord(file);
  };
  let change = null;
  if (typeof args.take === 'string') {
    if (typeof args.by !== 'string') fail('--take needs --by <spec that picks it up>');
    const rec = find(args.take);
    if (!['BLOCKED', 'MOCKED'].includes(rec.fields.Status)) fail(`${args.take} is ${rec.fields.Status}; only a BLOCKED or MOCKED record can be taken`);
    rec.fields.Status = 'TRANSFERRED';
    rec.fields['Picked up by'] = `${args.by} (${today()})`;
    rec.fields.Updated = today();
    rec.history.push(`${today()} — TRANSFERRED — listed under "Other Spec Smoke TCs" of the plan of ${args.by}; left the active queue`);
    writeText(rec.file, renderRecord(rec));
    change = recordSummary(root, rec);
  } else if (typeof args.return === 'string') {
    const rec = find(args.return);
    const reason = typeof args.reason === 'string' ? args.reason : 'still blocked';
    const mock = rec.fields.Mock || '—';
    const mocked = mock !== '—' && !/^no\b/i.test(mock);
    rec.fields.Status = mocked ? 'MOCKED' : 'BLOCKED';
    rec.fields['Reason blocked'] = reason;
    rec.fields.Updated = today();
    rec.history.push(`${today()} — ${rec.fields.Status} — back in the active queue: ${reason}`);
    writeText(rec.file, renderRecord(rec));
    change = recordSummary(root, rec);
  }
  const all = listRecords(root).map((r) => recordSummary(root, r));
  print({ folder: QUEUE_REL, change, active: all.filter((r) => r.status === 'BLOCKED' || r.status === 'MOCKED'), closed: all.filter((r) => r.status === 'TRANSFERRED' || r.status === 'RESOLVED') });
} else if (command === 'handover') {
  const { dir, spec } = featureOf();
  const result = analyze(ctx, spec, { write: false, featureDir: dir });
  const classes = ['Passed', 'Failed', 'Pending Dependency', 'Blocked', 'Not Run', 'Mocked / Partially Validated'];
  const own = Object.entries(result.tcs).filter(([, t]) => t.smoke).map(([id, t]) => ({ id, title: t.title, class: t.class, change: t.change, dependency: t.dependency, dependsOn: t.dependsOn || null, liveValidation: t.validationKept || (t.validate ? `not current — ${t.validate}` : '—'), automation: t.automationKept || (t.automate ? `not current — ${t.automate}` : t.candidate ? '—' : 'not a candidate') }));
  const other = otherSpecOf(ctx, spec);
  const tally = (list) => Object.fromEntries(classes.map((c) => [c, list.filter((x) => x.class === c).length]));
  print({
    spec, feature: result.feature, plan: result.plan, gate: result.gate, reason: result.reason,
    devPlanApproval: result.gate === 'READY' ? `APPROVED — revision R${result.approvedRevision}` : `NOT APPROVED — ${result.reason}`,
    qcSignOff: 'not started — QC phase only',
    currentSpec: { counts: tally(own), tcs: own }, otherSpec: { counts: tally(other), tcs: other },
    planRows: result.items, warnings: result.warnings,
  });
} else {
  fail(`unknown command '${command}' (sync | record | queue | handover)`);
}
