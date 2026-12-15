import { bindings } from '../lib/env'
import { refresh } from '../lib/jobs'

export default defineEventHandler(async event => {
  await refresh(bindings(event), 'sync:project-profit-loss')

  return ''
})
