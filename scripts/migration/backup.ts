import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { validateDump } from './source'

const key = process.argv[2]
if (!key || !/^bos-api\/Galexia_Backup-[\d_:-]+\.sql$/.test(key)) throw new Error('Supply a BOS backup object key')
mkdirSync('.private', { recursive: true })
const file = `.private/r2-${  Date.now()}`
execFileSync(process.execPath, ['node_modules/wrangler/wrangler-dist/cli.js', 'r2', 'object', 'get',
  `backups/${  key}`, '--remote', '--file', `${file  }.part`], { stdio: 'inherit' })
const data = readFileSync(`${file  }.part`)
validateDump(data.toString('utf8'))
writeFileSync(`${file  }.sql`, data, { flag: 'wx' })
console.info('Verified dump:', `${file  }.sql`)
