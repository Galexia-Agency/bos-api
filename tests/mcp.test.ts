import { DatabaseSync } from 'node:sqlite'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { getProjectCards, searchCards, searchProjects } from '../mcp/boards'
import worker, { createServer, d1Query } from '../mcp/worker'
import { splitPayload } from '../server/lib/chunks'

let db: DatabaseSync
const query = async <Row>(sql: string, params: (string | number)[]) => db.prepare(sql).all(...params) as Row[]

beforeEach(() => {
  db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE clients (id INTEGER, business_name TEXT);
    CREATE TABLE projects (id INTEGER, client_id INTEGER, name TEXT, status TEXT, lists TEXT);
    CREATE TABLE project_chunks (token TEXT, part INTEGER, data TEXT);
    INSERT INTO clients VALUES (1, 'Example Client');
    INSERT INTO projects VALUES (1, 1, 'Website', 'active', NULL), (2, 1, 'Hosting', 'active', NULL);
  `)
  db.prepare('UPDATE projects SET lists = ? WHERE id = 1').run(JSON.stringify([
    { id: 'queue', title: 'Queue', items: [{ id: 'a', title: 'Check certificate', description: '<p>For the public site</p>' }] },
    { id: 'done', title: 'Done', archived: true, items: [{ id: 'b', title: 'Old certificate' }] },
    { id: 'empty', title: 'Empty', items: [] }
  ]))
})

afterEach(() => {
  db.close()
  vi.unstubAllGlobals()
})

test('discovers projects and continues browsing using the returned project ID', async () => {
  const page = await searchProjects(query, 'example client', 0, 1)
  expect(page.projects.map(project => project.name)).toEqual(['Website'])
  expect(page.nextAfter).toBe(1)
  expect((await searchProjects(query, '', page.nextAfter!, 1)).projects.map(project => project.name)).toEqual(['Hosting'])
  expect((await searchProjects(query, '%', 0, 5)).projects).toEqual([])
})

test('groups cards in board order with archive filtering, empty lists and paging', async () => {
  const page = await getProjectCards(query, 1, 0, 1, false)
  expect(page.lists[0]).toMatchObject({
    title: 'Queue', cards: [{ title: 'Check certificate', description: 'For the public site' }]
  })
  expect(page.nextOffset).toBe(1)
  expect((await getProjectCards(query, 1, page.nextOffset!, 1, false)).lists).toMatchObject([{ title: 'Empty', cards: [] }])
})

test('searches both inline and chunked boards and continues without skipping matches', async () => {
  const { value, parts } = await splitPayload(JSON.stringify([
    { id: 'l', title: 'Queue', items: [{ id: 'c', title: 'Renew certificate', description: 'x'.repeat(450000) }] }
  ]))
  db.prepare('UPDATE projects SET lists = ? WHERE id = 2').run(value)
  const insert = db.prepare('INSERT INTO project_chunks VALUES (?, ?, ?)')
  for (const part of parts.reverse()) insert.run(value, part.part, part.data)
  const page = await searchCards(query, 'certificate', 1, false, 1, 0)
  expect(page.cards[0]?.card.id).toBe('a')
  expect(page.next).toEqual({ projectId: 2, offset: 0 })
  const next = await searchCards(query, 'certificate', 1, false, page.next!.projectId, page.next!.offset)
  expect(next.cards[0]?.card).toMatchObject({ id: 'c', descriptionTruncated: true })
  expect(next.next).toBeNull()
})

test('publishes three read-only MCP tools and refuses unauthenticated HTTP access', async () => {
  const server = createServer(query)
  const client = new Client({ name: 'bos-test', version: '1.0.0' })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  try {
    await client.connect(clientTransport)
    const { tools } = await client.listTools()
    expect(tools.map(tool => [tool.name, tool.annotations?.readOnlyHint])).toEqual([
      ['search_projects', true], ['search_cards', true], ['get_project_cards', true]
    ])
    expect(await client.callTool({ name: 'get_project_cards', arguments: { projectId: 1 } })).toMatchObject({
      content: [{ type: 'text', text: expect.stringContaining('Check certificate') }]
    })
  } finally {
    await client.close()
    await server.close()
  }
  const response = await worker.fetch(new Request('https://bos-mcp.example/mcp', { method: 'POST' }), {
    ACCESS_TEAM_DOMAIN: 'example.cloudflareaccess.com', ACCESS_AUD: 'bos-mcp',
    DB: {} as D1Database
  })
  expect(response.status).toBe(401)
})

test('serves a read over HTTP with a valid Access assertion and read-only D1 binding', async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true })
  const team = 'mcp-test.cloudflareaccess.com'
  const issuer = `https://${team}`
  const audience = 'bos-mcp'
  const token = await new SignJWT({}).setProtectedHeader({ alg: 'RS256', kid: 'mcp-test' })
    .setIssuer(issuer).setAudience(audience).setSubject('user').setExpirationTime('2m').sign(privateKey)
  const key = { ...await exportJWK(publicKey), kid: 'mcp-test' }
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    expect(url).toBe(`${issuer}/cdn-cgi/access/certs`)

    return Response.json({ keys: [key] })
  }))
  const prepare = vi.fn((sql: string) => ({
    bind: (...params: (string | number)[]) => ({ all: async () => ({ results: await query(sql, params) }) })
  }))
  const response = await worker.fetch(new Request('https://bos-mcp.example/mcp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'Cf-Access-Jwt-Assertion': token
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search_projects', arguments: { query: 'Hosting' } } })
  }), {
    ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: audience, DB: { prepare } as unknown as D1Database
  })
  expect(prepare.mock.calls.length).toBeGreaterThan(0)
  expect(prepare.mock.calls.every(([sql]) => /^SELECT /.test(sql))).toBe(true)
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ result: { content: [{ text: expect.stringContaining('Hosting') }] } })
})

test('refuses anything but a single SELECT through the D1 binding', async () => {
  const run = d1Query({ prepare: vi.fn() } as unknown as D1Database)
  for (const sql of ['DELETE FROM projects', 'UPDATE projects SET name = 1', 'SELECT 1; DROP TABLE projects']) {
    await expect(run(sql, [])).rejects.toThrow('Only single SELECT')
  }
})
