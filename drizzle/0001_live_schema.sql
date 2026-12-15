CREATE TABLE `cards` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`due_date` text,
	`updated_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_by` text NOT NULL,
	`assignee` text NOT NULL,
	`list_id` text NOT NULL,
	FOREIGN KEY (`list_id`) REFERENCES `lists`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `cards_list` ON `cards` (`list_id`);--> statement-breakpoint
CREATE TABLE `lists` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL,
	`project_id` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `lists_project` ON `lists` (`project_id`);--> statement-breakpoint
PRAGMA defer_foreign_keys=ON;--> statement-breakpoint
CREATE TABLE `__new_domains` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`project_id` integer NOT NULL,
	`location` text NOT NULL,
	`url` text NOT NULL,
	`renewal_date` text,
	`zone_id` text,
	`pandle_id` text,
	`created_at` text,
	`updated_at` text,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_domains`("id", "project_id", "location", "url", "renewal_date", "zone_id", "pandle_id", "created_at", "updated_at") SELECT "id", "project_id", "location", "url", "renewal", NULL, NULL, "created_at", "updated_at" FROM `domains`;--> statement-breakpoint
DROP TABLE `domains`;--> statement-breakpoint
ALTER TABLE `__new_domains` RENAME TO `domains`;--> statement-breakpoint

CREATE INDEX `domains_project` ON `domains` (`project_id`);--> statement-breakpoint
CREATE TABLE `__new_pandleDashboard` (
	`month` text PRIMARY KEY NOT NULL,
	`sales` text NOT NULL,
	`expenses` text NOT NULL,
	`profit_loss` text NOT NULL,
	`cash_flow` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_pandleDashboard`("month", "sales", "expenses", "profit_loss", "cash_flow", "updated_at") SELECT "month", "sales", "expenses", "profit_loss", "cash_flow", "updated_at" FROM `pandleDashboard`;--> statement-breakpoint
DROP TABLE `pandleDashboard`;--> statement-breakpoint
ALTER TABLE `__new_pandleDashboard` RENAME TO `pandleDashboard`;--> statement-breakpoint
CREATE TABLE `__new_clients` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`business_name` text NOT NULL,
	`business_shortname` text COLLATE NOCASE NOT NULL,
	`about` text,
	`address` text,
	`address_line_1` text,
	`address_line_2` text,
	`address_line_3` text,
	`address_town` text,
	`address_county` text,
	`address_postcode` text,
	`address_country` text,
	`source` text,
	`pandle_id` text,
	`billing_email` text,
	`created_at` text,
	`updated_at` text
);
--> statement-breakpoint
INSERT INTO `__new_clients`("id", "business_name", "business_shortname", "about", "address", "address_line_1", "address_line_2", "address_line_3", "address_town", "address_county", "address_postcode", "address_country", "source", "pandle_id", "billing_email", "created_at", "updated_at") SELECT "id", "business_name", "business_shortname", "about", "address", "address_line_1", "address_line_2", "address_line_3", "address_town", "address_county", "address_postcode", "address_country", "source", "pandle_id", "billing_email", "created_at", "updated_at" FROM `clients`;--> statement-breakpoint
DROP TABLE `clients`;--> statement-breakpoint
ALTER TABLE `__new_clients` RENAME TO `clients`;--> statement-breakpoint
CREATE UNIQUE INDEX `clients_business_shortname_unique` ON `clients` (`business_shortname`);--> statement-breakpoint
CREATE TABLE `__new_contacts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`client_id` integer NOT NULL,
	`f_name` text NOT NULL,
	`l_name` text,
	`tel` text,
	`email` text NOT NULL,
	`role` text,
	`facebook` text,
	`google_contact_id` text,
	`title` text,
	`created_at` text,
	`updated_at` text,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_contacts`("id", "client_id", "f_name", "l_name", "tel", "email", "role", "facebook", "google_contact_id", "title", "created_at", "updated_at") SELECT "id", "client_id", "f_name", "l_name", "tel", "email", "role", "facebook", "google_contact_id", "title", "created_at", "updated_at" FROM `contacts`;--> statement-breakpoint
DROP TABLE `contacts`;--> statement-breakpoint
ALTER TABLE `__new_contacts` RENAME TO `contacts`;--> statement-breakpoint
CREATE INDEX `contacts_client` ON `contacts` (`client_id`);--> statement-breakpoint
CREATE TABLE `__new_products` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`price` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_products`("id", "name", "type", "price", "created_at", "updated_at") SELECT "id", "name", "type", "price", "created_at", "updated_at" FROM `products`;--> statement-breakpoint
DROP TABLE `products`;--> statement-breakpoint
ALTER TABLE `__new_products` RENAME TO `products`;--> statement-breakpoint
CREATE TABLE `__new_projects` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`client_id` integer NOT NULL,
	`name` text NOT NULL,
	`status` text NOT NULL,
	`hosting` text,
	`php` text,
	`github_url` text,
	`drive_url` text,
	`project_url` text,
	`project_login_url` text,
	`pandle_id` text,
	`completion_amount` text,
	`bb_revenue` text,
	`bb_expenses` text,
	`viewer` text,
	`contributor` text,
	`admin` text DEFAULT '' NOT NULL,
	`enquiry_date` text,
	`start_date` text,
	`ongoing` integer DEFAULT 0 NOT NULL,
	`completion_date` text,
	`lists` text DEFAULT '[]',
	`pandle_income_transactions` text,
	`pandle_expenses_transactions` text,
	`pandle_income` text,
	`pandle_expenses` text,
	`created_at` text,
	`updated_at` text,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_projects`("id", "client_id", "name", "status", "hosting", "php", "github_url", "drive_url", "project_url", "project_login_url", "pandle_id", "completion_amount", "bb_revenue", "bb_expenses", "viewer", "contributor", "admin", "enquiry_date", "start_date", "ongoing", "completion_date", "lists", "pandle_income_transactions", "pandle_expenses_transactions", "pandle_income", "pandle_expenses", "created_at", "updated_at") SELECT "id", "client_id", "name", "status", "hosting", "php", "github_url", "drive_url", "project_url", "project_login_url", "pandle_id", "completion_amount", "bb_revenue", "bb_expenses", "viewer", "contributor", "admin", "enquiry_date", "start_date", "ongoing", "completion_date", "lists", "pandle_income_transactions", "pandle_expenses_transactions", "pandle_income", "pandle_expenses", "created_at", "updated_at" FROM `projects`;--> statement-breakpoint
DROP TABLE `projects`;--> statement-breakpoint
ALTER TABLE `__new_projects` RENAME TO `projects`;--> statement-breakpoint
CREATE INDEX `projects_client` ON `projects` (`client_id`);--> statement-breakpoint
CREATE INDEX `projects_pandle` ON `projects` (`pandle_id`);
