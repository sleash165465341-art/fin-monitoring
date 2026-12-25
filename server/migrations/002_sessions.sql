-- Session storage; raw session tokens must never be stored.
BEGIN;
CREATE TABLE app_session (
 token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash)=32),
 user_id bigint NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK (expires_at > created_at)
);
CREATE INDEX app_session_user_idx ON app_session(user_id);
CREATE INDEX app_session_expiry_idx ON app_session(expires_at);
COMMIT;
