import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest'
import { useDb } from '../server/lib/db'
import { expand, pack } from '../server/lib/chunks'
import { withLock } from '../server/lib/locks'
import { syncContact } from '../server/lib/google/contacts'
import { projects, runs, pandleDashboard, clients } from '../server/db/schema'
import { daily, refresh } from '../server/lib/jobs'
import { calculate, projectProfitLoss } from '../server/lib/pandle/projectProfitLoss'
import { PandleNotFound } from '../server/lib/pandle/signIn'
import { periods, totals } from '../server/lib/pandle/monthlyStats'
import { validateDump } from '../scripts/migration/source'
import { temporaryD1 } from './database'
import type { Bindings } from '../server/lib/env'

let platform: Awaited<ReturnType<typeof temporaryD1>>
let env: Bindings
beforeAll(async () => {
  platform = await temporaryD1()
  env = {
    ...platform.env, GOOGLE_CLIENT_ID: 'test', GOOGLE_CLIENT_SECRET: 'test', GOOGLE_REFRESH_TOKEN: 'test',
    PANDLE_USERNAME: 'test', PANDLE_PASSWORD: 'test', PANDLE_COMPANY_ID: 'test',
    PANDLE_COMPANY_INCORPORATION: `${new Date().toISOString().slice(0, 8)  }01`
  }
}, 60000)
afterAll(async () => platform?.dispose())
afterEach(() => vi.unstubAllGlobals())

const flow = { data: { attributes: { 'net-cash-flow-balances': { total: '20.00' } } } }
const income = { data: { attributes: { 'sales-total': 2000, 'expenses-total': 900, 'net-profit': 1100 } } }
const payments = { data: [
  { attributes: { 'total-amount': '2.30', type: 'Invoice' } },
  { attributes: { 'total-amount': '0.20', type: 'BankPayment' } }
] }

describe('Pandle', () => {
  it('uses UTC periods including the short first month and leap day', () => {
    const data = periods('2020/09/02', new Date('2024-02-29T03:00:00Z'))
    expect(data[0]).toMatchObject({ start: '2020/09/02', end: '2020/09/30' })
    expect(data.at(-1)?.end).toBe('2024/02/29')
  })
  it('preserves both historical adjustments and payment signs', () => {
    expect(totals('2021/04/01', income, flow).expenses).toBe('163.34')
    expect(totals('2021/09/01', income, flow).expenses).toBe('4583.3')
    expect(totals('2021/10/01', income, flow).profit_loss).toBe('1100')
    expect(calculate(payments).total).toBe('2.1')
    expect(() => calculate({ error: true })).toThrow()
  })
  it('runs jobs independently, suppresses duplicate days, and retains good data on errors', async () => {
    const db = useDb(env)
    await db.insert(clients).values({ business_name: 'Test', business_shortname: 'test' })
    await db.insert(projects).values({ client_id: 1, name: 'Project', status: 'active', pandle_id: '42' })
    let valid = true
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('sign_in')) return new Response(null, { headers: { client: 'c', uid: 'u', 'access-token': 'x' } })
      if (url.includes('reports')) return Response.json(valid ? url.includes('cash_flow') ? flow : income : {})

      return Response.json(payments)
    })
    vi.stubGlobal('fetch', fetchMock)
    const now = Date.now()
    await daily(env, now)
    const count = fetchMock.mock.calls.length
    await daily(env, now)
    expect(fetchMock.mock.calls).toHaveLength(count)
    expect((await db.select().from(runs)).map(r => r.status)).toEqual(['success', 'success'])
    const before = await db.select().from(pandleDashboard)
    valid = false
    await expect(daily(env, now + 86400000)).rejects.toThrow()
    expect(await db.select().from(pandleDashboard)).toEqual(before)
    expect((await db.select().from(runs)).filter(r => r.status === 'success')).toHaveLength(3)
    await withLock(db, 'sync:monthly-stats', async () => {
      await expect(refresh(env, 'sync:monthly-stats')).rejects.toMatchObject({ statusCode: 409 })
    })
  })
})

it('retains the previous project totals when Pandle reports a missing ledger', async () => {
  const db = useDb(env)
  const before = await db.select().from(projects)
  expect(before).toHaveLength(1)
  const progress = vi.fn()
  await projectProfitLoss(db, async () => { throw new PandleNotFound() }, progress)
  expect(progress).not.toHaveBeenCalled()
  expect(await db.select().from(projects)).toEqual(before)
})

it('keeps large UTF-8 board payloads intact', async () => {
  const db = useDb(env)
  const lists = JSON.stringify([{ name: '🚲'.repeat(130000) }])
  const token = await pack(db, lists)
  expect(token).toMatch(/^bos:sha256:/)
  const row = (await db.select().from(projects))[0]!
  expect((await expand(db, [{ ...row, lists: token }]))[0]?.lists === lists).toBe(true)
})

it('updates the correct Google person with an etag and deduplicates retries', async () => {
  const db = useDb(env)
  const contact = { email: 'test@example.test, a@example.test', tel: '123, 456' }
  const person = { resourceName: 'people/test', metadata: { sources: [{ etag: 'v1' }] } }
  const mock = vi.fn(async (url: string, options: RequestInit) => {
    if (url.endsWith('/token')) return Response.json({ access_token: 'x' })
    if (options.method === 'PATCH') {
      const body = JSON.parse(String(options.body))
      expect(body.metadata).toEqual(person.metadata)
      expect(body.phoneNumbers).toHaveLength(2)
    }

    return Response.json(person)
  })
  vi.stubGlobal('fetch', mock)
  await syncContact(db, env, contact)
  await syncContact(db, env, contact)
  await syncContact(db, env, contact, 'people/test')
  expect(mock.mock.calls.filter(([url]) => url.includes('createContact'))).toHaveLength(1)
  expect(mock.mock.calls.filter(([url]) => url.includes('updateContact'))).toHaveLength(1)
  mock.mockImplementation(async url => url.endsWith('/token') ? Response.json({ access_token: 'x' }) : new Response(null, { status: 503 }))
  await expect(syncContact(db, env, contact, 'people/test')).rejects.toMatchObject({ statusCode: 502 })
  expect(mock.mock.calls.filter(([url]) => url.includes('createContact'))).toHaveLength(1)
})

it('rejects login pages and incomplete dumps', () => {
  expect(() => validateDump('<html>login</html>')).toThrow()
  expect(() => validateDump('-- MariaDB dump')).toThrow()
})
