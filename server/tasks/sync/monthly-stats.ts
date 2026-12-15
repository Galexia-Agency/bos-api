import { monthlyStats } from '../../lib/pandle/monthlyStats'
import type { Task } from '../../lib/jobs'

export const refreshMonthly: Task = ({ db, api, env, force, progress }) =>
  monthlyStats(db, api, env.PANDLE_COMPANY_INCORPORATION, force, progress)
