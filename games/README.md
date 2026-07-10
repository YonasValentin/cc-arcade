# Writing a game

A game is one `.mjs` file with a default export. Drop it in your data directory and restart the pane:

```
~/.claude/plugins/data/cc-arcade-cc-arcade/games/tetris.mjs
```

The path is `~/.claude/plugins/data/<id>/games/`, where `<id>` is the plugin id (`name@marketplace`, non-alphanumerics replaced by `-`) — `cc-arcade-cc-arcade` for this marketplace. Run `/arcade` to see the resolved path. Files there survive plugin updates. A user game with the same `id` as a bundled one replaces it.

## Contract

```js
export default {
  id: 'tetris',        // unique, used for the high score key
  name: 'Tetris',      // shown in the header
  tickMs: 500,         // 0 for turn-based games with no clock
  help: 'arrows to move, space to drop',

  create({ cols, rows }) {
    return {
      score: 0,        // number, or a getter
      gameOver: false, // boolean, or a getter
      restart() {},    // optional, else the game is recreated
      onKey(key) {},   // 'up' 'down' 'left' 'right' 'space' 'enter' or a single char
      tick() {},       // one step of the clock, never called when tickMs is 0
      render() {       // array of strings, one per line, ANSI allowed
        return ['...'];
      },
    };
  },
};
```

`cols` and `rows` are the usable interior of the pane. Lines are centered and clipped to the pane width for you, so `render()` does not need to pad or truncate anything.

Keys arrive normalized. The arcade intercepts `q`, `n`, `r`, and `p`, so they never reach `onKey`.

A game that throws on import is skipped. A game that throws at runtime takes the pane down with it, so wrap anything risky.

## Why there is no marketplace here

The extension point is a folder. No registry, no submission form, no review queue, no revenue share, because a minigame that runs during a 40-second wait is not a business. Copy a file in, or send a PR to add it to `games/` and it ships with the plugin under MIT.
