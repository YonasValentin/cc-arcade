import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { USER_GAMES_DIR } from './state.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BUNDLED = path.join(HERE, '..', 'games');

function looksLikeGame(mod) {
  return (
    mod &&
    typeof mod.id === 'string' &&
    typeof mod.name === 'string' &&
    typeof mod.create === 'function'
  );
}

async function loadDir(dir) {
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.mjs') && !f.startsWith('_'));
  } catch {
    return [];
  }

  const games = [];
  for (const file of files) {
    try {
      const mod = await import(pathToFileURL(path.join(dir, file)).href);
      const game = mod.default;
      if (looksLikeGame(game)) games.push(game);
    } catch {
      // A broken third-party game must never take the arcade down with it.
    }
  }
  return games;
}

/**
 * Bundled games ship with the plugin. User games live in the persistent data
 * directory, so `git pull` on the plugin never touches them:
 *
 *   ~/.claude/plugins/data/cc-arcade-<marketplace>/games/*.mjs
 *
 * That folder is the entire extension mechanism. No registry, no submission,
 * no revenue share. Drop a file in, restart the pane.
 */
export async function loadGames() {
  const bundled = await loadDir(BUNDLED);
  const user = await loadDir(USER_GAMES_DIR);
  const byId = new Map();
  for (const g of [...bundled, ...user]) byId.set(g.id, g); // user wins on id collision
  return [...byId.values()];
}

export function pick(games, preferredId) {
  if (preferredId) {
    const match = games.find((g) => g.id === preferredId);
    if (match) return match;
  }
  return games[Math.floor(Math.random() * games.length)];
}
