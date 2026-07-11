-- Preserve the pre-disable account state so enabling a user cannot bypass review.
-- Manual rollback: only before dependent writes, drop ck_users_disabled_status_pair and then this column.
ALTER TABLE users
    ADD COLUMN disabled_previous_status VARCHAR(16);

UPDATE users
SET disabled_previous_status = CASE
    WHEN rejection_reason IS NOT NULL THEN 'REJECTED'
    WHEN approved_at IS NOT NULL THEN 'ACTIVE'
    ELSE 'PENDING'
END
WHERE account_status = 'DISABLED'
  AND disabled_previous_status IS NULL;

UPDATE users
SET disabled_previous_status = NULL
WHERE account_status <> 'DISABLED';

ALTER TABLE users
    ADD CONSTRAINT ck_users_disabled_status_pair CHECK (
        (account_status = 'DISABLED'
            AND disabled_previous_status IS NOT NULL
            AND disabled_previous_status IN ('PENDING', 'ACTIVE', 'REJECTED'))
        OR (account_status <> 'DISABLED' AND disabled_previous_status IS NULL)
    );

COMMENT ON COLUMN users.disabled_previous_status IS '账号禁用前的状态，启用时恢复该状态以避免绕过审核';
