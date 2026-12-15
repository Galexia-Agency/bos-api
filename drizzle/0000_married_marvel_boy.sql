CREATE TABLE `project_chunks` (
	`token` text NOT NULL,
	`part` integer NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`token`, `part`)
);
--> statement-breakpoint
CREATE TABLE `clients` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`business_name` text,
	`business_shortname` text,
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
	`pandle_id` integer,
	`billing_email` text,
	`created_at` text,
	`updated_at` text
);
--> statement-breakpoint
CREATE TABLE `contact_operations` (
	`key` text PRIMARY KEY NOT NULL,
	`resource` text,
	`contact_id` integer,
	`started` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `contacts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`client_id` integer,
	`f_name` text,
	`l_name` text,
	`tel` text,
	`email` text,
	`role` text,
	`facebook` text,
	`google_contact_id` text,
	`title` text,
	`created_at` text,
	`updated_at` text,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `contacts_client` ON `contacts` (`client_id`);--> statement-breakpoint
CREATE TABLE `domains` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`project_id` integer,
	`location` text,
	`url` text,
	`renewal` text,
	`created_at` text,
	`updated_at` text,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `domains_project` ON `domains` (`project_id`);--> statement-breakpoint
CREATE TABLE `locks` (
	`job` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pandleDashboard` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`month` text NOT NULL,
	`sales` text,
	`expenses` text,
	`profit_loss` text,
	`cash_flow` text,
	`updated_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pandleDashboard_month_unique` ON `pandleDashboard` (`month`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text,
	`type` text,
	`price` text,
	`created_at` text,
	`updated_at` text
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`client_id` integer,
	`name` text,
	`status` text,
	`hosting` text,
	`php` text,
	`github_url` text,
	`drive_url` text,
	`project_url` text,
	`project_login_url` text,
	`pandle_id` integer,
	`completion_amount` text,
	`bb_revenue` text,
	`bb_expenses` text,
	`viewer` text,
	`contributor` text,
	`admin` text,
	`enquiry_date` text,
	`start_date` text,
	`ongoing` integer DEFAULT 0,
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
CREATE INDEX `projects_client` ON `projects` (`client_id`);--> statement-breakpoint
CREATE INDEX `projects_pandle` ON `projects` (`pandle_id`);--> statement-breakpoint
CREATE TABLE `job_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`job` text NOT NULL,
	`started` integer NOT NULL,
	`finished` integer,
	`processed` integer DEFAULT 0 NOT NULL,
	`status` text NOT NULL
);
