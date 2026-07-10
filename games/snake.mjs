import { color, ansi } from '../lib/screen.mjs';

const CELL = 2; // each cell is two columns wide so the board is not squashed
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
const DELTA = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

/**
 * Pick a random cell not in `occupied` (a Set of "x,y" keys), or null when the
 * board is full. Enumerating free cells cannot loop forever, unlike rejection
 * sampling, which spins when the snake fills the board (the win state).
 */
export function pickFreeCell(occupied, w, h) {
  const free = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!occupied.has(`${x},${y}`)) free.push([x, y]);
    }
  }
  if (!free.length) return null;
  return free[Math.floor(Math.random() * free.length)];
}

export default {
  id: 'snake',
  name: 'Snake',
  tickMs: 110,
  help: 'arrows or hjkl to steer',

  create({ cols, rows }) {
    // -4 leaves the two border columns plus a column of slack, so the board
    // never reaches the last cell of the pane.
    const w = Math.max(10, Math.min(40, Math.floor((cols - 4) / CELL)));
    const h = Math.max(8, Math.min(24, rows - 2));

    let snake, dir, queued, food, score, gameOver;

    const spawnFood = () => {
      const occupied = new Set(snake.map(([x, y]) => `${x},${y}`));
      const cell = pickFreeCell(occupied, w, h);
      if (!cell) {
        gameOver = true; // board full: nowhere to place food, the board is won
        return;
      }
      food = cell;
    };

    const reset = () => {
      const cy = Math.floor(h / 2);
      snake = [
        [3, cy],
        [2, cy],
        [1, cy],
      ];
      dir = 'right';
      queued = null;
      score = 0;
      gameOver = false;
      spawnFood();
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
        if (!DELTA[key]) return;
        // Buffer one turn so a fast double-tap around a corner is not lost,
        // and never let the snake reverse into its own neck.
        const from = queued || dir;
        if (OPPOSITE[key] === from) return;
        queued = key;
      },

      tick() {
        if (gameOver) return;
        if (queued) {
          dir = queued;
          queued = null;
        }

        const [dx, dy] = DELTA[dir];
        const head = [snake[0][0] + dx, snake[0][1] + dy];

        const hitWall = head[0] < 0 || head[1] < 0 || head[0] >= w || head[1] >= h;
        const hitSelf = snake.slice(0, -1).some(([x, y]) => x === head[0] && y === head[1]);
        if (hitWall || hitSelf) {
          gameOver = true;
          return;
        }

        snake.unshift(head);
        if (head[0] === food[0] && head[1] === food[1]) {
          score += 10;
          spawnFood();
        } else {
          snake.pop();
        }
      },

      render() {
        const grid = Array.from({ length: h }, () => Array(w).fill(null));
        grid[food[1]][food[0]] = 'food';
        snake.forEach(([x, y], i) => (grid[y][x] = i === 0 ? 'head' : 'body'));

        const top = color.wall + '┌' + '─'.repeat(w * CELL) + '┐' + ansi.reset;
        const bottom = color.wall + '└' + '─'.repeat(w * CELL) + '┘' + ansi.reset;

        const body = grid.map((row) => {
          let line = color.wall + '│' + ansi.reset;
          for (const cell of row) {
            if (cell === 'head') line += color.snake + ansi.bold + '██' + ansi.reset;
            else if (cell === 'body') line += color.snake + '██' + ansi.reset;
            else if (cell === 'food') line += color.food + '◆ ' + ansi.reset;
            else line += '  ';
          }
          return line + color.wall + '│' + ansi.reset;
        });

        return [top, ...body, bottom];
      },
    };
  },
};
