import { projectProfitLoss } from '../../lib/pandle/projectProfitLoss'
import type { Task } from '../../lib/jobs'

export const refreshProjects: Task = ({ db, api, progress }) => projectProfitLoss(db, api, progress)
