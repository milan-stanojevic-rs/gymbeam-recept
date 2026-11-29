import fs from 'node:fs/promises'
import path from 'node:path'
import pg from 'pg'
import { config } from '../config'

const g = globalThis as unknown as { __recipePool?: pg.Pool }

export const pool = g.__recipePool ?? (g.__recipePool = new pg.Pool({ connectionString: config.databaseUrl, max: 5 }))

export async function q<T extends pg.QueryResultRow = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await pool.query<T>(text, params)
  return res.rows
}

export async function migrate() {
  const sql = await fs.readFile(path.join(config.root, 'src/db/schema.sql'), 'utf8')
  await pool.query(sql)
}

const m = globalThis as unknown as { __recipeMigrated?: Promise<void> }

export function ensureMigrated() {
  return (m.__recipeMigrated ??= migrate().catch((e) => {
    m.__recipeMigrated = undefined
    throw e
  }))
}
