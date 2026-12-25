import { createHash, randomBytes } from 'node:crypto';
export const hashToken = token => createHash('sha256').update(token).digest();
export async function createSession(db, userId) {
 const token = randomBytes(32).toString('base64url');
 const result = await db.query(
  "INSERT INTO app_session(token_hash,user_id,expires_at) SELECT $1,id,now()+interval '8 hours' FROM app_user WHERE id=$2 AND active RETURNING user_id",
  [hashToken(token),userId]);
 if (result.rowCount !== 1) throw new Error('Session denied');
 return token;
}
export async function authenticate(db, token) {
 if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
 const result = await db.query(
  'SELECT u.id,u.role FROM app_session s JOIN app_user u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND u.active',
  [hashToken(token)]);
 return result.rows[0] ?? null;
}
export async function revokeSession(db, token) {
 if(typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return;
 await db.query('UPDATE app_session SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL',[hashToken(token)]);
}
export function hasRole(user, roles) {
 return !!user && Array.isArray(roles) && roles.includes(user.role);
}
// Internal helpers only: createSession must be called after verified login.
// HTTP cookies, CSRF, rate limiting and password verification are not implemented here.
