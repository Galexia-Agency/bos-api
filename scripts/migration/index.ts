import { DatabaseSync } from 'node:sqlite'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs'
import { convert, verify } from './convert'
import { restore, names } from './source'

const [operation, target, path] = process.argv.slice(2)
if (!operation || !['import', 'verify'].includes(operation) || !target || !['local', 'staging', 'production'].includes(target) || !path) {
  throw new Error('Usage: import|verify local|staging|production PATH_TO_DUMP')
}

function command(...args: string[]) {
  const flags = target === 'local' ? ['--config', 'wrangler.jsonc', '--local'] : ['--config', `wrangler.${  target  }.jsonc`, '--remote']
  try {
    return execFileSync(process.execPath, ['node_modules/wrangler/wrangler-dist/cli.js', 'd1', args[0]!, 'DB', ...flags, ...args.slice(1)], {
      maxBuffer: 128 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
      env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' }
    }).toString()
  } catch (err) {
    const stderr = (err as { stderr?: Buffer }).stderr?.toString() || ''
    const message = stderr.match(/(?:no such table|UNIQUE constraint failed|FOREIGN KEY constraint failed|not authorized|SQLITE_[A-Z_]+|statement too long|unauthorized)/i)
    throw new Error(`Wrangler ${  args[0]  } failed: ${  message?.[0] ?? 'check private Wrangler log'}`, { cause: err })
  }
}

async function run() {
  if (target === 'production' && operation === 'import' && process.env.BOS_FROZEN !== 'yes') throw new Error('Production write freeze required')
  mkdirSync('.private', { recursive: true })
  const source = await restore(readFileSync(path!))
  const sql = await convert(source)
  const test = new DatabaseSync(':memory:')
  for (const file of readdirSync('drizzle').filter(name => name.endsWith('.sql')).sort()) test.exec(readFileSync(`drizzle/${  file}`, 'utf8'))
  test.exec(sql)
  await verify(source, test)
  test.close()
  const file = `.private/${  crypto.randomUUID()  }.sql`
  if (operation === 'import') {
    const counts = names.map(name => `(SELECT count(*) FROM "${  name  }")`).join('+')
    const [result] = JSON.parse(command('execute', '--json', '--command', `SELECT ${  counts  } AS n`))
    if (result?.results?.[0]?.n !== 0) throw new Error('Refusing to overwrite existing data')
    writeFileSync(file, sql, { flag: 'wx' })
    try {
      command('execute', '--file', file, '--yes')
    } finally {
      unlinkSync(file)
    }
  }
  command('export', '--output', file)
  try {
    const actual = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false })
    actual.exec(readFileSync(file, 'utf8'))
    await verify(source, actual)
    actual.close()
    console.info('Verified', target)
  } finally {
    unlinkSync(file)
  }
}

run().catch(error => {
  console.error('Migration stopped:', error instanceof Error ? error.message.split('\n')[0]?.slice(0, 140) : 'unknown failure')
  process.exitCode = 1
})
