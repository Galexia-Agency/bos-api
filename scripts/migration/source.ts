import { execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { getTableColumns } from 'drizzle-orm'
import { clients, contacts, projects, products, domains, lists, cards, pandleDashboard } from '../../server/db/schema'

export const tables = { clients, projects, contacts, domains, products, lists, cards, pandleDashboard }
export type Table = keyof typeof tables
export const names = Object.keys(tables) as Table[]
export type Row = Record<string, string | number | null>
export interface Dataset {
  records: Record<Table, Row[]>
  sequences: Record<string, number>
}

export function validateDump(data: string) {
  if (!/^-- (MariaDB|MySQL) dump/m.test(data) || !/-- Dump completed on [^\n]+\s*$/.test(data)) {
    throw new Error('Incomplete dump or login HTML')
  }
  const found = [...data.matchAll(/^CREATE TABLE `(\w+)`/gm)].map(m => m[1]!)
  if (found.length !== names.length || !names.every(name => found.includes(name))) throw new Error('Source table inventory changed')
}

function docker(args: string[], input?: Buffer) {
  const result = execFileSync('docker', args, { input, maxBuffer: 256 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })

  return result.toString('utf8').trimEnd()
}

export async function restore(dump: Buffer): Promise<Dataset> {
  validateDump(dump.toString('utf8'))
  const container = docker(['run', '--rm', '-d', '--network', 'none', '--tmpfs', '/var/lib/mysql:rw,size=512m',
    '-e', 'MARIADB_ALLOW_EMPTY_ROOT_PASSWORD=1', '-e', 'MARIADB_DATABASE=bos',
    'mariadb:10.11.14', '--skip-networking'])
  if (!/^[a-f0-9]{64}$/.test(container)) throw new Error('Invalid temporary database handle')
  const client = ['exec', '-i', container, 'mariadb', '--binary-mode', '--default-character-set=utf8mb4', '-BNr', 'bos']
  const query = (sql: string) => docker([...client, '-e', sql]).split('\n').filter(Boolean)
  try {
    for (let n = 0; n < 90; n++) {
      try {
        if (docker(['exec', container, 'cat', '/proc/1/comm']) === 'mariadbd' && query('SELECT 1')[0] === '1') break
      } catch { /* MariaDB is initialising */ }
      await delay(1000)
    }
    docker(client, dump)
    const records = {} as Dataset['records']
    const sequences: Record<string, number> = {}
    for (const name of names) {
      const columns = Object.keys(getTableColumns(tables[name]))
      const source = query(`SHOW COLUMNS FROM \`${  name  }\``).map(s => s.split('\t')[0]!)
      if (columns.sort().join() !== source.sort().join()) throw new Error(`Schema mismatch in ${  name}`)
      const fields = columns.map(c => `'${c}', \`${c}\``).join(',')
      records[name] = query(`SET time_zone='+00:00'; SELECT JSON_OBJECT(${fields}) FROM \`${name}\``).map(line => JSON.parse(line))
    }
    for (const row of query('SELECT TABLE_NAME,AUTO_INCREMENT FROM information_schema.tables WHERE TABLE_SCHEMA=DATABASE() AND AUTO_INCREMENT IS NOT NULL')) {
      const [name, next] = row.split('\t')
      sequences[name!] = Number(next) - 1
    }

    return { records, sequences }
  } finally {
    docker(['stop', '--time', '5', container])
  }
}
