#!/usr/bin/env node
// Self-test of the extension as a package: what it ships (and no longer ships), two documents per feature with no
// review step and optional automation, and the installer on a throw-away Spec Kit project — a clean upgrade from a
// 1.x install, nothing duplicated, nothing of Spec Kit touched.
// No dependency, Node >= 18. Usage: node scripts/selftest-extension.mjs [--keep]      Exit 0 = every check passed.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'link-qc-extension-'));
let passed = 0;
let failed = 0;

const check = (name, ok, detail) => {
  if (ok) { passed++; process.stdout.write(`  ok    ${name}\n`); }
  else { failed++; process.stdout.write(`  FAIL  ${name}${detail ? `\n        ${detail}` : ''}\n`); }
};
const section = (title) => process.stdout.write(`\n${title}\n`);
const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8').replace(/\r\n/g, '\n');
const exists = (...parts) => fs.existsSync(path.join(...parts));
const mdFiles = (dir) => (exists(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort() : []);
const dirs = (dir) => (exists(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []);

/** { fields: {key: raw value}, body, lines } of a markdown file with optional front matter. */
function parse(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return { fields: null, body: text };
  const fields = {};
  for (const line of match[1].split('\n')) {
    const pair = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (pair) fields[pair[1]] = pair[2];
  }
  return { fields, body: match[2] };
}
const bodyLines = (body) => body.split('\n').filter((l) => l.trim() !== '').length;

/** Every file under a folder: { 'relative/posix/path': sha1 of its bytes }. */
function tree(root) {
  const out = {};
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else out[path.relative(root, full).split(path.sep).join('/')] = crypto.createHash('sha1').update(fs.readFileSync(full)).digest('hex');
    }
  };
  if (fs.existsSync(root)) walk(root);
  return out;
}

// ---------- 1. structure ----------
section('Structure');

const version = (read(REPO, 'extension.yml').match(/^\s+version:\s*["']?([^"'\s]+)/m) ?? [])[1];
const pkg = JSON.parse(read(REPO, 'package.json'));
check('extension.yml and package.json have the same version', version === pkg.version, `${version} / ${pkg.version}`);
check('CHANGELOG.md has an entry for this version', read(REPO, 'CHANGELOG.md').includes(`## ${version} `));
for (const file of [...read(REPO, 'extension.yml').matchAll(/^\s+file:\s*(\S+)/gm)].map((m) => m[1])) {
  check(`command file exists: ${file}`, exists(REPO, file));
}

const rulesDir = path.join(REPO, 'claude', 'rules');
check('rules exist', mdFiles(rulesDir).length > 0);
for (const file of mdFiles(rulesDir)) {
  const { fields, body } = parse(read(rulesDir, file));
  check(`rule ${file}: named link-qc-*`, file.startsWith('link-qc-'));
  check(`rule ${file}: front matter has only "paths"`, fields !== null && Object.keys(fields).join() === 'paths', fields && Object.keys(fields).join());
  check(`rule ${file}: at most 15 lines`, bodyLines(body) <= 15, `${bodyLines(body)} lines`);
}

const skillsDir = path.join(REPO, 'claude', 'skills');
const VALIDATE = 'link-qc-3c-validate-manual-test-cases-cli-lite';
const AUTOMATE = 'link-qc-5c-test-run-automation-lite';
check('the extension ships the two skills its steps run, and no other', dirs(skillsDir).join() === [VALIDATE, AUTOMATE].join(), dirs(skillsDir).join());
for (const name of dirs(skillsDir)) {
  const text = read(skillsDir, name, 'SKILL.md');
  const { fields } = parse(text);
  check(`skill ${name}: name and description`, fields !== null && fields.name === name && 'description' in fields, fields && fields.name);
  check(`skill ${name}: SKILL.md under 500 lines`, text.split('\n').length < 500, `${text.split('\n').length} lines`);
  const description = text.slice(0, text.indexOf('\n---', 4));
  check(`skill ${name}: described as a step of the extension, with no general trigger phrase`,
    /Step of the link-qc Spec Kit extension, not a general skill/.test(description) && !/Trigger on|"lite automation run"|"lite CLI validation"/.test(description));
}

const agentsDir = path.join(REPO, 'claude', 'agents');
check('one agent, named link-qc-* (never a name of the Playwright agents)', mdFiles(agentsDir).join() === 'link-qc-smoke-planner.md', mdFiles(agentsDir).join());
for (const file of mdFiles(agentsDir)) {
  const { fields } = parse(read(agentsDir, file));
  check(`agent ${file}: name, description and tools`, fields !== null && fields.name === file.replace(/\.md$/, '') && 'description' in fields && 'tools' in fields);
  check(`agent ${file}: plans from documents only (no MCP tool, no browser)`, !/mcp__/.test(fields?.tools ?? 'mcp__') && !/\.claude\/skills\//.test(read(agentsDir, file)));
}

// What was removed stays removed: unused files, manual tools, and everything that duplicated Spec Kit or Playwright.
const GONE = [
  'claude/checklists', 'claude/seed.spec.ts', 'claude/agents/link-qc-reviewer.md', 'claude/agents/playwright-test-planner.md',
  'claude/agents/playwright-test-generator.md', 'claude/agents/playwright-test-healer.md', 'claude/rules/link-qc-review.md',
  'claude/skills/form-validation-check', 'claude/skills/link-qc-scenario-design', 'scripts/powershell', 'reference',
  'templates/bug-report-template.md', 'templates/testing-plan-template.md', 'docs/constitution-amendment.md',
  'scripts/guard-plan-approval.mjs', 'scripts/plan-state.mjs', 'SDD_DeliveryFramework_V0.1 (1).xlsx',
  `claude/skills/${AUTOMATE}/engine/scripts/profile-run.mjs`,
];
check('unused files and folders are gone', GONE.every((f) => !exists(REPO, f)), GONE.filter((f) => exists(REPO, f)).join(' | '));
check('templates: the two documents and the wording helper, nothing else', Object.keys(tree(path.join(REPO, 'templates'))).sort().join() === 'automation/soft-text.ts,handover-template.md,smoke-tcs-template.md', Object.keys(tree(path.join(REPO, 'templates'))).join());
check('scripts: one script and its self-tests', Object.keys(tree(path.join(REPO, 'scripts'))).sort().join() === 'selftest-extension.mjs,selftest-smoke-state.mjs,smoke-state.mjs', Object.keys(tree(path.join(REPO, 'scripts'))).join());

const snippet = read(REPO, 'docs', 'CLAUDE-snippet.md');
check('CLAUDE.md section is a short pointer: the two documents, the step files, no rule repeated',
  snippet.split('\n').length <= 12 && !/MUST/.test(snippet) && snippet.includes('Smoke_TCs.md') && snippet.includes('Handover.md') && snippet.includes('.specify/extensions/link-qc/commands/'), `${snippet.split('\n').length} lines`);
const REFERENCE = read(REPO, 'docs', 'constitution-snippet.md').trim();
const RULE_PATHS = ['.specify/extensions/link-qc/commands/', '.claude/rules/link-qc-smoke-tcs.md', '.claude/rules/link-qc-smoke-automation.md'];
check('constitution section is a reference: it names where the rules are, adds no principle, repeats no rule',
  REFERENCE.split('\n').length <= 15 && !/MUST|SHALL/.test(REFERENCE) && /adds no principle/.test(REFERENCE) && RULE_PATHS.every((f) => REFERENCE.includes(f)), `${REFERENCE.split('\n').length} lines`);
check('the rule files the constitution section names exist', exists(REPO, 'claude', 'rules', 'link-qc-smoke-tcs.md') && exists(REPO, 'claude', 'rules', 'link-qc-smoke-automation.md'));

// Two documents per feature: what the runs find lives in the handover, never in the smoke TCs file or a third file.
section('Two documents per feature');
const smokeTpl = read(REPO, 'templates', 'smoke-tcs-template.md');
const handoverTpl = read(REPO, 'templates', 'handover-template.md');
const FOUND = ['## Potential Bugs', '## Fixes and retests', '### Open findings'];
check('smoke TCs template has no section for findings', FOUND.every((h) => !smokeTpl.includes(h)), FOUND.filter((h) => smokeTpl.includes(h)).join(' | '));
const HANDOVER = ['## Smoke result — this spec', '## Smoke result — other spec smoke TCs', '## Open defects', ...FOUND, '## Changes that still need a run', '## For the QC phase', '## Evidence'];
check('handover template holds the results, the findings, the fixes and what is left', HANDOVER.every((h) => handoverTpl.includes(h)), HANDOVER.filter((h) => !handoverTpl.includes(h)).join(' | '));
check('handover entries carry a functional / non-functional kind', /`Kind: functional`/.test(handoverTpl) && /`Kind: non-functional`/.test(handoverTpl));
const writeBack = read(skillsDir, VALIDATE, 'references', 'write-back.md');
check('the live validation writes its findings to Handover.md', writeBack.indexOf('**Handover.md**') > -1 && writeBack.indexOf('### PB-{n}') > writeBack.indexOf('**Handover.md**') && writeBack.includes('- **Kind:** {functional | non-functional}'));

// Every instruction file: no file, folder or command that no longer exists.
const instructions = [];
const walkDocs = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (!['engine', 'fixtures', 'maintainers', 'assets'].includes(entry.name)) walkDocs(full); }
    else if (/\.(md|yml|ts)$/.test(entry.name)) instructions.push(full);
  }
};
for (const dir of ['commands', 'docs', 'templates', 'claude']) walkDocs(path.join(REPO, dir));
instructions.push(path.join(REPO, 'extension.yml'));
const STALE = /Bug_report\.md|Impact_analysis\.md|Blocked_Smoke_TCs|bug-report-template|setup-testing|\bpwsh\b|project-learning|learning file|principles\.md|constitution-amendment|link-qc-profile|\.claude\/checklists|form-validation|link-qc-reviewer|playwright-test-|scenario-design|queue --(?:take|return)|(?<![.\w])smoke-state\.json|\/evidence\/PB-/;
const stale = [];
for (const file of instructions) {
  // The automation skill is a vendored engine with its own vocabulary (learning file, manifest): only its entry file is ours.
  if (file.includes(AUTOMATE) && !file.endsWith(path.join(AUTOMATE, 'SKILL.md'))) continue;
  const hits = read(file).match(new RegExp(STALE.source, 'g'));
  if (hits && !(file.endsWith(path.join(AUTOMATE, 'SKILL.md')) && hits.every((h) => h === 'learning file'))) stale.push(`${path.relative(REPO, file)}: ${[...new Set(hits)].join(', ')}`);
}
check('no instruction names a removed file, folder or command', stale.length === 0, stale.join('\n        '));

// Smoke TCs only: no plan, no grid, no coverage rows, no review step, the switch defaults to true.
section('Smoke TCs only, no review, optional automation');
check('smoke TCs template: smoke only (no grid, no unit / integration rows, no default Open Questions)',
  !/^## (High-Level Test Cases|Unit and Integration Test Coverage|Open Questions)/m.test(smokeTpl) && /^## Test Cases$/m.test(smokeTpl));
check('smoke TCs template: no Status / approval / QC sign-off line', !/^\*\*(Status|Approval|Plan revision|QC sign-off):/m.test(smokeTpl));
check('smoke TCs template: owner is the developer, Automate Smoke TCs defaults to true',
  /^\*\*Owner:\*\* the developer who runs \/speckit-plan/m.test(smokeTpl) && /^\*\*Automate Smoke TCs:\*\* true$/m.test(smokeTpl));
const step = (s) => read(REPO, 'commands', s + '.md');
for (const s of ['test-plan', 'test-tasks', 'smoke-validate', 'smoke-automate', 'smoke-fix-retest', 'handover']) {
  const text = step(s);
  check(`step ${s}: no approval wording, qc paths only`, !/PENDING HUMAN REVIEW|Status: APPROVED|plan reviewer|Testing_plans\.md|Testing\/Smoke_automation|plan-state\.mjs/.test(text),
    (text.match(/PENDING HUMAN REVIEW|Status: APPROVED|plan reviewer|Testing_plans\.md|Testing\/Smoke_automation|plan-state\.mjs/g) || []).join(' | '));
}
for (const s of ['test-tasks', 'smoke-validate', 'smoke-automate', 'smoke-fix-retest', 'handover']) {
  check(`step ${s}: skips itself with manual smoke (gate MANUAL)`, /`MANUAL`/.test(step(s)));
}
check('test-tasks: QC phase only, and no second set of end-to-end tasks', /QC phase the task list MUST include/.test(step('test-tasks')) && /adds no other task that automates or re-runs their end-to-end scenarios/.test(step('test-tasks')));
check('handover: not needed with manual smoke, one file, findings of earlier steps kept', /handoverNeeded/.test(step('handover')) && /ready without a handover/.test(step('handover')) && /never deletes one of those entries/.test(step('handover')) && /This step writes no other file/.test(step('handover')));
check('smoke verdict fails on function only', /The smoke fails on function only/.test(step('smoke-validate')) && /The smoke fails on function only/.test(step('smoke-automate')));
check('fix-retest logs the impact of a fix in the handover, in no other file', /"## Fixes and retests" in `qc\/\{spec-name\}\/Handover\.md`/.test(step('smoke-fix-retest')) && /No other file is written/.test(step('smoke-fix-retest')));
// The wording check of the automation is shipped, not hand-written, and its differences reach the handover.
const softTpl = read(REPO, 'templates', 'automation', 'soft-text.ts');
check('wording-check helper template: exports softText, annotates potential-bug, writes potential-bugs.jsonl, never throws an assertion',
  /export async function softText\(/.test(softTpl) && /type: 'potential-bug'/.test(softTpl) && /potential-bugs\.jsonl/.test(softTpl) && !/\bexpect\(/.test(softTpl.replace(/^\s*\/\/.*$/gm, '')));
check('smoke-automate: uses the shipped helper and logs its differences in Handover.md',
  step('smoke-automate').includes('.specify/extensions/link-qc/templates/automation/soft-text.ts') && /potential-bugs\.jsonl/.test(step('smoke-automate')) && /Never write `soft-text\.ts` by hand/.test(step('smoke-automate')) && /"## Potential Bugs" of `qc\/\{spec of that run\}\/Handover\.md`/.test(step('smoke-automate')));
check('one script sets the project up: `STATE init` at plan time, `STATE init --automation` only for automated smoke',
  /Run `STATE init` from the project root/.test(step('test-plan')) && /no automation folder\s+is created at plan time/.test(step('test-plan')) && /run `STATE init --automation`/.test(step('smoke-automate')));
check('the cross-spec pick-up is a row of the smoke TCs file, not a command or a folder', /Taking it is nothing but its row/.test(step('test-plan')) && /A row here is the pick-up/.test(smokeTpl));
check('test-plan: a change of plan.md alone is a replan (planChanged)', /`planChanged` is `true`/.test(step('test-plan')) && /Dependencies only/.test(step('test-plan')));
check('.mcp.json (personal MCP configuration) is ignored by git', /^\.mcp\.json$/m.test(read(REPO, '.gitignore')));
const manifest = read(REPO, 'extension.yml');
check('extension.yml: no review step, and Node is the only tool it needs to run', !/plan review|Status: APPROVED/.test(manifest) && !/name: pwsh/.test(manifest) && /name: node/.test(manifest));

// Every path an instruction file names must exist in this repository (the installed path maps to a repo path).
const GENERATED = new Set(['.specify/extensions/link-qc/.installed.json']);
const broken = [];
for (const file of instructions.filter((f) => f.endsWith('.md'))) {
  const text = read(file);
  for (const match of text.matchAll(/\.(claude\/(?:rules|checklists|agents|skills)|specify\/extensions\/link-qc)\/[\w./-]+/g)) {
    const next = text[match.index + match[0].length] ?? '';
    if ('*{<['.includes(next) && next !== '') continue; // a pattern or placeholder, not a path
    const ref = match[0].replace(/[./]+$/, '');
    if (GENERATED.has(ref) || /speckit-/.test(ref)) continue;
    const local = ref.startsWith('.claude/') ? ref.replace(/^\.claude\//, 'claude/') : ref.replace(/^\.specify\/extensions\/link-qc\/?/, '');
    if (local !== '' && !exists(REPO, local)) broken.push(`${path.relative(REPO, file)} → ${ref}`);
  }
}
check('every referenced .claude/ and extension path exists', broken.length === 0, [...new Set(broken)].join('\n        '));

// ---------- 2. installer: upgrade of a project that has Spec Kit, its own files and link-qc 1.5.1 ----------
section('Installer');

const INSTALL = path.join(REPO, 'bin', 'install.mjs');
const project = path.join(TMP, 'project');
const p = (...parts) => path.join(project, ...parts);
const put = (rel, text) => { fs.mkdirSync(path.dirname(p(rel)), { recursive: true }); fs.writeFileSync(p(rel), text); };

// A fake playwright-cli, npx and npm, first on PATH: the installer's check never depends on, or changes, this machine.
// playwright-cli answers only when the flag file is there; the fake npm writes its arguments and creates the flag.
const SHIMS = path.join(TMP, 'shims');
const FLAG = path.join(SHIMS, 'installed.flag');
const NPM_ARGS = path.join(SHIMS, 'npm-args.txt');
fs.mkdirSync(SHIMS, { recursive: true });
if (process.platform === 'win32') {
  fs.writeFileSync(path.join(SHIMS, 'playwright-cli.cmd'), '@echo off\r\nif exist "%~dp0installed.flag" (\r\n  echo 9.9.9\r\n  exit /b 0\r\n)\r\nexit /b 1\r\n');
  fs.writeFileSync(path.join(SHIMS, 'npx.cmd'), '@exit /b 1\r\n');
  fs.writeFileSync(path.join(SHIMS, 'npm.cmd'), '@echo off\r\necho %*> "%~dp0npm-args.txt"\r\ntype nul > "%~dp0installed.flag"\r\nexit /b 0\r\n');
} else {
  const sh = (name, body) => fs.writeFileSync(path.join(SHIMS, name), `#!/bin/sh\nHERE=$(dirname "$0")\n${body}\n`, { mode: 0o755 });
  sh('playwright-cli', '[ -f "$HERE/installed.flag" ] && { echo 9.9.9; exit 0; }\nexit 1');
  sh('npx', 'exit 1');
  sh('npm', 'echo "$@" > "$HERE/npm-args.txt"\n: > "$HERE/installed.flag"');
}
const PATH_KEY = Object.keys(process.env).find((k) => k.toLowerCase() === 'path') ?? 'PATH';
const shimEnv = { ...process.env, [PATH_KEY]: SHIMS + path.delimiter + (process.env[PATH_KEY] ?? '') };
const cliThere = (yes) => { fs.rmSync(NPM_ARGS, { force: true }); if (yes) fs.writeFileSync(FLAG, ''); else fs.rmSync(FLAG, { force: true }); };
cliThere(true);
const install = (...args) => spawnSync(process.execPath, [INSTALL, project, ...args], { encoding: 'utf8', env: shimEnv });

// Spec Kit's own files, and the project's own: none of them may change.
const KEPT = {
  '.specify/templates/plan-template.md': '# Plan template\n',
  '.specify/templates/tasks-template.md': '# Tasks template\n',
  '.specify/scripts/powershell/common.ps1': '# common\n',
  '.specify/init-options.json': '{"speckit_version":"1.4.0"}\n',
  '.claude/skills/speckit-plan/SKILL.md': '---\nname: speckit-plan\n---\nplan\n',
  '.claude/skills/my-skill/SKILL.md': '---\nname: my-skill\n---\nmine\n',
  '.claude/agents/team-agent.md': 'team agent\n',
  '.claude/rules/team.md': 'team rule\n',
  '.mcp.json': JSON.stringify({ mcpServers: { 'playwright-test': { command: 'npx', args: ['playwright', 'run-test-mcp-server'] }, other: { command: 'x' } } }, null, 2) + '\n',
  'seed.spec.ts': '// seed\n',
};
for (const [rel, text] of Object.entries(KEPT)) put(rel, text);
const OLD_BLOCK = '<!-- link-qc:start (managed by the link-qc Spec Kit extension; do not edit inside) -->\n### Old link-qc section\n<!-- link-qc:end -->';
put('.specify/memory/constitution.md', `# Constitution\n\n## I. Green build\n\n- Plans live in Testing/Manual_Test/<spec>/Testing_plans.md (written by hand in 1.x)\n\n${OLD_BLOCK}\n`);
put('CLAUDE.md', '# Project\n');
const FOREIGN = { matcher: 'Bash', hooks: [{ type: 'command', command: 'echo foreign' }] };
const LEGACY = { matcher: 'Edit|Write|MultiEdit', hooks: [{ type: 'command', command: 'node "${CLAUDE_PROJECT_DIR}/.specify/extensions/link-qc/scripts/guard-plan-approval.mjs"' }] };
put('.claude/settings.json', JSON.stringify({ permissions: { allow: ['Read'] }, hooks: { PreToolUse: [FOREIGN, LEGACY] } }, null, 2));
// What link-qc 1.5.1 left in the project
put('.specify/extensions/link-qc/.installed.json', JSON.stringify({ extension: 'link-qc', version: '1.5.1', commandMode: 'skills',
  skills: [VALIDATE, AUTOMATE, 'form-validation-check'], commands: ['.claude/skills/speckit-link-qc-test-plan'],
  agents: ['playwright-test-generator.md', 'playwright-test-healer.md', 'playwright-test-planner.md'] }));
put('.specify/extensions/link-qc/scripts/plan-state.mjs', '// 1.x\n');
put('.specify/extensions/link-qc/principles.md', 'old principles\n');
put('.claude/skills/form-validation-check/SKILL.md', 'old skill\n');
put(`.claude/skills/${AUTOMATE}/old-file.txt`, 'old\n');
put('.claude/skills/speckit-link-qc-test-plan/SKILL.md', 'registered step\n');
put('.claude/agents/playwright-test-planner.md', 'the planner link-qc 1.x wrote\n');
put('.claude/agents/playwright-test-planner.md.bak', 'the planner the project had before\n');
put('.claude/agents/playwright-test-generator.md', 'generator of 1.x\n');
put('.claude/agents/playwright-test-healer.md', 'healer of 1.x\n');
put('.claude/agents/link-qc-reviewer.md', 'reviewer\n');
put('.claude/checklists/link-qc-smoke-review.md', 'old checklist\n');
put('.claude/checklists/link-qc-profile.md', '# profile\n- Languages: English\n');
put('.claude/rules/link-qc-review.md', 'old rule\n');

const settings = () => JSON.parse(read(p('.claude', 'settings.json')));
const guardHooks = () => (settings().hooks?.PreToolUse ?? []).filter((g) => g.hooks.some((h) => h.command.includes('guard-plan-approval.mjs')));
const hookCount = () => (read(p('.specify', 'extensions.yml')).match(/command: speckit\.link-qc\./g) ?? []).length;
const kept = () => Object.entries(KEPT).filter(([rel, text]) => !exists(p(rel)) || fs.readFileSync(p(rel), 'utf8') !== text).map(([rel]) => rel);

const before = tree(project);
let r = install('--dry-run');
check('dry run writes nothing', r.status === 0 && JSON.stringify(tree(project)) === JSON.stringify(before), r.stderr);

r = install();
check('install succeeds', r.status === 0, r.stderr);
const after = tree(project);
const OWN = /^(\.specify\/extensions\/link-qc\/|\.specify\/extensions\.yml$|\.claude\/skills\/link-qc-|\.claude\/agents\/link-qc-|\.claude\/rules\/link-qc-)/;
const added = Object.keys(after).filter((f) => !(f in before));
check('every file the install adds is its own (extension folder, hooks file, link-qc-* skills, agent and rules)', added.length > 0 && added.every((f) => OWN.test(f)), added.filter((f) => !OWN.test(f)).join(' | '));
check('nothing of Spec Kit or of the project is changed (templates, scripts, skills, agents, rules, .mcp.json)', kept().length === 0, kept().join(' | '));
check('no file is installed twice under two names', !added.some((f) => /^\.claude\/(skills\/speckit-|commands\/)/.test(f)) && !exists(p('.specify', 'extensions', 'link-qc', 'principles.md')));
for (const file of mdFiles(rulesDir)) check(`installed .claude/rules/${file}`, exists(p('.claude', 'rules', file)));
check('installed the smoke planner agent', exists(p('.claude', 'agents', 'link-qc-smoke-planner.md')));
check('installed the two skills, with the write-back reference and the hash script the state script needs',
  exists(p('.claude', 'skills', VALIDATE, 'references', 'write-back.md')) && exists(p('.claude', 'skills', AUTOMATE, 'engine', 'scripts', 'tc-hash.mjs')) && exists(p('.claude', 'skills', AUTOMATE, 'scripts', 'lite.mjs')));
check('the skills are installed without their self-test, test fixtures and maintainer notes',
  !exists(p('.claude', 'skills', AUTOMATE, 'scripts', 'selftest-lite.mjs')) && !exists(p('.claude', 'skills', AUTOMATE, 'engine', 'scripts', 'fixtures')) && !exists(p('.claude', 'skills', AUTOMATE, 'references', 'maintainers'))
  && Object.keys(tree(p('.claude', 'skills', AUTOMATE))).length < 100, `${Object.keys(tree(p('.claude', 'skills', AUTOMATE))).length} files`);
check('installed the state script and the templates, not the self-tests',
  exists(p('.specify', 'extensions', 'link-qc', 'scripts', 'smoke-state.mjs')) && exists(p('.specify', 'extensions', 'link-qc', 'templates', 'smoke-tcs-template.md')) && exists(p('.specify', 'extensions', 'link-qc', 'templates', 'handover-template.md'))
  && exists(p('.specify', 'extensions', 'link-qc', 'templates', 'automation', 'soft-text.ts')) && !exists(p('.specify', 'extensions', 'link-qc', 'scripts', 'selftest-extension.mjs')));
check('CLAUDE.md section added', read(p('CLAUDE.md')).includes('link-qc:start'));
check('the installed hooks name the six step files', (() => {
  const hooks = read(p('.specify', 'extensions.yml'));
  return hookCount() === 6 && ['test-plan', 'test-tasks', 'smoke-validate', 'smoke-automate', 'smoke-fix-retest', 'handover'].every((s) => hooks.includes(`commands/${s}.md`));
})());

section('Upgrade from 1.x: what it installed and no longer ships is removed');
check('the old extension files are gone (script, principles)', !exists(p('.specify', 'extensions', 'link-qc', 'scripts', 'plan-state.mjs')) && !exists(p('.specify', 'extensions', 'link-qc', 'principles.md')));
check('a retired skill and a stale file of a kept skill are removed', !exists(p('.claude', 'skills', 'form-validation-check')) && !exists(p('.claude', 'skills', AUTOMATE, 'old-file.txt')));
check('a step that 1.x registered as a skill is removed', !exists(p('.claude', 'skills', 'speckit-link-qc-test-plan')));
check('the planner 1.x wrote over the project\'s file: the project\'s file is back, no .bak left',
  read(p('.claude', 'agents', 'playwright-test-planner.md')) === 'the planner the project had before\n' && !exists(p('.claude', 'agents', 'playwright-test-planner.md.bak')));
check('the generator and healer 1.x installed are removed, the reviewer too', !exists(p('.claude', 'agents', 'playwright-test-generator.md')) && !exists(p('.claude', 'agents', 'playwright-test-healer.md')) && !exists(p('.claude', 'agents', 'link-qc-reviewer.md')));
check('retired rule and checklist removed; the profile (the project\'s own notes) kept and named',
  !exists(p('.claude', 'rules', 'link-qc-review.md')) && !exists(p('.claude', 'checklists', 'link-qc-smoke-review.md')) && read(p('.claude', 'checklists', 'link-qc-profile.md')).includes('Languages: English') && /link-qc-profile\.md is no longer read/.test(r.stdout));
check('the 1.x guard hook is removed, foreign hook and settings kept',
  guardHooks().length === 0 && settings().hooks.PreToolUse.length === 1 && settings().hooks.PreToolUse[0].matcher === 'Bash' && settings().permissions.allow[0] === 'Read');
const constitution = read(p('.specify', 'memory', 'constitution.md'));
check('the constitution: the old marked section is replaced by the reference section, the project\'s lines stay',
  constitution.split('link-qc:start').length === 2 && !constitution.includes('Old link-qc section') && constitution.includes(REFERENCE) && constitution.startsWith('# Constitution\n\n## I. Green build\n\n- Plans live in Testing/Manual_Test/<spec>/Testing_plans.md (written by hand in 1.x)\n'), constitution);
check('what the installer cannot own is named, not touched (.mcp.json server, seed.spec.ts, unmarked constitution lines)',
  /"playwright-test" server/.test(r.stdout) && /seed\.spec\.ts/.test(r.stdout) && /outside the marked section/.test(r.stdout), r.stdout);

section('A second install adds nothing');
r = install('--no-guard', '--no-mcp', '--constitution', '--register-commands');
const again = tree(project);
check('second install succeeds; options of earlier versions are accepted', r.status === 0, r.stderr);
check('same files, same content: nothing new, nothing duplicated', JSON.stringify(again) === JSON.stringify(after),
  [...Object.keys(again).filter((f) => !(f in after)), ...Object.keys(after).filter((f) => again[f] !== after[f])].join(' | '));
check('still six hooks, one CLAUDE.md section, one constitution section, no step registered as a skill',
  hookCount() === 6 && read(p('CLAUDE.md')).split('link-qc:start').length === 2 && !dirs(p('.claude', 'skills')).some((n) => n.startsWith('speckit-link-qc-')) && read(p('.specify', 'memory', 'constitution.md')).split('link-qc:start').length === 2);
check('the ignored option is said to be ignored; --constitution is the default and says nothing', /--register-commands is ignored/.test(r.stdout) && !/--constitution/.test(r.stdout), r.stdout);

section('Constitution: a reference section, on by default');
r = install('--no-constitution');
check('--no-constitution removes the section and leaves the project\'s lines', r.status === 0 && !read(p('.specify', 'memory', 'constitution.md')).includes('link-qc') && read(p('.specify', 'memory', 'constitution.md')).includes('## I. Green build'), read(p('.specify', 'memory', 'constitution.md')));
{
  const OWN_TEXT = '# Constitution\n\n## I. Green build\n\nEvery change keeps the build green.\n\n**Version**: 1.0.0 | **Ratified**: 2026-01-01\n';
  put('.specify/memory/constitution.md', OWN_TEXT);
  r = install();
  const withSection = fs.readFileSync(p('.specify', 'memory', 'constitution.md'), 'utf8');
  check('install appends the section after the project\'s text, which stays byte for byte', r.status === 0 && withSection.startsWith(OWN_TEXT) && withSection.includes(REFERENCE) && /got a reference section/.test(r.stdout), withSection);
  r = install();
  check('a second install does not touch the constitution', fs.readFileSync(p('.specify', 'memory', 'constitution.md'), 'utf8') === withSection && !/constitution\.md/.test(r.stdout.split('Notes:')[0]), r.stdout);
  r = install('--no-constitution');
  check('removing the section gives the constitution back byte for byte', fs.readFileSync(p('.specify', 'memory', 'constitution.md'), 'utf8') === OWN_TEXT);
  r = install();
}

section('playwright-cli: checked at install, installed only with --tools');
cliThere(true);
r = install();
check('found: no note, nothing installed', r.status === 0 && !/playwright-cli is not installed/.test(r.stdout) && !exists(NPM_ARGS), r.stdout);
cliThere(false);
r = install();
check('missing, no --tools: a note with the exact command, nothing installed',
  r.status === 0 && /playwright-cli is not installed/.test(r.stdout) && r.stdout.includes('npm install -g @playwright/cli@latest') && /--tools/.test(r.stdout) && !exists(NPM_ARGS) && !exists(FLAG), r.stdout);
r = install('--tools', '--dry-run');
check('missing, --tools --dry-run: says what it would run, runs nothing', r.status === 0 && /would run: npm install -g @playwright\/cli@latest/.test(r.stdout) && !exists(NPM_ARGS), r.stdout);
r = install('--tools');
check('missing, --tools: runs exactly the install command and reports the tool',
  r.status === 0 && exists(NPM_ARGS) && read(NPM_ARGS).trim() === 'install -g @playwright/cli@latest' && /installed playwright-cli 9\.9\.9/.test(r.stdout), `${r.stdout}\n${exists(NPM_ARGS) ? read(NPM_ARGS) : 'npm was not called'}`);
cliThere(true);

// ---------- 3. the installed script on the throw-away project ----------
section('Installed script: STATE init');

const STATE = p('.specify', 'extensions', 'link-qc', 'scripts', 'smoke-state.mjs');
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^SPECIFY_/i.test(k)));
const state = (...args) => {
  const out = spawnSync(process.execPath, [STATE, ...args], { encoding: 'utf8', cwd: project, env: cleanEnv });
  let json = null;
  try { json = JSON.parse(out.stdout.trim().split(/\r?\n/).pop()); } catch { /* not a JSON payload */ }
  return { ...out, json };
};
put('specs/001-demo/spec.md', '# Demo\n');
r = state('init');
check('it finds the project and the only spec, and prints one JSON payload', r.status === 0 && r.json?.spec === '001-demo' && r.json.featureSpec === 'specs/001-demo/spec.md', r.stderr || r.stdout);
check('at plan time it creates the smoke TCs file and nothing else under qc/', (r.json?.created ?? []).join() === 'qc/001-demo/Smoke_TCs.md' && Object.keys(tree(p('qc'))).join() === '001-demo/Smoke_TCs.md', Object.keys(tree(p('qc'))).join());
const smokeRaw = exists(p('qc', '001-demo', 'Smoke_TCs.md')) ? fs.readFileSync(p('qc', '001-demo', 'Smoke_TCs.md')) : Buffer.alloc(0);
const smokeNew = smokeRaw.toString('utf8');
check('the smoke TCs file is the template for this spec: UTF-8 without BOM, spec name and date filled, switch true',
  smokeRaw.length > 0 && smokeRaw[0] !== 0xef && smokeNew.includes('specs/001-demo/spec.md') && !smokeNew.includes('[###-feature-name]') && !smokeNew.includes('[DATE]') && /^\*\*Automate Smoke TCs:\*\* true\r?$/m.test(smokeNew) && smokeNew.includes('—'));
r = state('sync');
check('the installed script reads it with the installed skill (gate UNFILLED)', r.status === 0 && r.json?.gate === 'UNFILLED', r.stderr || r.stdout);
r = state('init', '--automation');
check('--automation adds the automation folders, the wording helper and the manifest',
  ['qc/automation/pages/', 'qc/automation/tests/', 'qc/automation/helpers/', 'qc/automation/fixtures/', 'qc/automation/helpers/soft-text.ts', 'qc/qa-manifest.json'].every((x) => (r.json?.created ?? []).includes(x)), (r.json?.created ?? []).join(', '));
check('the manifest names qc/automation; the wording helper is the shipped template',
  JSON.parse(read(p('qc', 'qa-manifest.json'))).paths.automationRoot === 'qc/automation' && read(p('qc', 'automation', 'helpers', 'soft-text.ts')) === softTpl);
fs.appendFileSync(p('qc', 'automation', 'helpers', 'soft-text.ts'), '// adapted by the project\n');
fs.appendFileSync(p('qc', '001-demo', 'Smoke_TCs.md'), '\nedited\n');
r = state('init', '--automation');
check('a second run creates nothing and overwrites nothing',
  r.status === 0 && (r.json?.created ?? ['?']).length === 0 && read(p('qc', 'automation', 'helpers', 'soft-text.ts')).includes('adapted by the project') && read(p('qc', '001-demo', 'Smoke_TCs.md')).endsWith('edited\n'), JSON.stringify(r.json?.created));
put('specs/002-other/spec.md', '# Other\n');
r = state('init');
check('two specs and no --feature: stops with a clear error, creates nothing', r.status === 2 && r.json?.gate === 'ERROR' && /Pass --feature/.test(r.json.reason) && !exists(p('qc', '002-other')), r.stderr || r.stdout);
r = state('init', '--feature', '002-other');
check('--feature names the spec', r.status === 0 && r.json?.spec === '002-other' && (r.json.created ?? []).join() === 'qc/002-other/Smoke_TCs.md', JSON.stringify(r.json?.created));
check('qc/ holds the spec folders, the automation folder and the manifest, nothing else', fs.readdirSync(p('qc')).sort().join() === '001-demo,002-other,automation,qa-manifest.json', fs.readdirSync(p('qc')).sort().join());

// ---------- 4. uninstall ----------
section('Uninstall');
r = install('--uninstall');
check('uninstall succeeds', r.status === 0, r.stderr);
check('it removes the extension folder, the skills, the agent, the rules and the CLAUDE.md section',
  !exists(p('.specify', 'extensions', 'link-qc')) && !exists(p('.claude', 'skills', VALIDATE)) && !exists(p('.claude', 'skills', AUTOMATE)) && !exists(p('.claude', 'agents', 'link-qc-smoke-planner.md'))
  && mdFiles(p('.claude', 'rules')).join() === 'team.md' && !read(p('CLAUDE.md')).includes('link-qc:start'));
check('it removes its hooks, and the hooks file when nothing else is in it', !exists(p('.specify', 'extensions.yml')));
{
  // A hooks file with content of another extension: only the link-qc entries leave
  const hooksFile = p('.specify', 'extensions.yml');
  const foreign = 'installed: []\nhooks:\n  after_plan:\n    - extension: other\n      command: other.step\n';
  fs.writeFileSync(hooksFile, foreign);
  const ownConstitution = fs.readFileSync(p('.specify', 'memory', 'constitution.md'), 'utf8');
  const again = install();
  const amended = read(p('.specify', 'memory', 'constitution.md'));
  const merged = read(hooksFile);
  const out = install('--uninstall');
  check('a hooks file of another extension gets the link-qc hooks and is byte-identical after uninstall',
    again.status === 0 && out.status === 0 && /extension: link-qc/.test(merged) && merged.includes('command: other.step') && read(hooksFile) === foreign, read(hooksFile));
  check('the constitution gets its section on install and is byte-identical after uninstall',
    amended.includes(REFERENCE) && fs.readFileSync(p('.specify', 'memory', 'constitution.md'), 'utf8') === ownConstitution && !ownConstitution.includes('link-qc'), fs.readFileSync(p('.specify', 'memory', 'constitution.md'), 'utf8'));
}
check('it keeps Spec Kit, the project\'s own files, the profile, the foreign hook and the qc/ folder',
  kept().length === 0 && read(p('.claude', 'agents', 'playwright-test-planner.md')) === 'the planner the project had before\n' && exists(p('.claude', 'checklists', 'link-qc-profile.md'))
  && settings().hooks.PreToolUse.length === 1 && settings().permissions.allow[0] === 'Read' && exists(p('qc', '001-demo', 'Smoke_TCs.md')), kept().join(' | '));

// ---------- result ----------
if (process.argv.includes('--keep')) process.stdout.write(`\nKept: ${TMP}\n`);
else fs.rmSync(TMP, { recursive: true, force: true });
process.stdout.write(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
