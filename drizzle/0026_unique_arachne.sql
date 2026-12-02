ALTER TABLE `password_policy_override` ADD `revision` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `password_policy_override` ADD `mutation_token` text;