import { readFileSync, readdirSync } from 'node:fs'
import { getPlatformProxy } from 'wrangler'
import type { Bindings } from '../server/lib/env'

export async function temporaryD1() {
  const proxy = await getPlatformProxy<Bindings>({ configPath: 'wrangler.jsonc', persist: false })
  try {
    for (const file of readdirSync('drizzle').filter(name => name.endsWith('.sql')).sort()) {
      const statements = readFileSync(`drizzle/${  file}`, 'utf8').split('--> statement-breakpoint')
        .map(s => s.trim()).filter(Boolean)
      await proxy.env.DB.batch(statements.map(sql => proxy.env.DB.prepare(sql)))
    }

    return proxy
  } catch (err) {
    await proxy.dispose()
    throw err
  }
}
