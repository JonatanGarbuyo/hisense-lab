CREATE TABLE `password_policy_generation` (
	`id` integer PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`mutation_token` text,
	CONSTRAINT "password_policy_generation_singleton_id" CHECK("password_policy_generation"."id" = 1)
);
--> statement-breakpoint
INSERT INTO `password_policy_generation` (`id`, `revision`, `mutation_token`)
SELECT `id`, `revision`, `mutation_token` FROM `password_policy_override` WHERE `id` = 1;
