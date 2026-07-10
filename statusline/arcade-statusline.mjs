#!/usr/bin/env node
/**
 * Optional. Appends your best arcade score to the Claude Code status line.
 *
 * Claude Code pipes session JSON on stdin and renders each printed line as a
 * separate status row. This prints exactly one line on purpose: a scoreboard,
 * not a second screen.
 *
 *   {
 *     "statusLine": {
 *       "type": "command",
 *       "command": "node ~/.claude/plugins/.../statusline/arcade-statusline.mjs",
 *       "refreshInterval": 5
 *     }
 *   }
 */
import { highScores } from '../lib/state.mjs';

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => (raw += d));
process.stdin.on('end', () => {
  let input = {};
  try {
    input = JSON.parse(raw);
  } catch {
    /* run standalone for a quick smoke test */
  }

  const model = input?.model?.display_name || 'Claude';
  const pct = Math.round(input?.context_window?.used_percentage ?? 0);

  const scores = highScores();
  const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  const arcade = best ? ` 🕹 ${best[0]} ${best[1]}` : '';

  process.stdout.write(`[${model}] ${pct}% ctx${arcade}\n`);
});
