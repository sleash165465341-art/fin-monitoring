import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {createSession,authenticate,revokeSession} from '../auth.mjs';
import {canReadDossier,audit} from '../access.mjs';
test('real database session lifecycle and dossier authorization',async()=>{
 const pool=new pg.Pool();
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  const {rows:[u]}=await db.query("INSERT INTO app_user(login,password_hash,role) VALUES ('integration-test','synthetic','analyst') RETURNING id,role");
  const {rows:[v]}=await db.query("INSERT INTO app_user(login,password_hash,role) VALUES ('integration-other','synthetic','analyst') RETURNING id,role");
  const {rows:[d]}=await db.query('INSERT INTO dossier(owner_id) VALUES($1) RETURNING id',[u.id]);
  const token=await createSession(db,u.id);
  assert.equal((await authenticate(db,token)).id,u.id);
  assert.equal(await canReadDossier(db,u,d.id),true);
  assert.equal(await canReadDossier(db,v,d.id),false);
  await audit(db,u.id,'read_dossier',d.id,'success');
  await revokeSession(db,token);
  assert.equal(await authenticate(db,token),null);
 }finally{await db.query('ROLLBACK');db.release();await pool.end();}
});
