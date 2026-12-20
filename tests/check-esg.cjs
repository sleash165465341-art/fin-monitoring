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
const esgContext=vm.createContext({document:{addEventListener(e,f){documentEvents[e]=f;},getElementById(id){if(id==='caseid'||id==='kind')return {addEventListener(e,f){contextEvents[id+':'+e]=f;}};assert.equal(id,'fm-esg');return root;}}});
vm.runInContext(match[1],esgContext,{timeout:1000});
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
  assert.ok(out.textContent.includes('застосовних критеріїв: 6 із 6'));
  assert.ok(out.textContent.includes('не застосовується: 0 із 6'));
  if(known===6&&mask===3)assert.ok(out.textContent.includes('Підсумковий ризик: '+names[max]));
  else if(known)assert.ok(out.textContent.includes('Попередній максимум: '+names[max]+'. Остаточний ризик не визначено'));
  else assert.match(out.textContent,/Ризик не визначено/);
  count++;
 }
}
fields.forEach(f=>f.value='1');notes.forEach(f=>f.value='підтвердження');sources.forEach(f=>f.value='джерело');
fields[0].value='na';notes[0].value='Критерій не застосовується до цього виду діяльності.';
events.input();
assert.match(out.textContent,/застосовних критеріїв: 5 із 6/);
assert.match(out.textContent,/не застосовується: 1 із 6 \(обґрунтовано: 1 із 1\)/);
assert.match(out.textContent,/Підсумковий ризик: низький/);
notes[0].value='';events.input();
assert.match(out.textContent,/обґрунтовано: 0 із 1/);
assert.doesNotMatch(out.textContent,/Підсумковий ризик/);
fields.forEach(f=>f.value='na');notes.forEach(f=>f.value='Не застосовується з документованої причини.');
events.input();
assert.match(out.textContent,/усі критерії позначено «Не застосовується»/);
assert.doesNotMatch(out.textContent,/Підсумковий ризик/);
notes[2].value='';events.input();
assert.match(out.textContent,/обґрунтуйте кожен статус «Не застосовується»/);
fields[0].value='4';assert.throws(()=>events.change(),/Invalid input/);
button.click();assert.ok(fields.every(f=>f.value==='0'));assert.ok([...notes,...sources].every(f=>f.value===''));assert.match(out.textContent,/Ризик не визначено/);
fields.forEach(f=>f.value='3');notes.forEach(f=>f.value='test');sources.forEach(f=>f.value='test');events.input();assert.match(out.textContent,/Підсумковий ризик: високий/);documentEvents['fm-case-replaced']();assert.ok(fields.every(f=>f.value==='0'));assert.ok([...notes,...sources].every(f=>f.value===''));assert.match(out.textContent,/Ризик не визначено/);assert.doesNotMatch(out.textContent,/Підсумковий ризик/);
for(const key of ['caseid:input','caseid:change','kind:input','kind:change']){fields.forEach(f=>f.value='3');[...notes,...sources].forEach(f=>f.value='test');events.input();assert.match(out.textContent,/Підсумковий ризик: високий/);contextEvents[key]();assert.ok(fields.every(f=>f.value==='0'));assert.ok([...notes,...sources].every(f=>f.value===''));assert.doesNotMatch(out.textContent,/Підсумковий ризик/);}
console.log('ESG: '+count+' legacy combinations plus not-applicable, justification and reset cases passed');

const archiveCode = ['checkedText','validateESGArchive','esgArchiveData','restoreESGArchive','importData'].map(name=>{
 const line=html.split('\n').find(l=>l.startsWith('function '+name+'('));
 assert.ok(line,'Missing '+name);return line;
}).join('\n');
const controls = {};
for(let i=0;i<6;i++){
 controls['fm-esg-'+i]=fields[i];controls['fm-esg-note-'+i]=notes[i];controls['fm-esg-source-'+i]=sources[i];
}
controls['fm-esg']={dispatchEvent(){events.change();}};
let replacements=0;
const archive=vm.createContext({
 $:id=>controls[id],Event:class{constructor(type){this.type=type;}},
 document:{dispatchEvent(){replacements++;documentEvents['fm-case-replaced']();}},
 validateCase:()=>({}),validateFinancialArchive:()=>null,validateProfileArchive:()=>null,
 restoreFinancialArchive(){},restoreProfileArchive(){},metrics(){},quality(){},report(){}
});
vm.runInContext(archiveCode,archive,{timeout:1000});
fields.forEach((f,i)=>f.value=String(i%3+1));
notes.forEach((f,i)=>f.value='note '+i);sources.forEach((f,i)=>f.value='source '+i);
fields[0].value='na';notes[0].value='Цей критерій не застосовується до умовної діяльності.';
sources[0].value='';
const snapshot=JSON.parse(JSON.stringify(archive.esgArchiveData()));
assert.equal(snapshot.version,2);
assert.equal(snapshot.rows.length,6);
assert.equal(snapshot.rows[0].notApplicable,true);
assert.equal(snapshot.rows[0].score,0);
assert.equal(snapshot.rows[1].notApplicable,false);
const legacy={version:1,rows:snapshot.rows.map(({score,note,source})=>({score,note,source}))};
const normalizedLegacy=JSON.parse(JSON.stringify(archive.validateESGArchive({esg:legacy})));
assert.ok(normalizedLegacy.every(r=>r.notApplicable===false));
assert.equal(normalizedLegacy[0].score,0);
assert.throws(()=>archive.importData({esg:snapshot}),/зашифрованого/);
assert.equal(replacements,0);
const badPayloads=[
 {...snapshot,version:3},
 {...snapshot,rows:[]},
 {...snapshot,rows:snapshot.rows.map(r=>({...r,score:4}))},
 {...snapshot,rows:snapshot.rows.map(r=>({...r,note:null}))},
 {...snapshot,rows:snapshot.rows.map(r=>({...r,source:'x'.repeat(30001)}))},
 {...snapshot,rows:snapshot.rows.map((r,i)=>i===0?{...r,score:2,notApplicable:true}:r)},
 {...snapshot,rows:snapshot.rows.map((r,i)=>i===0?{...r,note:'  ',notApplicable:true}:r)},
 {...snapshot,rows:snapshot.rows.map((r,i)=>i===0?{...r,notApplicable:'так'}:r)}
];
for(const bad of badPayloads){assert.throws(()=>archive.validateESGArchive({esg:bad}));assert.equal(replacements,0);}
assert.deepEqual(JSON.parse(JSON.stringify(archive.esgArchiveData())),snapshot);
button.click();archive.importData({esg:snapshot},true);
assert.equal(fields[0].value,'na');
assert.equal(notes[0].value,'Цей критерій не застосовується до умовної діяльності.');
assert.deepEqual(JSON.parse(JSON.stringify(archive.esgArchiveData())),snapshot);
archive.importData({},true);
assert.ok(fields.every(f=>f.value==='0'));
assert.ok([...notes,...sources].every(f=>f.value===''));
assert.match(out.textContent,/Ризик не визначено/);
console.log('ESG archive: v1 compatibility, v2 round trip, mandatory N/A justification and malformed payload rejection passed');
const reportSummary=esgContext.FinmonitoringESG.summarize(snapshot.rows);
assert.equal(reportSummary.complete,true);assert.equal(reportSummary.level,'високий');assert.equal(reportSummary.counts.applicable,5);assert.equal(reportSummary.counts.notApplicable,1);assert.equal(reportSummary.counts.notApplicableDocumented,1);
assert.equal(reportSummary.rows[0].status,'Не застосовується');assert.equal(reportSummary.rows[0].note,'Цей критерій не застосовується до умовної діяльності.');
const emptySummary=esgContext.FinmonitoringESG.summarize(Array.from({length:6},()=>({score:0,notApplicable:false,note:'',source:''})));assert.equal(emptySummary.complete,false);assert.equal(emptySummary.level,null);assert.equal(emptySummary.maxLevel,null);assert.ok(emptySummary.rows.every(r=>r.status==='Немає даних'));
const incompleteRows=snapshot.rows.map(r=>({...r}));incompleteRows[1].source='';assert.equal(esgContext.FinmonitoringESG.summarize(incompleteRows).complete,false);
const reportStart=html.indexOf('function report(){'),reportEnd=html.indexOf('function valid(){',reportStart);assert.ok(reportStart>=0&&reportEnd>reportStart,'Report function missing');
const reportFields={caseid:{value:'TEST-ESG'},kind:{value:'Юридична особа'},date:{value:'2026-12-20'},first:{value:'Перевірено'},second:{value:'Продовжити моніторинг'},third:{value:''},next:{value:'Повторна оцінка'},report:{textContent:''}};
const reportContext=vm.createContext({entries:()=>[],$:id=>reportFields[id],esgArchiveData:()=>snapshot,FinmonitoringESG:esgContext.FinmonitoringESG});const makeReport=vm.runInContext(html.slice(reportStart,reportEnd)+'\nreport',reportContext,{timeout:1000});const reportData=makeReport();
assert.equal(Object.hasOwn(reportData,'esg'),false);assert.equal(archive.validateESGArchive(reportData),null);assert.match(reportFields.report.textContent,/ESG — експертна оцінка ризиків/);assert.match(reportFields.report.textContent,/Підсумковий рівень ESG: високий/);
assert.match(reportFields.report.textContent,/G — антикорупційні заходи та внутрішній контроль/);assert.match(reportFields.report.textContent,/Не застосовується/);assert.match(reportFields.report.textContent,/Цей критерій не застосовується до умовної діяльності/);assert.match(reportFields.report.textContent,/Джерело: source 2/);
assert.deepEqual(JSON.parse(JSON.stringify(archive.validateESGArchive(reportData))),snapshot.rows);
const csvStart=html.indexOf('function esgCsvRows('),csvEnd=html.indexOf('function report(){',csvStart);assert.ok(csvStart>=0&&csvEnd>csvStart,'ESG CSV row builder missing');
const buildEsgCsv=vm.runInNewContext(html.slice(csvStart,csvEnd)+'\nesgCsvRows',{}, {timeout:1000});const esgCsv=buildEsgCsv(reportSummary,'TEST-ESG','2026-12-20');
assert.equal(esgCsv.length,8);assert.deepEqual(JSON.parse(JSON.stringify(esgCsv[1])),['Справа','Дата','ESG — критерій','Статус','Обґрунтування / джерело']);assert.equal(esgCsv[2][2],'E — екологічні дозволи та порушення');assert.equal(esgCsv[2][3],'Не застосовується');assert.match(esgCsv[2][4],/Цей критерій не застосовується/);assert.match(esgCsv[2][4],/Джерело: не надано/);
console.log('ESG report: six criteria, N/A reasons, summary counts, JSON archive compatibility and CSV export rows passed');

async function checkEncryptedESG(){
 const lines=html.split('\n');
 const cryptoCode=['const b64=','const un64=','async function derive(','async function write(','async function decodeArchive('].map(prefix=>{
  const line=lines.find(l=>l.startsWith(prefix));assert.ok(line,'Missing '+prefix);return line;
 }).join('\n');
 let raw=null,writes=0;
 const ctx=vm.createContext({
  crypto:require('node:crypto').webcrypto,Uint8Array,TextEncoder,TextDecoder,
  enc:new TextEncoder(),dec:new TextDecoder(),btoa,atob,
  validateCase:d=>archive.validateESGArchive(d),
  commitArchive(next,expected){assert.equal(raw,expected);raw=next;writes++;}
 });
 vm.runInContext(cryptoCode,ctx,{timeout:1000});
 const pass='synthetic-test-password-only';
 const items=[{id:'test-esg',saved:'2026-01-01T00:00:00Z',data:{esg:snapshot}}];
 await ctx.write(pass,items,null);
 const original=raw;
 assert.equal(writes,1);
 assert.ok(!raw.includes('Цей критерій'));
 assert.deepEqual(JSON.parse(JSON.stringify(await ctx.decodeArchive(raw,pass))),items);
 await assert.rejects(ctx.decodeArchive(raw,'incorrect-test-password'),/Архів не змінено/);
 const damaged=JSON.parse(raw),bytes=Buffer.from(damaged.data,'base64');bytes[0]^=1;damaged.data=bytes.toString('base64');
 await assert.rejects(ctx.decodeArchive(JSON.stringify(damaged),pass),/Архів не змінено/);
 await assert.rejects(ctx.decodeArchive(raw.slice(0,-1),pass),/Архів не змінено/);
 assert.equal(raw,original);assert.equal(writes,1);
 const envelope=JSON.parse(original);
 assert.equal(envelope.v,1);
 assert.equal(Buffer.from(envelope.salt,'base64').length,16);
 assert.equal(Buffer.from(envelope.iv,'base64').length,12);
 for(const bad of [{...envelope,v:2},{...envelope,salt:'AA=='},{...envelope,iv:'AA=='},{...envelope,data:'AA=='}])await assert.rejects(ctx.decodeArchive(JSON.stringify(bad),pass),/Архів не змінено/);
 assert.equal(raw,original);assert.equal(writes,1);
 await ctx.write(pass,items,original);
 const second=JSON.parse(raw);
 assert.notEqual(second.salt,envelope.salt);assert.notEqual(second.iv,envelope.iv);assert.notEqual(second.data,envelope.data);
 assert.deepEqual(JSON.parse(JSON.stringify(await ctx.decodeArchive(raw,pass))),items);
 const validRaw=raw;
 for(const invalid of [[items[0],items[0]],[{...items[0],saved:'invalid'}],Array.from({length:21},(_,i)=>({...items[0],id:'test-'+i}))]){
  await ctx.write(pass,invalid,raw);
  const invalidRaw=raw,before=writes;
  await assert.rejects(ctx.decodeArchive(invalidRaw,pass),/Архів не змінено/);
  assert.equal(raw,invalidRaw);assert.equal(writes,before);
 }
 assert.deepEqual(JSON.parse(JSON.stringify(await ctx.decodeArchive(validRaw,pass))),items);
 console.log('ESG WebCrypto: encrypted round trip, wrong password, tampering, envelope validation and invalid authenticated archives passed');
}
checkEncryptedESG().catch(error=>{console.error(error);process.exitCode=1;});
