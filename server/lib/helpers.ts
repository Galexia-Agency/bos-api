import { createError } from 'h3'

export function timestamp(previous?: string | null) {
  const last = previous ? Date.parse(`${previous.replace(' ', 'T')}Z`) : 0

  return new Date(Math.max(Date.now(), (last || 0) + 1)).toISOString().replace('T', ' ').slice(0, -1)
}

export async function sha256(value: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))

  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
}

export async function batches<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  let failures = 0
  for (let i = 0; i < items.length; i += size) {
    const results = await Promise.allSettled(items.slice(i, i + size).map(fn))
    failures += results.filter(r => r.status === 'rejected').length
  }
  if (failures) throw createError({ statusCode: 502, statusMessage: 'Incomplete upstream refresh' })
}

export function upstream() {
  return createError({ statusCode: 502, statusMessage: 'Upstream service failed' })
}
