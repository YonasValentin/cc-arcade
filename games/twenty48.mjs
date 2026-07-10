import { ansi, fg } from '../lib/screen.mjs';

const N = 4;
const TILE_W = 6;

const TINT = {
  0: fg(238),
  2: fg(252),
  4: fg(230),
  8: fg(215),
  16: fg(209),
  32: fg(203),
  64: fg(196),
  128: fg(227),
  256: fg(226),
  512: fg(220),
  1024: fg(214),
  2048: fg(46),
};

const empty = () => Array.from({ length: N }, () => Array(N).fill(0));

/** Slide one row left, merging each pair at most once. Returns [row, gained]. */
function slide(row) {
  const packed = row.filter((v) => v !== 0);
  const out = [];
  let gained = 0;
  for (let i = 0; i < packed.length; i++) {
    if (packed[i] === packed[i + 1]) {
      const merged = packed[i] * 2;
      out.push(merged);
      gained += merged;
      i++; // consume the partner so it cannot merge again this move
    } else {
      out.push(packed[i]);
    }
  }
  while (out.length < N) out.push(0);
  return [out, gained];
}

const rotate = (g) => g[0].map((_, c) => g.map((row) => row[c]).reverse());
const rotateN = (g, times) => {
  let out = g;
  for (let i = 0; i < times; i++) out = rotate(out);
  return out;
};

const TURNS = { left: 0, up: 3, right: 2, down: 1 };

export default {
  id: '2048',
  name: '2048',
  tickMs: 0, // turn based, no clock
  help: 'arrows or hjkl to slide',

  create() {
    let grid, score, gameOver;

    const addTile = () => {
      const free = [];
      for (let r = 0; r < N; r++)
        for (let c = 0; c < N; c++) if (grid[r][c] === 0) free.push([r, c]);
      if (!free.length) return;
      const [r, c] = free[Math.floor(Math.random() * free.length)];
      grid[r][c] = Math.random() < 0.9 ? 2 : 4;
    };

    const canMove = () => {
      for (let r = 0; r < N; r++)
        for (let c = 0; c < N; c++) {
          if (grid[r][c] === 0) return true;
          if (c + 1 < N && grid[r][c] === grid[r][c + 1]) return true;
          if (r + 1 < N && grid[r][c] === grid[r + 1][c]) return true;
        }
      return false;
    };

    const reset = () => {
      grid = empty();
      score = 0;
      gameOver = false;
      addTile();
      addTile();
    };

    reset();

    return {
      get score() {
        return score;
      },
      get gameOver() {
        return gameOver;
      },
      restart: reset,

      onKey(key) {
        if (gameOver || !(key in TURNS)) return;
        const turns = TURNS[key];
        // Rotate so the move is always "slide left", then rotate back.
        let work = rotateN(grid, turns);
        let gained = 0;
        work = work.map((row) => {
          const [next, points] = slide(row);
          gained += points;
          return next;
        });
        const next = rotateN(work, (4 - turns) % 4);

        const changed = next.some((row, r) => row.some((v, c) => v !== grid[r][c]));
        if (!changed) return;

        grid = next;
        score += gained;
        addTile();
        if (!canMove()) gameOver = true;
      },

      tick() {},

      render() {
        const lines = [];
        const edge = fg(238) + '─'.repeat(N * (TILE_W + 1) + 1) + ansi.reset;
        lines.push(edge);
        for (const row of grid) {
          let line = fg(238) + '│' + ansi.reset;
          for (const v of row) {
            const label = v === 0 ? '·' : String(v);
            const left = Math.floor((TILE_W - label.length) / 2);
            const right = TILE_W - label.length - left;
            const tint = TINT[v] || fg(46);
            const weight = v >= 128 ? ansi.bold : '';
            line +=
              weight +
              tint +
              ' '.repeat(left) +
              label +
              ' '.repeat(right) +
              ansi.reset +
              fg(238) +
              '│' +
              ansi.reset;
          }
          lines.push(line);
          lines.push(edge);
        }
        return lines;
      },
    };
  },
};
