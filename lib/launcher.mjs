import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, DATA_DIR, livePid } from './state.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ARCADE = path.join(HERE, '..', 'bin', 'arcade.mjs');

function have(bin) {
  const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', [bin], {
    stdio: 'ignore',
  });
  return probe.status === 0;
}

/** POSIX single-quote escaping. tmux joins its command args and hands them to sh. */
function q(s) {
  return `'${String(s).replace(/'/g, `'\\''`)}'`;
}

/** tmux >= 3.1 accepts a percentage for `split-window -l`; older tmux needs `-p`. */
export function tmuxUsesPercent(versionString) {
  const m = /(\d+)\.(\d+)/.exec(versionString || '');
  if (!m) return false; // unknown version -> use the portable `-p` form
  const major = Number(m[1]);
  const minor = Number(m[2]);
  return major > 3 || (major === 3 && minor >= 1);
}

function tmuxVersion() {
  try {
    const r = spawnSync('tmux', ['-V'], { encoding: 'utf8' });
    return r.status === 0 ? r.stdout : '';
  } catch {
    return '';
  }
}

export function detectHost() {
  if (process.env.TMUX) return 'tmux';
  if (process.env.WEZTERM_PANE && have('wezterm')) return 'wezterm';
  if (process.env.KITTY_LISTEN_ON && have('kitty')) return 'kitty';
  return null;
}

function note(msg) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.appendFileSync(path.join(DATA_DIR, 'launcher.log'), `${new Date().toISOString()} ${msg}\n`);
  } catch {
    /* logging is best effort */
  }
}

/**
 * Spawn the arcade in a side pane. Never steals focus: you stay in Claude Code
 * and switch to the pane only when you actually want to play.
 *
 * Returns a host descriptor, or null when we could not launch.
 * The arcade process writes its own pid into the session file once it boots,
 * which is what `close()` and the liveness check actually use.
 */
export function launch(sessionId) {
  const cfg = config();
  if (cfg.disabled) return null;

  const host = detectHost();
  if (!host) {
    note('no supported terminal host (need tmux, wezterm, or kitty)');
    return null;
  }

  const node = process.execPath;
  const args = [ARCADE, sessionId];
  const env = { ...process.env, CC_ARCADE_SESSION: sessionId };
  const opts = { detached: true, stdio: 'ignore', env };

  try {
    if (host === 'tmux') {
      const cmd = [node, ...args].map(q).join(' ');
      // `-l 40%` needs tmux >= 3.1; older tmux rejects it as an invalid size and
      // (being detached) fails silently. `-p 40` is the portable pre-3.1 form.
      const size = tmuxUsesPercent(tmuxVersion())
        ? ['-l', `${cfg.split}%`]
        : ['-p', String(cfg.split)];
      const child = spawn('tmux', ['split-window', '-h', '-d', ...size, cmd], opts);
      child.on('error', (e) => note(`tmux spawn error: ${e.message}`));
      child.unref();
    } else if (host === 'wezterm') {
      // split-pane activates the new pane and offers no keep-focus flag, so run
      // it synchronously and hand focus back to the pane we launched from.
      const r = spawnSync(
        'wezterm',
        ['cli', 'split-pane', '--right', '--percent', String(cfg.split), '--', node, ...args],
        { env, encoding: 'utf8' },
      );
      if (r.error) note(`wezterm split-pane error: ${r.error.message}`);
      const origin = process.env.WEZTERM_PANE;
      if (origin) {
        const back = spawnSync('wezterm', ['cli', 'activate-pane', '--pane-id', origin], {
          stdio: 'ignore',
        });
        if (back.error) note(`wezterm activate-pane error: ${back.error.message}`);
      }
    } else if (host === 'kitty') {
      // kitty --bias is a delta from the 50% default (-90..90), so honor
      // CC_ARCADE_SPLIT approximately. --location=vsplit is used by the splits
      // layout and harmlessly ignored by others.
      const bias = Math.max(-90, Math.min(90, cfg.split - 50));
      const child = spawn(
        'kitty',
        ['@', 'launch', '--type=window', '--location=vsplit', '--bias', String(bias),
          '--keep-focus', '--cwd=current', node, ...args],
        opts,
      );
      child.on('error', (e) => note(`kitty spawn error: ${e.message}`));
      child.unref();
    }
  } catch (err) {
    note(`launch failed on ${host}: ${err.message}`);
    return null;
  }

  return { host, launchedAt: Date.now() };
}

/**
 * SIGTERM the arcade. The pane exits with it on every supported host. Uses
 * livePid so a stale pid left by a crashed arcade (whose number the OS may have
 * recycled) is never signalled. Even if this no-ops, the arcade's own session
 * poll closes it, so shutdown never depends on the signal reaching a live pid.
 */
export function close(sessionId) {
  const pid = livePid(sessionId);
  if (!pid) return;
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    /* already dead */
  }
}
