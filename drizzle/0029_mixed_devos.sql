CREATE TABLE `reader_google_link_attempt` (
	`nonce_digest` text PRIMARY KEY NOT NULL,
	`browser_digest` text NOT NULL,
	`reader_id` text NOT NULL,
	`session_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer
);
--> statement-breakpoint
CREATE INDEX `reader_google_link_attempt_expiry_idx` ON `reader_google_link_attempt` (`expires_at`);