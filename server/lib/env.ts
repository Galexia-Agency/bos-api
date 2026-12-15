import type { H3Event } from 'h3'

export interface Bindings {
  DB: D1Database
  BOS_ENV: 'local' | 'staging' | 'production'
  WRITE_ENABLED: string
  ALLOWED_ORIGINS: string
  ACCESS_TEAM_DOMAIN: string
  ACCESS_AUD: string
  GOOGLE_CLIENT_ID: string
  GOOGLE_CLIENT_SECRET: string
  GOOGLE_REFRESH_TOKEN: string
  PANDLE_USERNAME: string
  PANDLE_PASSWORD: string
  PANDLE_COMPANY_ID: string
  PANDLE_COMPANY_INCORPORATION: string
  LOCAL_PUBLIC_JWK?: string
}

export function bindings(event: H3Event): Bindings {
  return event.context.cloudflare.env
}
