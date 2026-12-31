CREATE TABLE `plan_item_history` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`item_id` text NOT NULL,
	`revision` integer NOT NULL,
	`action` text NOT NULL,
	`snapshot` text NOT NULL,
	`occurred_at` text,
	`actor` text NOT NULL,
	`request_id` text NOT NULL,
	FOREIGN KEY (`item_id`,`user_id`) REFERENCES `plan_items`(`id`,`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `plan_item_history_item_idx` ON `plan_item_history` (`item_id`);--> statement-breakpoint
CREATE INDEX `plan_item_history_user_item_idx` ON `plan_item_history` (`user_id`,`item_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `plan_item_history_item_request_unique` ON `plan_item_history` (`item_id`,`request_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `plan_item_history_item_revision_unique` ON `plan_item_history` (`item_id`,`revision`);--> statement-breakpoint
CREATE TABLE `plan_items` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`topic_id` text NOT NULL,
	`title` text NOT NULL,
	`planned_date` text NOT NULL,
	`duration_minutes` integer NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`completed_at` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`topic_id`,`user_id`) REFERENCES `topics`(`id`,`user_id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_items_id_user_unique` ON `plan_items` (`id`,`user_id`);--> statement-breakpoint
CREATE INDEX `plan_items_user_date_idx` ON `plan_items` (`user_id`,`planned_date`);--> statement-breakpoint
CREATE TABLE `topics` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`parent_topic_id` text,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `topics_id_user_unique` ON `topics` (`id`,`user_id`);--> statement-breakpoint
CREATE INDEX `topics_user_idx` ON `topics` (`user_id`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`access_issuer` text NOT NULL,
	`access_subject` text NOT NULL,
	`email` text NOT NULL,
	`display_name` text,
	`timezone` text DEFAULT 'UTC' NOT NULL,
	`default_study_minutes` integer DEFAULT 30 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_access_identity_unique` ON `users` (`access_issuer`,`access_subject`);