import { and, eq, isNull, sql } from 'drizzle-orm'
import { createError, setResponseStatus, type H3Event } from 'h3'
import { clients, contacts, contactOps, domains, products, projects } from '../db/schema'
import { expand, pack } from './chunks'
import { useDb } from './db'
import { bindings } from './env'
import { syncContact } from './google/contacts'
import { timestamp } from './helpers'
import { input, type ContactInput, type Entity } from './inputs'
import { withLock } from './locks'

const tables = { clients, contacts, domains, products, projects, lists: projects }

export function mutation(entity: Entity) {
  return async (event: H3Event) => {
    const env = bindings(event)
    const db = useDb(env)
    const table = tables[entity]
    const request = await input(event, entity)
    const { id, updated_at: expected, force, ...fields } = request
    const insert = event.method === 'PUT'

    async function save() {
      const current = insert ? undefined : await db.select().from(table).where(eq(table.id, id!)).get()
      if (!insert && !current) throw createError({ statusCode: 404, statusMessage: 'Record not found' })
      const conflict = async () => {
        const rows = await db.select().from(table).where(eq(table.id, id!))
        setResponseStatus(event, 429)

        return table === projects ? expand(db, rows as (typeof projects.$inferSelect)[]) : rows
      }
      if (current && !force && expected && current.updated_at && expected !== current.updated_at) return conflict()
      const changes: Record<string, string | number | null> = {}
      for (const [key, value] of Object.entries(fields)) {
        if (!insert && (key === 'client_id' || key === 'project_id')) continue
        if (entity === 'contacts' && (key === 'org' || key === 'address')) continue
        changes[key === 'renewal' ? 'renewal_date' : key] = value as string | number | null
      }
      if ('renewal' in fields && fields.renewal !== undefined) changes.renewal_date = fields.renewal
      if (entity === 'lists' && typeof changes.lists === 'string') changes.lists = await pack(db, changes.lists)
      let operation: string | undefined
      if (entity === 'contacts') {
        const prior = current as typeof contacts.$inferSelect | undefined
        const clientId = prior?.client_id ?? Number(changes.client_id)
        if (!clientId) throw createError({ statusCode: 400, statusMessage: 'Missing client' })
        const client = await db.select().from(clients).where(eq(clients.id, clientId)).get()
        if (!client) throw createError({ statusCode: 400, statusMessage: 'Unknown client' })
        const contact = { org: client.business_name, address: client.address, ...prior, ...request, client_id: clientId } as ContactInput
        const result = await syncContact(db, env, contact, prior?.google_contact_id)
        if (insert && result.existing) return db.select().from(contacts).orderBy(contacts.id)
        operation = result.key
        changes.google_contact_id = result.resource
      }
      changes.updated_at = timestamp(current?.updated_at)
      if (insert) {
        changes.created_at = changes.updated_at
        const statement = db.insert(table).values(changes as typeof table.$inferInsert)
        if (operation) {
          await db.batch([statement, db.update(contactOps).set({ contact_id: sql`last_insert_rowid()` }).where(eq(contactOps.key, operation))])
        } else await statement
        const rows = await db.select().from(table).orderBy(table.id)

        return table === projects ? expand(db, rows as (typeof projects.$inferSelect)[]) : rows
      }

      const version = current!.updated_at
      const match = version === null ? isNull(table.updated_at) : eq(table.updated_at, version)
      const rows = await db.update(table).set(changes).where(and(eq(table.id, id!), match)).returning()
      if (!rows.length) return conflict()
      if (operation) await db.update(contactOps).set({ contact_id: id }).where(eq(contactOps.key, operation))

      return table === projects ? expand(db, rows as (typeof projects.$inferSelect)[]) : rows
    }

    return entity === 'contacts' ? withLock(db, 'google', save, 120000) : save()
  }
}
