import { eq } from 'drizzle-orm'
import { runs } from '../db/schema'
import { refreshMonthly } from '../tasks/sync/monthly-stats'
import { refreshProjects } from '../tasks/sync/project-profit-loss'
import type { Bindings } from './env'
import { useDb, type Db } from './db'
import { signIn, type Pandle } from './pandle/signIn'
import { withLock } from './locks'
import { upstream } from './helpers'

export type Task = (args: { db: Db, api: Pandle, env: Bindings, force: boolean, progress: () => void }) => Promise<void>
const tasks = { 'sync:monthly-stats': refreshMonthly, 'sync:project-profit-loss': refreshProjects }
type Job = keyof typeof tasks

export async function refresh(env: Bindings, job: Job, force = false, day?: string) {
  const db = useDb(env)
  const id = `${job  }:${  day || crypto.randomUUID()}`

  return withLock(db, job, async () => {
    const started = Date.now()
    const claimed = await db.insert(runs).values({ id, job, started, status: 'running' }).onConflictDoNothing().returning()
    if (!claimed.length) return
    let processed = 0
    let status = 'failed'
    try {
      const api = await signIn(env)
      await tasks[job]({ db, api, env, force, progress: () => { processed++ } })
      status = 'success'
    } catch {
      throw upstream()
    } finally {
      const finished = Date.now()
      await db.update(runs).set({ status, processed, finished }).where(eq(runs.id, id))
      console.info({ id, status, processed, durationMs: finished - started })
    }
  })
}

export async function daily(env: Bindings, time: number) {
  const day = new Date(time).toISOString().slice(0, 10)
  const outcomes = await Promise.allSettled((Object.keys(tasks) as Job[]).map(job => refresh(env, job, false, day)))
  if (outcomes.some(outcome => outcome.status === 'rejected')) throw new Error('Pandle daily refresh incomplete')
}
