const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const match = html.match(/<script id="fm-esg-script">([\s\S]*?)<\/script>/);
assert.ok(match, 'ESG script missing');
const fields = Array.from({length:6},()=>({value:'0'}));
const notes = fields.map(()=>({value:''}));
const sources = fields.map(()=>({value:''}));
const out = {textContent:''}, events = {}, button = {}, documentEvents = {}, contextEvents = {};
const root = {
 querySelectorAll(q){if(q==='select')return fields;if(q.includes('note-'))return notes;if(q.includes('source-'))return sources;if(q==='textarea')return [...notes,...sources];throw Error(q);},
 querySelector(q){if(q==='output')return out;if(q==='button')return {addEventListener:(e,f)=>button[e]=f};throw Error(q);},
 addEventListener(e,f){events[e]=f;}
};
vm.runInNewContext(match[1],{document:{addEventListener(e,f){documentEvents[e]=f;},getElementById(id){if(id==='caseid'||id==='kind')return {addEventListener(e,f){contextEvents[id+':'+e]=f;}};assert.equal(id,'fm-esg');return root;}}},{timeout:1000});
assert.match(out.textContent,/Ризик не визначено/);
const names=['не визначено','низький','середній','високий'];
let count=0;
for(let n=0;n<4096;n++){
 const values=fields.map((f,i)=>{const v=(n>>(2*i))&3;f.value=String(v);return v;});
 for(let mask=0;mask<4;mask++){
  notes.forEach(f=>f.value=mask&1?'обґрунтування':'  ');
  sources.forEach(f=>f.value=mask&2?'джерело':'  ');
  events.input();
  const known=values.filter(Boolean).length, max=Math.max(...values);
  assert.ok(out.textContent.includes('Оцінено '+known+' із 6'));
  assert.ok(out.textContent.includes('з обґрунтуванням: '+(mask&1?known:0)+' із 6'));
  assert.ok(out.textContent.includes('із джерелом: '+(mask&2?known:0)+' із 6'));
  if(known===6&&mask===3)assert.ok(out.textContent.includes('Підсумковий ризик: '+names[max]));
  else if(known)assert.ok(out.textContent.includes('Попередній максимум: '+names[max]+'. Остаточний ризик не визначено'));
  else assert.match(out.textContent,/Ризик не визначено/);
  count++;
 }
}
fields[0].value='4';assert.throws(()=>events.change(),/Invalid input/);
button.click();assert.ok(fields.every(f=>f.value==='0'));assert.ok([...notes,...sources].every(f=>f.value===''));assert.match(out.textContent,/Ризик не визначено/);
fields.forEach(f=>f.value='3');notes.forEach(f=>f.value='test');sources.forEach(f=>f.value='test');events.input();assert.match(out.textContent,/Підсумковий ризик: високий/);documentEvents['fm-case-replaced']();assert.ok(fields.every(f=>f.value==='0'));assert.ok([...notes,...sources].every(f=>f.value===''));assert.match(out.textContent,/Ризик не визначено/);assert.doesNotMatch(out.textContent,/Підсумковий ризик/);
for(const key of ['caseid:input','caseid:change','kind:input','kind:change']){fields.forEach(f=>f.value='3');[...notes,...sources].forEach(f=>f.value='test');events.input();assert.match(out.textContent,/Підсумковий ризик: високий/);contextEvents[key]();assert.ok(fields.every(f=>f.value==='0'));assert.ok([...notes,...sources].every(f=>f.value===''));assert.doesNotMatch(out.textContent,/Підсумковий ризик/);}
console.log('ESG: '+count+' combinations; invalid score and reset passed');
