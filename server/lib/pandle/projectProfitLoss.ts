import { Decimal } from 'decimal.js'
import { and, eq, isNotNull, ne, sql } from 'drizzle-orm'
import { z } from 'zod'
import { projects } from '../../db/schema'
import { pack } from '../chunks'
import type { Db } from '../db'
import { batches } from '../helpers'
import { amount } from './monthlyStats'
import { PandleNotFound, type Pandle } from './signIn'

const transactions = z.object({ data: z.array(z.looseObject({
  attributes: z.looseObject({ 'total-amount': amount, type: z.string().min(1) })
})) })

export function calculate(response: unknown) {
  const { data } = transactions.parse(response)
  let total = new Decimal(0)
  for (const { attributes } of data) {
    total = attributes.type === 'BankPayment'
      ? total.minus(attributes['total-amount'])
      : total.plus(attributes['total-amount'])
  }

  return { total: total.toString(), json: JSON.stringify(data) }
}

export async function projectProfitLoss(db: Db, api: Pandle, progress: () => void) {
  const linked = await db.selectDistinct({ id: projects.pandle_id }).from(projects)
    .where(and(isNotNull(projects.pandle_id), ne(projects.pandle_id, ''), ne(projects.pandle_id, '0')))
  let missing = 0
  await batches(linked, 3, async ({ id }) => {
    const root = `/projects/${encodeURIComponent(id!)}`
    async function loadLedger() {
      const income = calculate(await api(`${root}/income_transactions`))
      const expenses = calculate(await api(`${root}/expense_transactions`))

      return { income, expenses }
    }
    const ledger = await loadLedger().catch((error: unknown) => {
      if (!(error instanceof PandleNotFound)) throw error
      missing++

      return null
    })
    if (!ledger) return
    const { income, expenses } = ledger
    await db.update(projects).set({
      pandle_income: income.total, pandle_expenses: expenses.total,
      pandle_income_transactions: await pack(db, income.json),
      pandle_expenses_transactions: await pack(db, expenses.json),
      updated_at: sql`strftime('%Y-%m-%d %H:%M:%f', max(julianday('now'), coalesce(julianday(${projects.updated_at}), 0) + 0.001 / 86400))`
    }).where(eq(projects.pandle_id, id!))
    progress()
  })
  if (missing) console.warn({ event: 'pandle-project-not-found', skipped: missing })
}
