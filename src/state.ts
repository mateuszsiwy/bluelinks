import puzzles from './puzzles.json';

export interface Puzzle { start: string; target: string; route: string[] }
export interface Step { title: string; back?: boolean }
export interface Game {
  steps: Step[]; // every article visited after the start, going back included
  startedAt: number;
  finishedAt?: number;
  gaveUp?: boolean;
}

const LAUNCH = Date.UTC(2026, 11, 23); // the day of puzzle #1
// The game's former name. Renaming the key would wipe players' saved games and streaks.
const KEY = 'bluelinks:game:';

/** Puzzle number for the player's local calendar date. */
export function todayNumber(now = new Date()): number {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(1, Math.round((today - LAUNCH) / 86_400_000) + 1);
}

export const puzzleFor = (n: number): Puzzle => (puzzles as Puzzle[])[(n - 1) % puzzles.length];

export function loadGame(n: number): Game | null {
  try {
    const game = JSON.parse(localStorage.getItem(KEY + n) ?? 'null');
    return game && Array.isArray(game.steps) ? game : null;
  } catch {
    return null;
  }
}

export function saveGame(n: number, game: Game): void {
  try {
    localStorage.setItem(KEY + n, JSON.stringify(game));
  } catch {
    // Private mode or full storage: the game still works, it just won't survive a reload.
  }
}

/** Articles the Back button can return to; the last one is the current article. */
export function trail(start: string, steps: Step[]): string[] {
  const out = [start];
  for (const s of steps) {
    if (s.back) out.pop();
    else out.push(s.title);
  }
  return out;
}

export function stats(today: number) {
  let solved = 0, clicks = 0, best = 0, run = 0, streak = 0;
  for (let n = 1; n <= today; n++) {
    const g = loadGame(n);
    if (g?.finishedAt && !g.gaveUp) {
      solved++;
      clicks += g.steps.length;
      best = Math.max(best, ++run);
      streak = run;
    } else {
      run = 0;
      if (n < today || g?.gaveUp) streak = 0; // an unplayed today doesn't break the streak
    }
  }
  return { solved, streak, best, average: solved ? (clicks / solved).toFixed(1) : '0' };
}

export function formatTime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60));
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm.padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}
