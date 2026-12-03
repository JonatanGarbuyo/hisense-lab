CREATE TABLE `reader_google_login_attempt` (
	`nonce_digest` text PRIMARY KEY NOT NULL,
	`browser_digest` text NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer
);
--> statement-breakpoint
CREATE INDEX `reader_google_login_attempt_expiry_idx` ON `reader_google_login_attempt` (`expires_at`);