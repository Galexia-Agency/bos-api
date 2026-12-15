import { eq } from 'drizzle-orm'
import { chunks, type projects } from '../db/schema'
import type { Db } from './db'
import { sha256 } from './helpers'

export const largeFields = ['lists', 'pandle_income_transactions', 'pandle_expenses_transactions'] as const
type Project = typeof projects.$inferSelect
export const projectPayloadPrefix = 'bos:sha256:'

// Content-addressed segments stay immutable. Publishing the token is the only live-row write.
export async function splitPayload(data: string) {
  if (new TextEncoder().encode(data).length <= 450000) return { value: data, parts: [] }
  const token = projectPayloadPrefix + await sha256(data)
  const parts = []
  for (let start = 0; start < data.length;) {
    let end = Math.min(start + 14000, data.length)
    if (end < data.length && /[\uD800-\uDBFF]/.test(data.charAt(end - 1))) end--
    parts.push({ token, part: parts.length, data: data.slice(start, end) })
    start = end
  }

  return { value: token, parts }
}

export async function pack(db: Db, data: string) {
  const { value, parts } = await splitPayload(data)
  for (let i = 0; i < parts.length; i += 20) {
    await db.insert(chunks).values(parts.slice(i, i + 20)).onConflictDoNothing()
  }

  return value
}

export async function expand(db: Db, rows: Project[]) {
  for (const row of rows) {
    for (const field of largeFields) {
      const key = row[field]
      if (!key?.startsWith(projectPayloadPrefix)) continue
      const pieces = await db.select().from(chunks).where(eq(chunks.token, key)).orderBy(chunks.part)
      const json = pieces.map(p => p.data).join('')
      if (projectPayloadPrefix + await sha256(json) !== key) throw new Error('Missing project segments')
      row[field] = json
    }
  }

  return rows
}
