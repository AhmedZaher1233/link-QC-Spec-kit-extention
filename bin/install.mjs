#!/usr/bin/env node
// Installs (or removes) the link-qc Spec Kit extension in a Spec Kit project.
// No dependency, Node >= 18. Idempotent: running it again upgrades in place.

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const EXT_ID = 'link-qc';
const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Only what a project reads at run time. README, CHANGELOG, docs/ (its snippet is merged into CLAUDE.md), bin/ and the
// self-tests stay in the extension repository.
const PAYLOAD = ['extension.yml', 'commands', 'templates', 'scripts'];
const NOT_INSTALLED = /^selftest[\w.-]*\.mjs$/;
const KNOWN_SKILLS = ['link-qc-3c-validate-manual-test-cases-cli-lite', 'link-qc-5c-test-run-automation-lite', 'link-qc-scenario-design', 'form-validation-check'];
// Skills an earlier version installed (the last two are no longer shipped): removed on uninstall.
// Rules are single files named link-qc-*.md. Checklists are no longer shipped: the ones an earlier version installed
// are removed, except the profile, which holds the project's own notes.
const MANAGED_KINDS = ['rules', 'checklists'];
const PROFILE = 'link-qc-profile.md';
// 1.x installed a plan approval guard (PreToolUse hook). 2.x has no approval step: an install or uninstall removes it.
const LEGACY_GUARD = 'guard-plan-approval.mjs';
const HOOK_EVENTS_ORDER = ['after_plan', 'before_tasks', 'after_implement'];
const BLOCK_START = '<!-- link-qc:start (managed by the link-qc Spec Kit extension; do not edit inside) -->';
const BLOCK_END = '<!-- link-qc:end -->';
const BLOCK_RE = /[ \t]*<!-- link-qc:start[^>]*-->[\s\S]*?<!-- link-qc:end -->[ \t]*/;

const HELP = `link-qc Spec Kit extension installer

Usage:
  node bin/install.mjs [project-dir] [options]
  npx <git url or path of this repository> [project-dir] [options]

  project-dir        Spec Kit project (must contain .specify/). Default: current directory.

Options:
  --uninstall        Remove the extension from the project
  --tools            Install playwright-cli when it is missing (npm install -g @playwright/cli@latest).
                     Without it nothing is installed: a missing playwright-cli is reported with the command
  --no-claude-md     Do not add the smoke testing section to CLAUDE.md
  --no-constitution  Do not add the reference section to .specify/memory/constitution.md
  --dry-run          Show what would change, write nothing
  -h, --help         Show this help
  -v, --version      Show the extension version

What an install adds to the project, and nothing else:
  .specify/extensions/link-qc/      the steps, templates and script
  .specify/extensions.yml           the hooks of link-qc (other hooks are left as they are)
  .claude/skills/link-qc-*/         the validation and automation skills
  .claude/agents/link-qc-*.md       the smoke planner agent
  .claude/rules/link-qc-*.md        conventions for files under qc/
  CLAUDE.md                         one marked section
  .specify/memory/constitution.md   one marked section that points to the rules; it holds no rule
It writes no Spec Kit template, script, skill or command, no rule or principle in the constitution, and no .mcp.json.
`;

// ---------- arguments ----------
const opts = { uninstall: false, constitution: true, claudeMd: true, dryRun: false, register: false, tools: false };
let targetArg = null;
for (const arg of process.argv.slice(2)) {
  if (arg === '--uninstall') opts.uninstall = true;
  else if (arg === '--constitution') opts.constitution = true; // the default since 2.0.0; accepted so old scripts keep working
  else if (arg === '--no-constitution') opts.constitution = false;
  else if (arg === '--tools') opts.tools = true;
  else if (arg === '--register-commands') opts.register = true;
  else if (arg === '--no-claude-md') opts.claudeMd = false;
  else if (arg === '--no-mcp' || arg === '--no-guard') { /* options of earlier versions: nothing to switch off any more; accepted so old scripts keep working */ }
  else if (arg === '--dry-run') opts.dryRun = true;
  else if (arg === '-h' || arg === '--help') { process.stdout.write(HELP); process.exit(0); }
  else if (arg === '-v' || arg === '--version') { process.stdout.write(readVersion() + '\n'); process.exit(0); }
  else if (arg.startsWith('-')) fail(`Unknown option '${arg}'. Use --help.`);
  else if (targetArg === null) targetArg = arg;
  else fail(`Unexpected argument '${arg}'. Use --help.`);
}

const ROOT = path.resolve(targetArg ?? process.cwd());
const SPECIFY = path.join(ROOT, '.specify');
const EXT_DIR = path.join(SPECIFY, 'extensions', EXT_ID);
const CLAUDE = path.join(ROOT, '.claude');
const actions = [];
const notes = [];

if (!isDir(ROOT)) fail(`Project directory not found: ${ROOT}`);
if (!isDir(SPECIFY)) {
  fail(`${ROOT} is not a Spec Kit project (no .specify folder). Run 'specify init' there first, or pass the project directory.`);
}

if (opts.uninstall) uninstall(); else install();

const verb = opts.dryRun ? 'Would change' : 'Changed';
process.stdout.write(`\nlink-qc ${readVersion()} — ${opts.uninstall ? 'uninstall' : 'install'}${opts.dryRun ? ' (dry run)' : ''}\nProject: ${ROOT}\n\n${verb}:\n`);
for (const a of actions) process.stdout.write(`  ${a}\n`);
if (actions.length === 0) process.stdout.write('  nothing\n');
if (notes.length) {
  process.stdout.write('\nNotes:\n');
  for (const n of notes) process.stdout.write(`  - ${n}\n`);
}
if (!opts.uninstall) {
  process.stdout.write(`
Next:
  1. Restart Claude Code in the project so it loads the skills, the agent and the rules.
  2. Run the normal Spec Kit flow: /speckit-plan writes (or, on a replan, revises) qc/<spec>/Smoke_TCs.md,
     owned by the developer, no review step. Its line "Automate Smoke TCs" is true by default:
     /speckit-tasks then adds the QC phase and /speckit-implement validates and automates the smoke TCs
     under qc/automation, then writes qc/<spec>/Handover.md. Set it to false to run the smoke TCs by hand:
     no QC task, no automation, no handover. A feature has these two documents and no other.
  3. Live steps need playwright-cli (checked above; installed only with --tools) and the project's own
     @playwright/test (see the README).
`);
}

// ---------- install ----------
function install() {
  const assets = path.join(PKG_ROOT, 'claude');
  if (!isDir(assets)) {
    fail(`This copy of the extension has no 'claude' folder (${assets}). Run the installer from the full extension repository.`);
  }
  const version = readVersion();
  // What the previous install recorded: the only proof that a file outside .specify/extensions/link-qc is ours.
  const previous = readRecord();
  if (opts.register) notes.push('--register-commands is ignored: the steps are never copied into skills');

  // 1. Extension folder: manifest, commands, templates, scripts
  if (samePath(PKG_ROOT, EXT_DIR)) {
    notes.push('.specify/extensions/link-qc is the folder this installer runs from; left as it is');
  } else {
    act(`.specify/extensions/${EXT_ID}/  (extension ${version}: commands, templates, scripts)`, () => {
      fs.rmSync(EXT_DIR, { recursive: true, force: true });
      fs.mkdirSync(EXT_DIR, { recursive: true });
      for (const item of PAYLOAD) {
        const src = path.join(PKG_ROOT, item);
        if (fs.existsSync(src)) fs.cpSync(src, path.join(EXT_DIR, item), { recursive: true, filter: (from) => !NOT_INSTALLED.test(path.basename(from)) });
      }
    });
  }

  // 2. QC skills (their scripts are addressed as .claude/skills/<name>/…, so they live there), without their
  //    self-tests, test fixtures and maintainer notes.
  const skillNames = listDirs(path.join(assets, 'skills'));
  for (const name of skillNames) {
    act(`.claude/skills/${name}/`, () => replaceDir(path.join(assets, 'skills', name), path.join(CLAUDE, 'skills', name), runtimeOnly));
  }
  // Skills an earlier version installed and this one no longer ships
  for (const name of (previous.skills ?? []).filter((n) => typeof n === 'string' && !skillNames.includes(n))) {
    const dir = path.join(CLAUDE, 'skills', path.basename(name));
    if (isDir(dir)) act(`removed .claude/skills/${path.basename(name)}/  (not part of this version)`, () => fs.rmSync(dir, { recursive: true, force: true }));
  }

  // 3. The steps are never copied into skills or commands: the hooks read them in .specify/extensions/link-qc/commands/.
  //    Copies an earlier version registered are removed.
  removeRegisteredCommands('not registered by this version');

  // 4. Rules (path-scoped conventions). Checklists: none are shipped any more; retired ones are removed.
  for (const kind of MANAGED_KINDS) {
    const src = path.join(assets, kind);
    const names = isDir(src) ? fs.readdirSync(src).filter((f) => f.endsWith('.md')).sort() : [];
    for (const file of names) {
      const dst = path.join(CLAUDE, kind, file);
      const incoming = fs.readFileSync(path.join(src, file), 'utf8');
      if (fs.existsSync(dst) && normalizeEol(fs.readFileSync(dst, 'utf8')) === normalizeEol(incoming)) continue;
      act(`.claude/${kind}/${file}`, () => writeFile(dst, incoming));
    }
    for (const file of ownFiles(path.join(CLAUDE, kind)).filter((f) => !names.includes(f))) {
      if (file === PROFILE) { notes.push(`.claude/${kind}/${PROFILE} is no longer read by link-qc; it holds your own notes, so it was kept — delete it if you do not need it`); continue; }
      act(`removed .claude/${kind}/${file}  (not part of this version)`, () => fs.rmSync(path.join(CLAUDE, kind, file), { force: true }));
    }
    removeIfEmpty(path.join(CLAUDE, kind));
  }

  // 5. Agents: only link-qc-*.md, so a file of Playwright's own `init-agents` is never written or replaced.
  const agentNames = fs.readdirSync(path.join(assets, 'agents')).filter((f) => f.endsWith('.md')).sort();
  for (const file of agentNames) {
    const dst = path.join(CLAUDE, 'agents', file);
    const incoming = fs.readFileSync(path.join(assets, 'agents', file), 'utf8');
    if (fs.existsSync(dst) && normalizeEol(fs.readFileSync(dst, 'utf8')) === normalizeEol(incoming)) continue;
    act(`.claude/agents/${file}`, () => writeFile(dst, incoming));
  }
  for (const file of ownFiles(path.join(CLAUDE, 'agents')).filter((f) => !agentNames.includes(f))) {
    act(`removed .claude/agents/${file}  (not part of this version)`, () => fs.rmSync(path.join(CLAUDE, 'agents', file), { force: true }));
  }
  // Agents an earlier version installed under Playwright's names: the project's own file comes back when the
  // installer kept it (.bak), otherwise the file is removed.
  removeRetiredAgents(previous, agentNames);

  // 6. Leftovers of 1.x that this version does not use
  removeLegacyGuard();
  if (previous.version && /^1\./.test(String(previous.version))) {
    try {
      if (JSON.parse(fs.readFileSync(path.join(ROOT, '.mcp.json'), 'utf8')).mcpServers?.['playwright-test']) {
        notes.push('.mcp.json has a "playwright-test" server that link-qc 1.x added; this version does not use it — remove it if nothing else does');
      }
    } catch { /* no .mcp.json, or not JSON: nothing to say */ }
    if (fs.existsSync(path.join(ROOT, 'seed.spec.ts'))) notes.push('seed.spec.ts at the project root is not used by link-qc; delete it if you do not use the agents of Playwright itself');
  }

  // 7. Hooks: each entry names the step file to read.
  const hooks = readManifestHooks();
  for (const list of Object.values(hooks)) {
    for (const hook of list) {
      const short = hook.command.replace(`speckit.${EXT_ID}.`, '');
      hook.prompt = `Not a skill or slash command. Read .specify/extensions/${EXT_ID}/commands/${short}.md and follow it.`;
    }
  }
  mergeHooks(hooks);

  // 8. CLAUDE.md and the constitution: one marked section each. The constitution section is a reference: it names
  //    where the rules are (the step files and .claude/rules/link-qc-*.md) and repeats none, so Spec Kit's
  //    Constitution Check can see them while they keep one home. A section an earlier version wrote is replaced.
  if (opts.claudeMd) {
    const claudeMd = path.join(ROOT, 'CLAUDE.md');
    if (fs.existsSync(claudeMd)) upsertBlock(claudeMd, 'CLAUDE.md', path.join(PKG_ROOT, 'docs', 'CLAUDE-snippet.md'));
    else notes.push('No CLAUDE.md in the project: the smoke testing section was not added (text: docs/CLAUDE-snippet.md of the extension repository)');
  }
  const constitution = path.join(SPECIFY, 'memory', 'constitution.md');
  if (!opts.constitution) {
    if (removeBlock(constitution, '.specify/memory/constitution.md')) {
      notes.push('The link-qc section was removed from the constitution: bump its version and "Last Amended" line if your governance rules require it');
    }
  } else if (fs.existsSync(constitution)) {
    const hadBlock = BLOCK_RE.test(fs.readFileSync(constitution, 'utf8'));
    if (upsertBlock(constitution, '.specify/memory/constitution.md', path.join(PKG_ROOT, 'docs', 'constitution-snippet.md'))) {
      notes.push(`The constitution ${hadBlock ? 'section of link-qc was replaced by' : 'got'} a reference section (it points to the smoke rules and adds no principle): bump its version and "Last Amended" line if your governance rules require it`);
    }
  } else notes.push('No .specify/memory/constitution.md: the reference section was not added');
  if (fs.existsSync(constitution) && /Testing_plans\.md|Testing\/Manual_Test|link-qc/i.test(fs.readFileSync(constitution, 'utf8').replace(BLOCK_RE, ''))) {
    notes.push('.specify/memory/constitution.md still has lines of link-qc 1.x written outside the marked section (they name Testing_plans.md, Testing/Manual_Test or link-qc): the installer cannot own them — remove them by hand');
  }

  // 9. playwright-cli: a tool of the machine, never installed unless --tools is given
  checkTools();

  // 10. Record of what was installed, for the next upgrade and for --uninstall
  if (!opts.dryRun) {
    const record = { extension: EXT_ID, version, skills: skillNames, agents: agentNames };
    writeFile(path.join(EXT_DIR, '.installed.json'), JSON.stringify(record, null, 2) + '\n');
  }
}

// ---------- uninstall ----------
function uninstall() {
  const record = readRecord();

  const skills = new Set([...(record.skills ?? []), ...KNOWN_SKILLS]);
  for (const name of skills) {
    const dir = path.join(CLAUDE, 'skills', path.basename(String(name)));
    if (isDir(dir)) act(`removed .claude/skills/${path.basename(String(name))}/`, () => fs.rmSync(dir, { recursive: true, force: true }));
  }
  removeRegisteredCommands(null);

  for (const kind of MANAGED_KINDS) {
    for (const file of ownFiles(path.join(CLAUDE, kind)).filter((f) => f !== PROFILE)) {
      act(`removed .claude/${kind}/${file}`, () => fs.rmSync(path.join(CLAUDE, kind, file), { force: true }));
    }
    removeIfEmpty(path.join(CLAUDE, kind));
  }
  for (const file of ownFiles(path.join(CLAUDE, 'agents'))) {
    act(`removed .claude/agents/${file}`, () => fs.rmSync(path.join(CLAUDE, 'agents', file), { force: true }));
  }
  removeRetiredAgents(record, []);
  removeIfEmpty(path.join(CLAUDE, 'agents'));
  removeLegacyGuard();

  mergeHooks(null);
  removeBlock(path.join(ROOT, 'CLAUDE.md'), 'CLAUDE.md');
  removeBlock(path.join(SPECIFY, 'memory', 'constitution.md'), '.specify/memory/constitution.md');

  if (isDir(EXT_DIR)) {
    if (samePath(PKG_ROOT, EXT_DIR)) notes.push('Delete .specify/extensions/link-qc by hand: the installer runs from it');
    else act(`removed .specify/extensions/${EXT_ID}/`, () => fs.rmSync(EXT_DIR, { recursive: true, force: true }));
  }
  notes.push('Kept: the qc/ folder (smoke TCs, handovers, automation), the development dependencies of the project, and playwright-cli when it is installed (a tool of this machine)');
}

// ---------- playwright-cli ----------
/** One implementation of the check: the `tools` command of smoke-state.mjs, the same one the steps run. */
function checkTools() {
  const script = path.join(PKG_ROOT, 'scripts', 'smoke-state.mjs');
  const flags = opts.tools ? ['--install', ...(opts.dryRun ? ['--dry-run'] : [])] : [];
  const run = spawnSync(process.execPath, [script, 'tools', '--root', ROOT, ...flags], { encoding: 'utf8' });
  let result = null;
  try { result = JSON.parse(run.stdout); } catch { /* reported below */ }
  if (!result) { notes.push(`playwright-cli could not be checked (${String(run.stderr || run.error?.message || 'no output').trim().split('\n')[0]})`); return; }
  if (result.gate === 'ERROR') { notes.push(`playwright-cli was NOT installed: ${result.reason}`); return; }
  if (result.installed) {
    actions.push(`installed playwright-cli${result.version ? ' ' + result.version : ''}  (${result.installCommand}: a tool on this machine, not a file of the project)`);
    notes.push(`If a run reports that no browser is available: ${result.browserCommand}`);
  } else if (result.wouldRun) actions.push(`playwright-cli  (would run: ${result.wouldRun})`);
  else if (!result.found) notes.push(`playwright-cli is not installed: the live validation of the smoke TCs will stop as BLOCKED. Install it with: ${result.installCommand}   (or run this installer again with --tools)`);
}

// ---------- what earlier versions installed ----------
function readRecord() {
  try { return JSON.parse(fs.readFileSync(path.join(EXT_DIR, '.installed.json'), 'utf8')) ?? {}; } catch { return {}; }
}

/** The step copies an earlier version (or --register-commands) wrote as skills or commands. */
function removeRegisteredCommands(why) {
  const suffix = why ? `  (${why})` : '';
  for (const name of listDirs(path.join(CLAUDE, 'skills')).filter((n) => n.startsWith(`speckit-${EXT_ID}-`))) {
    act(`removed .claude/skills/${name}/${suffix}`, () => fs.rmSync(path.join(CLAUDE, 'skills', name), { recursive: true, force: true }));
  }
  const commandsDir = path.join(CLAUDE, 'commands');
  if (!isDir(commandsDir)) return;
  for (const file of fs.readdirSync(commandsDir).filter((f) => f.startsWith(`speckit.${EXT_ID}.`))) {
    act(`removed .claude/commands/${file}${suffix}`, () => fs.rmSync(path.join(commandsDir, file), { force: true }));
  }
}

/** Agents the previous install recorded and this version does not ship (1.x installed its own copies of
 *  the Playwright planner, generator and healer). A .bak is the file the project had before: it is put back. */
function removeRetiredAgents(record, shipped) {
  for (const file of (record.agents ?? []).filter((f) => typeof f === 'string' && !shipped.includes(f) && !f.startsWith(`${EXT_ID}-`))) {
    const name = path.basename(file);
    const dst = path.join(CLAUDE, 'agents', name);
    const bak = dst + '.bak';
    if (fs.existsSync(bak)) act(`.claude/agents/${name}  (the file the project had before link-qc is back; ${name}.bak removed)`, () => fs.renameSync(bak, dst));
    else if (fs.existsSync(dst)) act(`removed .claude/agents/${name}  (installed by an earlier link-qc, not used any more)`, () => fs.rmSync(dst, { force: true }));
  }
}

/** The files of a skill a project needs at run time: no self-test, no test fixtures of the engine, no maintainer notes. */
function runtimeOnly(from) {
  const rel = from.split(path.sep).join('/');
  return !/^selftest[\w.-]*\.mjs$/.test(path.basename(from)) && !/\/engine\/scripts\/fixtures$/.test(rel) && !/\/references\/maintainers$/.test(rel);
}

function removeIfEmpty(dir) {
  if (!isDir(dir) || fs.readdirSync(dir).length) return;
  act(`removed the empty folder ${path.relative(ROOT, dir).split(path.sep).join('/')}/`, () => fs.rmdirSync(dir));
}

// ---------- manifest ----------
function readVersion() {
  try {
    const text = fs.readFileSync(path.join(PKG_ROOT, 'extension.yml'), 'utf8');
    const match = text.match(/^extension:[\s\S]*?^\s+version:\s*["']?([^"'\s]+)/m);
    return match ? match[1] : 'unknown';
  } catch { return 'unknown'; }
}

/** Hooks of extension.yml: { event: [{command, optional, description, prompt, priority}] }.
 *  Reads only the shape this manifest uses: one mapping per event, or a list of mappings. */
function readManifestHooks() {
  const lines = normalizeEol(fs.readFileSync(path.join(PKG_ROOT, 'extension.yml'), 'utf8')).split('\n');
  const start = lines.findIndex((l) => /^hooks:\s*$/.test(l));
  if (start === -1) fail('extension.yml has no hooks section');
  const hooks = {};
  let event = null;
  let entry = null;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    const indent = indentOf(line);
    if (indent === 0) break;
    const eventMatch = indent === 2 && line.match(/^ {2}([A-Za-z_]+):\s*$/);
    if (eventMatch) { event = eventMatch[1]; hooks[event] = []; entry = null; continue; }
    const pair = line.match(/^\s*(- )?([A-Za-z_]+):\s*(.*)$/);
    if (!pair || !event) fail(`extension.yml line ${i + 1}: unexpected content in hooks`);
    if (pair[1] || !entry) { entry = {}; hooks[event].push(entry); }
    entry[pair[2]] = scalar(pair[3]);
  }
  for (const list of Object.values(hooks)) {
    list.sort((a, b) => Number(a.priority ?? 10) - Number(b.priority ?? 10));
    for (const h of list) if (!h.command) fail('extension.yml: a hook has no command');
  }
  return hooks;
}

function scalar(raw) {
  const value = raw.trim();
  if (value.startsWith('"')) return JSON.parse(value);
  if (value.startsWith("'")) return value.slice(1, -1).replaceAll("''", "'");
  return value;
}

// ---------- .specify/extensions.yml ----------
/** Removes every hook entry of this extension, then (install) adds the entries of `hooks`. Text based:
 *  the rest of the file, comments and other extensions' hooks included, is left exactly as it is. */
function mergeHooks(hooks) {
  const file = path.join(SPECIFY, 'extensions.yml');
  const existed = fs.existsSync(file);
  if (!existed && !hooks) return;
  const original = existed ? fs.readFileSync(file, 'utf8') : '';
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  let lines = original.split(/\r?\n/);
  if (lines.length && lines[lines.length - 1] === '') lines.pop();

  lines = removeOwnHooks(lines);
  if (hooks) lines = addHooks(lines, hooks);

  const updated = lines.join(eol) + (lines.length ? eol : '');
  if (updated === original) return;
  // Uninstall: a file that holds nothing but an empty "hooks:" key carries no information; remove it
  if (!hooks && lines.every((l) => l.trim() === '' || /^hooks:\s*(\{\s*\})?\s*$/.test(l))) {
    act('removed .specify/extensions.yml (it held only the link-qc hooks)', () => fs.rmSync(file));
    return;
  }
  const count = hooks ? Object.values(hooks).reduce((n, list) => n + list.length, 0) : 0;
  act(hooks ? `.specify/extensions.yml  (${count} hooks: ${Object.keys(hooks).join(', ')})` : 'removed the link-qc hooks from .specify/extensions.yml',
    () => writeFile(file, updated));
}

function hooksSection(lines) {
  const start = lines.findIndex((l) => /^hooks:\s*(\{\s*\})?\s*(#.*)?$/.test(l));
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].trim() === '' || lines[i].trim().startsWith('#')) continue;
    if (indentOf(lines[i]) === 0) { end = i; break; }
  }
  // Blank and comment lines right before the next top-level key belong to that key
  let contentEnd = end;
  while (contentEnd > start + 1 && (lines[contentEnd - 1].trim() === '' || indentOf(lines[contentEnd - 1]) === 0)) contentEnd--;
  let eventIndent = 2;
  for (let i = start + 1; i < contentEnd; i++) {
    if (lines[i].trim() === '' || lines[i].trim().startsWith('#')) continue;
    eventIndent = indentOf(lines[i]);
    break;
  }
  return { start, contentEnd, eventIndent };
}

/** Event blocks of the hooks section: key line, end, list indent and the list items with their spans. */
function eventBlocks(lines, section) {
  const blocks = [];
  const isKey = (line) => indentOf(line) === section.eventIndent && /^\s*[A-Za-z_][\w-]*:\s*(\[\s*\])?\s*(#.*)?$/.test(line);
  for (let i = section.start + 1; i < section.contentEnd; i++) {
    if (!isKey(lines[i])) continue;
    let end = section.contentEnd;
    for (let j = i + 1; j < section.contentEnd; j++) {
      if (lines[j].trim() === '' || lines[j].trim().startsWith('#')) continue;
      if (indentOf(lines[j]) <= section.eventIndent && isKey(lines[j])) { end = j; break; }
    }
    let lastContent = i;
    let listIndent = null;
    for (let j = i + 1; j < end; j++) {
      if (lines[j].trim() === '') continue;
      if (listIndent === null && !lines[j].trim().startsWith('#')) listIndent = indentOf(lines[j]);
      lastContent = j;
    }
    const items = [];
    if (listIndent !== null) {
      for (let j = i + 1; j <= lastContent; j++) {
        if (indentOf(lines[j]) !== listIndent || !lines[j].slice(listIndent).startsWith('- ')) continue;
        let itemEnd = lastContent + 1;
        for (let k = j + 1; k <= lastContent; k++) {
          if (lines[k].trim() !== '' && indentOf(lines[k]) <= listIndent) { itemEnd = k; break; }
        }
        while (lines[itemEnd - 1].trim() === '') itemEnd--;
        items.push({ start: j, end: itemEnd });
      }
    }
    blocks.push({ name: lines[i].trim().replace(/:.*$/, ''), key: i, contentEnd: lastContent + 1, listIndent, items });
    i = end - 1;
  }
  return blocks;
}

function removeOwnHooks(lines) {
  const section = hooksSection(lines);
  if (!section) return lines;
  const drop = new Set();
  const own = new RegExp(`^extension:\\s*["']?${EXT_ID}["']?\\s*(#.*)?$`);
  const ownCommand = new RegExp(`^command:\\s*["']?speckit\\.${EXT_ID}\\.`);
  const dropWithBlanksBefore = (from, to) => {
    for (let i = from; i < to; i++) drop.add(i);
    for (let i = from - 1; i > section.start && lines[i].trim() === ''; i--) drop.add(i);
  };
  for (const block of eventBlocks(lines, section)) {
    let removed = 0;
    for (const item of block.items) {
      // Own = extension link-qc AND a speckit.link-qc.* command; hand-made hooks that only reuse the name stay
      const hasKey = (pattern) => lines.slice(item.start, item.end).some((line, n) => {
        const text = n === 0 ? line.slice(block.listIndent + 2) : line.trim();
        const indent = n === 0 ? block.listIndent + 2 : indentOf(line);
        return indent === block.listIndent + 2 && pattern.test(text);
      });
      const isOwn = hasKey(own) && hasKey(ownCommand);
      if (isOwn) { dropWithBlanksBefore(item.start, item.end); removed++; }
    }
    // An event that held only this extension's hooks goes with them
    if (removed > 0 && removed === block.items.length) dropWithBlanksBefore(block.key, block.key + 1);
  }
  return lines.filter((_, i) => !drop.has(i));
}

function addHooks(lines, hooks) {
  let section = hooksSection(lines);
  if (!section) {
    if (lines.length && lines[lines.length - 1].trim() !== '') lines.push('');
    lines.push('hooks:');
    section = hooksSection(lines);
  } else if (/\{\s*\}/.test(lines[section.start])) {
    lines[section.start] = 'hooks:';
  }
  const events = [...HOOK_EVENTS_ORDER.filter((e) => hooks[e]), ...Object.keys(hooks).filter((e) => !HOOK_EVENTS_ORDER.includes(e))];
  for (const event of events) {
    section = hooksSection(lines);
    const block = eventBlocks(lines, section).find((b) => b.name === event);
    if (block) {
      lines[block.key] = lines[block.key].replace(/\s*\[\s*\]/, '');
      const indent = block.listIndent ?? section.eventIndent + 2;
      const insert = [];
      for (const hook of hooks[event]) { if (block.items.length || insert.length) insert.push(''); insert.push(...renderHook(hook, indent)); }
      lines.splice(block.contentEnd, 0, ...insert);
    } else {
      const pad = ' '.repeat(section.eventIndent);
      const insert = [];
      if (section.contentEnd > section.start + 1) insert.push('');
      insert.push(`${pad}${event}:`);
      hooks[event].forEach((hook, n) => { if (n) insert.push(''); insert.push(...renderHook(hook, section.eventIndent + 2)); });
      lines.splice(section.contentEnd, 0, ...insert);
    }
  }
  return lines;
}

function renderHook(hook, indent) {
  const pad = ' '.repeat(indent);
  const out = [
    `${pad}- extension: ${EXT_ID}`,
    `${pad}  command: ${hook.command}`,
    `${pad}  description: ${JSON.stringify(hook.description ?? '')}`,
    `${pad}  optional: ${hook.optional === 'true' ? 'true' : 'false'}`,
    `${pad}  enabled: true`,
  ];
  if (hook.prompt) out.push(`${pad}  prompt: ${JSON.stringify(hook.prompt)}`);
  return out;
}

// ---------- .claude/settings.json ----------
/** Removes the 1.x plan approval guard hook of this extension. Other hooks and settings are kept. */
function removeLegacyGuard() {
  const file = path.join(CLAUDE, 'settings.json');
  if (!fs.existsSync(file)) return;
  let config = {};
  try { config = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {
    if (fs.readFileSync(file, 'utf8').includes(LEGACY_GUARD)) notes.push('.claude/settings.json could not be read as JSON; remove the 1.x plan approval guard (guard-plan-approval.mjs) by hand');
    return;
  }
  if (config === null || typeof config !== 'object' || Array.isArray(config)) return;
  const before = JSON.stringify(config);
  const isOwn = (hook) => typeof hook?.command === 'string' && hook.command.includes(`${EXT_ID}/scripts/${LEGACY_GUARD}`);
  const groups = [];
  for (const group of Array.isArray(config.hooks?.PreToolUse) ? config.hooks.PreToolUse : []) {
    if (!Array.isArray(group?.hooks)) { groups.push(group); continue; }
    const rest = group.hooks.filter((hook) => !isOwn(hook));
    if (rest.length === group.hooks.length) groups.push(group);
    else if (rest.length) groups.push({ ...group, hooks: rest });
  }
  if (groups.length) config.hooks = { ...(config.hooks ?? {}), PreToolUse: groups };
  else if (config.hooks) {
    delete config.hooks.PreToolUse;
    if (Object.keys(config.hooks).length === 0) delete config.hooks;
  }
  if (JSON.stringify(config) === before) return;
  act('removed the 1.x plan approval guard from .claude/settings.json',
    () => writeFile(file, JSON.stringify(config, null, 2) + '\n'));
}

// ---------- marked blocks in markdown files ----------
function upsertBlock(file, label, snippetFile) {
  const original = fs.readFileSync(file, 'utf8');
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const snippet = normalizeEol(fs.readFileSync(snippetFile, 'utf8')).trim();
  const block = [BLOCK_START, snippet, BLOCK_END].join('\n').replaceAll('\n', eol);
  const updated = BLOCK_RE.test(original)
    ? original.replace(BLOCK_RE, () => block)
    : original.replace(/\s*$/, '') + eol + eol + block + eol;
  if (updated === original) return false;
  act(`${label}  (link-qc section)`, () => writeFile(file, updated));
  return true;
}

function removeBlock(file, label) {
  if (!fs.existsSync(file)) return false;
  const original = fs.readFileSync(file, 'utf8');
  if (!BLOCK_RE.test(original)) return false;
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const updated = original.replace(new RegExp('(\\r?\\n)*' + BLOCK_RE.source + '(\\r?\\n)*'), () => eol);
  act(`removed the link-qc section from ${label}`, () => writeFile(file, updated));
  return true;
}

// ---------- helpers ----------
function act(label, run) {
  actions.push(label);
  if (!opts.dryRun) run();
}

function writeFile(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
}

function replaceDir(src, dst, filter = () => true) {
  fs.rmSync(dst, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true, filter });
}

function listDirs(dir) {
  if (!isDir(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
}

/** Files of this extension in a shared .claude folder: link-qc-*.md */
function ownFiles(dir) {
  if (!isDir(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.startsWith(`${EXT_ID}-`) && f.endsWith('.md')).sort();
}

function isDir(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

function samePath(a, b) {
  const norm = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
  const [x, y] = [norm(a), norm(b)];
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
}

function indentOf(line) { return line.length - line.trimStart().length; }
function normalizeEol(text) { return text.replace(/\r\n/g, '\n'); }

function fail(message) {
  process.stderr.write(`ERROR: ${message}\n`);
  process.exit(1);
}
