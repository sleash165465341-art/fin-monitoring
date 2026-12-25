BEGIN;
INSERT INTO app_user(login,password_hash,role) VALUES ('synthetic-test','not-a-real-password-hash','analyst');
INSERT INTO dossier(owner_id) SELECT id FROM app_user WHERE login='synthetic-test';
INSERT INTO app_session(token_hash,user_id,expires_at) SELECT decode(repeat('ab',32),'hex'),id,now()+interval '1 hour' FROM app_user WHERE login='synthetic-test';
INSERT INTO audit_event(actor_id,action,outcome) SELECT id,'test','success' FROM app_user WHERE login='synthetic-test';
DO $$ BEGIN
 BEGIN
  INSERT INTO app_user(login,password_hash,role) VALUES ('invalid-test','test','invalid');
  RAISE EXCEPTION 'Invalid role accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
END $$;
ROLLBACK;
