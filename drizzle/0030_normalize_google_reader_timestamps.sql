-- Google signup and auto-link wrote Auth timestamps in milliseconds between
-- 2026-12-03 and the correction. Only Google account rows can identify those
-- workflows; reservation, nonce, session, token and other provider clocks are
-- deliberately outside this repair. Keep the trigger as a rollback/rolling
-- deploy guard: the immediately preceding Worker still writes milliseconds.
-- Keep the range in epoch milliseconds and the provider predicate together:
-- reruns then leave normalized seconds and all unrelated timestamps untouched.
UPDATE "user"
SET
  created_at = CASE
    WHEN created_at >= 1000000000000 AND created_at < 10000000000000
      THEN CAST(created_at / 1000 AS INTEGER)
    ELSE created_at
  END,
  updated_at = CASE
    WHEN updated_at >= 1000000000000 AND updated_at < 10000000000000
      THEN CAST(updated_at / 1000 AS INTEGER)
    ELSE updated_at
  END
WHERE (
  (created_at >= 1000000000000 AND created_at < 10000000000000)
  OR (updated_at >= 1000000000000 AND updated_at < 10000000000000)
)
AND EXISTS (
  SELECT 1
  FROM account AS google_account
  WHERE google_account.user_id = "user".id
    AND google_account.provider_id = 'google'
    AND (
      (google_account.created_at >= 1000000000000 AND google_account.created_at < 10000000000000)
      OR (google_account.updated_at >= 1000000000000 AND google_account.updated_at < 10000000000000)
    )
);
--> statement-breakpoint
UPDATE account
SET
  created_at = CASE
    WHEN created_at >= 1000000000000 AND created_at < 10000000000000
      THEN CAST(created_at / 1000 AS INTEGER)
    ELSE created_at
  END,
  updated_at = CASE
    WHEN updated_at >= 1000000000000 AND updated_at < 10000000000000
      THEN CAST(updated_at / 1000 AS INTEGER)
    ELSE updated_at
  END
WHERE provider_id = 'google'
  AND (
    (created_at >= 1000000000000 AND created_at < 10000000000000)
    OR (updated_at >= 1000000000000 AND updated_at < 10000000000000)
  );
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `reader_google_account_timestamp_unit_guard`
AFTER INSERT ON `account`
WHEN NEW.provider_id = 'google'
  AND (
    (NEW.created_at >= 1000000000000 AND NEW.created_at < 10000000000000)
    OR (NEW.updated_at >= 1000000000000 AND NEW.updated_at < 10000000000000)
  )
BEGIN
  UPDATE `account`
  SET
    created_at = CASE
      WHEN created_at >= 1000000000000 AND created_at < 10000000000000
        THEN CAST(created_at / 1000 AS INTEGER)
      ELSE created_at
    END,
    updated_at = CASE
      WHEN updated_at >= 1000000000000 AND updated_at < 10000000000000
        THEN CAST(updated_at / 1000 AS INTEGER)
      ELSE updated_at
    END
  WHERE id = NEW.id;

  UPDATE `user`
  SET
    created_at = CASE
      WHEN created_at >= 1000000000000 AND created_at < 10000000000000
        THEN CAST(created_at / 1000 AS INTEGER)
      ELSE created_at
    END,
    updated_at = CASE
      WHEN updated_at >= 1000000000000 AND updated_at < 10000000000000
        THEN CAST(updated_at / 1000 AS INTEGER)
      ELSE updated_at
    END
  WHERE id = NEW.user_id
    AND (
      (created_at >= 1000000000000 AND created_at < 10000000000000)
      OR (updated_at >= 1000000000000 AND updated_at < 10000000000000)
    );
END;
