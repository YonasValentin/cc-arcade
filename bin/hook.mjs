#!/usr/bin/env node
/**
 * cc-arcade hook entrypoint.
 *
 * Two rules this file must never break:
 *
 *  1. Nothing on stdout. UserPromptSubmit stdout is injected into Claude's
 *     context as if you had typed it. A stray console.log becomes a prompt.
 *  2. Always exit 0. Exit 2 is a blocking error: on UserPromptSubmit it would
 *     reject your prompt, on Stop it would force Claude to keep going.
 *     A minigame has no business doing either.
 *
 * Everything below runs in single-digit milliseconds and detaches the pane.
 */
import { close, launch } from '../lib/launcher.mjs';
import { config, dropSession, livePid, loadSession, saveSession } from '../lib/state.mjs';

const GRACE_MS = 5000; // window where a launched-but-not-yet-booted pane counts as alive

function readStdin() {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) return resolve({});
    let buf = '';
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve(parse(buf));
    };
    const timer = setTimeout(done, 500);
    timer.unref?.();
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (d) => (buf += d));
    process.stdin.on('end', done);
    process.stdin.on('error', done);
  });
}

function parse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}

function paneUp(sessionId, state) {
  if (livePid(sessionId)) return true;
  return Boolean(state?.launchedAt) && Date.now() - state.launchedAt < GRACE_MS;
}

async function main() {
  const action = process.argv[2];
  const input = await readStdin();
  const sessionId = input.session_id || process.env.CLAUDE_SESSION_ID || 'default';
  const cfg = config();

  const state = loadSession(sessionId) || { sessionId };

  if (action === 'start') {
    state.status = 'busy';
    state.since = Date.now();
    state.cwd = input.cwd || state.cwd || process.cwd();
    if (!cfg.disabled && !paneUp(sessionId, state)) {
      const host = launch(sessionId);
      if (host) {
        state.host = host.host;
        state.launchedAt = host.launchedAt;
      }
    }
    saveSession(sessionId, state);
  }

  if (action === 'stop') {
    state.status = 'idle';
    state.since = Date.now();
    saveSession(sessionId, state);
    if (cfg.closeOnStop) close(sessionId);
  }

  if (action === 'end') {
    close(sessionId);
    dropSession(sessionId);
  }
}

main()
  .catch(() => {})
  .finally(() => process.exit(0));
