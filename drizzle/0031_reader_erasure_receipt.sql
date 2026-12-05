CREATE TABLE `reader_erasure_receipt` (
	`operation_id` text PRIMARY KEY NOT NULL,
	`administrator_id` text NOT NULL,
	`idempotency_key_digest` text NOT NULL,
	`command_digest` text NOT NULL,
	`completed_at` integer NOT NULL,
	`result` text NOT NULL,
	CONSTRAINT `reader_erasure_receipt_result_check` CHECK (`result` = 'completed')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reader_erasure_receipt_actor_key_idx` ON `reader_erasure_receipt` (`administrator_id`,`idempotency_key_digest`);
