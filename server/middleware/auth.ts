import { authorize } from '../lib/auth'
import { bindings } from '../lib/env'

export default defineEventHandler(event => authorize(event, bindings(event)))
