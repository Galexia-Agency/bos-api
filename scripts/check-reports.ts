// Compare live read-only Pandle reports with the PHP snapshot. All writes use an ephemeral local D1.
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { Decimal } from 'decimal.js'
import { temporaryD1 } from '../tests/database'
import { useDb } from '../server/lib/db'
import { clients, projects, pandleDashboard } from '../server/db/schema'
import { daily } from '../server/lib/jobs'
import type { Bindings } from '../server/lib/env'
import type { Dataset } from './migration/source'

async function main() {
  const source: Dataset = JSON.parse(readFileSync(process.argv[2]!, 'utf8'))
  const config = parseEnv(readFileSync(0, 'utf8'))
  const platform = await temporaryD1()
  try {
    const env = { ...config, DB: platform.env.DB } as Bindings
    const db = useDb(env)
    await db.insert(clients).values({ business_name: 'Comparison', business_shortname: 'check' })
    const linked = source.records.projects.filter(row => row.pandle_id && row.pandle_id !== '0')
    for (const row of linked) {
      await db.insert(projects).values({ id: Number(row.id), name: 'Comparison', status: 'check', client_id: 1, pandle_id: String(row.pandle_id) })
    }
    for (const row of source.records.pandleDashboard) await db.insert(pandleDashboard).values(row as typeof pandleDashboard.$inferInsert)
    const upstreamFetch = globalThis.fetch
    globalThis.fetch = async (request, init) => {
      const response = await upstreamFetch(request, init)
      if (String(request).startsWith('https://my.pandle.com/') && !response.ok) console.error('Pandle response', response.status)

      return response
    }
    await daily(env, Date.now()).catch(() => { process.exitCode = 1 })
    globalThis.fetch = upstreamFetch
    const months = await db.select().from(pandleDashboard)
    const current = await db.select().from(projects)
    let projectDifferences = 0
    let monthDifferences = 0
    const equal = (a: unknown, b: unknown) => new Decimal(String(a)).toFixed(2) === new Decimal(String(b)).toFixed(2)
    for (const row of current) {
      const before = linked.find(p => p.id === row.id)!
      if (!row.updated_at) {
        const legacy = ['pandle_income_transactions','pandle_expenses_transactions'].map(k => {
          const data = JSON.parse(String(before[k]))

          return Array.isArray(data) ? data.length : typeof data
        })
        console.info('Missing refreshed project, legacy transaction counts:', legacy)
        continue
      }
      if (!equal(before.pandle_income, row.pandle_income) || !equal(before.pandle_expenses, row.pandle_expenses)) projectDifferences++
    }
    for (const row of months) {
      const before = source.records.pandleDashboard.find(p => p.month === row.month)
      if (!before || (['sales', 'expenses', 'cash_flow', 'profit_loss'] as const).some(field => !equal(row[field], before[field]))) monthDifferences++
    }
    console.info({ projects: current.length, months: months.length, projectDifferences, monthDifferences })
    if (projectDifferences || monthDifferences) process.exitCode = 1
  } finally {
    await platform.dispose()
  }
}
main().catch(() => {
  console.error('Comparison failed. No production data was modified.')
  process.exitCode = 1
})
