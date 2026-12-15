import { eq } from 'drizzle-orm'
import { createError } from 'h3'
import { z } from 'zod'
import { contactOps } from '../../db/schema'
import type { Db } from '../db'
import type { ContactInput } from '../inputs'
import type { Bindings } from '../env'
import { sha256, upstream } from '../helpers'

const record = z.object({
  resourceName: z.string().regex(/^people\/[\w-]+$/),
  metadata: z.object({ sources: z.array(z.looseObject({ etag: z.string().optional() })) }).optional()
}).passthrough()

async function accessToken(env: Bindings) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REFRESH_TOKEN) throw upstream()
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token', client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: env.GOOGLE_REFRESH_TOKEN
    }).toString(),
    signal: AbortSignal.timeout(10000)
  })
  if (!res.ok) throw upstream()

  return z.object({ access_token: z.string().min(1) }).parse(await res.json()).access_token
}

function values(value?: string | null) {
  return value?.split(',').map(s => s.trim()).filter(Boolean).map(value => ({ value })) ?? []
}

function fields(input: ContactInput) {
  const props: Record<string, unknown> = {
    names: [{ givenName: input.f_name ?? '', familyName: input.l_name ?? '' }],
    emailAddresses: values(input.email), phoneNumbers: values(input.tel)
  }
  if (input.org !== undefined) props.organizations = [{ name: input.org, title: input.role }]
  const address = typeof input.address === 'string' && input.address ? JSON.parse(input.address) : input.address
  if (address) {
    props.addresses = [{
      type: 'work', streetAddress: address.line1,
      extendedAddress: [address.line2, address.line3].filter(Boolean).join(' '),
      city: address.town, postalCode: address.postcode, country: address.country
    }]
  }

  return props
}

export async function syncContact(db: Db, env: Bindings, input: ContactInput, current?: string | null) {
  const body = fields(input)
  const key = await sha256(JSON.stringify([input.id, input.client_id, body]))
  const root = 'https://people.googleapis.com/v1/'
  const headers = { Authorization: `Bearer ${  await accessToken(env)}`, 'Content-Type': 'application/json' }
  if (current) {
    if (!/^people\/[\w-]+$/.test(current)) throw upstream()
    const url = root + current
    const select = Object.keys(body).join(',')
    const read = await fetch(`${url  }?personFields=metadata,${  select}`, { headers, signal: AbortSignal.timeout(10000) })
    if (read.ok) {
      const person = record.parse(await read.json())
      if (!person.metadata?.sources.some(source => source.etag)) throw upstream()
      const res = await fetch(`${url  }:updateContact?updatePersonFields=${  select}`, {
        method: 'PATCH', headers, body: JSON.stringify({ ...body, metadata: person.metadata }),
        signal: AbortSignal.timeout(10000)
      })
      if (!res.ok) throw upstream()

      return { resource: record.parse(await res.json()).resourceName }
    }
    if (read.status !== 404) throw upstream()
  }
  // Persist intent before a non-idempotent request. An ambiguous timeout needs reconciliation.
  const pending = await db.select().from(contactOps).where(eq(contactOps.key, key)).get()
  if (pending?.resource) return { resource: pending.resource, key, existing: pending.contact_id }
  if (pending) throw createError({ statusCode: 409, statusMessage: 'Google contact requires reconciliation' })
  await db.insert(contactOps).values({ key, started: Date.now() })
  const res = await fetch(`${root  }people:createContact`, {
    method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10000)
  })
  if (!res.ok) {
    if ([400, 401, 403, 429].includes(res.status)) await db.delete(contactOps).where(eq(contactOps.key, key))
    throw upstream()
  }
  const resource = record.parse(await res.json()).resourceName
  await db.update(contactOps).set({ resource }).where(eq(contactOps.key, key))

  return { resource, key }
}
