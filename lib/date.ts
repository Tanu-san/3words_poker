import { WORDS } from "./words";

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Returns JST date string in YYYY-MM-DD format.
 */
export function getJstDateKey(now: Date = new Date()): string {
  const jst = new Date(now.getTime() + JST_OFFSET_MS);
  const year = jst.getUTCFullYear();
  const month = String(jst.getUTCMonth() + 1).padStart(2, "0");
  const day = String(jst.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns yesterday's JST date string in YYYY-MM-DD format.
 */
export function getYesterdayJstDateKey(now: Date = new Date()): string {
  return getJstDateKey(new Date(now.getTime() - DAY_MS));
}

/**
 * Formats YYYY-MM-DD into Japanese display label (e.g. "2026年12月04日").
 */
export function formatJstDateDisplay(dateKey: string): string {
  const [y, m, d] = dateKey.split("-");
  if (!y || !m || !d) return dateKey;
  return `${y}年${Number(m)}月${Number(d)}日`;
}

/**
 * Deterministic 32-bit hash (FNV-1a with finalizer) for seeding PRNG.
 */
function hashSeed(seedText: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Mulberry32 deterministic PRNG returning floats in [0, 1).
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Picks 5 distinct words from WORDS using a supplied RNG function.
 */
function pickFiveDistinct(rng: () => number): string[] {
  const uniquePool = Array.from(new Set(WORDS));
  const pool = [...uniquePool];
  const count = Math.min(5, pool.length);
  const picked: string[] = [];

  for (let i = 0; i < count; i++) {
    const idx = Math.floor(rng() * (pool.length - i)) + i;
    const chosen = pool[idx];
    pool[idx] = pool[i];
    pool[i] = chosen;
    picked.push(chosen);
  }

  return picked;
}

/**
 * Deterministically draws 5 distinct word cards for a JST date key (YYYY-MM-DD).
 */
export function drawDailyCards(dateKey: string): string[] {
  const seed = hashSeed(`kotoba-poker:v1:${dateKey}`);
  const rng = mulberry32(seed);
  return pickFiveDistinct(rng);
}

/**
 * Draws 5 distinct word cards randomly (for multiplayer rooms).
 */
export function drawRandomCards(): string[] {
  return pickFiveDistinct(() => Math.random());
}
