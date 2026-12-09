// Run: node tests/aml-review-regression.cjs
const assert=require('node:assert/strict');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/index.html'),'utf8');
function extract(name){
 const start=html.indexOf('function '+name+'(');
 assert.ok(start>=0,name);
 const tail=html.slice(start);
 for(let i=tail.indexOf('}');i>=0;i=tail.indexOf('}',i+1)){
   try{Function(tail.slice(0,i+1));return tail.slice(0,i+1)}catch(e){}
 }
 throw Error(name);
}
const names=['hasDocumentedEvidence','validReviewDate','calculateReviewDue','reviewDueStatus','reviewApprovalWarning'];
const f=Function(names.map(extract).join('\n')+';return {'+names.join(',')+'}')();
let count=0;
function eq(a,b){assert.equal(a,b);count++}
const q={critical:0,uncertain:0,sanctionsConfirmed:0,specialPending:0,indicatorPending:0,answered:10,total:10,documented:10,preliminary:'Високий'};
eq(f.reviewApprovalWarning(q,'Високий',''),'');
for(const patch of [{sanctionsConfirmed:1},{specialPending:1},{indicatorPending:1},{answered:9},{documented:9}])eq(Boolean(f.reviewApprovalWarning({...q,...patch},'Високий','')),true);
eq(Boolean(f.reviewApprovalWarning(q,'Низький','невідомо')),true);
eq(f.reviewApprovalWarning(q,'Низький','Документ 123'),'');
eq(Boolean(f.reviewApprovalWarning(null,'Високий','')),true);
eq(f.reviewApprovalWarning({...q,sanctionsConfirmed:1},'Неприйнятно високий',''),'');
for(const [date,months,expected] of [['2024-01-31',1,'2024-02-29'],['2025-01-31',1,'2025-02-28'],['2025-02-29',1,''],['2025-01-01',0,''],['2025-01-01',1.5,'']])eq(f.calculateReviewDue(date,months),expected);
for(const [date,status] of [['2026-12-05','Прострочено'],['2026-12-06','Строк сьогодні'],['2027-01-05','Наближається строк'],['2027-01-06','Строк не настав'],['','Дата не визначена']])eq(f.reviewDueStatus(date,'2026-12-06'),status);

 // Journal regression: fixed reference date, synthetic records only.
 const journalNames=['logEntryStatus','reviewLogDecisionKind','reviewLogDecisionLabel','filterReviewLog','sortReviewLog','summarizeReviewLog','reviewLogCsv'];
 const j=Function('reviewDueStatus',journalNames.map(extract).join('\n')+';return {'+journalNames.join(',')+'}')(d=>f.reviewDueStatus(d,'2026-12-06'));
 const rows=[{id:1,risk:'Низький',due:'2027-02-01'},{id:2,risk:'Високий',due:'2026-12-05'},{id:3,risk:'Неприйнятно високий',due:''},{id:4,risk:'Середній',due:'2026-12-06'},{id:5,risk:'Високий',due:'2026-12-01'}];
 eq(j.sortReviewLog(rows).map(x=>x.id).join(','),'3,5,2,4,1');
 eq(rows.map(x=>x.id).join(','),'1,2,3,4,5');
 eq(j.filterReviewLog(rows,'Високий','Прострочено').length,2);
 eq(j.filterReviewLog(rows,'Низький','Прострочено').length,0);
 eq(j.filterReviewLog(rows,'','Окреме рішення').length,1);
 eq(j.filterReviewLog(rows,'','').length,5);
 eq(JSON.stringify(j.summarizeReviewLog(rows)),JSON.stringify({counts:[1,1,2,1],overdue:2,today:1,total:5}));
 eq(JSON.stringify(j.summarizeReviewLog([])),JSON.stringify({counts:[0,0,0,0],overdue:0,today:0,total:0}));
 const csv=j.reviewLogCsv(rows);
 eq(csv.charCodeAt(0),0xFEFF);
 eq(csv.split('\r\n').length,6);
 eq(csv.split('\r\n')[1].startsWith('"3";'),true);
 eq(csv.includes('"Окреме рішення"'),true);
 eq(j.reviewLogCsv([]).split('\r\n').length,1);
 eq(j.reviewLogCsv([{id:6,risk:'a"b',due:''}]).includes('"a""b"'),true);


 // Special checks: synthetic input controls, no personal data.
 const specialNames=['hasDocumentedEvidence','validReviewDate','specialReview','indicatorPending'];
 const s=Function(specialNames.map(extract).join('\n')+';return {'+specialNames.join(',')+'}')();
 const field=(label,value)=>({label,c:{value}});
 const row=(module,...inputs)=>({module,inputs});
 eq(s.specialReview([]),0);
 eq(s.specialReview([row('PEP-КБВ')]),1);
 eq(s.specialReview([row('PEP-КБВ',field('Відповідь','Так'))]),0);
 eq(s.specialReview([row('PEP-КБВ',field('Відповідь',''))]),1);
 eq(s.specialReview([row('PEP-КБВ',field('Відповідь','Не застосовується'))]),1);
 eq(s.specialReview([row('PEP-КБВ',field('Відповідь','Не застосовується'),field('Документований висновок','Документ 123'))]),0);
 eq(s.specialReview([row('Санкції-терор',field('Результат','Підтверджений збіг'))]),0);
 eq(s.specialReview([row('Санкції-терор',field('Результат','Збігів не виявлено'))]),0);
 eq(s.specialReview([row('Санкції-терор',field('Результат','Невідомо'))]),1);
 eq(s.specialReview([row('PEP-КБВ',field('Дата перегляду','2025-02-29'))]),1);
 eq(s.specialReview([row('PEP-КБВ',field('Дата перегляду','2024-02-29'))]),0);
 eq(s.indicatorPending([{answer:{value:'Так'},evidence:{value:'Документ 123'}}]),0);
 eq(s.indicatorPending([{answer:{value:'Ні'},evidence:{value:''}}]),1);
 eq(s.indicatorPending([{answer:{value:'Не встановлено'},evidence:{value:'Документ 123'}}]),1);


 // Scoring regression: imported methodology weights and exact thresholds.
 const scoring=Function(['score','level'].map(extract).join('\n')+';return {score,level}')();
 for(const w of [1,2,3,4]){
   for(const [answer,expected] of [['',0],['Ні',0],['Так',w],['Не встановлено',w],['Частково',Math.max(1,w-1)]])eq(scoring.score(w,answer),expected);
 }
 for(const [ratio,expected] of [[0,'Низький'],[0.199999,'Низький'],[0.2,'Середній'],[0.449999,'Середній'],[0.45,'Високий'],[0.699999,'Високий'],[0.7,'Неприйнятно високий'],[1,'Неприйнятно високий']])eq(scoring.level(ratio),expected);

// Critical criteria must not be overridden by documented judgment.
for(const risk of ['Низький','Середній','Високий']){
 eq(Boolean(f.reviewApprovalWarning({...q,critical:1,preliminary:'Неприйнятно високий'},risk,'Документ 123')),true);
}
eq(f.reviewApprovalWarning({...q,critical:1},'Неприйнятно високий',''),'');
eq(f.reviewApprovalWarning({...q,critical:0},'Низький','Документ 123'),'');
eq(Boolean(f.reviewApprovalWarning({...q,critical:1,sanctionsConfirmed:1},'Високий','Документ 123')),true);

const decision=Function('reviewApprovalWarning',extract('reviewDecisionStatus')+';return reviewDecisionStatus')(f.reviewApprovalWarning);
const pending=decision({...q,specialPending:1},'Неприйнятно високий');
eq(pending.startsWith('Попередня фіксація'),true);
eq(decision(q,'Неприйнятно високий').startsWith('Потрібне окреме рішення'),true);
eq(j.reviewLogCsv([{id:1,risk:'Неприйнятно високий',due:'',decisionStatus:pending}]).includes(pending),true);
eq(j.reviewLogCsv(rows).includes('Не зафіксовано'),true);
eq(j.reviewLogCsv([]).includes('Статус рішення'),true);


 // Decision filters: legacy records must remain visible for follow-up.
 const decisions=[
 {id:11,risk:'Низький',due:'2027-02-01',decisionStatus:'Погоджений рівень для планової переоцінки'},
 {id:12,risk:'Неприйнятно високий',due:'',decisionStatus:pending},
 {id:13,risk:'Неприйнятно високий',due:'',decisionStatus:decision(q,'Неприйнятно високий')},
 {id:14,risk:'Високий',due:'2026-12-05'},
 {id:15,risk:'Неприйнятно високий',due:'',decisionStatus:'Погоджений рівень для планової переоцінки'}
 ];
 const ids=(risk,status,kind)=>j.filterReviewLog(decisions,risk,status,kind).map(e=>e.id).join(',');
 eq(ids('','',''),'11,12,13,14,15');
 eq(ids('','','pending'),'12,13,14,15');
 eq(ids('','','provisional'),'12');
 eq(ids('','','separate'),'13');
 eq(ids('','','unknown'),'14,15');
 eq(ids('','','approved'),'11');
 eq(ids('Неприйнятно високий','','pending'),'12,13,15');
 eq(ids('','Прострочено','pending'),'14');
 eq(j.filterReviewLog([],'','','pending').length,0);
 eq(ids('Низький','','pending'),'');


// Unresolved criteria cannot be converted to final approval by judgment alone.
for(const risk of ['Низький','Середній','Високий']){
 eq(Boolean(f.reviewApprovalWarning({...q,uncertain:1},risk,'Документ 123')),true);
}
eq(f.reviewApprovalWarning({...q,uncertain:1},'Неприйнятно високий',''),'');
eq(decision({...q,uncertain:1},'Неприйнятно високий').startsWith('Попередня фіксація'),true);
eq(decision({...q,uncertain:0},'Неприйнятно високий').startsWith('Потрібне окреме рішення'),true);


// Calendar boundaries and invalid reference dates.
for(const [date,months,expected] of [['0001-01-31',1,'0001-02-28'],['0099-12-31',1,'0100-01-31'],['9999-12-01',1,''],['9999-11-30',1,'9999-12-30'],['2000-01-31',1,'2000-02-29'],['1900-01-31',1,'1900-02-28']])eq(f.calculateReviewDue(date,months),expected);
for(const invalid of ['',null,0,'2026-02-30','bad','0000-01-01'])eq(f.reviewDueStatus('2026-12-07',invalid),'Дата не визначена');
eq(f.validReviewDate(null),false);
eq(f.validReviewDate(['2026-12-07']),false);


// CSV formula injection: protect text cells, including leading whitespace.
for(const value of ['=1+1','+1','-1','@SUM(1)','  =1','\ttext','\rtext','\ntext','\uFEFF=1']){
 eq(j.reviewLogCsv([{id:1,risk:'Високий',due:'',decisionStatus:value}]).includes('"'+ "'"+value+'"'),true);
}
eq(j.reviewLogCsv([{id:1,risk:'Високий',due:'',decisionStatus:'Документ 123'}]).includes('"Документ 123"'),true);

// Reject invalid risk values even with documented judgment.
for(const risk of ['',null,undefined,'невідомо','Високий ',42]){
 eq(Boolean(f.reviewApprovalWarning(q,risk,'Документ 123')),true);
}
// Journal timestamps are exported without adding client identifiers.
eq(j.reviewLogCsv([]).includes('Час фіксації (UTC)'),true);
eq(j.reviewLogCsv([{id:1,risk:'Високий',due:'',recordedAt:'2026-12-07T05:37:41.000Z'}]).includes('"2026-12-07T05:37:41.000Z"'),true);
eq(j.reviewLogCsv(rows).split('\r\n')[1].endsWith(';""'),true);
// Decision classification: malformed or unknown risk must never be approved.
const approvedStatus='Погоджений рівень для планової переоцінки';
for(const risk of ['Низький','Середній','Високий'])eq(j.reviewLogDecisionKind({risk,decisionStatus:approvedStatus}),'approved');
for(const risk of ['',null,undefined,42,'Високий ','невідомо','Неприйнятно високий'])eq(j.reviewLogDecisionKind({risk,decisionStatus:approvedStatus}),'unknown');
for(const entry of [null,undefined,{},42,{risk:'Високий',decisionStatus:42}])eq(j.reviewLogDecisionKind(entry),'unknown');
eq(j.filterReviewLog([{risk:'невідомо',decisionStatus:approvedStatus}],'','','pending').length,1);
for(const k of ['sanctionsConfirmed','critical','uncertain','specialPending','indicatorPending','answered','total','documented'])for(const v of [undefined,null,-1,NaN,Infinity,0.5,'0'])eq(Boolean(f.reviewApprovalWarning({...q,[k]:v},'Високий','Документ 123')),true);
for(const patch of [{total:0,answered:0,documented:0},{answered:11},{documented:11},{answered:9,documented:10}])eq(Boolean(f.reviewApprovalWarning({...q,...patch},'Високий','Документ 123')),true);

// Invalid counters must keep unacceptable-risk records provisional, not complete.
for(const k of ['sanctionsConfirmed','critical','uncertain','specialPending','indicatorPending','answered','total','documented'])for(const v of [undefined,null,-1,NaN,Infinity,0.5,'0'])eq(decision({...q,[k]:v},'Неприйнятно високий').startsWith('Попередня фіксація'),true);
for(const patch of [{total:0,answered:0,documented:0},{answered:11},{documented:11},{answered:9,documented:10}])eq(decision({...q,...patch},'Неприйнятно високий').startsWith('Попередня фіксація'),true);
// Invalid preliminary risk must not be overridden by judgment.
for(const preliminary of [null,undefined,42,'','НЕ ЗАПОВНЕНО','невідомо','Високий '])eq(Boolean(f.reviewApprovalWarning({...q,preliminary},'Високий','Документ 123')),true);
for(const preliminary of ['Високий','ПОТРІБЕН РОЗГЛЯД — підтверджені індикатори; документуйте рішення. Рівень за балами: Високий'])eq(f.reviewApprovalWarning({...q,preliminary},'Високий','Документ 123'),'');
// Decision status must independently enforce approval validation.
eq(decision(q,'Високий',''),approvedStatus);
eq(decision(q,'Низький','Документ 123'),approvedStatus);
eq(decision(q,'Низький',''), 'Не погоджено');
for(const risk of ['Низький','Середній','Високий','невідомо',42]) {
 for(const patch of [{critical:1},{sanctionsConfirmed:1},{uncertain:1},{specialPending:1},{indicatorPending:1},{answered:9},{documented:9},{total:0},{preliminary:'невідомо'}])eq(decision({...q,...patch},risk,'Документ 123'),'Не погоджено');
 eq(decision(null,risk,'Документ 123'),'Не погоджено');
}

// Exact decision statuses must agree with the recorded risk.
for(const [status,kind] of [[pending,'provisional'],[decision(q,'Неприйнятно високий'),'separate']]){
 for(const risk of ['Низький','Середній','Високий','',null,42,'Неприйнятно високий']){
  eq(j.reviewLogDecisionKind({risk,decisionStatus:status}),risk==='Неприйнятно високий'?kind:'unknown');
 }
 for(const malformed of [status+'!',status.split(' — ')[0], ' '+status]){
  const entry={risk:'Неприйнятно високий',decisionStatus:malformed};
  eq(j.reviewLogDecisionKind(entry),'unknown');
  eq(j.filterReviewLog([entry],'','','pending').length,1);
 }
}

// CSV validation column must agree with the journal decision filter.
eq(j.reviewLogCsv([]).includes('"Результат валідації рішення"'),true);
for(const [entry,label] of [[decisions[0],'Рівень ризику погоджено'],[decisions[1],'Попередня фіксація'],[decisions[2],'Потрібне окреме рішення'],[decisions[3],'Потребує опрацювання'],[decisions[4],'Потребує опрацювання']]){
 const line=j.reviewLogCsv([entry]).split('\r\n')[1];
 eq(j.reviewLogDecisionLabel(entry),label);
 eq(line.endsWith(';"'+label+'";""'),true);
}

// Journal summary categories must partition all records, including unknown statuses.
for(const entries of [decisions,rows,[],[...decisions,...rows]]){
 const kinds=['approved','provisional','separate','unknown'];
 eq(kinds.reduce((sum,k)=>sum+j.filterReviewLog(entries,'','',k).length,0),entries.length);
 eq(kinds.slice(1).reduce((sum,k)=>sum+j.filterReviewLog(entries,'','',k).length,0),j.filterReviewLog(entries,'','','pending').length);
}
eq(html.includes('id="fm88-quick-approved">Рівень ризику погоджено</button>'),true);
eq(html.includes("approved:'Рівень ризику погоджено'"),true);
eq(html.includes(" | Рівень ризику погоджено: "),true);

 // Mobile journal: preserve keyboard access, help association and all columns.
 const mobileRegion=html.match(/<div id="fm88-log-scroll"[^>]*>([\s\S]*?)<\/div>/);
 eq(Boolean(mobileRegion),true);
 eq((html.match(/id="fm88-log-scroll"/g)||[]).length,1);
 eq(mobileRegion[0].includes('tabindex="0"'),true);
 eq(mobileRegion[0].includes('role="region"'),true);
 eq(mobileRegion[0].includes('aria-describedby="fm88-log-scroll-help"'),true);
 eq((html.match(/id="fm88-log-scroll-help"/g)||[]).length,1);
 eq((mobileRegion[1].match(/<th>/g)||[]).length,7);
 eq(mobileRegion[1].includes('id="fm88-log-body"'),true);
 eq(/#fm88-log-scroll\{[^}]*overflow-x:auto/.test(html),true);
 eq(/#fm88-log-scroll:focus-visible\{[^}]*outline:/.test(html),true);

 // Exercise the actual export button handlers with synthetic DOM and download APIs.
 const exportIds=['fm88-log-export','fm88-log-export-filtered','fm88-log-risk','fm88-log-filter','fm88-log-decision','fm88-log-status'];
 const controls=Object.fromEntries(exportIds.map(id=>[id,{value:'',textContent:''}]));
 const downloads=[],revoked=[];
 let blob,removed=0,appended=0,confirmations=0,created=0,allowExport=true;
 const fakeURL={createObjectURL(b){created++;blob=b;return 'blob:test'},revokeObjectURL(u){revoked.push(u)}};
 const fakeDocument={body:{append(){appended++}},createElement(tag){eq(tag,'a');return {click(){downloads.push({filename:this.download,csv:blob.parts.join(''),type:blob.options.type})},remove(){removed++}}}};
 class FakeBlob{constructor(parts,options){this.parts=parts;this.options=options}}
 const start=html.indexOf("by('fm88-log-export').onclick=");
 const end=html.indexOf("by('fm88-log-clear').onclick=",start);
 eq(start>=0&&end>start,true);
 const exportRows=rows.map(e=>({...e,decisionStatus:e.id===2?'=1+1':e.decisionStatus}));
 Function('by','reviewLog','filterReviewLog','reviewLogCsv','URL','Blob','document','setTimeout','confirm',extract('exportReviewLog')+html.slice(start,end))(id=>controls[id],exportRows,j.filterReviewLog,j.reviewLogCsv,fakeURL,FakeBlob,fakeDocument,fn=>fn(),message=>{confirmations++;eq(message.includes('не шифрується'),true);return allowExport});
 const selectExport=(risk,status,decision)=>{controls['fm88-log-risk'].value=risk;controls['fm88-log-filter'].value=status;controls['fm88-log-decision'].value=decision;controls['fm88-log-export-filtered'].onclick()};
 selectExport('Високий','Прострочено','unknown');
 eq(downloads.length,1);
 eq(downloads[0].filename,'finmonitoring-review-log-filtered.csv');
 eq(downloads[0].csv,j.reviewLogCsv([exportRows[1],exportRows[4]]));
 eq(downloads[0].csv.includes('"'+ "'" +'=1+1"'),true);
 eq(downloads[0].type,'text/csv;charset=utf-8');
 selectExport('Низький','Прострочено','unknown');
 eq(downloads.length,1);
 eq(controls['fm88-log-status'].textContent,'Немає записів для експорту');
 controls['fm88-log-export'].onclick();
 eq(downloads.length,2);
 eq(downloads[1].filename,'finmonitoring-review-log.csv');
 eq(downloads[1].csv,j.reviewLogCsv(exportRows));
 selectExport('','','');
 eq(downloads.length,3);
 eq(downloads[2].csv,downloads[1].csv);
 eq(removed,3);eq(appended,3);eq(revoked.join(','),'blob:test,blob:test,blob:test');

eq(confirmations,3);eq(created,3);
 allowExport=false;
 controls['fm88-log-export'].onclick();
 eq(controls['fm88-log-status'].textContent,'Експорт скасовано');
 selectExport('Високий','Прострочено','unknown');
 eq(controls['fm88-log-status'].textContent,'Експорт скасовано');
 eq(confirmations,5);eq(created,3);eq(downloads.length,3);eq(appended,3);eq(removed,3);eq(revoked.length,3);
 selectExport('Низький','Прострочено','unknown');
 eq(confirmations,5);eq(created,3);
 console.log('AML review regression: '+count+' passed');
