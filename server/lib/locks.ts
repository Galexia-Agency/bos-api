import { and, eq, lt } from 'drizzle-orm'
import { createError } from 'h3'
import { locks } from '../db/schema'
import type { Db } from './db'

export async function withLock<T>(db: Db, job: string, work: () => Promise<T>, ttl = 20 * 60000) {
  const owner = crypto.randomUUID()
  const expires = Date.now() + ttl
  const acquired = await db.insert(locks).values({ job, owner, expires })
    .onConflictDoUpdate({ target: locks.job, set: { owner, expires }, setWhere: lt(locks.expires, Date.now()) })
    .returning()
  if (!acquired.length) throw createError({ statusCode: 409, statusMessage: 'Operation already running' })
  try {
    return await work()
  } finally {
    await db.delete(locks).where(and(eq(locks.job, job), eq(locks.owner, owner)))
  }
}
