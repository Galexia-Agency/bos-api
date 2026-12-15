import { integer, text, sqliteTable, index, primaryKey } from 'drizzle-orm/sqlite-core'

const id = () => integer('id').primaryKey({ autoIncrement: true })
const timestamps = () => ({ created_at: text(), updated_at: text() })

export const clients = sqliteTable('clients', {
  id: id(), business_name: text().notNull(), business_shortname: text().notNull().unique(), about: text(), address: text(),
  address_line_1: text(), address_line_2: text(), address_line_3: text(), address_town: text(),
  address_county: text(), address_postcode: text(), address_country: text(), source: text(),
  pandle_id: text(), billing_email: text(), ...timestamps()
})

export const contacts = sqliteTable('contacts', {
  id: id(), client_id: integer().notNull(), f_name: text().notNull(), l_name: text(),
  tel: text(), email: text().notNull(), role: text(), facebook: text(), google_contact_id: text(),
  title: text(), ...timestamps()
}, table => [index('contacts_client').on(table.client_id)])

export const projects = sqliteTable('projects', {
  id: id(), client_id: integer().notNull().references(() => clients.id), name: text().notNull(), status: text().notNull(),
  hosting: text(), php: text(), github_url: text(), drive_url: text(), project_url: text(),
  project_login_url: text(), pandle_id: text(), completion_amount: text(), bb_revenue: text(),
  bb_expenses: text(), viewer: text(), contributor: text(), admin: text().notNull().default(''), enquiry_date: text(),
  start_date: text(), ongoing: integer().notNull().default(0), completion_date: text(), lists: text().default('[]'),
  pandle_income_transactions: text(), pandle_expenses_transactions: text(),
  pandle_income: text(), pandle_expenses: text(), ...timestamps()
}, table => [index('projects_client').on(table.client_id), index('projects_pandle').on(table.pandle_id)])

export const domains = sqliteTable('domains', {
  id: id(), project_id: integer().notNull().references(() => projects.id), location: text().notNull(),
  url: text().notNull(), renewal_date: text(), zone_id: text(), pandle_id: text(), ...timestamps()
}, table => [index('domains_project').on(table.project_id)])

export const products = sqliteTable('products', {
  id: id(), name: text().notNull(), type: text().notNull(), price: text().notNull(), created_at: text().notNull(), updated_at: text().notNull()
})

export const pandleDashboard = sqliteTable('pandleDashboard', {
  month: text().primaryKey(), sales: text().notNull(), expenses: text().notNull(),
  profit_loss: text().notNull(), cash_flow: text().notNull(), updated_at: text().notNull()
})

export const lists = sqliteTable('lists', {
  id: text().primaryKey(), title: text().notNull(), archived: integer().notNull().default(0),
  project_id: integer().notNull().references(() => projects.id)
}, table => [index('lists_project').on(table.project_id)])

export const cards = sqliteTable('cards', {
  id: text().primaryKey(), title: text().notNull(), description: text(), due_date: text(),
  updated_at: text().notNull(), created_at: text().notNull(), updated_by: text().notNull(),
  assignee: text().notNull(), list_id: text().notNull().references(() => lists.id)
}, table => [index('cards_list').on(table.list_id)])

export const chunks = sqliteTable('project_chunks', {
  token: text().notNull(), part: integer().notNull(), data: text().notNull()
}, table => [primaryKey({ columns: [table.token, table.part] })])

export const runs = sqliteTable('job_runs', {
  id: text().primaryKey(), job: text().notNull(), started: integer().notNull(),
  finished: integer(), processed: integer().notNull().default(0),
  status: text().notNull().notNull()
})

export const locks = sqliteTable('locks', {
  job: text().primaryKey(), owner: text().notNull(), expires: integer().notNull()
})

export const contactOps = sqliteTable('contact_operations', {
  key: text().primaryKey(), resource: text(), contact_id: integer(), started: integer().notNull()
})
