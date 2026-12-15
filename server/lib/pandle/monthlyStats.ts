import { Decimal } from 'decimal.js'
import { z } from 'zod'
import { pandleDashboard } from '../../db/schema'
import type { Db } from '../db'
import { batches, timestamp } from '../helpers'
import type { Pandle } from './signIn'

export const amount = z.union([z.number().finite(), z.string().regex(/^-?\d+(\.\d+)?$/)])
const profit = z.object({ data: z.object({ attributes: z.object({
  'sales-total': amount, 'expenses-total': amount, 'net-profit': amount
}) }) })
const cash = z.object({ data: z.object({ attributes: z.object({
  'net-cash-flow-balances': z.object({ total: amount })
}) }) })

function format(time: number) {
  return new Date(time).toISOString().slice(0, 10).replaceAll('-', '/')
}

// The PHP report's first period starts on incorporation day, subsequent ones start on the first.
export function periods(start: string, now: Date) {
  const parsed = z.string().regex(/^\d{4}[-/]\d{2}[-/]\d{2}$/).parse(start)
  const first = Date.parse(`${parsed.replaceAll('/', '-')  }T00:00:00Z`)
  if (!Number.isFinite(first) || first > now.getTime()) throw new Error('Invalid incorporation date')
  const threshold = new Date(now)
  threshold.setUTCMonth(now.getUTCMonth() - 4)
  const periods = []
  for (let time = first; time <= now.getTime();) {
    const date = new Date(time)
    const next = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)
    periods.push({ start: format(time), end: format(next - 86400000), recent: next - 86400000 > threshold.getTime() })
    time = next
  }

  return periods
}

export function totals(month: string, income: unknown, flow: unknown) {
  const attrs = profit.parse(income).data.attributes
  let adjustment = new Decimal(0)
  if (/^2021\/0[4-9]\/01$/.test(month)) adjustment = adjustment.minus('736.66')
  if (month === '2021/09/01') adjustment = adjustment.add('4419.96')

  return {
    sales: String(attrs['sales-total']),
    expenses: new Decimal(attrs['expenses-total']).plus(adjustment).toString(),
    profit_loss: new Decimal(attrs['net-profit']).minus(adjustment).toString(),
    cash_flow: String(cash.parse(flow).data.attributes['net-cash-flow-balances'].total)
  }
}

export async function monthlyStats(db: Db, api: Pandle, incorporation: string, force: boolean, progress: () => void) {
  const existing = new Set((await db.select({ month: pandleDashboard.month }).from(pandleDashboard)).map(row => row.month))
  const due = periods(incorporation, new Date()).filter(period => force || period.recent || !existing.has(period.start))
  await batches(due, 3, async ({ start, end }) => {
    const income = await api(`/reports/profit_and_loss?date_start=${start}&date_end=${end}`)
    const flow = await api(`/reports/cash_flow?start=${start}&end=${end}`)
    const data = { ...totals(start, income, flow), updated_at: timestamp() }
    await db.insert(pandleDashboard).values({ month: start, ...data })
      .onConflictDoUpdate({ target: pandleDashboard.month, set: data })
    progress()
  })
}
