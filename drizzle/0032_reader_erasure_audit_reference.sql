CREATE TABLE `reader_erasure_audit_reference` (
	`event_id` text PRIMARY KEY NOT NULL,
	`reader_id` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `reader_erasure_audit_reference_reader_idx` ON `reader_erasure_audit_reference` (`reader_id`);--> statement-breakpoint
