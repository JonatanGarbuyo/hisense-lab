CREATE TABLE `password_policy_override` (
	`id` integer PRIMARY KEY NOT NULL,
	`policy_json` text NOT NULL,
	CONSTRAINT "password_policy_override_singleton_id" CHECK("password_policy_override"."id" = 1)
);
