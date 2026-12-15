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
	`updated_at` text
);
--> statement-breakpoint
INSERT INTO `__new_contacts`("id", "client_id", "f_name", "l_name", "tel", "email", "role", "facebook", "google_contact_id", "title", "created_at", "updated_at") SELECT "id", "client_id", "f_name", "l_name", "tel", "email", "role", "facebook", "google_contact_id", "title", "created_at", "updated_at" FROM `contacts`;--> statement-breakpoint
DROP TABLE `contacts`;--> statement-breakpoint
ALTER TABLE `__new_contacts` RENAME TO `contacts`;--> statement-breakpoint
CREATE INDEX `contacts_client` ON `contacts` (`client_id`);
