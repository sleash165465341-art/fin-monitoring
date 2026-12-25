export async function canReadDossier(db,user,id) {
 if(!user || !['administrator','analyst','reviewer'].includes(user.role) || !/^[1-9][0-9]{0,17}$/.test(String(id))) return false;
 const r=await db.query(
 'SELECT 1 FROM dossier d JOIN app_user u ON u.id=$2 AND u.active WHERE d.id=$1 AND (u.role=\'administrator\' OR (u.role IN (\'analyst\',\'reviewer\') AND (d.owner_id=u.id OR EXISTS (SELECT 1 FROM dossier_access a WHERE a.dossier_id=d.id AND a.user_id=u.id))))',
 [id,user.id]);
 return r.rowCount===1;
}
export async function audit(db,actorId,action,objectId,outcome) {
 if(!['success','denied','error'].includes(outcome) || !/^[a-z_]{1,64}$/.test(action)) throw new Error('Invalid audit event');
 await db.query('INSERT INTO audit_event(actor_id,action,object_id,outcome) VALUES ($1,$2,$3,$4)',[actorId,action,objectId,outcome]);
}
// Read authorization only. Mutations must enforce permissions atomically in SQL.
// Audit calls must be integrated into request handlers; no raw customer data in audit events.
