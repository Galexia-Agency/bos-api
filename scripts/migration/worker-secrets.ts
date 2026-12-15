import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

const target = process.argv[2]
if (target !== 'staging' && target !== 'production') throw new Error('Expected staging or production')

const legacy = parseEnv(readFileSync(0, 'utf8'))
const keys = [
  'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN',
  'PANDLE_USERNAME', 'PANDLE_PASSWORD', 'PANDLE_COMPANY_ID', 'PANDLE_COMPANY_INCORPORATION'
] as const
const secrets = Object.fromEntries(keys.map(key => {
  if (!legacy[key]) throw new Error(`Missing ${key}`)

  return [key, legacy[key]]
}))

try {
  execFileSync(process.execPath, [
    'node_modules/wrangler/wrangler-dist/cli.js', 'secret', 'bulk', '--config', `wrangler.${target}.jsonc`
  ], { input: JSON.stringify(secrets), stdio: ['pipe', 'ignore', 'ignore'] })
  console.info(`Configured ${keys.length} integration secrets for ${target}`)
} catch {
  console.error(`Failed to configure integration secrets for ${target}`)
  process.exitCode = 1
}
