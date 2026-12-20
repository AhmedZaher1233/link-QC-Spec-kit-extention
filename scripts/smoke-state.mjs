#!/usr/bin/env node
// smoke-state.mjs — the one place that knows whether the smoke TCs of a feature, their live validation and their
// automation results are still current. Node >= 18, zero dependencies. Every call prints ONE JSON payload.
//
//   node smoke-state.mjs init     [--feature <spec>] [--automation]           create what is missing: the smoke TCs file; with --automation the qc/automation tree
//   node smoke-state.mjs sync     [--feature <spec>] [--planned] [--all]      detect changes, apply them, return the scopes
//   node smoke-state.mjs record   --kind validated|automated --results TC-01=validated,TC-02=discrepancy [--phase N] [--feature <spec>]
//   node smoke-state.mjs queue                                                smoke TCs of every spec that wait for another spec, read-only
//   node smoke-state.mjs handover [--feature <spec>]                          result class of every smoke TC, read-only
//   node smoke-state.mjs tools    [--install] [--dry-run]                     is playwright-cli there? Never installs it unless --install is given
//   (all: [--root <project>] [--pretty])
//
// What "changed" means — one definition, shared with the automation runner:
//   content = tc-hash of the test case (link-qc-5c engine: behaviour fields + the data rows it references)
//   req     = sha256 of the spec.md text of every requirement the test case cites (FR-001, US1, US1-AS2)
//   dep     = status of its "External dependency" field (NONE | PENDING | MOCKED | AVAILABLE)
// A result (live validation, automation) is kept only while all three equal the values it was recorded with.
//
// Files: qc/<spec>/Smoke_TCs.md (owned by the developer who runs /speckit-plan; no review, no approval step)
// State: qc/<spec>/.smoke-state.json (hidden; the only other file this script keeps)
//   baseline   the smoke TCs and rows as last synced; a difference becomes the next revision on its own
//   validated  per test case: the hashes and state of its last live validation
//   automated  per test case: the hashes and result of its last automation run
//
// Gate: NO_SMOKE_TCS · UNFILLED · MANUAL ("Automate Smoke TCs: false" — validation, automation, fix-retest and
// handover are skipped; the smoke TCs are run by hand) · READY. The switch defaults to true.
//
// Cross-spec queue: derived, never stored. A smoke TC whose "External dependency" is PENDING or MOCKED waits; the
// spec that lists it (`<spec>/<TC>`) under "## Other Spec Smoke TCs" of its own file has picked it up.
//
// sync writes, and only these: the Validation line / summary cell / two count lines of a test case whose live
// validation is no longer current, and the state file.
// It never edits a test case's steps or expected result, the switch, the spec, or product code.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import process from 'node:process';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCHEMA = 'link-qc-smoke-state/2';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const HASH_REL = '.claude/skills/link-qc-5c-test-run-automation-lite/engine/scripts/tc-hash.mjs';
const QC_REL = 'qc';
const SMOKE_FILE = 'Smoke_TCs.md';
const STATE_FILE = '.smoke-state.json';
const AUTOMATION_REL = 'qc/automation';
const MANIFEST_REL = 'qc/qa-manifest.json';
const OTHER_ROW = /^([^\s|/]+)\/([A-Z][A-Z0-9]*-[\w.]+)/;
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

/** The one place link-qc resolves the feature: --feature, the Spec Kit feature context, the git branch, the only specs/* folder. */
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

/* ---------------- the smoke TCs document ---------------- */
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

/** Rows of the file that are not test cases: the data-change consent (row E3) and the other-spec rows. */
function planItems(lines) {
  const items = {};
  for (const row of tableOf(lines, sectionRange(lines, /^##\s*0\.\s*Environment/i)).rows) {
    if (row.cells.some((c) => /data changes/i.test(c))) items['ENV: data changes'] = sha(norm(row.cells.slice(1, 3).join('|')));
  }
  for (const row of tableOf(lines, sectionRange(lines, /^##\s+Other Spec Smoke TCs/i)).rows) {
    const other = row.cells[0].replace(/[`*]/g, '').match(OTHER_ROW);
    if (other) items['OTHER: ' + other[0]] = sha('listed');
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
  const merged = { schema: SCHEMA, spec, baseline: null, planned: null, validated: {}, automated: {}, removed: {}, history: [], ...(state || {}) };
  delete merged.impactSig;
  merged.schema = SCHEMA;
  return merged;
}

/** "Automate Smoke TCs: true | false" in the header (a list bullet and bold marks are accepted).
 *  Missing or unreadable → true (the default), reported as a warning: the default is never applied silently. */
const SWITCH_RE = /^(?:[-*+]\s+)?\*{0,2}Automate Smoke TCs\*{0,2}\s*:/i;
function automateOf(lines) {
  const line = lines.find((l) => SWITCH_RE.test(l.trim()));
  if (!line) return { automate: true, declared: false, missing: true };
  const value = line.trim().replace(SWITCH_RE, '').replace(/\*/g, '').trim();
  const m = value.match(/^(true|false|yes|no)\b/i);
  if (!m) return { automate: true, declared: false, unreadable: value };
  return { automate: /^(true|yes)$/i.test(m[1]), declared: true };
}
const saveState = (file, state) => writeText(file, JSON.stringify(state, null, 2) + '\n');
const logEvent = (state, event, detail) => { state.history.push({ date: today(), event, ...detail }); if (state.history.length > 200) state.history.splice(0, state.history.length - 200); };
const sameRecord = (rec, cur) => !!rec && rec.content === cur.content && rec.req === cur.req && rec.dep === cur.dep;

/* ---------------- cross-spec queue: derived from the smoke TCs files, never stored ---------------- */
/** Specs that have a smoke TCs file under qc/. */
function specsWithSmokeTcs(root) {
  const dir = path.join(root, QC_REL);
  if (!isDir(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && exists(path.join(dir, e.name, SMOKE_FILE))).map((e) => e.name).sort();
}

function executionStatus(info, state) {
  const a = state.automated[info.id];
  const v = state.validated[info.id];
  const parts = [];
  if (v && sameRecord(v, info)) parts.push(`live validation ${v.state} (${v.date})`);
  if (a && sameRecord(a, info)) parts.push(`automation ${a.result}${a.mocked ? ' with a mock — partial validation' : ''} (phase ${a.phase ?? '?'}, ${a.date})`);
  if (parts.length) return parts.join(' · ');
  return info.dep === 'PENDING' ? 'PENDING_DEPENDENCY — never run' : 'not run yet';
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

/* ---------------- analysis of one spec's smoke TCs ---------------- */
function analyze(ctx, spec, opt = {}) {
  const { root, lib } = ctx;
  if (ctx.cache.has(spec) && !opt.write) return ctx.cache.get(spec);
  const dir = path.join(root, QC_REL, spec);
  const planPath = path.join(dir, SMOKE_FILE);
  const statePath = path.join(dir, STATE_FILE);
  const base = { spec, smokeTcs: relTo(root, planPath), stateFile: relTo(root, statePath) };
  if (!exists(planPath)) {
    return { ...base, gate: 'NO_SMOKE_TCS', reason: 'the smoke TCs file does not exist — run the link-qc `test-plan` step', tcs: {} };
  }

  let text = fs.readFileSync(planPath, 'utf8');
  const eol = eolOf(text);
  let lines = splitLines(text);
  if (/ACTION REQUIRED \(filled by/.test(text) || /^###\s+TC-\d+\s+—\s+\[Description\]/m.test(text)) {
    return { ...base, gate: 'UNFILLED', reason: 'the smoke TCs file is still the unfilled template — run the link-qc `test-plan` step', tcs: {} };
  }

  const specFile = path.join(opt.featureDir || path.join(root, 'specs', spec), 'spec.md');
  const specText = exists(specFile) ? fs.readFileSync(specFile, 'utf8') : null;
  const specLines = specText === null ? null : splitLines(specText);
  // plan.md names what the feature needs from other features: a replan that changes only the plan is a change too.
  const planDocFile = path.join(opt.featureDir || path.join(root, 'specs', spec), 'plan.md');
  const planDocSha = exists(planDocFile) ? sha(norm(fs.readFileSync(planDocFile, 'utf8'))) : null;
  const state = loadState(statePath, spec);
  const feature = norm((lines.find((l) => /^#\s/.test(l)) || spec).replace(/^#\s+/, '').replace(/^(?:Smoke TCs|Testing Plan\s*—\s*Smoke)\s*—\s*/i, ''));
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
  const automateSwitch = automateOf(lines);
  if (automateSwitch.unreadable !== undefined) warnings.push(`"Automate Smoke TCs: ${automateSwitch.unreadable}" is not true or false; treated as true (the default)`);
  if (automateSwitch.missing) warnings.push('no "Automate Smoke TCs:" line in the smoke TCs file; treated as true (the default) — add "**Automate Smoke TCs:** false" to the header to run the smoke TCs by hand');

  /* --- revisions: no review and no approval; a difference with the last baseline becomes the next revision --- */
  const snapshot = () => ({ tcs: Object.fromEntries(infos.map((i) => [i.id, { content: i.content, req: i.req }])), items: { ...items } });
  const diffAgainst = (baseline) => {
    const d = { added: [], removed: [], modified: [], items: [] };
    for (const i of infos) {
      const was = baseline.tcs[i.id];
      if (!was) d.added.push(i.id);
      else if (was.content !== i.content && state.validated[i.id]?.content !== i.content) d.modified.push(i.id);
    }
    for (const id of Object.keys(baseline.tcs)) if (!cur[id]) d.removed.push(id);
    for (const k of new Set([...Object.keys(baseline.items || {}), ...Object.keys(items)])) if ((baseline.items || {})[k] !== items[k]) d.items.push(k);
    return d;
  };
  const isEmpty = (d) => !d.added.length && !d.removed.length && !d.modified.length && !d.items.length;
  const describe = (d) => [...d.added.map((x) => '+' + x), ...d.modified.map((x) => '~' + x), ...d.removed.map((x) => '−' + x), ...(d.items.length ? [`${d.items.length} row(s)`] : [])].join(', ');

  let planEdited = false;
  let diff = { added: [], removed: [], modified: [], items: [] };
  let event = null;
  const capture = (revision, changes) => {
    state.baseline = { revision, date: today(), changes, ...snapshot() };
    event = changes ? { event: 'revision', revision, summary: describe(changes) } : { event: 'baseline', revision };
    logEvent(state, changes ? 'revision' : 'baseline', { revision, changes: changes ? describe(changes) : 'first smoke TCs' });
  };
  if (state.baseline) diff = diffAgainst(state.baseline);
  if (opt.write) {
    if (!state.baseline) capture(1, null);
    else if (!isEmpty(diff)) { capture(state.baseline.revision + 1, diff); diff = { added: [], removed: [], modified: [], items: [] }; }
  }
  const revision = state.baseline?.revision ?? 1;
  // What this revision changed: the open difference, else the difference the current revision was recorded with.
  const shown = !isEmpty(diff) ? diff : (state.baseline?.changes || diff);

  /* --- removed test cases: their results leave the active state, with their history --- */
  if (opt.write && state.baseline) {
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
    const base0 = state.baseline?.tcs[info.id];
    // Requirement text: compared with what the last results were recorded with, else with the baseline.
    const records = [v, a].filter(Boolean);
    const reqMoved = records.length ? records.some((r) => r.req !== info.req) : !!base0 && base0.req !== info.req;
    const change = !state.baseline || (state.baseline.revision === 1 && !state.baseline.changes && !records.length) ? 'new' : (!base0 || shown.added.includes(info.id)) ? 'added' : shown.modified.includes(info.id) ? 'modified' : reqMoved ? 'requirement changed' : 'unchanged';
    const entry = { title: info.title, change, dependency: info.dep, smoke: info.smoke, candidate: info.candidate };
    if (info.dep !== 'NONE') {
      Object.assign(entry, { dependsOn: info.depInfo.source, whatIsNeeded: info.depInfo.what || null, dependencyNote: info.depInfo.note || null });
      if (info.dep !== 'AVAILABLE') entry.execution = executionStatus(info, state);
    }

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

  /* --- a result that is no longer current must not read as valid in the smoke TCs file --- */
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
        : outdated ? `draft — not app-validated (stale — ${whyStale(v, info)} in revision R${revision}; was ${v.state} on ${v.date})`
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

  /* --- save: the smoke TCs file (only when a Validation line was marked) and the state --- */
  if (opt.write) {
    if (opt.planned && specText !== null) state.planned = { specSha: sha(specText), planSha: planDocSha, date: today() };
    if (planEdited) writeText(planPath, lines.join(eol));
    saveState(statePath, state);
  }

  const gate = automateSwitch.automate ? 'READY' : 'MANUAL';
  const reason = automateSwitch.automate ? null
    : 'Automate Smoke TCs is false: the smoke TCs are run manually — live validation, automation, fix-retest and the handover are skipped';
  const result = {
    ...base, gate, reason, automate: automateSwitch.automate, automateDeclared: automateSwitch.declared, feature, revision, event,
    specChanged: specText === null ? null : state.planned ? state.planned.specSha !== sha(specText) : null,
    // null = not known (no plan.md, or the smoke TCs were last planned by a version that did not record it)
    planChanged: planDocSha === null || !state.planned || state.planned.planSha === undefined ? null : state.planned.planSha !== planDocSha,
    changes: { ...shown, open: !isEmpty(diff), stale }, marked, scope, tcs, warnings,
    // `<spec>/<TC>` rows of "## Other Spec Smoke TCs": the waiting test cases of other specs this spec picked up
    picked: Object.keys(items).filter((k) => k.startsWith('OTHER: ')).map((k) => k.slice('OTHER: '.length)),
  };
  ctx.cache.set(spec, result);
  return result;
}

/** Every smoke TC of every spec that waits for another spec (PENDING or MOCKED), with the spec that picked it up.
 *  BLOCKED and MOCKED are the active queue; TRANSFERRED = listed under "Other Spec Smoke TCs" of the spec named
 *  under pickedUpBy. A test case whose dependency became available is no longer in the queue. */
function queueOf(ctx) {
  const analyses = specsWithSmokeTcs(ctx.root).map((s) => analyze(ctx, s, { write: false }));
  const pickedBy = new Map();
  for (const a of analyses) for (const id of a.picked || []) if (!id.startsWith(a.spec + '/') && !pickedBy.has(id)) pickedBy.set(id, a.spec);
  const out = [];
  for (const a of analyses) {
    for (const [tcId, t] of Object.entries(a.tcs || {})) {
      if (t.dependency !== 'PENDING' && t.dependency !== 'MOCKED') continue;
      const id = `${a.spec}/${tcId}`;
      const mocked = t.dependency === 'MOCKED';
      out.push({
        id, status: pickedBy.has(id) ? 'TRANSFERRED' : mocked ? 'MOCKED' : 'BLOCKED', spec: a.spec, feature: a.feature, tc: `${tcId} — ${t.title}`,
        dependsOn: t.dependsOn, whatIsNeeded: t.whatIsNeeded || null,
        reason: mocked ? 'the real dependency is not available; the automation runs with a mock' : (t.dependencyNote || 'the dependency is not available and cannot be mocked'),
        mock: mocked ? (t.dependencyNote || 'yes — see "Cross-Spec Dependencies" in the smoke TCs file') : 'no',
        executionStatus: t.execution, pickedUpBy: pickedBy.get(id) || null,
        definition: `${a.smokeTcs}, section "### ${tcId}" (single source; never copied)`,
      });
    }
  }
  return out;
}

/** The other-spec smoke TCs this spec lists in its own file: executed and recorded under their own spec, never twice. */
function otherSpecOf(ctx, spec) {
  const own = analyze(ctx, spec, { write: false });
  const out = [];
  for (const id of own.picked || []) {
    const [, ownerSpec, tcId] = id.match(OTHER_ROW);
    if (ownerSpec === spec) continue;
    const owner = analyze(ctx, ownerSpec, { write: false });
    const tc = (owner.tcs || {})[tcId];
    const ownerReady = owner.gate === 'READY';
    out.push({
      id, spec: ownerSpec, feature: owner.feature || null, tc: tc ? `${tcId} — ${tc.title}` : tcId, pickedUpBy: spec,
      status: !tc ? 'REMOVED' : tc.dependency === 'PENDING' || tc.dependency === 'MOCKED' ? 'TRANSFERRED' : 'RESOLVED',
      dependsOn: tc ? tc.dependsOn || null : null, whatIsNeeded: tc ? tc.whatIsNeeded || null : null,
      ownerSmokeTcs: owner.smokeTcs, ownerGate: owner.gate, dependency: tc ? tc.dependency : 'removed',
      validate: !!(tc && ownerReady && tc.dependency === 'AVAILABLE' && owner.scope.validate.includes(tcId)),
      automate: !!(tc && ownerReady && tc.dependency !== 'PENDING' && owner.scope.automate.includes(tcId)),
      mockStillRequired: tc ? tc.dependency === 'MOCKED' : false,
      class: tc ? tc.class : 'Not Run',
      note: !tc ? 'the test case is no longer in its smoke TCs file' : !ownerReady ? `its own smoke TCs file is ${owner.gate}` : tc.dependency === 'PENDING' ? 'still PENDING in its own smoke TCs file: set its "External dependency" to AVAILABLE there once this feature delivers it' : null,
    });
  }
  return out;
}

/* ---------------- tools: playwright-cli ---------------- */
// The live validation drives the application with playwright-cli. It is a tool of the machine, not a file of the
// project: this script only reports it, and installs it when asked to (--install). `playwright-cli install` is never
// run: it writes its own skills into the project.
const CLI_INSTALL = 'npm install -g @playwright/cli@latest';
const CLI_BROWSER = 'playwright-cli install-browser';
const CLI_PROBES = ['playwright-cli', 'npx --no-install playwright-cli'];

/** Runs one of the fixed command lines above (never caller text) through the shell, so the .cmd shims of Windows resolve. */
function runLine(line, cwd, timeout) {
  const r = spawnSync(line, { cwd, shell: true, encoding: 'utf8', timeout, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  return { ok: !r.error && r.status === 0, out: String(r.stdout || '').trim(), err: String(r.stderr || '').trim() };
}

/** Same order as the validation skill: the command on PATH, then the project's own node_modules. */
function probeCli(cwd) {
  for (const prefix of CLI_PROBES) {
    const r = runLine(`${prefix} --version`, cwd, 60000);
    if (r.ok) return { found: true, prefix, version: (r.out.match(/\d+\.\d+\.\d+[\w.-]*/) || [null])[0] };
  }
  return { found: false, prefix: null, version: null };
}

/* ---------------- commands ---------------- */
const args = parseArgs(process.argv.slice(2));
const command = args._[0] || 'sync';
const print = (payload) => process.stdout.write((args.pretty ? JSON.stringify(payload, null, 2) : JSON.stringify(payload)) + '\n');

if (command === 'tools') {
  // Needs no project state: answered before the root and the hash library are resolved.
  const cwd = typeof args.root === 'string' && isDir(args.root) ? path.resolve(args.root) : process.cwd();
  const payload = { tool: 'playwright-cli', ...probeCli(cwd), installCommand: CLI_INSTALL, browserCommand: CLI_BROWSER };
  if (!payload.found && args.install) {
    if (args['dry-run']) payload.wouldRun = CLI_INSTALL;
    else {
      const run = runLine(CLI_INSTALL, cwd, 600000);
      const after = probeCli(cwd);
      if (!after.found) fail(`"${CLI_INSTALL}" did not make playwright-cli available: ${norm((run.err || run.out || 'no output').split('\n').slice(-3).join(' '))}`);
      Object.assign(payload, after, { installed: true });
    }
  }
  if (!payload.found) {
    payload.warning = `playwright-cli is not installed: the live validation of the smoke TCs will stop as BLOCKED. Install it with "${CLI_INSTALL}", or run "smoke-state.mjs tools --install".`;
  }
  print(payload);
  process.exit(0);
}

const root = findRoot(args.root);
const ctx = { root, lib: command === 'init' ? null : await loadHashLib(root), cache: new Map() };
const featureOf = () => { const dir = resolveFeature(root, typeof args.feature === 'string' ? args.feature : null); return { dir, spec: path.basename(dir) }; };
const isActive = (r) => r.status === 'BLOCKED' || r.status === 'MOCKED';

if (command === 'init') {
  // Creates only what is missing; an existing file or folder is never changed.
  const { dir, spec } = featureOf();
  const featureSpec = path.join(dir, 'spec.md');
  if (!exists(featureSpec)) fail(`spec.md not found in ${relTo(root, dir)}`);
  const created = [];
  const warnings = [];
  const extension = path.resolve(HERE, '..');
  const readTemplate = (name) => {
    // A project override wins, then the template the extension ships.
    const file = [path.join(root, '.specify', 'templates', 'overrides', name), path.join(extension, 'templates', name)].find(exists);
    return file ? fs.readFileSync(file, 'utf8').replace(/^﻿/, '') : '';
  };
  const smokeTcs = path.join(root, QC_REL, spec, SMOKE_FILE);
  if (!exists(smokeTcs)) {
    const text = readTemplate('smoke-tcs-template.md');
    if (!text.trim()) fail(`template 'smoke-tcs-template.md' not found or empty; ${relTo(root, smokeTcs)} was not created`);
    writeText(smokeTcs, text.replaceAll('[###-feature-name]', spec).replaceAll('[DATE]', today()));
    created.push(relTo(root, smokeTcs));
  }
  const result = { spec, featureDir: relTo(root, dir), featureSpec: relTo(root, featureSpec), smokeTcs: relTo(root, smokeTcs) };
  if (args.automation) {
    // Only for automated smoke: the Playwright tree, the wording-check helper, and the manifest the automation skill reads.
    for (const sub of ['pages', 'tests', 'helpers', 'fixtures']) {
      const folder = path.join(root, AUTOMATION_REL, sub);
      if (!isDir(folder)) { fs.mkdirSync(folder, { recursive: true }); created.push(relTo(root, folder) + '/'); }
    }
    const helper = path.join(root, AUTOMATION_REL, 'helpers', 'soft-text.ts');
    if (!exists(helper)) {
      const source = path.join(extension, 'templates', 'automation', 'soft-text.ts');
      if (exists(source)) { writeText(helper, fs.readFileSync(source, 'utf8')); created.push(relTo(root, helper)); }
      else warnings.push(`template 'templates/automation/soft-text.ts' not found in the extension; ${relTo(root, helper)} was not created`);
    }
    const manifest = path.join(root, MANIFEST_REL);
    if (!exists(manifest)) {
      writeText(manifest, JSON.stringify({ paths: { automationRoot: AUTOMATION_REL, tests: `${AUTOMATION_REL}/tests`, pages: `${AUTOMATION_REL}/pages` } }, null, 2) + '\n');
      created.push(MANIFEST_REL);
    } else {
      let declared;
      try { declared = JSON.parse(fs.readFileSync(manifest, 'utf8').replace(/^﻿/, '')).paths?.automationRoot; } catch { declared = undefined; }
      if (declared !== AUTOMATION_REL) warnings.push(`${MANIFEST_REL} names automationRoot '${declared ?? 'unreadable'}', expected '${AUTOMATION_REL}'; not changed`);
    }
    result.automationRoot = AUTOMATION_REL;
  }
  print({ ...result, created, warnings });
} else if (command === 'sync') {
  const { dir, spec } = featureOf();
  const result = analyze(ctx, spec, { write: true, featureDir: dir, planned: !!args.planned, all: !!args.all });
  print({ ...result, otherSpec: otherSpecOf(ctx, spec), queue: { active: queueOf(ctx).filter((r) => isActive(r) && r.spec !== spec) } });
} else if (command === 'record') {
  const { dir, spec } = featureOf();
  const kind = String(args.kind || '');
  if (!['validated', 'automated'].includes(kind)) fail('--kind validated|automated is required');
  const allowed = kind === 'validated' ? VALID_STATES : RUN_RESULTS;
  const pairs = String(args.results || '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => s.split('='));
  if (!pairs.length) fail('--results TC-01=<value>,… is required');
  const before = analyze(ctx, spec, { write: false, featureDir: dir });
  if (before.gate === 'NO_SMOKE_TCS' || before.gate === 'UNFILLED') fail(before.reason);
  const statePath = path.join(root, before.stateFile);
  const state = loadState(statePath, spec);
  const lib = ctx.lib;
  const planText = fs.readFileSync(path.join(root, before.smokeTcs), 'utf8');
  const specFile = path.join(dir, 'spec.md');
  const specLines = exists(specFile) ? splitLines(fs.readFileSync(specFile, 'utf8')) : null;
  const data = lib.parseTestData(planText);
  const byId = Object.fromEntries(lib.parseTcDocument(planText).map((tc) => [tc.id, tc]));
  const recorded = {};
  const rejected = [];
  for (const [id, raw] of pairs) {
    const value = kind === 'validated' ? String(raw || '').toLowerCase() : String(raw || '').toUpperCase();
    const tc = byId[id];
    if (!tc) { rejected.push(`${id}: not a test case of ${before.smokeTcs}`); continue; }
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
  print({ spec, kind, recorded, rejected, gate: after.gate, scope: after.scope });
} else if (command === 'queue') {
  const all = queueOf(ctx);
  print({ active: all.filter(isActive), pickedUp: all.filter((r) => r.status === 'TRANSFERRED') });
} else if (command === 'handover') {
  const { dir, spec } = featureOf();
  const result = analyze(ctx, spec, { write: false, featureDir: dir });
  const classes = ['Passed', 'Failed', 'Pending Dependency', 'Blocked', 'Not Run', 'Mocked / Partially Validated'];
  const own = Object.entries(result.tcs).filter(([, t]) => t.smoke).map(([id, t]) => ({ id, title: t.title, class: t.class, change: t.change, dependency: t.dependency, dependsOn: t.dependsOn || null, pickedUpBy: null, liveValidation: t.validationKept || (t.validate ? `not current — ${t.validate}` : '—'), automation: t.automationKept || (t.automate ? `not current — ${t.automate}` : t.candidate ? '—' : 'not a candidate') }));
  const ready = result.gate === 'READY';
  if (ready) {
    const waiting = new Map(queueOf(ctx).filter((r) => r.spec === spec).map((r) => [r.id, r.pickedUpBy]));
    for (const tc of own) tc.pickedUpBy = waiting.get(`${spec}/${tc.id}`) || null;
  }
  const other = ready ? otherSpecOf(ctx, spec) : [];
  const tally = (list) => Object.fromEntries(classes.map((c) => [c, list.filter((x) => x.class === c).length]));
  print({
    spec, feature: result.feature, smokeTcs: result.smokeTcs, handover: `${QC_REL}/${spec}/Handover.md`, gate: result.gate, reason: result.reason,
    automate: result.automate ?? null, revision: result.revision ?? null,
    handoverNeeded: ready,
    currentSpec: { counts: tally(own), tcs: own }, otherSpec: { counts: tally(other), tcs: other },
    // What a run would still do now: the test cases whose live validation or automation result is not current.
    stillToRun: ready ? { validate: result.scope.validate, automate: result.scope.automate, stale: result.changes.stale } : null,
    warnings: result.warnings || [],
  });
} else {
  fail(`unknown command '${command}' (init | sync | record | queue | handover)`);
}
