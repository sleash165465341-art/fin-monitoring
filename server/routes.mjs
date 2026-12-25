import {createSession,authenticate,revokeSession} from './auth.mjs';
import {verifyLogin} from './password.mjs';
import {audit} from './access.mjs';
export function registerAuthRoutes(app,{db,origin,dummyHash,loginLimiter}){
 if(!origin?.startsWith('https://')||typeof loginLimiter!=='function') throw new Error('Secure origin and limiter required');
 const cookie='__Host-fm_session';
 const opts={httpOnly:true,secure:true,sameSite:'strict',path:'/'};
 const guard=(req,res,next)=>{
  res.set('Cache-Control','no-store');
  if(req.get('origin')!==origin || !req.is('application/json')) return res.sendStatus(403);
  next();
 };
 app.post('/api/login',guard,loginLimiter,async(req,res,next)=>{
  try{
   const user=await verifyLogin(db,req.body?.login,req.body?.password,dummyHash);
   if(!user){await audit(db,null,'login',null,'denied');return res.status(401).json({error:'Invalid credentials'});}
   await revokeSession(db,req.cookies?.[cookie]);
   const token=await createSession(db,user.id);
   await audit(db,user.id,'login',null,'success');
   res.cookie(cookie,token,{...opts,maxAge:8*60*60*1000}).json({ok:true});
  }catch(e){next(e);}
 });
 app.post('/api/logout',guard,async(req,res,next)=>{
  try{
   const token=req.cookies?.[cookie],user=await authenticate(db,token);
   await revokeSession(db,token);
   res.clearCookie(cookie,opts);
   if(user) await audit(db,user.id,'logout',null,'success');
   res.json({ok:true});
  }catch(e){next(e);}
 });
}
// Requires Express JSON parser with small body limit, cookie parser, trusted
// rate limiter, HTTPS, database pool and generic error handler. Not standalone.
