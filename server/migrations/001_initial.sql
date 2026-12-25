BEGIN;
CREATE TABLE app_user (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 login text NOT NULL UNIQUE CHECK (login = lower(login) AND length(login) BETWEEN 3 AND 254),
 password_hash text NOT NULL,
 role text NOT NULL CHECK (role IN ('administrator','analyst','reviewer')),
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE dossier (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 owner_id bigint NOT NULL REFERENCES app_user(id),
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','review','approved','returned')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE dossier_access (
 dossier_id bigint NOT NULL REFERENCES dossier(id) ON DELETE CASCADE,
 user_id bigint NOT NULL REFERENCES app_user(id),
 PRIMARY KEY (dossier_id,user_id)
);
CREATE TABLE audit_event (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor_id bigint REFERENCES app_user(id),
 action text NOT NULL,
 object_id bigint,
 outcome text NOT NULL CHECK (outcome IN ('success','denied','error')),
 occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_event_time_idx ON audit_event(occurred_at);
CREATE INDEX dossier_owner_idx ON dossier(owner_id);
-- Application authorization, restricted database grants, session storage,
-- audit immutability and retention must be implemented before deployment.
COMMIT;
