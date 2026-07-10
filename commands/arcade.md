---
name: arcade
description: Show cc-arcade status, high scores, and installed games. Use when the user asks about the arcade, their scores, or why the game pane is not opening.
allowed-tools: Bash(node:*)
---

Report the state of the cc-arcade plugin.

1. Run `node "${CLAUDE_PLUGIN_ROOT}/bin/status.mjs"` and read its JSON output.
2. Summarize in three short lines:
   - which terminal host was detected, or that none was (tmux, wezterm and kitty are supported)
   - the installed games and where each came from (bundled or user)
   - the high score table, or "no scores yet"
3. If no host was detected, tell the user the pane cannot open and that running Claude Code inside tmux is the fastest fix. Do not offer to install anything.

If `$ARGUMENTS` contains a game id, mention that `CC_ARCADE_GAME=<id>` pins that game.
