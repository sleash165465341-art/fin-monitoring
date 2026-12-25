import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import cookieParser from 'cookie-parser';
import {registerAuthRoutes} from '../routes.mjs';
import {hashPassword} from '../password.mjs';
test('HTTP authentication rejects foreign origins and invalid credentials',async()=>{
 const app=express();app.use(express.json(),cookieParser());
 const dummyHash=await hashPassword('synthetic-test-password');
 const db={query:async()=>({rows:[],rowCount:0})};
 registerAuthRoutes(app,{db,origin:'https://example.test',dummyHash,loginLimiter:(req,res,next)=>next()});
 const server=app.listen(0,'127.0.0.1');
 try{
  await new Promise(resolve=>server.listening?resolve():server.once('listening',resolve));
  const url='http://127.0.0.1:'+server.address().port+'/api/login';
  const post=origin=>fetch(url,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({login:'unknown',password:'incorrect'})});
  assert.equal((await post('https://foreign.test')).status,403);
  const r=await post('https://example.test');assert.equal(r.status,401);assert.equal(r.headers.get('set-cookie'),null);assert.equal(r.headers.get('cache-control'),'no-store');
 }finally{await new Promise(resolve=>server.close(resolve));}
});
