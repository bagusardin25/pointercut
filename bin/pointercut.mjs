#!/usr/bin/env node
// npx pointercut: puts the demo-video skill where the AI agents on this computer look for skills.
// No dependencies and no install scripts. It only touches folders it made itself; anything else is left alone, or kept as
// a backup when --force asks to replace it. Folder list: https://github.com/vercel-labs/skills/blob/main/docs/agents.md
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8'));
/** The command to show in hints: the one this copy was started with. */
const RUN = (() => {
  const by = process.env.npm_config_user_agent ?? '';
  try { if (/github/.test(JSON.parse(readFileSync(join(PACKAGE, '../../package.json'), 'utf8')).dependencies.pointercut)) return 'npx github:bagusardin25/pointercut'; } catch { /* not started from GitHub */ }
  if (by.startsWith('bun')) return 'bun x pointercut';
  if (by.startsWith('pnpm')) return 'pnpm dlx pointercut';
  if (by.startsWith('yarn')) return 'yarn dlx pointercut';
  if (!by) return PACKAGE.includes('node_modules') ? 'pointercut' : 'node bin/pointercut.mjs';      // npm install -g, or a clone
  return 'npx pointercut';
})();
const SKILL = 'demo-video', MARK = '.pointercut.json', KEEP = 'config.json';
const PARTS = ['SKILL.md', 'references', 'assets', 'scripts', 'LICENSE'];
const HOME = homedir();

// home: is this agent here? · global / project: where it looks for skills
const AGENTS = [
  { id: 'shared', name: 'Codex, Cursor, Gemini CLI, GitHub Copilot, OpenCode, Windsurf and others', global: '.agents/skills', project: '.agents/skills', always: true },
  { id: 'claude-code', name: 'Claude Code', home: '.claude', global: '.claude/skills', project: '.claude/skills' },
  { id: 'antigravity', name: 'Antigravity', home: '.gemini/config', global: '.gemini/config/skills', project: '.agents/skills' },
  { id: 'continue', name: 'Continue', home: '.continue', global: '.continue/skills', project: '.continue/skills' },
  { id: 'trae', name: 'Trae', home: '.trae', global: '.trae/skills', project: '.trae/skills' },
  { id: 'openclaw', name: 'OpenClaw', home: '.openclaw', global: '.openclaw/skills', project: '.agents/skills' },
  { id: 'codebuddy', name: 'CodeBuddy', home: '.codebuddy', global: '.codebuddy/skills', project: '.codebuddy/skills' },
  { id: 'kode', name: 'Kode', home: '.kode', global: '.kode/skills', project: '.kode/skills' },
];
/** Agents that read the shared folder may be named too: --agent codex means shared. */
const SHARED = ['amp', 'augment', 'cline', 'codex', 'crush', 'cursor', 'droid', 'gemini-cli', 'github-copilot', 'goose', 'kilo', 'kiro-cli', 'opencode', 'openhands', 'qwen-code', 'roo', 'warp', 'windsurf', 'zed'];

const HELP = `pointercut ${version}: a skill that turns your live app into a finished demo video

Run it as: ${RUN} [command]

  (nothing)                          install or update the skill for every agent found on this computer
  setup                              then install the video tools (voice, recorder, ffmpeg; about 2 GB)
  list                               where the skill is installed
  remove                             take it out again

  --agent claude-code,codex          only these agents
  --project                          into this folder instead of your home folder
  --dry-run                          show what would happen, change nothing
  --force                            replace a ${SKILL} skill that came from somewhere else (a backup is kept)
  --yes                              don't ask

Agents: ${[...AGENTS.slice(1).map((a) => a.id), ...SHARED].sort().join(', ')}`;

function fail(text) { console.error(text); process.exit(1); }
function options(argv) {
  const o = { rest: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--agent' || a === '-a') { const v = argv[++i]; if (!v || v.startsWith('-')) fail('--agent needs a name, for example --agent claude-code'); (o.agents ??= []).push(...v.split(',').filter(Boolean)); }
    else if (a === '--project' || a === '-p') o.project = true;
    else if (a === '--dry-run') o.dry = true;
    else if (a === '--force') o.force = true;
    else if (a === '--yes' || a === '-y') o.yes = true;
    else fail(`unknown option "${a}"\n\n${HELP}`);
  }
  return o;
}

/** The folders to work on, each once, even if several agents share it. */
function places(o, everywhere = false) {
  const root = o.project ? process.cwd() : HOME;
  let list = AGENTS.filter((a) => everywhere || a.always || existsSync(join(HOME, a.home)));
  if (o.agents) {
    list = o.agents.map((id) => AGENTS.find((a) => a.id === (SHARED.includes(id) ? 'shared' : id)) ?? fail(`unknown agent "${id}". Known: ${[...AGENTS.slice(1).map((a) => a.id), ...SHARED].sort().join(', ')}`));
  }
  const seen = new Map();
  for (const a of list) {
    const dir = join(root, o.project ? a.project : a.global, SKILL);
    if (seen.has(dir)) { if (!seen.get(dir).name.includes(a.name)) seen.get(dir).name += `, ${a.name}`; } else seen.set(dir, { id: a.id, name: a.name, dir });
  }
  return [...seen.values()];
}

const files = (dir, base = dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = join(dir, e.name);
  if (e.name === '__pycache__' || e.name === '.DS_Store') return [];
  return e.isDirectory() ? files(p, base) : [relative(base, p).split(sep).join('/')];
}).sort();
/** One number for everything in an installed copy, except our own note and the person's settings. */
function print(dir) {
  const h = createHash('sha256');
  for (const f of files(dir)) if (f !== MARK && f !== KEEP) h.update(f + '\0').update(readFileSync(join(dir, f))).update('\0');
  return h.digest('hex');
}
/** What is in a folder: nothing | link | other (not from us) | ours, with version and whether it was edited. */
function look(dir) {
  let s;
  try { s = lstatSync(dir); } catch { return { is: 'nothing' }; }
  if (s.isSymbolicLink()) return { is: 'link' };
  if (!s.isDirectory() || !existsSync(join(dir, MARK))) return { is: 'other', git: existsSync(join(dir, '.git')) };
  try {
    const m = JSON.parse(readFileSync(join(dir, MARK), 'utf8'));
    return { is: 'ours', version: m.version, edited: m.print !== print(dir) };
  } catch { return { is: 'other' }; }
}
const short = (p) => (p.startsWith(HOME + sep) ? '~' + p.slice(HOME.length) : p).split(sep).join('/');

/** Moves a folder out of the way. Not beside the skills: an agent would load the backup as a second skill. */
function backup(place) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const to = join(HOME, '.pointercut', 'backups', `${place.id}-${stamp}`);
  mkdirSync(dirname(to), { recursive: true });
  try { renameSync(place.dir, to); } catch { cpSync(place.dir, to, { recursive: true }); rmSync(place.dir, { recursive: true, force: true }); }
  return to;
}
function put(place, settings) {
  const near = join(dirname(place.dir), `.${SKILL}-${process.pid}`);
  mkdirSync(near, { recursive: true });
  try {
    for (const part of PARTS) cpSync(join(PACKAGE, part), join(near, part), { recursive: true, filter: (p) => !/__pycache__|\.DS_Store/.test(p.slice(PACKAGE.length)) });
    if (settings) writeFileSync(join(near, KEEP), settings);
    writeFileSync(join(near, MARK), JSON.stringify({ version, installed: new Date().toISOString(), print: print(near) }, null, 1) + '\n');
    rmSync(place.dir, { recursive: true, force: true });
    renameSync(near, place.dir);
  } finally { rmSync(near, { recursive: true, force: true }); }
}
async function ask(question, fallback) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return fallback;
  const io = createInterface({ input: process.stdin, output: process.stdout });
  try { const a = (await io.question(`${question} ${fallback ? '[Y/n]' : '[y/N]'} `)).trim().toLowerCase(); return a ? a.startsWith('y') : fallback; } finally { io.close(); }
}
const settingsOf = (dir) => (existsSync(join(dir, KEEP)) ? readFileSync(join(dir, KEEP), 'utf8') : null);
const toolbox = (dir) => join(dir, 'scripts', 'dv.mjs');

async function install(o) {
  const jobs = places(o).map((p) => {
    const now = look(p.dir);
    if (now.is === 'nothing') return { ...p, now, do: 'put', say: 'install' };
    if (now.is === 'ours') return { ...p, now, do: 'put', keep: now.edited, say: `${now.version === version ? 'refresh' : `update ${now.version} → ${version}`}${now.edited ? ' (your edits are kept as a backup)' : ''}` };
    if (now.is === 'link') return { ...p, now, say: 'left alone: it is a link to another folder' };
    if (o.force) return { ...p, now, do: 'put', keep: true, say: 'replace (the old one is kept as a backup)' };
    return { ...p, now, say: now.git ? 'left alone: it is a git clone, update it with "git pull"' : `left alone: another ${SKILL} skill is already there. --force replaces it and keeps a backup` };
  });
  console.log(`pointercut ${version}\n`);
  for (const j of jobs) console.log(`  ${j.do ? '+' : '-'} ${short(j.dir)}\n      ${j.name}\n      ${j.say}`);
  console.log('');
  const todo = jobs.filter((j) => j.do);
  if (!todo.length) { console.log('Nothing to do.'); return; }
  if (o.dry) { console.log('Dry run: nothing was changed.'); return; }
  if (!o.yes && !(await ask('Go ahead?', true))) { console.log('Nothing was changed.'); return; }
  const shared = jobs.map((j) => (j.now.is === 'ours' ? settingsOf(j.dir) : null)).find(Boolean) ?? null;   // where the tools live
  for (const j of todo) {
    const settings = (j.now.is === 'ours' && settingsOf(j.dir)) || shared;
    if (j.keep) console.log(`  backup: ${short(backup(j))}`);
    mkdirSync(dirname(j.dir), { recursive: true });
    put(j, settings);
  }
  console.log(`Installed in ${todo.length} place${todo.length > 1 ? 's' : ''}. Start your agent again so it finds the skill.\n
Next, once per computer (voice, recorder and ffmpeg, about 2 GB):
  ${RUN} setup
Then ask your agent: "Make a demo video of this app."`);
}
function list(o) {
  const found = places(o, true).map((p) => ({ ...p, now: look(p.dir) })).filter((p) => p.now.is !== 'nothing');
  if (!found.length) { console.log('The skill is not installed. Install it with: ' + RUN); return; }
  for (const p of found) console.log(`${short(p.dir)}\n    ${p.now.is === 'ours' ? `version ${p.now.version}${p.now.edited ? ', edited by hand' : ''}` : p.now.is === 'link' ? 'a link to another folder' : 'not installed by this command'}`);
}
async function remove(o) {
  const all = places(o, true).map((p) => ({ ...p, now: look(p.dir) }));
  const ours = all.filter((p) => p.now.is === 'ours');
  for (const p of all) if (p.now.is === 'other' || p.now.is === 'link') console.log(`  - ${short(p.dir)}: left alone, not installed by this command`);
  if (!ours.length) { console.log('Nothing to remove.'); return; }
  for (const p of ours) console.log(`  x ${short(p.dir)}${p.now.edited ? ' (your edits are kept as a backup)' : ''}`);
  if (o.dry) { console.log('Dry run: nothing was changed.'); return; }
  if (!o.yes && !(await ask('Remove?', true))) { console.log('Nothing was changed.'); return; }
  for (const p of ours) if (p.now.edited) console.log(`  backup: ${short(backup(p))}`); else rmSync(p.dir, { recursive: true, force: true });
  console.log('Removed. The video tools stay in ~/.cache/demo-video (or where you put them); delete that folder to free the space.');
}
/** Runs "dv setup" of an installed copy, so its settings land where the agent reads them. */
async function setup(argv) {
  const yes = argv.includes('--yes') || argv.includes('-y'), rest = argv.filter((a) => a !== '--yes' && a !== '-y');
  const ours = places({}, true).filter((p) => look(p.dir).is === 'ours');
  if (!rest.length) {
    if (!yes && !(await ask('This installs about 730 MB of packages and a 350 MB voice. Whisper (930 MB) follows on first use. Go ahead?', false))) {
      console.log('Nothing was installed. To agree without being asked: ' + RUN + ' setup --yes');
      return;
    }
    rest.push('--download');
  }
  const r = spawnSync(process.execPath, [toolbox(ours[0]?.dir ?? PACKAGE), 'setup', ...rest], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
  const settings = ours.length && settingsOf(ours[0].dir);
  if (settings) for (const p of ours.slice(1)) writeFileSync(join(p.dir, KEEP), settings);
}

if (Number(process.versions.node.split('.')[0]) < 22) fail(`pointercut needs Node 22 or newer, this is ${process.version}`);
const [first, ...others] = process.argv.slice(2);
const command = !first || first.startsWith('-') ? 'install' : first, argv = command === first ? others : process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h') || command === 'help') console.log(HELP);
else if (argv.includes('--version') || argv.includes('-v')) console.log(version);
else if (command === 'install' || command === 'update' || command === 'add') await install(options(argv));
else if (command === 'list' || command === 'ls') list(options(argv));
else if (command === 'remove' || command === 'uninstall') await remove(options(argv));
else if (command === 'setup') await setup(argv);
else fail(`unknown command "${command}"\n\n${HELP}`);
