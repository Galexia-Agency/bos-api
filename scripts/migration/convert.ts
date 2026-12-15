import type { DatabaseSync } from 'node:sqlite'
import { Decimal } from 'decimal.js'
import { largeFields, splitPayload } from '../../server/lib/chunks'
import { sha256 } from '../../server/lib/helpers'
import { names, type Dataset, type Row, type Table } from './source'

const literal = (value: Row[string]) => {
  if (value === null) return 'NULL'
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value)
  if (typeof value !== 'string') throw new Error('Unexpected source value')

  return `CAST(X'${  Buffer.from(value).toString('hex')  }' AS TEXT)`
}

function insert(table: string, row: Row, ignore = false) {
  const columns = Object.keys(row)
  const values = columns.map(c => literal(row[c]!))

  return `INSERT ${ignore ? 'OR IGNORE ' : ''}INTO "${table}" (${columns.map(c => `"${  c  }"`).join(',')}) VALUES (${values.join(',')});`
}

export async function convert(source: Dataset) {
  const statements: string[] = []
  for (const name of names) {
    for (const original of source.records[name]) {
      const row = { ...original }
      const updates: string[] = []
      if (name === 'projects') {
        for (const field of largeFields) {
          const data = row[field]
          if (!data || typeof data !== 'string') continue
          JSON.parse(data)
          const { value, parts } = await splitPayload(data)
          for (const part of parts) statements.push(insert('project_chunks', part, true))
          if (Buffer.byteLength(value) <= 10000) {
            row[field] = value
            continue
          }
          row[field] = ''
          const bytes = Buffer.from(value)
          for (let i = 0; i < bytes.length;) {
            let end = Math.min(i + 40000, bytes.length)
            while (end < bytes.length && (bytes[end]! & 192) === 128) end--
            updates.push(`UPDATE projects SET "${field}"="${field}" || ${literal(bytes.subarray(i, end).toString())} WHERE id=${literal(row.id!)};`)
            i = end
          }
        }
      }
      statements.push(insert(name, row), ...updates)
    }
    const seq = source.sequences[name]
    if (seq !== undefined) {
      statements.push(`INSERT INTO sqlite_sequence(name,seq) SELECT '${name}',${literal(seq)} WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name='${name}');`)
      statements.push(`UPDATE sqlite_sequence SET seq=${literal(seq)} WHERE name='${name}';`)
    }
  }
  if (statements.some(s => Buffer.byteLength(s) > 99000)) throw new Error('Oversize SQL statement')

  return statements.join('\n')
}

const money: Partial<Record<Table, string[]>> = {
  products: ['price'], projects: ['bb_revenue', 'bb_expenses', 'completion_amount', 'pandle_income', 'pandle_expenses'],
  pandleDashboard: ['profit_loss', 'cash_flow', 'expenses', 'sales']
}

export async function verify(source: Dataset, db: DatabaseSync) {
  if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Foreign key violation')
  for (const name of names) {
    const actual = db.prepare(`SELECT * FROM "${name}"`).all() as Row[]
    const expected = source.records[name]
    if (actual.length !== expected.length) throw new Error(`Row count mismatch: ${  name}`)
    if (name === 'projects') {
      for (const row of actual) {
        for (const f of largeFields) {
          const value = row[f]
          if (typeof value !== 'string' || !value) continue
          if (value.startsWith('bos:sha256:')) {
            row[f] = db.prepare('SELECT data FROM project_chunks WHERE token=? ORDER BY part').all(value).map(p => p.data).join('')
          }
          JSON.parse(String(row[f]))
        }
      }
    }
    const canonical = (rows: Row[]) => rows.map(row => JSON.stringify(row, Object.keys(row).sort())).sort().join('\n')
    const hash = await sha256(canonical(actual))
    if (hash !== await sha256(canonical(expected))) throw new Error(`Row checksum mismatch: ${  name}`)
    for (const field of money[name] ?? []) {
      const sum = (rows: Row[]) => rows.reduce((sum, row) => sum.plus(row[field] || 0), new Decimal(0))
      if (!sum(actual).equals(sum(expected))) throw new Error(`Financial total mismatch: ${  field}`)
    }
    if (source.sequences[name] !== undefined && db.prepare('SELECT seq FROM sqlite_sequence WHERE name=?').get(name)?.seq !== source.sequences[name]) {
      throw new Error(`Sequence mismatch: ${  name}`)
    }
    console.info(name, actual.length, 'verified')
  }
  const orphans = db.prepare('SELECT count(*) AS n FROM contacts LEFT JOIN clients ON contacts.client_id=clients.id WHERE clients.id IS NULL').get()!.n
  console.info('Existing unmatched contact references:', orphans)
}
