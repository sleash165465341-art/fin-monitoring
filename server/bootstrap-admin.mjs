import pg from 'pg';
import {hashPassword} from './password.mjs';
const {DATABASE_URL,FM_ADMIN_LOGIN,FM_ADMIN_PASSWORD}=process.env;
if(!DATABASE_URL||!FM_ADMIN_LOGIN||!FM_ADMIN_PASSWORD) throw new Error('Required environment variables missing');
const login=FM_ADMIN_LOGIN.trim().toLowerCase();
if(login.length<3||login.length>254) throw new Error('Invalid login');
const hash=await hashPassword(FM_ADMIN_PASSWORD);
const pool=new pg.Pool({connectionString:DATABASE_URL});
const db=await pool.connect();
try{
 await db.query('BEGIN');
 await db.query('LOCK TABLE app_user IN SHARE ROW EXCLUSIVE MODE');
 const r=await db.query("SELECT 1 FROM app_user WHERE role='administrator' LIMIT 1");
 if(r.rowCount) throw new Error('Administrator already exists; provisioning refused');
 await db.query("INSERT INTO app_user(login,password_hash,role) VALUES($1,$2,'administrator')",[login,hash]);
 await db.query('COMMIT');
 console.log('Administrator provisioned');
}catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();await pool.end();}
// Run manually in a protected environment; remove provisioning secrets afterward.
