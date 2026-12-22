// npm test. Every test gets its own empty home folder, so nothing on your computer is touched.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

const BIN = resolve(import.meta.dirname, '../bin/pointercut.mjs');
let home;
beforeEach(() => { home = mkdtempSync(join(tmpdir(), 'pointer cut ')); });      // with spaces on purpose
afterEach(() => rmSync(home, { recursive: true, force: true }));
const run = (...args) => {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd: home, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } });
  return { code: r.status, out: r.stdout + r.stderr };
};
const at = (...p) => join(home, ...p);
const shared = (...p) => at('.agents/skills/demo-video', ...p), claude = (...p) => at('.claude/skills/demo-video', ...p);
const backups = () => (existsSync(at('.pointercut/backups')) ? readdirSync(at('.pointercut/backups')) : []);

test('installs for the shared folder and for the agents that are there', () => {
  mkdirSync(at('.claude'));
  assert.equal(run().code, 0);
  for (const f of ['SKILL.md', 'scripts/dv.mjs', 'assets/engine/film.js', 'references/film.md', 'LICENSE']) { assert.ok(existsSync(shared(f)), f); assert.ok(existsSync(claude(f)), f); }
  assert.ok(!existsSync(at('.continue')) && !existsSync(at('.trae')), 'agents that are not here get nothing');
});
test('does not make a Claude folder where there is none', () => { run(); assert.ok(existsSync(shared('SKILL.md'))); assert.ok(!existsSync(at('.claude'))); });
test('a dry run changes nothing', () => { assert.match(run('--dry-run').out, /nothing was changed/); assert.deepEqual(readdirSync(home), []); });
test('--agent and --project choose the place', () => {
  run('--agent', 'claude-code');
  assert.ok(existsSync(claude('SKILL.md')) && !existsSync(at('.agents')));
  mkdirSync(at('app'));
  spawnSync(process.execPath, [BIN, '--project', '--agent', 'codex'], { cwd: at('app'), env: { ...process.env, HOME: home, USERPROFILE: home } });
  assert.ok(existsSync(at('app/.agents/skills/demo-video/SKILL.md')));
  assert.equal(run('--agent', 'nobody').code, 1);
});
test('never touches a skill of the same name that came from elsewhere', () => {
  mkdirSync(claude(), { recursive: true });
  writeFileSync(claude('SKILL.md'), 'mine');
  assert.match(run().out, /left alone/);
  assert.equal(readFileSync(claude('SKILL.md'), 'utf8'), 'mine');
  run('remove');
  assert.equal(readFileSync(claude('SKILL.md'), 'utf8'), 'mine');
});
test('--force replaces it, and keeps the old one away from the skills folder', () => {
  mkdirSync(claude(), { recursive: true });
  writeFileSync(claude('SKILL.md'), 'mine');
  run('--force');
  assert.match(readFileSync(claude('SKILL.md'), 'utf8'), /name: demo-video/);
  assert.equal(readFileSync(at('.pointercut/backups', backups()[0], 'SKILL.md'), 'utf8'), 'mine');
  assert.deepEqual(readdirSync(at('.claude/skills')), ['demo-video']);
});
test('leaves links alone', () => {
  mkdirSync(at('elsewhere')); writeFileSync(at('elsewhere/SKILL.md'), 'linked'); mkdirSync(at('.claude/skills'), { recursive: true });
  symlinkSync(at('elsewhere'), claude(), 'junction');
  run('--force'); run('remove');
  assert.equal(readFileSync(at('elsewhere/SKILL.md'), 'utf8'), 'linked');
});
test('an update keeps the settings and backs up hand edits', () => {
  mkdirSync(at('.claude')); run();
  writeFileSync(claude('config.json'), '{"cache":"/somewhere"}');
  run('update');
  assert.equal(backups().length, 0, 'settings alone are not an edit');
  assert.equal(readFileSync(claude('config.json'), 'utf8'), '{"cache":"/somewhere"}');
  assert.equal(readFileSync(shared('config.json'), 'utf8'), '{"cache":"/somewhere"}', 'the other copy learns where the tools are');
  writeFileSync(claude('SKILL.md'), 'edited');
  run('update');
  assert.equal(backups().length, 1);
  assert.match(readFileSync(claude('SKILL.md'), 'utf8'), /name: demo-video/);
});
test('remove takes out what it installed', () => {
  mkdirSync(at('.claude')); run();
  assert.match(run('list').out, /version/);
  run('remove');
  assert.ok(!existsSync(shared()) && !existsSync(claude()));
  assert.match(run('list').out, /not installed/);
});
test('the installed copy works', () => {
  run();
  const r = spawnSync(process.execPath, [shared('scripts/dv.mjs'), 'init', 'demo', '--template', 'film', '--no-exclude'], { cwd: home, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(at('demo/film.mjs')));
});
test('hints name the command that was used', () => {
  const say = (agent) => spawnSync(process.execPath, [BIN, 'list'], { cwd: home, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, npm_config_user_agent: agent } }).stdout;
  assert.match(say('npm/11.0.0 node/v22'), /with: npx pointercut/);
  assert.match(say('bun/1.3.8'), /with: bun x pointercut/);
  assert.match(say(''), /with: node bin\/pointercut\.mjs/);
});
test('setup does not download without a yes', () => { assert.match(run('setup').out, /Nothing was installed/); });
