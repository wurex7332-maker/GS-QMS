-- Retain the target on rejected changes, even when no role_history entry can exist.
ALTER TABLE auth_attempt ADD COLUMN role_id uuid;
