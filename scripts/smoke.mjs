import { spawn, execFileSync } from 'node:child_process'
import { writeFileSync, unlinkSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { generateKeyPair, exportJWK, SignJWT } from 'jose'

const dev = process.argv.includes('--nuxt')
const port = dev ? 3891 : 8794
const origin = 'http://localhost:8888'
const url = `http://127.0.0.1:${  port}`
const { publicKey, privateKey } = await generateKeyPair('RS256')
const jwk = JSON.stringify(await exportJWK(publicKey))
const token = await new SignJWT({}).setProtectedHeader({ alg: 'RS256' }).setSubject('smoke')
  .setIssuer('https://test.cloudflareaccess.com').setAudience('bos-tests').setExpirationTime('10m').sign(privateKey)
const headers = { Origin: origin, 'CF-Access-Jwt-Assertion': token, 'Content-Type': 'application/json' }
const vars = `LOCAL_PUBLIC_JWK='${jwk}'
ACCESS_AUD=bos-tests
ACCESS_TEAM_DOMAIN=test.cloudflareaccess.com
ALLOWED_ORIGINS=${origin}
WRITE_ENABLED=true
`
const paths = dev ? ['.dev.vars'] : ['.dev.vars', '.output/server/.dev.vars']
const written = []
const state = `.wrangler/smoke-${  crypto.randomUUID()}`
if (!dev) {
  execFileSync(process.execPath, ['node_modules/wrangler/wrangler-dist/cli.js', 'd1', 'migrations', 'apply', 'DB',
    '--config', 'wrangler.jsonc', '--local', '--persist-to', state], { stdio: ['ignore', 'pipe', 'pipe'] })
}
let child
let output = ''
try {
  for (const path of paths) {
    writeFileSync(path, vars, { flag: 'wx' })
    written.push(path)
  }
  child = spawn(process.execPath, dev
    ? ['node_modules/nuxt/bin/nuxt.mjs', 'dev', '--no-fork', '--port', String(port), '--host', '127.0.0.1']
    : ['node_modules/wrangler/wrangler-dist/cli.js', 'dev', '--local', '--test-scheduled', '--port', String(port), '--persist-to', state],
  { detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] })
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += String(chunk) })
  const call = (path, method = 'GET', body, extra = {}) => fetch(url + path, { method, headers: { ...headers, ...extra }, body: JSON.stringify(body), signal: AbortSignal.timeout(35000) })
  for (let i = 0; i < 90; i++) {
    if (child.exitCode !== null) throw new Error('server terminated')
    try { if ((await call('/get', 'OPTIONS')).status === 204) break } catch { /* waiting for startup */ }
    await delay(500)
  }
  assert.equal((await call('/get', 'GET', undefined, { Origin: 'https://example.net' })).status, 403)
  assert.equal((await call('/get', 'GET', undefined, { 'CF-Access-Jwt-Assertion': 'invalid' })).status, 401)
  const res = await call('/get')
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.equal(data.length, 6)
  assert.ok(data.every(Array.isArray))
  console.info('D1 dashboard, Access and CORS passed', dev ? 'Nuxt' : 'Wrangler')
  if (!dev) {
    const put = async (path, fields) => {
      const response = await call(path, 'PUT', fields)
      assert.equal(response.status, 200, path)
      return (await response.json()).at(-1)
    }
    const edit = async (path, fields) => {
      const response = await call(path, 'POST', fields)
      assert.equal(response.status, 200, path)
      return (await response.json())[0]
    }
    const client = await put('/clients', { business_name: 'Test', business_shortname: 'test' })
    await edit('/clients', { ...client, about: 'Updated' })
    const project = await put('/projects', { client_id: client.id, name: 'Test', status: 'Live', php: '8.3' })
    const version = await edit('/projects', { ...project, php: null })
    assert.equal(version.php, null)
    const stream = await call(`/projects/sse?id=${  project.id}`)
    assert.equal(stream.status, 200)
    const reader = stream.body.getReader()
    const event = async () => {
      const packet = new TextDecoder().decode((await reader.read()).value)
      assert.ok(packet.includes(`event: ${  project.id}`))
      return JSON.parse(packet.split('data: ')[1])[0]
    }
    assert.equal((await event()).updated_at, version.updated_at)
    const changes = ['[{"id":1}]', '[{"id":2}]'].map(lists => call('/projects/lists', 'POST', { ...version, lists }))
    const responses = await Promise.all(changes)
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 429])
    const [latest] = await responses.find(r => r.status === 429).json()
    assert.equal((await event()).lists, latest.lists)
    await reader.cancel()
    const forced = await edit('/projects/lists', { ...version, lists: '[]', force: true })
    assert.equal(forced.lists, '[]')
    const second = await call(`/projects/sse?id=${  project.id}`, 'GET', undefined, { 'Last-Event-ID': 'previous' })
    assert.equal(second.status, 200)
    await second.body.cancel()
    const product = await put('/products', { name: 'Product', price: '19.90', type: 'service' })
    await edit('/products', { ...product, price: '15.00' })
    const domain = await put('/domains', { project_id: project.id, location: 'UK', url: 'example.test' })
    assert.equal((await edit('/domains', { ...domain, renewal: '2027-02-01' })).renewal_date, '2027-02-01')
    for (const method of ['PUT', 'POST']) assert.equal((await call('/contacts', method, {})).status, 400)
    for (const name of ['monthly_stats', 'project_profit_loss']) assert.equal((await call(`/${  name}`)).status, 502)
    console.info('Route, write conflict, streaming and reconnect checks passed')
    const cron = await fetch(`${url  }/cdn-cgi/handler/scheduled?cron=0+0+*+*+*`)
    console.info('Scheduled event', cron.status, (await cron.text()).slice(0, 110))
    assert.equal(cron.status, 200)
    await delay(500)
    assert.match(output, /Scheduled D1 probe passed/)
  }
} catch (error) {
  console.error(output.slice(-2100).replace(/eyJ[\w.-]+/g, '[redacted]'))
  throw error
} finally {
  if (child?.pid && child.exitCode === null) {
    if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' })
    else process.kill(-child.pid, 'SIGTERM')
  }
  for (const file of written) if (readFileSync(file, 'utf8') === vars) unlinkSync(file)
}
