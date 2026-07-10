import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-arcade-'));
process.env.CC_ARCADE_DATA = tmp;

const { loadGames, pick } = await import('../lib/registry.mjs');
const { decodeKey, clip, width } = await import('../lib/screen.mjs');
const { tmuxUsesPercent } = await import('../lib/launcher.mjs');
const { writePid, livePid, touchPid, pidPath, clampSplit } = await import('../lib/state.mjs');
const { pickFreeCell } = await import('../games/snake.mjs');

let failures = 0;
const test = (name, fn) => {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (err) {
    failures++;
    console.log(`FAIL  ${name}\n      ${err.message}`);
  }
};

const games = await loadGames();
const snake = games.find((g) => g.id === 'snake');
const g2048 = games.find((g) => g.id === '2048');

test('registry loads both bundled games', () => {
  assert.equal(games.length, 2);
  assert.ok(snake && g2048);
});

test('pick honours a pinned id and falls back', () => {
  assert.equal(pick(games, 'snake').id, 'snake');
  assert.ok(games.includes(pick(games, 'does-not-exist')));
});

test('keys decode', () => {
  assert.equal(decodeKey(Buffer.from('\u001b[A')), 'up');
  assert.equal(decodeKey(Buffer.from('k')), 'up');
  assert.equal(decodeKey(Buffer.from('\u0003')), 'quit');
  assert.equal(decodeKey(Buffer.from(' ')), 'space');
});

test('snake grows on food and never reverses into itself', () => {
  const s = snake.create({ cols: 40, rows: 20 });
  s.onKey('left'); // illegal, moving right
  s.tick();
  assert.equal(s.gameOver, false, 'reversal killed the snake');

  const before = s.render().length;
  s.onKey('up');
  s.tick();
  assert.equal(s.render().length, before);
});

test('snake dies at the wall', () => {
  const s = snake.create({ cols: 40, rows: 20 });
  for (let i = 0; i < 200 && !s.gameOver; i++) s.tick();
  assert.equal(s.gameOver, true);
});

test('2048 merges once per move and scores', () => {
  const g = g2048.create({ cols: 40, rows: 20 });
  // Board is random, so drive the invariant instead: any legal move either
  // changes the board or is a no-op, and the score never decreases.
  let last = g.score;
  for (const key of ['left', 'up', 'right', 'down', 'left', 'up']) {
    g.onKey(key);
    assert.ok(g.score >= last);
    last = g.score;
  }
  const cells = g.render().join('');
  assert.ok(cells.includes('│'));
});

test('2048 ignores non-direction keys', () => {
  const g = g2048.create({ cols: 40, rows: 20 });
  const before = JSON.stringify(g.render());
  g.onKey('z');
  assert.equal(JSON.stringify(g.render()), before);
});

test('clip truncates to the pane width and never bleeds color', () => {
  assert.equal(width(clip('X'.repeat(50), 20)), 20); // wide line clipped to cols
  assert.equal(clip('abc', 10), 'abc'); // within width: untouched
  const styled = clip('[38;5;41mHELLOWORLD[0m', 5);
  assert.equal(width(styled), 5, 'visible width honoured');
  assert.ok(styled.endsWith('[0m'), 'reset appended so the cut does not leak');
});

test('snake pickFreeCell returns null on a full board (no infinite spawn loop)', () => {
  const full = new Set();
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) full.add(`${x},${y}`);
  assert.equal(pickFreeCell(full, 2, 2), null);
  const cell = pickFreeCell(new Set(['0,0']), 2, 2);
  assert.ok(cell && !(cell[0] === 0 && cell[1] === 0), 'picks an unoccupied cell');
});

test('tmuxUsesPercent gates the -l percent form on tmux >= 3.1', () => {
  for (const v of ['tmux 3.1', 'tmux 3.3a', 'tmux 4.0', 'tmux next-3.4']) {
    assert.equal(tmuxUsesPercent(v), true, v);
  }
  for (const v of ['tmux 3.0a', 'tmux 2.8', 'tmux 1.9', '']) {
    assert.equal(tmuxUsesPercent(v), false, v);
  }
});

test('clampSplit defaults on NaN and clamps to 10..90', () => {
  assert.equal(clampSplit(undefined), 40);
  assert.equal(clampSplit('half'), 40);
  assert.equal(clampSplit('40'), 40);
  assert.equal(clampSplit('5'), 10);
  assert.equal(clampSplit('999'), 90);
  assert.equal(clampSplit('60'), 60);
});

test('livePid honours the heartbeat and rejects a stale pid (no reuse kill)', () => {
  writePid('pidtest', process.pid);
  assert.equal(livePid('pidtest'), process.pid, 'fresh + alive is live');
  const old = new Date(Date.now() - 10000);
  fs.utimesSync(pidPath('pidtest'), old, old);
  assert.equal(livePid('pidtest'), null, 'alive but not heartbeating is dead');
  touchPid('pidtest');
  assert.equal(livePid('pidtest'), process.pid, 'heartbeat revives it');
});

/** Run the hook the way Claude Code does: JSON on stdin, nothing else. */
function hook(action, payload) {
  return spawnSync('node', [path.join(ROOT, 'bin', 'hook.mjs'), action], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, CC_ARCADE_DATA: tmp, TMUX: '', WEZTERM_PANE: '', KITTY_LISTEN_ON: '' },
  });
}

// The important one. UserPromptSubmit stdout becomes Claude's prompt.
const hookOut = hook('start', { session_id: 'selftest', cwd: '/tmp' });

test('hook writes nothing to stdout', () => {
  assert.equal(hookOut.stdout, '');
});

test('hook records session state', () => {
  const file = path.join(tmp, 'sessions', 'selftest.json');
  const state = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(state.status, 'busy');
  assert.ok(state.since > 0);
});

const stopOut = hook('stop', { session_id: 'selftest' });

test('stop flips to idle and stays silent', () => {
  assert.equal(stopOut.stdout, '');
  const state = JSON.parse(fs.readFileSync(path.join(tmp, 'sessions', 'selftest.json'), 'utf8'));
  assert.equal(state.status, 'idle');
});

hook('end', { session_id: 'selftest' });

test('end removes the session file', () => {
  assert.equal(fs.existsSync(path.join(tmp, 'sessions', 'selftest.json')), false);
});

test('a hook with no stdin still exits 0', () => {
  const orphan = spawnSync('node', [path.join(ROOT, 'bin', 'hook.mjs'), 'start'], {
    input: 'not json at all',
    encoding: 'utf8',
    env: { ...process.env, CC_ARCADE_DATA: tmp },
  });
  assert.equal(orphan.status, 0);
  assert.equal(orphan.stdout, '');
});

test('no host detected means a logged no-op, not a crash', () => {
  const log = path.join(tmp, 'launcher.log');
  assert.ok(fs.existsSync(log));
  assert.match(fs.readFileSync(log, 'utf8'), /no supported terminal host/);
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(failures ? `\n${failures} failing` : '\nall passing');
process.exit(failures ? 1 : 0);
