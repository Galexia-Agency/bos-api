import { z } from 'zod'
import { sha256 } from '../server/lib/helpers'
import { projectPayloadPrefix } from '../server/lib/chunks'

type Parameter = string | number
export type Query = <Row>(sql: string, params: Parameter[]) => Promise<Row[]>

type Project = { id: number, name: string, client: string | null, status: string }
type Board = Project & { lists: string | null }

const projectFields = 'p.id, p.name, c.business_name AS client, p.status'
const projectTables = 'FROM projects p LEFT JOIN clients c ON c.id = p.client_id'
const nullableText = z.string().nullish()
const card = z.object({
  id: z.string(),
  title: z.string(),
  description: nullableText,
  date: nullableText,
  assignee: nullableText,
  archived: z.boolean().nullish()
})
const board = z.array(z.object({
  id: z.string(),
  title: z.string(),
  archived: z.boolean().nullish(),
  items: z.array(card)
}))
const noMarkup = (text: string) => text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
type Card = { id: string, title: string, description: string, dueDate: string | null, assignee: string | null, archived: boolean }
type List = { id: string, title: string, archived: boolean }
type Entry = { list: List, card: Card | null }

async function readLists(query: Query, project: Board) {
  let json = project.lists || '[]'
  if (json.startsWith(projectPayloadPrefix)) {
    const token = json
    const pieces = await query<{ data: string }>('SELECT data FROM project_chunks WHERE token = ? ORDER BY part', [token])
    json = pieces.map(piece => piece.data).join('')
    if (projectPayloadPrefix + await sha256(json) !== token) throw new Error('Incomplete board payload')
  }

  return board.parse(JSON.parse(json))
}

async function boardEntries(query: Query, project: Board, includeArchived: boolean) {
  const lists = await readLists(query, project)

  return lists.filter(list => includeArchived || !list.archived).flatMap<Entry>(list => {
    const fields = { id: list.id, title: list.title, archived: list.archived === true }
    const cards = list.items.filter(item => includeArchived || !item.archived)

    return cards.length ? cards.map(item => ({
      list: fields,
      card: {
        id: item.id,
        title: item.title,
        description: item.description ? noMarkup(item.description) : '',
        dueDate: item.date || null,
        assignee: item.assignee || null,
        archived: item.archived === true
      }
    })) : [{ list: fields, card: null }]
  })
}

function preview(card: Card) {
  const maxLength = 1200

  return { ...card, description: card.description.slice(0, maxLength), descriptionTruncated: card.description.length > maxLength }
}

function summary({ id, name, client, status }: Project): Project {
  return { id, name, client, status }
}

export async function searchProjects(query: Query, text: string, after: number, limit: number) {
  const rows = await query<Project>(
    `SELECT ${projectFields} ${projectTables}
     WHERE p.id > ? AND (instr(lower(p.name), lower(?)) > 0 OR instr(lower(coalesce(c.business_name, '')), lower(?)) > 0)
     ORDER BY p.id LIMIT ?`,
    [after, text, text, limit + 1]
  )
  const projects = rows.slice(0, limit)

  return { projects, nextAfter: rows.length > limit ? projects.at(-1)!.id : null }
}

export async function getProjectCards(query: Query, projectId: number, offset: number, limit: number, includeArchived: boolean) {
  const [project] = await query<Board>(`SELECT ${projectFields}, p.lists ${projectTables} WHERE p.id = ?`, [projectId])
  if (!project) return { project: null, lists: [], nextOffset: null }
  const entries = await boardEntries(query, project, includeArchived)
  const groups = new Map<string, List & { cards: ReturnType<typeof preview>[] }>()
  for (const entry of entries.slice(offset, offset + limit)) {
    const list = groups.get(entry.list.id) ?? { ...entry.list, cards: [] }
    if (entry.card) list.cards.push(preview(entry.card))
    groups.set(entry.list.id, list)
  }

  return { project: summary(project), lists: [...groups.values()], nextOffset: offset + limit < entries.length ? offset + limit : null }
}

export async function searchCards(query: Query, text: string, limit: number, includeArchived: boolean, startProjectId: number, startOffset: number) {
  const terms = text.toLowerCase().split(/\s+/).filter(Boolean)
  let projectId = startProjectId
  let offset = startOffset
  const cards = []
  const batchSize = 8
  const batchesPerRequest = 4
  // Bound D1 reads, including when a search has few or no matches.
  for (let batch = 0; batch < batchesPerRequest; batch++) {
    const projects = await query<Board>(
      `SELECT ${projectFields}, p.lists ${projectTables} WHERE p.id >= ? ORDER BY p.id LIMIT ?`, [projectId, batchSize]
    )
    for (const project of projects) {
      const entries = await boardEntries(query, project, includeArchived)
      for (let index = project.id === projectId ? offset : 0; index < entries.length; index++) {
        const { list, card } = entries[index]!
        if (!card) continue
        const haystack = [card.title, card.description, card.assignee, list.title, project.name, project.client].join(' ').toLowerCase()
        if (!terms.every(term => haystack.includes(term))) continue
        if (cards.length === limit) {
          return { cards, next: { projectId: project.id, offset: index } }
        }
        cards.push({ project: summary(project), list, card: preview(card) })
      }
      projectId = project.id + 1
      offset = 0
    }
    if (projects.length < batchSize) return { cards, next: null }
  }

  return { cards, next: { projectId, offset } }
}
