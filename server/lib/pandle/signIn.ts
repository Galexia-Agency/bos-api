import type { Bindings } from '../env'
import { upstream } from '../helpers'

const endpoint = 'https://my.pandle.com/api/v1'

export class PandleNotFound extends Error {}

async function request(path: string, init: RequestInit) {
  for (let n = 0; n < 3; n++) {
    const response = await fetch(endpoint + path, { ...init, redirect: 'error', signal: AbortSignal.timeout(15000) }).catch(() => null)
    if (response?.ok) return response
    if (response) {
      await response.body?.cancel()
      if (response.status === 404) throw new PandleNotFound()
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
    method: 'POST', headers,
    body: new URLSearchParams({ email: env.PANDLE_USERNAME, password: env.PANDLE_PASSWORD })
  })
  await res.body?.cancel()
  for (const key of ['access-token', 'client', 'uid']) {
    const value = res.headers.get(key)
    if (!value) throw upstream()
    headers.set(key, value)
  }

  return async path => {
    const result = await request(`/companies/${  encodeURIComponent(env.PANDLE_COMPANY_ID)  }${path}`, { headers })

    return result.json()
  }
}
