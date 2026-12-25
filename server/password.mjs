import argon2 from 'argon2';
const options={type:argon2.argon2id,memoryCost:65536,timeCost:3,parallelism:1};
export async function hashPassword(password){
 if(typeof password!=='string'||password.length<15||password.length>256) throw new Error('Invalid password length');
 return argon2.hash(password,options);
}
export async function verifyLogin(db,login,password,dummyHash){
 if(typeof login!=='string'||login.length>254||typeof password!=='string'||password.length>256) return null;
 if(typeof dummyHash!=='string'||!dummyHash.startsWith('$argon2id$')) throw new Error('Missing dummy hash');
 const r=await db.query('SELECT id,active,password_hash FROM app_user WHERE login=$1',[login.trim().toLowerCase()]);
 const user=r.rows[0];
 const hash=user?.password_hash?.startsWith('$argon2id$')?user.password_hash:dummyHash;
 const valid=await argon2.verify(hash,password);
 return valid&&user?.active&&hash===user.password_hash?{id:user.id}:null;
}
// Caller must enforce rate limits before verification and return generic login errors.
// Generate dummyHash at startup using a random password. Never expose hashes.
