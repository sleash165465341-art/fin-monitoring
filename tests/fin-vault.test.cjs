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
function vault() {
  const script = scripts.find(m => m[1].includes('id="fin-v58-vault-js"'));
  assert.ok(script, 'Vault script missing');
  const end = script[2].lastIndexOf('})();');
  assert.ok(end > 0);
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {value:'', addEventListener(){}, replaceChildren(){}, add(){}});
    return elements.get(id);
  };
  const storage = new Map();
  const context = vm.createContext({TextEncoder, TextDecoder, crypto:webcrypto, btoa, atob, Option: class {},
    document:{getElementById:element, addEventListener(){}}, window:{addEventListener(){}},
    navigator:{locks:{request:async (key, options, fn) => fn()}},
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
