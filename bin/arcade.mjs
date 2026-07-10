#!/usr/bin/env node
/**
 * The arcade. Runs inside its own pane with its own TTY, which is the whole
 * reason this works at all: Claude Code owns the terminal it was started in,
 * so the game has to live somewhere else.
 *
 * Reads session status from disk, never talks to Claude Code directly.
 */
import { ansi, center, clip, color, decodeKey, formatDuration, width } from '../lib/screen.mjs';
import { loadGames, pick } from '../lib/registry.mjs';
import {
  clearPid,
  config,
  highScores,
  loadSession,
  recordScore,
  touchPid,
  writePid,
} from '../lib/state.mjs';

const FRAME_MS = 40;
const POLL_MS = 250;
const MIN_COLS = 30;
const MIN_ROWS = 16; // header(3) + snake's minimum body(10) + footer(3); below this the footer clips

const sessionId = process.argv[2] || process.env.CC_ARCADE_SESSION || 'default';
const cfg = config();

let games = [];
let game = null;
let instance = null;
let paused = false;
let scored = false;
let session = { status: 'busy', since: Date.now() };
let out = process.stdout;

function boardSize() {
  return {
    cols: Math.max(MIN_COLS, out.columns || 60),
    rows: Math.max(MIN_ROWS, out.rows || 24) - 6, // header (3) + footer (3)
  };
}

function newGame(next) {
  game = next;
  instance = game.create(boardSize());
  scored = false;
  paused = false;
}

// Restart the current game. newGame() clears scored/paused; instance.restart()
// only resets game state, so clear the arcade-level flags here too.
function restartCurrent() {
  if (instance.restart) {
    instance.restart();
    scored = false;
    paused = false;
  } else {
    newGame(game);
  }
}

function nextGame() {
  if (games.length < 2) return restartCurrent();
  const i = games.indexOf(game);
  newGame(games[(i + 1) % games.length]);
}

function header(cols) {
  const scores = highScores();
  const best = scores[game.id] || 0;
  const left = `${ansi.bold}${color.claude}CC ARCADE${ansi.reset} ${color.muted}${game.name}${ansi.reset}`;
  const right = `${color.text}${instance.score}${ansi.reset} ${color.muted}/ best ${best}${ansi.reset}`;
  const gap = Math.max(1, cols - width(left) - width(right));
  const title = left + ' '.repeat(gap) + right;

  const elapsed = formatDuration(Date.now() - (session.since || Date.now()));
  const status =
    session.status === 'busy'
      ? `${color.claude}●${ansi.reset} ${color.text}Claude is working${ansi.reset} ${color.muted}${elapsed}${ansi.reset}`
      : `${color.snake}✓${ansi.reset} ${color.text}Claude is done${ansi.reset} ${color.muted}${elapsed} ago${ansi.reset}`;

  return [title, status, ''];
}

function footer(cols) {
  const hints = [];
  if (instance.gameOver) hints.push(`${color.food}game over${ansi.reset}`, 'r restart');
  else if (paused) hints.push(`${color.win}paused${ansi.reset}`, 'p resume');
  else hints.push(game.help || 'arrows to move', 'p pause');
  hints.push('n next', 'q quit');

  const line = hints.join(`${color.wall} · ${ansi.reset}${color.muted}`);
  return ['', color.muted + line + ansi.reset, ''];
}

function draw() {
  const cols = Math.max(MIN_COLS, out.columns || 60);
  const rows = Math.max(MIN_ROWS, out.rows || 24);

  if ((out.columns || 60) < MIN_COLS || (out.rows || 24) < MIN_ROWS) {
    out.write(ansi.home + ansi.clear + color.muted + 'pane too small' + ansi.reset);
    return;
  }

  const body = instance.render();
  const lines = [...header(cols), ...body.map((l) => center(l, cols)), ...footer(cols)];

  // Erase to end of line rather than padding to `cols`. Writing the final
  // column arms the terminal's pending-wrap flag and the next newline eats a row.
  let frame = ansi.home;
  for (let i = 0; i < rows; i++) {
    frame += clip(lines[i] ?? '', cols) + ansi.clearLine;
    if (i < rows - 1) frame += '\r\n';
  }
  out.write(frame);
}

function onGameOver() {
  if (scored || !instance.gameOver) return;
  scored = true;
  recordScore(game.id, instance.score);
}

function onKey(key) {
  if (!key) return;
  if (key === 'q' || key === 'quit') return shutdown(0);
  if (key === 'n') return nextGame();
  if (key === 'r') return restartCurrent();
  if (key === 'p' && !instance.gameOver) {
    paused = !paused;
    return;
  }
  if (paused || instance.gameOver) return;
  instance.onKey(key);
}

let shuttingDown = false;
function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  onGameOver();
  clearPid(sessionId);
  try {
    process.stdin.setRawMode?.(false);
  } catch {
    /* not a tty */
  }
  out.write(ansi.showCursor + ansi.altOff);
  process.exit(code);
}

async function main() {
  games = await loadGames();
  if (!games.length) {
    console.error('cc-arcade: no games found');
    process.exit(1);
  }

  writePid(sessionId, process.pid);
  newGame(pick(games, cfg.game));

  out.write(ansi.altOn + ansi.clear + ansi.hideCursor);

  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', (chunk) => onKey(decodeKey(chunk)));
  }

  out.on('resize', () => {
    // Rebuild the board at the new size. ponytail: this restarts the current
    // game, same as pressing 'r'. Resizing mid-play is rare enough to accept.
    newGame(game);
    out.write(ansi.clear);
  });

  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => shutdown(0));

  // Session poll: picks up busy/idle transitions written by the hook.
  const poll = setInterval(() => {
    touchPid(sessionId); // heartbeat: proves this pane is alive to the hook
    const next = loadSession(sessionId);
    if (!next) return shutdown(0); // SessionEnd removed the file
    session = next;
    if (session.status === 'idle' && cfg.closeOnStop) shutdown(0);
  }, POLL_MS);
  poll.unref?.();

  // Render loop with a tick accumulator, so game speed is independent of fps.
  let carry = 0;
  setInterval(() => {
    if (game.tickMs > 0 && !paused && !instance.gameOver) {
      carry += FRAME_MS;
      while (carry >= game.tickMs) {
        instance.tick();
        carry -= game.tickMs;
      }
    }
    onGameOver();
    draw();
  }, FRAME_MS);
}

main().catch((err) => {
  out.write(ansi.showCursor + ansi.altOff);
  console.error(`cc-arcade: ${err.message}`);
  process.exit(1);
});
