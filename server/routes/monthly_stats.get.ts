import { pandleDashboard } from '../db/schema'
import { useDb } from '../lib/db'
import { bindings } from '../lib/env'
import { refresh } from '../lib/jobs'

export default defineEventHandler(async event => {
  const env = bindings(event)
  await refresh(env, 'sync:monthly-stats', getQuery(event).force === 'true')

  return useDb(env).select().from(pandleDashboard).orderBy(pandleDashboard.month)
})
