#!/usr/bin/env node
/** Machine-readable status for the /arcade command. */
import fs from 'node:fs';
import { detectHost } from '../lib/launcher.mjs';
import { loadGames } from '../lib/registry.mjs';
import { config, DATA_DIR, highScores, SESSION_DIR, USER_GAMES_DIR } from '../lib/state.mjs';

const userGames = (() => {
  try {
    return fs.readdirSync(USER_GAMES_DIR).filter((f) => f.endsWith('.mjs'));
  } catch {
    return [];
  }
})();

const sessions = (() => {
  try {
    return fs.readdirSync(SESSION_DIR).filter((f) => f.endsWith('.json')).length;
  } catch {
    return 0;
  }
})();

const games = await loadGames();

process.stdout.write(
  `${JSON.stringify(
    {
      host: detectHost(),
      dataDir: DATA_DIR,
      config: config(),
      games: games.map((g) => ({
        id: g.id,
        name: g.name,
        source: userGames.some((f) => f.startsWith(g.id)) ? 'user' : 'bundled',
      })),
      highScores: highScores(),
      activeSessions: sessions,
    },
    null,
    2,
  )}\n`,
);
