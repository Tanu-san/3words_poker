import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL is not configured");
    this.name = "DatabaseNotConfiguredError";
  }
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

let cachedUrl: string | null = null;
let cachedSql: NeonQueryFunction<false, false> | null = null;
let schemaReadyUrl: string | null = null;
let schemaPromise: Promise<void> | null = null;

export function getSql(): NeonQueryFunction<false, false> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new DatabaseNotConfiguredError();
  }
  if (cachedSql && cachedUrl === url) {
    return cachedSql;
  }
  cachedUrl = url;
  cachedSql = neon(url);
  return cachedSql;
}

export async function ensureSchema(): Promise<void> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new DatabaseNotConfiguredError();
  }

  if (schemaReadyUrl === url) {
    return;
  }

  if (!schemaPromise || cachedUrl !== url) {
    const sql = getSql();
    schemaPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS rooms (
          id TEXT PRIMARY KEY,
          code TEXT UNIQUE NOT NULL,
          cards JSONB NOT NULL,
          phase TEXT NOT NULL DEFAULT 'waiting',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS participants (
          id TEXT PRIMARY KEY,
          room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
          device_id TEXT NOT NULL,
          name TEXT NOT NULL,
          is_host BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (room_id, device_id)
        )
      `;

      await sql`
        ALTER TABLE participants
        ADD COLUMN IF NOT EXISTS is_host BOOLEAN NOT NULL DEFAULT FALSE
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS submissions (
          id TEXT PRIMARY KEY,
          room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
          participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
          word TEXT NOT NULL,
          meaning TEXT NOT NULL DEFAULT '',
          cards JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (room_id, participant_id)
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS votes (
          id TEXT PRIMARY KEY,
          room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
          voter_participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
          target_participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (room_id, voter_participant_id)
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS ai_results (
          room_id TEXT PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
          ai_pick_participant_id TEXT REFERENCES participants(id) ON DELETE SET NULL,
          scores JSONB,
          comment TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      schemaReadyUrl = url;
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }

  await schemaPromise;
}
