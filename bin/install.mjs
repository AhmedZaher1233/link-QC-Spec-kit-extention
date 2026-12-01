#!/usr/bin/env node
// Installs (or removes) the link-qc Spec Kit extension in a Spec Kit project.
// No dependency, Node >= 18. Idempotent: running it again upgrades in place.

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const EXT_ID = 'link-qc';
const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Only what a project reads at run time. README, CHANGELOG, docs/ (already merged into CLAUDE.md and the constitution),
// bin/ and the self-tests stay in the extension repository.
const PAYLOAD = ['extension.yml', 'commands', 'templates', 'scripts'];
const NOT_INSTALLED = /^selftest[\w.-]*\.mjs$/;
const KNOWN_SKILLS = ['link-qc-3c-validate-manual-test-cases-cli-lite', 'link-qc-5c-test-run-automation-lite'];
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
  --constitution     Also append the testing rules to .specify/memory/constitution.md
  --register-commands  Also register the steps as /speckit-link-qc-* skills (or commands).
                     Default: not registered. The hooks read the step files in
                     .specify/extensions/link-qc/commands/, so the Spec Kit skill list stays as shipped.
  --no-claude-md     Do not add the testing workflow section to CLAUDE.md
  --no-mcp           Do not add the playwright-test server to .mcp.json
  --dry-run          Show what would change, write nothing
  -h, --help         Show this help
  -v, --version      Show the extension version
`;

// ---------- arguments ----------
const opts = { uninstall: false, constitution: false, claudeMd: true, mcp: true, dryRun: false, register: false };
let targetArg = null;
for (const arg of process.argv.slice(2)) {
  if (arg === '--uninstall') opts.uninstall = true;
  else if (arg === '--constitution') opts.constitution = true;
  else if (arg === '--register-commands') opts.register = true;
  else if (arg === '--no-claude-md') opts.claudeMd = false;
  else if (arg === '--no-mcp') opts.mcp = false;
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
  1. Restart Claude Code in the project so it loads the new skills, agents and MCP server.
  2. Run the normal Spec Kit flow: /speckit-plan writes (or, on a replan, revises) the testing plan;
     the plan reviewer approves it once; /speckit-tasks adds the form validation test tasks;
     /speckit-implement validates, automates and retests the
     smoke TCs that are new or changed, then writes the DEV handover.
  3. Live steps need playwright-cli and the project's own @playwright/test (see the README).
`);
}

// ---------- install ----------
function install() {
  const assets = path.join(PKG_ROOT, 'claude');
  if (!isDir(assets)) {
    fail(`This copy of the extension has no 'claude' folder (${assets}). Run the installer from the full extension repository.`);
  }
  const version = readVersion();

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

  // 2. QC skills (their scripts are addressed as .claude/skills/<name>/…, so they live there)
  const skillNames = listDirs(path.join(assets, 'skills'));
  for (const name of skillNames) {
    act(`.claude/skills/${name}/`, () => replaceDir(path.join(assets, 'skills', name), path.join(CLAUDE, 'skills', name)));
  }

  // 3. Extension commands. Default: not registered. They stay step files under .specify/extensions/link-qc/commands/
  //    that the hooks read, so no speckit-* skill is added to the project. --register-commands registers them the way
  //    the project registers Spec Kit commands.
  const mode = opts.register ? commandMode() : 'files';
  const commandFiles = [];
  for (const file of mode === 'files' ? [] : fs.readdirSync(path.join(PKG_ROOT, 'commands')).filter((f) => f.endsWith('.md')).sort()) {
    const short = file.replace(/\.md$/, '');
    const { description, body } = readCommand(path.join(PKG_ROOT, 'commands', file));
    if (mode === 'skills') {
      const skill = `speckit-${EXT_ID}-${short}`;
      const rel = `.claude/skills/${skill}/SKILL.md`;
      commandFiles.push(`.claude/skills/${skill}`);
      act(rel, () => writeFile(path.join(ROOT, rel), skillFile(skill, description, short, body)));
    } else {
      const rel = `.claude/commands/speckit.${EXT_ID}.${short}.md`;
      commandFiles.push(rel);
      const text = `---\ndescription: ${JSON.stringify(description)}\n---\n${body}`.replaceAll(`/speckit-${EXT_ID}-`, `/speckit.${EXT_ID}.`);
      act(rel, () => writeFile(path.join(ROOT, rel), text));
    }
  }

  // Commands an earlier version registered and this one no longer has
  for (const name of listDirs(path.join(CLAUDE, 'skills')).filter((n) => n.startsWith(`speckit-${EXT_ID}-`))) {
    if (!commandFiles.includes(`.claude/skills/${name}`)) {
      act(`removed .claude/skills/${name}/  (not registered by this install)`, () => fs.rmSync(path.join(CLAUDE, 'skills', name), { recursive: true, force: true }));
    }
  }
  const oldCommandsDir = path.join(CLAUDE, 'commands');
  if (isDir(oldCommandsDir)) {
    for (const file of fs.readdirSync(oldCommandsDir).filter((f) => f.startsWith(`speckit.${EXT_ID}.`))) {
      if (!commandFiles.includes(`.claude/commands/${file}`)) {
        act(`removed .claude/commands/${file}  (not registered by this install)`, () => fs.rmSync(path.join(oldCommandsDir, file), { force: true }));
      }
    }
  }

  // 4. Playwright agents (planner, generator, healer)
  const agentNames = fs.readdirSync(path.join(assets, 'agents')).filter((f) => f.endsWith('.md')).sort();
  for (const file of agentNames) {
    const src = path.join(assets, 'agents', file);
    const dst = path.join(CLAUDE, 'agents', file);
    const incoming = fs.readFileSync(src, 'utf8');
    if (fs.existsSync(dst)) {
      if (normalizeEol(fs.readFileSync(dst, 'utf8')) === normalizeEol(incoming)) continue;
      const bak = dst + '.bak';
      act(`.claude/agents/${file}  (replaced; the previous file is kept as ${file}.bak)`, () => {
        if (!fs.existsSync(bak)) fs.copyFileSync(dst, bak);
        writeFile(dst, incoming);
      });
    } else {
      act(`.claude/agents/${file}`, () => writeFile(dst, incoming));
    }
  }

  // 5. Playwright test MCP server, used by the agents in live mode
  if (opts.mcp) mergeMcp();

  // 6. Hooks. Unregistered steps: the hook entry itself says which file to read.
  const hooks = readManifestHooks();
  if (mode === 'files') {
    for (const list of Object.values(hooks)) {
      for (const hook of list) {
        const short = hook.command.replace(`speckit.${EXT_ID}.`, '');
        hook.prompt = `Not a skill or slash command. Read .specify/extensions/${EXT_ID}/commands/${short}.md and follow it.`;
      }
    }
    notes.push('The steps are not registered as skills: the hooks read .specify/extensions/link-qc/commands/*.md (use --register-commands to add /speckit-link-qc-* skills)');
  }
  mergeHooks(hooks);

  // 7. CLAUDE.md section and, on request, the constitution rules
  if (opts.claudeMd) {
    const claudeMd = path.join(ROOT, 'CLAUDE.md');
    if (fs.existsSync(claudeMd)) upsertBlock(claudeMd, 'CLAUDE.md', path.join(PKG_ROOT, 'docs', 'CLAUDE-snippet.md'));
    else notes.push('No CLAUDE.md in the project: the testing workflow section was not added (text: docs/CLAUDE-snippet.md of the extension repository)');
  }
  const constitution = path.join(SPECIFY, 'memory', 'constitution.md');
  if (opts.constitution) {
    if (fs.existsSync(constitution)) {
      upsertBlock(constitution, '.specify/memory/constitution.md', path.join(PKG_ROOT, 'docs', 'constitution-amendment.md'));
      notes.push('Constitution amended: bump its version and "Last Amended" line as your governance rules require');
    } else notes.push('No .specify/memory/constitution.md: the testing rules were not added');
  } else if (fs.existsSync(constitution) && !BLOCK_RE.test(fs.readFileSync(constitution, 'utf8'))) {
    notes.push('Constitution not changed. To add the testing rules run again with --constitution (text: docs/constitution-amendment.md of the extension repository)');
  }

  // 8. Record of what was installed, for --uninstall
  if (!opts.dryRun) {
    const record = { extension: EXT_ID, version, commandMode: mode, skills: skillNames, commands: commandFiles, agents: agentNames };
    writeFile(path.join(EXT_DIR, '.installed.json'), JSON.stringify(record, null, 2) + '\n');
  }
}

// ---------- uninstall ----------
function uninstall() {
  let record = {};
  try { record = JSON.parse(fs.readFileSync(path.join(EXT_DIR, '.installed.json'), 'utf8')); } catch { /* older or CLI install */ }

  const skills = new Set([...(record.skills ?? []), ...KNOWN_SKILLS]);
  for (const name of listDirs(path.join(CLAUDE, 'skills'))) {
    if (name.startsWith(`speckit-${EXT_ID}-`)) skills.add(name);
  }
  for (const name of skills) {
    const dir = path.join(CLAUDE, 'skills', name);
    if (isDir(dir)) act(`removed .claude/skills/${name}/`, () => fs.rmSync(dir, { recursive: true, force: true }));
  }
  const commandsDir = path.join(CLAUDE, 'commands');
  if (isDir(commandsDir)) {
    for (const file of fs.readdirSync(commandsDir).filter((f) => f.startsWith(`speckit.${EXT_ID}.`))) {
      act(`removed .claude/commands/${file}`, () => fs.rmSync(path.join(commandsDir, file), { force: true }));
    }
  }

  mergeHooks(null);
  removeBlock(path.join(ROOT, 'CLAUDE.md'), 'CLAUDE.md');
  removeBlock(path.join(SPECIFY, 'memory', 'constitution.md'), '.specify/memory/constitution.md');

  if (isDir(EXT_DIR)) {
    if (samePath(PKG_ROOT, EXT_DIR)) notes.push('Delete .specify/extensions/link-qc by hand: the installer runs from it');
    else act(`removed .specify/extensions/${EXT_ID}/`, () => fs.rmSync(EXT_DIR, { recursive: true, force: true }));
  }
  notes.push('Kept: .claude/agents/playwright-test-*.md, the playwright-test entry of .mcp.json and the Testing/ folder');
}

// ---------- commands ----------
function commandMode() {
  // Skills (speckit-plan/SKILL.md) is what current Spec Kit writes for Claude; older projects use .claude/commands/speckit.*.md
  if (isDir(path.join(CLAUDE, 'skills', 'speckit-plan'))) return 'skills';
  const commandsDir = path.join(CLAUDE, 'commands');
  if (isDir(commandsDir) && fs.readdirSync(commandsDir).some((f) => /^speckit\..+\.md$/.test(f))) return 'commands';
  return 'skills';
}

function readCommand(file) {
  const text = normalizeEol(fs.readFileSync(file, 'utf8'));
  const match = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) fail(`Command file without front matter: ${file}`);
  const line = match[1].split('\n').find((l) => l.startsWith('description:'));
  if (!line) fail(`Command file without a description: ${file}`);
  return { description: scalar(line.slice('description:'.length)), body: match[2] };
}

function skillFile(name, description, short, body) {
  return [
    '---',
    `name: ${JSON.stringify(name)}`,
    `description: ${JSON.stringify(description)}`,
    'argument-hint: "Optional feature name or scope hint"',
    'compatibility: "Requires spec-kit project structure with .specify/ directory and the link-qc extension"',
    'metadata:',
    '  author: "link-qc-extension"',
    `  source: ".specify/extensions/${EXT_ID}/commands/${short}.md"`,
    'user-invocable: true',
    'disable-model-invocation: false',
    '---',
    '',
  ].join('\n') + body;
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

// ---------- .mcp.json ----------
function mergeMcp() {
  const file = path.join(ROOT, '.mcp.json');
  let config = {};
  if (fs.existsSync(file)) {
    try { config = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {
      notes.push('.mcp.json could not be read as JSON; the playwright-test server was not added');
      return;
    }
  }
  if (config.mcpServers && config.mcpServers['playwright-test']) return;
  const server = process.platform === 'win32'
    ? { command: 'cmd', args: ['/c', 'npx', 'playwright', 'run-test-mcp-server'] }
    : { command: 'npx', args: ['playwright', 'run-test-mcp-server'] };
  config.mcpServers = { ...(config.mcpServers ?? {}), 'playwright-test': server };
  act('.mcp.json  (playwright-test server)', () => writeFile(file, JSON.stringify(config, null, 2) + '\n'));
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
  if (updated === original) return;
  act(`${label}  (link-qc section)`, () => writeFile(file, updated));
}

function removeBlock(file, label) {
  if (!fs.existsSync(file)) return;
  const original = fs.readFileSync(file, 'utf8');
  if (!BLOCK_RE.test(original)) return;
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const updated = original.replace(new RegExp('(\\r?\\n)*' + BLOCK_RE.source + '(\\r?\\n)*'), () => eol);
  act(`removed the link-qc section from ${label}`, () => writeFile(file, updated));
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

function replaceDir(src, dst) {
  fs.rmSync(dst, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true });
}

function listDirs(dir) {
  if (!isDir(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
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
