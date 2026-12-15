import { z } from 'zod'
import { createError, readBody, type H3Event } from 'h3'

export const positiveId = z.coerce.number().int().positive().safe()
const text = z.string().nullable().optional()
const money = z.union([z.number().finite(), z.string().regex(/^-?\d+(\.\d+)?$/)]).transform(String).nullable().optional()
const pandleId = z.union([z.string(), positiveId]).transform(String).nullish()
const reference = z.preprocess(v => v === '' ? null : v, positiveId.nullish())
const base = z.object({ id: positiveId.nullish(), updated_at: text, force: z.boolean().optional() })
const schemas = {
  clients: base.extend({
    business_name: text, business_shortname: text, about: text, address: text, address_line_1: text,
    address_line_2: text, address_line_3: text, address_town: text, address_county: text,
    address_postcode: text, address_country: text, source: text, pandle_id: pandleId, billing_email: text
  }),
  products: base.extend({ name: text, type: text, price: money }),
  domains: base.extend({ project_id: reference, location: text, url: text, renewal: text, renewal_date: text, pandle_id: pandleId, zone_id: text }),
  contacts: base.extend({
    client_id: reference, f_name: text, l_name: text, tel: text, email: text, role: text, facebook: text,
    title: text, org: text, address: z.union([z.string(), z.record(z.string(), z.unknown())]).nullish()
  }),
  projects: base.extend({
    client_id: reference, name: text, status: text, hosting: text, php: text, github_url: text,
    drive_url: text, project_url: text, project_login_url: text, pandle_id: pandleId,
    completion_amount: money, bb_revenue: money, bb_expenses: money, viewer: text, contributor: text,
    admin: text, enquiry_date: text, start_date: text, completion_date: text,
    ongoing: z.union([z.boolean(), z.literal(0), z.literal(1)]).transform(Number).nullish()
  }),
  lists: base.extend({ lists: z.string().refine(s => {
    try { return Array.isArray(JSON.parse(s)) } catch { return false }
  }) })
}

export type Entity = keyof typeof schemas
export type ContactInput = z.infer<typeof schemas.contacts>

export async function input(event: H3Event, entity: Entity) {
  const data = schemas[entity].safeParse(await readBody(event))
  if (!data.success || (event.method === 'POST' && !data.data.id)
    || !Object.keys(data.data).some(key => !['id', 'force', 'updated_at', 'org', 'address'].includes(key))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request body' })
  }

  if (event.method === 'PUT') {
    const required: Record<Entity, string[]> = {
      clients: ['business_name', 'business_shortname'], contacts: ['client_id', 'f_name', 'email'],
      projects: ['client_id', 'name', 'status'], products: ['name', 'type', 'price'],
      domains: ['project_id', 'location', 'url'], lists: []
    }
    if (required[entity].some(field => (data.data as Record<string, unknown>)[field] == null)) {
      throw createError({ statusCode: 400, statusMessage: 'Missing required fields' })
    }
  }

  return data.data
}
