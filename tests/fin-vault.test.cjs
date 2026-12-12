// Run: node --test tests/fin-vault.test.cjs (Node 22+; no dependencies).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');
const html = fs.readFileSync(process.env.FM_TEST_HTML || 'public/index.html', 'utf8');
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
test('Inline JavaScript parses', () => {
  assert.ok(scripts.length > 0);
  for (const [, attrs, code] of scripts) {
    if (/\b(?:src|type)\s*=/.test(attrs)) continue;
    new vm.Script(code, {filename: attrs || 'inline.js'});
  }
});
function queuedLocks() {
  const tails = new Map();
  return {request(key, options, fn) {
    assert.equal(options.mode, 'exclusive');
    const next = (tails.get(key) || Promise.resolve()).then(fn);
    tails.set(key, next.catch(() => {}));
    return next;
  }};
}
function vault(storage = new Map(), locks = queuedLocks()) {
  const script = scripts.find(m => m[1].includes('id="fin-v58-vault-js"'));
  assert.ok(script, 'Vault script missing');
  const end = script[2].lastIndexOf('})();');
  assert.ok(end > 0);
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {value:'', addEventListener(){}, replaceChildren(){}, add(){}});
    return elements.get(id);
  };
  const context = vm.createContext({TextEncoder, TextDecoder, crypto:webcrypto, btoa, atob, Option: class {},
    document:{getElementById:element, addEventListener(){}}, window:{addEventListener(){}},
    navigator:{locks},
    localStorage:{getItem:key=>storage.get(key) ?? null, setItem:(key,value)=>storage.set(key,value)},
    validateCase:data=>assert.equal(typeof data.caseId,'string'), clearTimeout, setTimeout});
  vm.runInContext(script[2].slice(0,end)+'globalThis.testVault={write,read,decodeArchive,commitArchive,hide};'+script[2].slice(end),context);
  return context.testVault;
}
const pass = 'synthetic-test-only';
const item = {id:'test-1',saved:'2026-01-01T00:00:00Z',data:{caseId:'synthetic'}};
test('Vault round trip, wrong password and tampering', async () => {
  const v = vault();
  await v.write(pass,[item],null);
  const a = await v.read(pass);
  assert.equal(JSON.stringify(a.items),JSON.stringify([item]));
  assert.ok(!a.raw.includes('synthetic'));
  await assert.rejects(v.decodeArchive(a.raw,'incorrect-password'));
  const envelope = JSON.parse(a.raw);
  const bytes = Buffer.from(envelope.data,'base64'); bytes[0] ^= 1;
  envelope.data = bytes.toString('base64');
  await assert.rejects(v.decodeArchive(JSON.stringify(envelope),pass));
  assert.equal((await v.read(pass)).raw,a.raw);
});
test('Vault rejects stale writes and writes after locking', async () => {
  const v = vault();
  await v.write(pass,[item],null);
  const a = await v.read(pass);
  await assert.rejects(v.commitArchive('invalid',null));
  v.hide();
  await assert.rejects(v.commitArchive('invalid',a.raw));
  assert.equal((await v.read(pass)).raw,a.raw);
});

test('Two independent vault contexts reject concurrent stale writes', async () => {
  const storage = new Map(), locks = queuedLocks();
  const a = vault(storage, locks), b = vault(storage, locks);
  const first = await a.read(pass), second = await b.read(pass);
  const other = {...item, id:'test-2'};
  const results = await Promise.allSettled([
    a.write(pass,[item],first.raw), b.write(pass,[other],second.raw)
  ]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const rejected = results.find(r=>r.status==='rejected');
  assert.match(rejected.reason.message,/Архів змінився в іншій вкладці/);
  const winner = results[0].status==='fulfilled' ? item : other;
  const saved = await a.read(pass);
  assert.equal(JSON.stringify(saved.items),JSON.stringify([winner]));
  await b.write(pass,[item,other],saved.raw);
  assert.equal((await a.read(pass)).items.length,2);
});
test('Queued commit is rejected if vault locks before acquisition', async () => {
  const storage = new Map(), locks = queuedLocks(), v = vault(storage,locks);
  const key = 'finmonitoring.encrypted.archive.v1';
  let release;
  const gate = new Promise(resolve=>{release=resolve;});
  const held = locks.request(key,{mode:'exclusive'},()=>gate);
  const pending = v.commitArchive('synthetic',null);
  v.hide();
  release();
  await held;
  await assert.rejects(pending,/Історію закрито/);
  assert.equal(storage.has(key),false);
});

test('Vault fails closed when Web Locks API is unavailable', async () => {
  const storage = new Map(), v = vault(storage, {});
  await assert.rejects(v.commitArchive('synthetic',null), /Безпечний запис архіву недоступний/);
  assert.equal(storage.size,0);
});

test('Vault preserves prior ciphertext on storage quota failure and permits retry', async () => {
  const storage = new Map(), locks = queuedLocks(), v = vault(storage, locks);
  await v.write(pass,[item],null);
  const before = await v.read(pass);
  const originalSet = storage.set.bind(storage);
  storage.set = () => { throw new Error('Synthetic quota failure'); };
  const other = {...item,id:'test-2'};
  await assert.rejects(v.write(pass,[item,other],before.raw), /Synthetic quota failure/);
  assert.equal((await v.read(pass)).raw,before.raw);
  storage.set = originalSet;
  await v.write(pass,[item,other],before.raw);
  assert.equal(JSON.stringify((await v.read(pass)).items),JSON.stringify([item,other]));
});

test('Vault rejects malformed, unsupported and oversized backup envelopes without storage changes', async () => {
  const storage = new Map(), v = vault(storage);
  const inputs = [null, '{', '{}', '{"v":2,"salt":"","iv":"","data":""}', 'x'.repeat(6000001)];
  for (const raw of inputs) {
    await assert.rejects(v.decodeArchive(raw, pass), /Не вдалося відкрити архів/);
    assert.equal(storage.size, 0);
  }
});
