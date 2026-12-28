/**
 * World of the day, share links and result ranking. Pure, so it is unit
 * tested; the browser's date and URL are passed in.
 *
 * A share link carries a challenge, a seed and the player's interventions.
 * The engine is deterministic, so replaying them on the same seed reproduces
 * the run exactly, as long as the rules haven't changed (`v`, the engine
 * version, says which rules made it).
 */
import type { ChallengeKind, LoggedCommand } from '../sim';
import { CHALLENGE_TEXT, challengeFromMode } from './challenges';

const DAILY_PREFIX = 'day-';

const pad = (n: number) => String(n).padStart(2, '0');

/** Today's shared seed, from the local calendar date: everyone on the same date gets the same world. */
export function dailySeed(date: Date): string {
  return `${DAILY_PREFIX}${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "20 December 2026" for a world-of-the-day seed, or null for any other seed. */
export function dailyLabel(seed: string): string | null {
  const match = /^day-(\d{4})-(\d{2})-(\d{2})$/.exec(seed);
  if (!match) return null;
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const months = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  const month = months[m - 1];
  return month && d >= 1 && d <= 31 ? `${d} ${month} ${y}` : null;
}

// ── Run codec ───────────────────────────────────────────────────────────────
// A food drop is `f<tick>.<cell>`, a rain burst `r<tick>`, a thaw `t<tick>`,
// numbers in base 36, joined with `-`. Only the challenges' own interventions
// are encoded.

/** Encodes a challenge's intervention log; null if it holds anything a challenge can't. */
export function encodeRun(log: readonly LoggedCommand[]): string | null {
  const parts: string[] = [];
  for (const { tick, command } of log) {
    if (command.type === 'placeFood') parts.push(`f${tick.toString(36)}.${command.cell.toString(36)}`);
    else if (command.type === 'rainBurst') parts.push(`r${tick.toString(36)}`);
    else if (command.type === 'thaw') parts.push(`t${tick.toString(36)}`);
    else return null;
  }
  return parts.join('-');
}

const base36 = (s: string | undefined) => (s && /^[0-9a-z]+$/.test(s) ? parseInt(s, 36) : NaN);

/** Decodes a run; null if it is malformed or out of tick order. */
export function decodeRun(text: string): LoggedCommand[] | null {
  if (text === '') return [];
  const log: LoggedCommand[] = [];
  for (const part of text.split('-')) {
    const kind = part[0];
    const [tickText, cellText] = part.slice(1).split('.');
    const tick = base36(tickText);
    if (!Number.isSafeInteger(tick)) return null;
    if (kind === 'f') {
      const cell = base36(cellText);
      if (!Number.isSafeInteger(cell)) return null;
      log.push({ tick, command: { type: 'placeFood', cell } });
    } else if ((kind === 'r' || kind === 't') && cellText === undefined) {
      log.push({ tick, command: { type: kind === 'r' ? 'rainBurst' : 'thaw' } });
    } else {
      return null;
    }
    if (log.length > 1 && tick < (log[log.length - 2] as LoggedCommand).tick) return null;
  }
  return log;
}

export interface SharedRun {
  challenge: ChallengeKind;
  seed: string;
  log: LoggedCommand[];
  /** Engine version that made the run. */
  version: number;
}

/** The address that replays a run. `base` is the page address without a query. */
export function shareUrl(base: string, challenge: ChallengeKind, seed: string, run: string, version: number): string {
  const params = new URLSearchParams({ seed, mode: CHALLENGE_TEXT[challenge].mode, run, v: String(version) });
  return `${base}?${params.toString()}`;
}

/** A shared run from a page's query string, or null if there is none or it can't be read. */
export function sharedRunFrom(search: string): SharedRun | null {
  const params = new URLSearchParams(search);
  const run = params.get('run');
  const seed = params.get('seed')?.trim();
  const challenge = challengeFromMode(params.get('mode'));
  if (run === null || !seed || !challenge) return null;
  const log = decodeRun(run);
  const version = Number(params.get('v'));
  if (!log || !Number.isInteger(version)) return null;
  return { challenge, seed, log, version };
}

// ── Results ─────────────────────────────────────────────────────────────────

/** How one game of a challenge ended. */
export interface RunResult {
  challenge: ChallengeKind;
  seed: string;
  won: boolean;
  /** Villagers alive when it ended, but for those born since it began. */
  alive: number;
  /** The day it ended (the challenge's last if won). */
  endDay: number;
  /** The encoded interventions, so a best can be shared and replayed. */
  run: string;
  /** Engine version that played it. */
  version: number;
  /** Wall-clock time it ended (for a kept best: when its world was last played), for ordering only. */
  at: number;
}

/** True if `a` is a better result than `b`: a win beats a loss, then more survivors, then lasting longer. */
export function isBetter(a: RunResult, b: RunResult): boolean {
  if (a.won !== b.won) return a.won;
  if (a.alive !== b.alive) return a.alive > b.alive;
  return a.endDay > b.endDay;
}

/** A result in words, e.g. "won with 45 alive" or "lost on day 22". */
export function resultText(r: Pick<RunResult, 'won' | 'alive' | 'endDay'>): string {
  return r.won ? `won with ${r.alive} alive` : `lost on day ${r.endDay}`;
}
