'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const sources = html.match(/const sources=(\[[^\n]+\]);\s*const states=/);
const block = html.match(/const list=by\('fm59-link-list'\)[\s\S]*?category\.addEventListener\('change',filter\);filter\(\);/);
assert.ok(sources && block, 'Registry code must be present');
function element() {
  return {children: [], dataset: {}, value: '', hidden: false, textContent: '',
    append(...nodes) { this.children.push(...nodes); this.textContent += nodes.map(n => n.textContent).join(' '); },
    addEventListener(type, fn) { this[type] = fn; }};
}
const nodes = Object.fromEntries(['fm59-link-list','fm59-link-query','fm59-link-category','fm59-link-status'].map(id => [id, element()]));
const ctx = {by: id => nodes[id], document: {createElement: element}};
vm.runInNewContext('const sources='+sources[1]+';\n'+block[0], ctx);
const list = nodes['fm59-link-list'], q = nodes['fm59-link-query'], cat = nodes['fm59-link-category'];
const status = nodes['fm59-link-status'];
const visible = () => list.children.filter(a => !a.hidden);
function search(query, category = '') {
  q.value = query; cat.value = category; q.input(); cat.change();
  const result = visible();
  assert.equal(status.textContent, 'Знайдено: '+result.length+' із '+list.children.length);
  return result;
}
assert.ok(list.children.length >= 15);
const categories = ['kyc','sanctions','pep','geo','finance','aml','esg'];
const seen = new Set();
for (const a of list.children) {
  assert.ok(categories.includes(a.dataset.category));
  assert.equal(new URL(a.href).protocol, 'https:');
  assert.equal(a.target, '_blank');
  assert.ok(a.rel.split(/\s+/).includes('noopener'));
  assert.ok(a.rel.split(/\s+/).includes('noreferrer'));
  const key = a.dataset.category+'|'+a.children[0].textContent+'|'+a.href;
  assert.ok(!seen.has(key), 'Duplicate registry entry'); seen.add(key);
}
assert.equal(search('').length, list.children.length);
for (const c of categories) {
  const result = search('', c);
  assert.ok(result.length && result.every(a => a.dataset.category === c));
}
assert.ok(search('ПЕП').length);
assert.deepEqual(search('ПЕП'), search('PEP'));
assert.deepEqual(search("пов'язані"), search('пов’язані'));
assert.ok(search('FATF','geo').length);
assert.equal(search('FATF','esg').length, 0);
assert.ok(search('ESG','esg').length);
assert.ok(search('AML','aml').length || search('НБУ','aml').length);
assert.equal(search('zz_no_registry_match_zz').length, 0);
const before = search('ПЕП').map(a => a.href).sort();
list.children.reverse();
assert.deepEqual(search('ПЕП').map(a => a.href).sort(), before);
console.log('Registry regression checks passed');

 
// Connection graph: imported evidence must follow the same limits and enums as the form.
const graph = fs.readFileSync(path.join(__dirname, '../public/connections.html'), 'utf8');
const normalize = graph.match(/function normalizeConnections\(records\)\{[\s\S]*?\}function draw\(\)/);
assert.ok(normalize, 'Missing connection import validator');
const parseConnections = vm.runInNewContext('('+normalize[0].replace(/function draw\(\)$/, '')+')');
const edge = {a:' A ',b:'B',t:'Спільний КБВ',s:'Підтверджений',e:'Умовне джерело'};
assert.equal(parseConnections([edge])[0].a,'A');
assert.equal(parseConnections([edge])[0].level,'Немає даних');
for(const bad of [{b:'A'},{a:'x'.repeat(81)},{t:'Unknown'},{s:'Unknown'},{esg:'Unknown'},{level:'3 — високий'},{esg:'E — екологічна',level:'3 — високий',impact:''},{e:' '},{impact:5}]) {
  assert.throws(()=>parseConnections([{...edge,...bad}]));
}
assert.equal(parseConnections([{...edge,esg:'E — екологічна',level:'3 — високий',impact:'Умовне обґрунтування'}])[0].level,'3 — високий');
assert.throws(()=>parseConnections(Array(51).fill(edge)));
assert.match(graph,/function draw\(\)\{\$\('paths'\)\.textContent='';/);
assert.match(graph,/\$\('focusNode'\)\.oninput=\(\)=>\{\$\('paths'\)\.textContent=''/);
assert.match(graph,/normalizeConnections\(JSON\.parse\(await file\.text\(\)\)\)/);
console.log('Connection import and stale-result regression checks passed');

const candidate = html.match(/function candidateRecord\(item,mode,query\)\{[\s\S]*?\}\nfunction reset\(/);
assert.ok(candidate, 'Missing GLEIF candidate validator');
const candidateRecord=vm.runInNewContext('('+candidate[0].replace(/\nfunction reset\($/,'')+')');
const entity={attributes:{lei:'ABCDEFGHIJKLMNOPQR12',entity:{jurisdiction:'UA',registeredAs:'12345678',registeredAt:{id:'RA000567'},legalName:{name:'TEST COMPANY'}},registration:{status:'ISSUED'}}};
assert.equal(candidateRecord(entity,'code','12345678').eligible,true);
assert.equal(candidateRecord(entity,'code','87654321'),null);
assert.equal(candidateRecord(entity,'lei','OTHER'),null);
assert.equal(candidateRecord({...entity,attributes:{...entity.attributes,entity:{...entity.attributes.entity,jurisdiction:'PL'}}},'name','TEST'),null);
assert.equal(candidateRecord({...entity,attributes:{...entity.attributes,entity:{...entity.attributes.entity,registeredAt:{id:'UNKNOWN'}}}},'name','TEST').eligible,false);
const sanctions=fs.readFileSync(path.join(__dirname,'../public/sanctions.html'),'utf8');
assert.match(sanctions,/x\.names\.filter\(n=>typeof n==='string'\)\.map\(norm\)\.filter\(Boolean\)/);
console.log('GLEIF candidate and sanctions normalization checks passed');

const riskFn=graph.match(/function riskGroups\(records\)\{[\s\S]*?\} \$\('importFile'\)/);
assert.ok(riskFn);
const riskGroups=vm.runInNewContext('('+riskFn[0].replace(/ \$\('importFile'\)$/,'')+')');
assert.equal(riskGroups([{...edge,t:'Спільна адреса / контакт'}]).length,0);
assert.equal(riskGroups([{...edge,t:'Економічна залежність',s:'Непряма ознака'}]).length,0);
assert.equal(riskGroups([{...edge,t:'Контроль (A контролює B)'}]).length,1);
assert.equal(parseConnections([{...edge,t:'Пряма участь (A володіє B)',share:40}])[0].share,40);
assert.throws(()=>parseConnections([{...edge,share:40}]));
const related=fs.readFileSync(path.join(__dirname,'../public/related-parties.html'),'utf8');
const relFn=related.match(/function validateRelated\(records,today\)\{[\s\S]*?\}function draw\(\)/);
assert.ok(relFn);
const validateRelated=vm.runInNewContext('('+relFn[0].replace(/function draw\(\)$/,'')+')');
const row={n:'TEST',t:'Юридична',k:'КБВ / контроль',law:'Умовна підстава',e:'Умовний доказ',d:'2026-12-25',s:'Підтверджено',v:'Умовне погодження'};
assert.equal(validateRelated([row],'2026-12-26').length,1);
for(const bad of [{d:'2026-02-30'},{d:'2027-01-01'},{v:''},{k:'UNKNOWN'}])assert.throws(()=>validateRelated([{...row,...bad}],'2026-12-26'));
assert.throws(()=>validateRelated([row,row],'2026-12-26'));
console.log('Ownership, risk candidate and related-party validation checks passed');
