import { expand } from '../lib/chunks'
import { clients, contacts, domains, projects, products, pandleDashboard } from '../db/schema'
import { useDb } from '../lib/db'
import { bindings } from '../lib/env'

export default defineEventHandler(async event => {
  const db = useDb(bindings(event))
  const data = await db.batch([
    db.select().from(clients).orderBy(clients.id),
    db.select().from(contacts).orderBy(contacts.id),
    db.select().from(domains).orderBy(domains.id),
    db.select().from(projects).orderBy(projects.id),
    db.select().from(products).orderBy(products.id),
    db.select().from(pandleDashboard).orderBy(pandleDashboard.month)
  ])
  await expand(db, data[3])

  return data
})
