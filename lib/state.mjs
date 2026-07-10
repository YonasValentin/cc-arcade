import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * CLAUDE_PLUGIN_DATA is exported to hook processes and survives plugin updates.
 * CLAUDE_PLUGIN_ROOT is ephemeral (new dir on every update) so we never write there.
 *
 * The statusline is the one consumer that runs from the user's settings.json,
 * where Claude Code does NOT export CLAUDE_PLUGIN_DATA (it reaches plugin-provided
 * configs only). Without a fallback it would read scores from ~/.cc-arcade while
 * the hook wrote them under ~/.claude/plugins/data/<id>/, so the scoreboard would
 * always look empty. knownPluginData() bridges that gap. See plugins-reference:
 * "persistent data directory" (id = name@marketplace, non-[A-Za-z0-9_-] -> '-').
 */
function knownPluginData() {
  // ponytail: id assumes marketplace name `cc-arcade`; installed elsewhere, set
  // CC_ARCADE_DATA to the dataDir that `/arcade` prints.
  const dir = path.join(os.homedir(), '.claude', 'plugins', 'data', 'cc-arcade-cc-arcade');
  try {
    return fs.existsSync(dir) ? dir : null;
  } catch {
    return null;
  }
}

export const DATA_DIR =
  process.env.CC_ARCADE_DATA ||
  process.env.CLAUDE_PLUGIN_DATA ||
  knownPluginData() ||
  path.join(os.homedir(), '.cc-arcade');

export const SESSION_DIR = path.join(DATA_DIR, 'sessions');
export const USER_GAMES_DIR = path.join(DATA_DIR, 'games');
const SCORES_FILE = path.join(DATA_DIR, 'highscores.json');

export function ensureDirs() {
  fs.mkdirSync(SESSION_DIR, { recursive: true });
  fs.mkdirSync(USER_GAMES_DIR, { recursive: true });
}

function safeId(id) {
  return String(id || 'default').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64);
}

export function sessionPath(sessionId) {
  return path.join(SESSION_DIR, `${safeId(sessionId)}.json`);
}

/**
 * The arcade owns its pid file, the hook only reads it. Keeping the pid out of
 * the session JSON means the two processes never write the same file.
 */
export function pidPath(sessionId) {
  return path.join(SESSION_DIR, `${safeId(sessionId)}.pid`);
}

export function writePid(sessionId, pid) {
  ensureDirs();
  fs.writeFileSync(pidPath(sessionId), String(pid));
}

export function readPid(sessionId) {
  try {
    const pid = Number(fs.readFileSync(pidPath(sessionId), 'utf8').trim());
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}

export function clearPid(sessionId) {
  try {
    fs.unlinkSync(pidPath(sessionId));
  } catch {
    /* already gone */
  }
}

// The arcade heartbeats its pid file every poll (250ms). A pid whose file has
// not been touched within this window is treated as dead even if the number is
// alive, which defeats pid reuse: a crashed arcade stops the heartbeat, so its
// recycled pid is never mistaken for a live pane nor SIGTERM'd by mistake.
const PID_STALE_MS = 2000;

export function touchPid(sessionId) {
  try {
    const now = new Date();
    fs.utimesSync(pidPath(sessionId), now, now);
  } catch {
    /* pane gone */
  }
}

/** The arcade's pid if it is both alive and heartbeating, else null. */
export function livePid(sessionId) {
  const pid = readPid(sessionId);
  if (!isAlive(pid)) return null;
  try {
    const ageMs = Date.now() - fs.statSync(pidPath(sessionId)).mtimeMs;
    return ageMs < PID_STALE_MS ? pid : null;
  } catch {
    return null;
  }
}

export function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function writeJson(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}

export function loadSession(sessionId) {
  return readJson(sessionPath(sessionId), null);
}

export function saveSession(sessionId, state) {
  ensureDirs();
  writeJson(sessionPath(sessionId), state);
}

export function dropSession(sessionId) {
  try {
    fs.unlinkSync(sessionPath(sessionId));
  } catch {
    /* already gone */
  }
  clearPid(sessionId);
}

export function isAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function highScores() {
  return readJson(SCORES_FILE, {});
}

export function recordScore(gameId, score) {
  ensureDirs();
  const scores = highScores();
  if (!scores[gameId] || score > scores[gameId]) {
    scores[gameId] = score;
    writeJson(SCORES_FILE, scores);
  }
  return scores[gameId];
}

/** Pane width percent: default 40, NaN-safe, clamped to a usable 10..90. */
export function clampSplit(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 40;
  return Math.min(90, Math.max(10, Math.round(n)));
}

/**
 * Config precedence: env var, then defaults.
 * Kept deliberately flat so `CC_ARCADE_*` in your shell rc is the only surface.
 */
export function config() {
  return {
    // Close the pane the moment Claude finishes. Off by default so you can
    // finish the run you are in the middle of.
    closeOnStop: process.env.CC_ARCADE_CLOSE_ON_STOP === '1',
    // Pin one game instead of picking at random.
    game: process.env.CC_ARCADE_GAME || null,
    // Pane width as a percentage of the terminal (NaN/out-of-range guarded).
    split: clampSplit(process.env.CC_ARCADE_SPLIT),
    // Never launch a pane, only track state (useful for statusline-only setups).
    disabled: process.env.CC_ARCADE_DISABLE === '1',
  };
}
