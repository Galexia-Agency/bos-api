import { createLocalJWKSet, createRemoteJWKSet, jwtVerify } from 'jose'
import { createError, getHeader, setHeader, setResponseStatus, type H3Event } from 'h3'
import type { Bindings } from './env'

const keys = new Map<string, ReturnType<typeof createRemoteJWKSet>>()
const allowedMethods = 'GET, POST, PUT, OPTIONS'

export async function authorize(event: H3Event, env: Bindings) {
  const origin = getHeader(event, 'origin')
  setHeader(event, 'Cache-Control', 'private, no-store')
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  setHeader(event, 'Vary', 'Origin')
  if (!origin || origin === 'null' || !env.ALLOWED_ORIGINS?.split(',').map(o => o.trim()).includes(origin)) {
    throw createError({ statusCode: 403, statusMessage: 'Origin denied' })
  }
  setHeader(event, 'Access-Control-Allow-Origin', origin)
  setHeader(event, 'Access-Control-Allow-Credentials', 'true')
  if (event.method === 'OPTIONS') {
    setHeader(event, 'Access-Control-Allow-Methods', allowedMethods)
    setHeader(event, 'Access-Control-Allow-Headers', 'Authorization, Origin, X-Requested-With, Content-Type, Accept, access-token, client, uid, Cache-Control, Last-Event-ID, CF-Access-Jwt-Assertion')
    setResponseStatus(event, 204)

    return ''
  }
  const token = getHeader(event, 'cf-access-jwt-assertion')
  if (!token || !env.ACCESS_AUD || !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.ACCESS_TEAM_DOMAIN)) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`
  try {
    if (!keys.has(issuer)) keys.set(issuer, createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer)))
    const jwks = env.BOS_ENV === 'local' && env.LOCAL_PUBLIC_JWK
      ? createLocalJWKSet({ keys: [JSON.parse(env.LOCAL_PUBLIC_JWK)] })
      : keys.get(issuer)!
    await jwtVerify(token, jwks, { issuer, audience: env.ACCESS_AUD, algorithms: ['RS256'], requiredClaims: ['exp', 'sub'] })
  } catch {
    throw createError({ statusCode: 401, statusMessage: 'Invalid Access token' })
  }
  if (env.WRITE_ENABLED !== 'true' && (event.method !== 'GET' || !['/get', '/projects/sse'].includes(event.path.split('?')[0]!))) {
    throw createError({ statusCode: 503, statusMessage: 'Read-only mode' })
  }
}
