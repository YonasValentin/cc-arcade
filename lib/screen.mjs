const ESC = '\u001b[';

export const ansi = {
  altOn: '\u001b[?1049h',
  altOff: '\u001b[?1049l',
  hideCursor: `${ESC}?25l`,
  showCursor: `${ESC}?25h`,
  home: `${ESC}H`,
  clear: `${ESC}2J`,
  clearLine: `${ESC}K`,
  reset: `${ESC}0m`,
  bold: `${ESC}1m`,
  dim: `${ESC}2m`,
};

export const fg = (n) => `${ESC}38;5;${n}m`;
export const bg = (n) => `${ESC}48;5;${n}m`;

export const color = {
  claude: fg(209),
  snake: fg(41),
  food: fg(203),
  wall: fg(238),
  text: fg(252),
  muted: fg(244),
  win: fg(220),
};

/** Visible width, ignoring SGR sequences. */
export function width(s) {
  return s.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').length;
}

/**
 * Truncate to `cols` visible columns, keeping SGR sequences intact and resetting
 * at the cut so a clipped line never bleeds color into the rest of the frame.
 * Writing past the pane edge is what arms the terminal's pending-wrap flag and
 * corrupts every subsequent row, so nothing wider than the pane may reach stdout.
 */
export function clip(s, cols) {
  if (width(s) <= cols) return s;
  const parts = s.split(/(\[[0-9;?]*[A-Za-z])/);
  let out = '';
  let visible = 0;
  let styled = false;
  for (const p of parts) {
    if (!p) continue;
    if (p[0] === '') {
      out += p;
      styled = true;
      continue;
    }
    for (const ch of p) {
      if (visible >= cols) break;
      out += ch;
      visible++;
    }
    if (visible >= cols) break;
  }
  return styled ? out + ansi.reset : out;
}

export function center(s, cols) {
  const clipped = clip(s, cols);
  const pad = Math.max(0, Math.floor((cols - width(clipped)) / 2));
  return ' '.repeat(pad) + clipped;
}

export function pad(s, cols) {
  const gap = Math.max(0, cols - width(s));
  return s + ' '.repeat(gap);
}

/** Parse a raw stdin chunk into a normalized key name. */
export function decodeKey(chunk) {
  const s = chunk.toString();
  if (s === '\u0003' || s === '\u001b') return 'quit';
  if (s === '\r' || s === '\n') return 'enter';
  if (s === ' ') return 'space';
  if (s.startsWith('\u001b[')) {
    switch (s[2]) {
      case 'A':
        return 'up';
      case 'B':
        return 'down';
      case 'C':
        return 'right';
      case 'D':
        return 'left';
      default:
        return null;
    }
  }
  const c = s.toLowerCase();
  if (c === 'w' || c === 'k') return 'up';
  if (c === 's' || c === 'j') return 'down';
  if (c === 'a' || c === 'h') return 'left';
  if (c === 'd' || c === 'l') return 'right';
  if (/^[a-z0-9]$/.test(c)) return c;
  return null;
}

export function formatDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}
