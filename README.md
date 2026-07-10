# cc-arcade

[![Sponsor](https://img.shields.io/github/sponsors/YonasValentin?label=Sponsor&logo=github)](https://github.com/sponsors/YonasValentin)
[![License: MIT](https://img.shields.io/badge/license-MIT-1f6feb.svg)](./LICENSE)
[![Built for Claude Code](https://img.shields.io/badge/built%20for-Claude%20Code-d97757)](https://docs.anthropic.com/en/docs/claude-code)
[![Claude Code plugin](https://img.shields.io/badge/type-plugin-111111)](https://docs.anthropic.com/en/docs/claude-code/plugins)
[![Zero dependencies](https://img.shields.io/badge/dependencies-0-2ea043)](./package.json)

Play Snake or 2048 in a side pane while Claude Code works, and let it close itself when Claude is done.

You kick off a task, Claude starts churning, and now you have forty seconds with nothing to do. So you open a browser tab, and twenty minutes later you are still in it. cc-arcade puts a small game in the pane next to Claude instead. Submit a prompt and the pane opens with Snake or 2048. Claude finishes and the header says so. Focus stays in Claude Code the whole time, so the game only takes your keystrokes when you switch to it on purpose.

MIT, no telemetry, no network, zero dependencies.

```
CC ARCADE Snake                                    90 / best 240
● Claude is working 1m 16s

┌──────────────────────────────────────────────────────┐
│                                                      │
│                          ◆                           │
│                                                      │
│                  ██████                              │
│                                                      │
└──────────────────────────────────────────────────────┘

arrows or hjkl to steer · p pause · n next · q quit
```

## Why I built it

The wait is real and the browser tab is a trap. A feed is engineered to keep you; a game in a pane you can glance at and leave is a lighter thing to walk away from. That was the excuse.

The actual reason is that Claude Code plugins have no way to draw on the screen, and I wanted to know how far you could push a "UI" built out of hooks alone. You can push it to Snake. This is the answer to a question nobody asked.

If what you really want is to not lose the thread while Claude works, a `Stop` hook that pings you and a status line that tells you where you are will serve you better than a game. cc-arcade exists because it is fun.

## Requirements

Node 18 or newer, and Claude Code running inside one of:

- **tmux** (recommended)
- **WezTerm**
- **kitty** with remote control enabled

Nothing else can open a pane without taking over your terminal. Without one of these, the plugin does nothing and logs the reason to `launcher.log`.

## Install

```bash
/plugin marketplace add yonasvalentin/cc-arcade
/plugin install cc-arcade@cc-arcade
```

Or run it straight from a clone while you hack on it:

```bash
claude --plugin-dir ./cc-arcade
```

## How it works

Claude Code plugins have no UI surface. The plugin system gives you skills, agents, hooks, MCP servers, LSP servers, and monitors, and none of them can draw to the terminal or read a keypress. Claude Code owns its TTY. So the game runs somewhere else, and the plugin only supplies the plumbing:

| Hook | What it does |
| :--- | :--- |
| `UserPromptSubmit` | Marks the session busy. Opens the pane if it is not already up. |
| `Stop` / `StopFailure` | Marks the session idle. Closes the pane if you asked it to. |
| `SessionEnd` | Kills the pane and cleans up. |

The hook detaches the pane and exits in a few milliseconds. It follows two rules that matter more than the game does:

1. **Never write to stdout.** `UserPromptSubmit` stdout is fed into Claude's context as if you had typed it. One stray `console.log` and the arcade is writing your prompts.
2. **Always exit 0.** Exit 2 is a blocking error: on `UserPromptSubmit` it rejects your prompt, on `Stop` it forces Claude to keep working. A minigame has no business doing either.

The pane writes its own pid to a file and heartbeats it. The hook reads that, not a tmux pane id, to check whether the pane is alive and to shut it down. Keeping the two processes off each other's files is what makes the same code work on all three terminals.

## Configuration

Environment variables, set in your shell rc:

| Variable | Default | Effect |
| :--- | :--- | :--- |
| `CC_ARCADE_GAME` | random | Pin one game by id (`snake`, `2048`) |
| `CC_ARCADE_SPLIT` | `40` | Pane width, percent (clamped to 10–90) |
| `CC_ARCADE_CLOSE_ON_STOP` | `0` | `1` closes the pane the instant Claude finishes |
| `CC_ARCADE_DISABLE` | `0` | `1` tracks state but never opens a pane |

`CC_ARCADE_SPLIT` is an exact percentage on tmux and WezTerm. On kitty it maps to a `--bias` delta, so the split is approximate and only applies in split-capable layouts.

Run `/arcade` inside Claude Code to see the detected host, the installed games, and your scores.

## Adding a game

A game is one file with a default export. Drop it into the plugin's data directory and it survives every update:

```
~/.claude/plugins/data/cc-arcade-cc-arcade/games/tetris.mjs
```

The path is `~/.claude/plugins/data/<id>/games/`, where `<id>` is the plugin id (`name@marketplace`, with non-alphanumerics replaced by `-`). From this marketplace that resolves to `cc-arcade-cc-arcade`; run `/arcade` to print the exact `dataDir` for your install. The contract is in [games/README.md](games/README.md), about twelve lines: `id`, `name`, `tickMs`, and a `create()` that returns `{ score, gameOver, onKey, tick, render }`.

There is no registry, no submission form, and no revenue share, because a minigame that fills a forty-second wait is not a business. Send a PR and it ships bundled under MIT.

## Optional status line

`statusline/arcade-statusline.mjs` prints the model, context percentage, and your best score on one line. Claude Code renders each printed line as its own status row; this one prints a single line on purpose, and `refreshInterval` has a one-second floor, so it is a scoreboard, not a second screen.

A plugin cannot ship a status line. A plugin's `settings.json` only honours the `agent` and `subagentStatusLine` keys, not `statusLine`, so this one is opt-in and goes in your **own** `~/.claude/settings.json`. Run `/arcade` to get the absolute path of the installed script and paste it in:

```json
{
  "statusLine": {
    "type": "command",
    "command": "node /absolute/path/from/arcade/statusline/arcade-statusline.mjs",
    "refreshInterval": 5
  }
}
```

The install path is version-stamped (`.../cc-arcade/<version>/...`) and changes on every update, so re-run `/arcade` and update the command afterward. Claude Code does not expand `${CLAUDE_PLUGIN_ROOT}` inside your settings.json. Scores show up automatically: the script falls back to the plugin's data directory (`~/.claude/plugins/data/cc-arcade-cc-arcade`), the same place the hook writes them. Installed under a different marketplace? Prefix the command with `CC_ARCADE_DATA=<dataDir from /arcade>`.

## Development

```bash
npm test          # game logic, rendering, hook silence and exit codes
npm run play      # run the arcade standalone in the current terminal
claude plugin validate . --strict
```

## Support

If cc-arcade made a wait less annoying, you can [sponsor me on GitHub](https://github.com/sponsors/YonasValentin). Bug reports and new games are just as welcome.

## License

MIT. See [LICENSE](./LICENSE).
