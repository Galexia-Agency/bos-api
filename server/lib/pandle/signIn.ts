import type { Bindings } from '../env'
import { upstream } from '../helpers'

const endpoint = 'https://my.pandle.com/api/v1'

export class PandleNotFound extends Error {}

async function request(path: string, init: RequestInit) {
  const operation = path === '/auth/sign_in' ? 'sign-in' : 'report'
  for (let n = 0; n < 3; n++) {
    const response = await fetch(endpoint + path, {
      ...init, redirect: 'manual', signal: AbortSignal.timeout(15000)
    }).catch((error: unknown) => {
      console.warn({
        event: 'pandle-fetch-failure', operation, attempt: n + 1,
        errorType: error instanceof Error ? error.name : 'Unknown'
      })

      return null
    })
    if (response?.ok) return response
    if (response) {
      await response.body?.cancel()
      if (response.status === 404) throw new PandleNotFound()
      console.warn({ event: 'pandle-http-failure', operation, status: response.status, attempt: n + 1 })
      if (response.status < 500 && response.status !== 429) break
    }
    if (n < 2) await new Promise(resolve => setTimeout(resolve, 350 * (2 ** n)))
  }
  throw upstream()
}

export type Pandle = (path: string) => Promise<unknown>

export async function signIn(env: Bindings): Promise<Pandle> {
  if (!env.PANDLE_USERNAME || !env.PANDLE_PASSWORD || !env.PANDLE_COMPANY_ID) throw upstream()
  const headers = new Headers({ Accept: 'application/json', Origin: 'https://api.galexia.agency' })
  const res = await request('/auth/sign_in', {
    method: 'POST',
    headers: new Headers({ ...Object.fromEntries(headers), 'Content-Type': 'application/x-www-form-urlencoded' }),
    body: new URLSearchParams({ email: env.PANDLE_USERNAME, password: env.PANDLE_PASSWORD }).toString()
  })
  await res.body?.cancel()
  for (const key of ['access-token', 'client', 'uid']) {
    const value = res.headers.get(key)
    if (!value) {
      console.warn({ event: 'pandle-sign-in-header-missing', header: key })
      throw upstream()
    }
    headers.set(key, value)
  }

  return async path => {
    const result = await request(`/companies/${  encodeURIComponent(env.PANDLE_COMPANY_ID)  }${path}`, { headers })

    return result.json()
  }
}
