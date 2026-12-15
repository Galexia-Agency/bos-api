import { eq } from 'drizzle-orm'
import { projects } from '../../db/schema'
import { useDb } from '../../lib/db'
import { bindings } from '../../lib/env'
import { expand } from '../../lib/chunks'
import { positiveId } from '../../lib/inputs'

export default defineEventHandler(async event => {
  const parsed = positiveId.safeParse(getQuery(event).id)
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Missing project ID' })
  const id = parsed.data
  const db = useDb(bindings(event))
  const read = () => db.select().from(projects).where(eq(projects.id, id)).get()
  const first = await read()
  if (!first) throw createError({ statusCode: 404, statusMessage: 'Unknown project' })
  setHeader(event, 'Content-Type', 'text/event-stream')
  setHeader(event, 'Cache-Control', 'private, no-store, no-transform')
  const encoder = new TextEncoder()
  let timer: ReturnType<typeof setTimeout>
  let stopped = false
  let previous: string | null | undefined
  const stop = () => {
    stopped = true
    clearTimeout(timer)
  }
  event.node.res.once('close', stop)
  const stream = new ReadableStream({
    start(controller) {
      async function poll(row?: typeof projects.$inferSelect) {
        if (stopped) return
        try {
          if (!row) {
            const check = await db.select({ at: projects.updated_at }).from(projects).where(eq(projects.id, id)).get()
            if (!check) {
              stop()
              controller.close()

              return
            }
            if (check.at !== previous) row = await read()
          }
          let message = ': heartbeat\n\n'
          if (row) {
            previous = row.updated_at
            message = `event: ${id}\nid: ${crypto.randomUUID()}\ndata: ${JSON.stringify(await expand(db, [row]))}\n\n`
          }
          if (stopped) return
          controller.enqueue(encoder.encode(message))
          timer = setTimeout(() => poll(), 10000)
        } catch {
          stop()
          controller.error(new Error('Stream interrupted'))
        }
      }

      return poll(first)
    },
    cancel: stop
  })

  return sendStream(event, stream)
})
