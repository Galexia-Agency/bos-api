import { drizzle } from 'drizzle-orm/d1'
import * as schema from '../db/schema'

export function useDb(env: Pick<Env, 'DB'>) {
  return drizzle(env.DB, { schema })
}

export type Db = ReturnType<typeof useDb>
