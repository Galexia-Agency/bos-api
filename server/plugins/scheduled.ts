import { useDb } from '../lib/db'
import type { Bindings } from '../lib/env'
import { clients } from '../db/schema'
import { daily } from '../lib/jobs'

export default defineNitroPlugin(nitro => {
  nitro.hooks.hook('cloudflare:scheduled', async ({ env, controller }) => {
    const config = env as Bindings
    if (config.BOS_ENV === 'local' && !config.PANDLE_USERNAME) {
      await useDb(config).select({ id: clients.id }).from(clients).limit(1)
      console.info('Scheduled D1 probe passed')

      return
    }
    if (config.WRITE_ENABLED !== 'true') return
    await daily(config, controller.scheduledTime)
  })
})
