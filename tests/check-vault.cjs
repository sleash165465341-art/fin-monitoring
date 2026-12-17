'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');
const {TextEncoder, TextDecoder} = require('node:util');
const html = fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
const script = html.match(/<script id="fin-v58-vault-js">([\s\S]*?)<\/script>/);
assert.ok(script, 'Vault script missing');
const end = script[1].indexOf("by('vault-save').onclick");
assert.ok(end > 0, 'Vault handler boundary missing');
const key = 'finmonitoring.encrypted.archive.v1';
let stored = null, writes = 0;
const ctx = {crypto:webcrypto, TextEncoder, TextDecoder, Uint8Array, btoa, atob,
  document:{getElementById:()=>({value:''})},
  localStorage:{getItem:k=>{assert.equal(k,key);return stored;},setItem:(k,v)=>{assert.equal(k,key);stored=v;writes++;}},
  navigator:{locks:{request:async(k,o,fn)=>{assert.equal(k,key);assert.equal(o.mode,'exclusive');return fn();}}},
  validateCase:d=>{if(!d || d.caseId!=='TEST')throw Error('Invalid synthetic case');}
};
vm.createContext(ctx);
new vm.Script(script[1].slice(0,end)+'globalThis.api={write,read,decodeArchive,commitArchive,lock:()=>{epoch++;}};})();').runInContext(ctx);
const {write,read,decodeArchive,commitArchive,lock}=ctx.api;
(async()=>{
  const pass='synthetic-test-password';
  const items=[{id:'test-1',saved:'2026-01-01T00:00:00Z',data:{caseId:'TEST'}}];
  await write(pass,items,null);
  const first=stored;
  assert.deepEqual(JSON.parse(JSON.stringify((await read(pass)).items)),items);
  assert.ok(!first.includes('TEST'));
  await assert.rejects(decodeArchive(first,'wrong-password'));
  const damaged=JSON.parse(first);
  const bytes=Buffer.from(damaged.data,'base64');bytes[0]^=1;damaged.data=bytes.toString('base64');
  await assert.rejects(decodeArchive(JSON.stringify(damaged),pass));
  await assert.rejects(decodeArchive('not JSON',pass));
  await assert.rejects(decodeArchive(JSON.stringify({...JSON.parse(first),iv:'AA=='}),pass));
  await assert.rejects(commitArchive('replacement',null));
  assert.equal(stored,first);assert.equal(writes,1);
  await write(pass,items,first);
  const second=stored;
  // Exercise the production decoder with authenticated but invalid archive contents.
  async function encryptedFixture(saved) {
    const salt=webcrypto.getRandomValues(new Uint8Array(16));
    const iv=webcrypto.getRandomValues(new Uint8Array(12));
    const material=await webcrypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);
    const k=await webcrypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt']);
    const data=await webcrypto.subtle.encrypt({name:'AES-GCM',iv},k,new TextEncoder().encode(JSON.stringify([{...items[0],saved}])));
    return JSON.stringify({v:1,salt:Buffer.from(salt).toString('base64'),iv:Buffer.from(iv).toString('base64'),data:Buffer.from(data).toString('base64')});
  }
  for(const saved of ['2026-01-01T00:00:00.123Z','2024-02-29T00:00:00Z']) {
    assert.equal((await decodeArchive(await encryptedFixture(saved),pass))[0].saved,saved);
  }
  for(const saved of ['2026-02-30T00:00:00Z','2026-01-01','2026-01-01T24:00:00Z','2026-01-01T00:00:00+00:00']) {
    await assert.rejects(decodeArchive(await encryptedFixture(saved),pass), 'Invalid timestamp: '+saved);
  }
  assert.equal(stored,second);assert.equal(writes,2);
  assert.notEqual(JSON.parse(first).iv,JSON.parse(second).iv);
  assert.notEqual(JSON.parse(first).salt,JSON.parse(second).salt);
  // Simulate queued exclusive locks shared by competing archive operations.
  const immediateLocks=ctx.navigator.locks;
  let tail=Promise.resolve();
  ctx.navigator.locks={request(k,o,fn){
    assert.equal(k,key);assert.equal(o.mode,'exclusive');
    const next=tail.then(()=>fn());
    tail=next.catch(()=>{});
    return next;
  }};
  const outcomes=await Promise.allSettled([
    commitArchive(first,second),commitArchive(second,second)
  ]);
  assert.equal(outcomes[0].status,'fulfilled');
  assert.equal(outcomes[1].status,'rejected');
  assert.match(outcomes[1].reason.message,/іншій вкладці/);
  assert.equal(stored,first);assert.equal(writes,3);
  // A rejected queued operation must not prevent a fresh write.
  await commitArchive(second,first);
  assert.equal(stored,second);assert.equal(writes,4);
  ctx.navigator.locks=immediateLocks;
  const locks=ctx.navigator.locks;delete ctx.navigator.locks;
  await assert.rejects(commitArchive('replacement',second));
  ctx.navigator.locks=locks;
  let release;
  ctx.navigator.locks={request:(k,o,fn)=>new Promise((resolve,reject)=>{release=()=>Promise.resolve().then(fn).then(resolve,reject);})};
  const pending=commitArchive(first,second);
  lock();release();
  await assert.rejects(pending);
  assert.equal(stored,second);assert.equal(writes,4);
  console.log('Vault regression checks passed (Web Crypto; mocked storage, locks and case validation).');
})().catch(e=>{console.error(e);process.exitCode=1;});
