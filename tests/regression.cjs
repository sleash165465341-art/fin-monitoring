// Локальна перевірка без мережі та залежностей. Node.js 18+.
// Запуск: node tests/regression.cjs
// Структурна перевірка не замінює браузерні тести.
const fs = require('node:fs');
const path = require('node:path');
function audit(html) {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
  if (!scripts.length) throw new Error('Не знайдено JavaScript');
  for (const [i, match] of scripts.entries()) {
    if (/\bsrc\s*=|\btype\s*=/i.test(match[1])) throw new Error('Потрібна окрема перевірка скрипту: ' + i);
    try { new Function(match[2]); } catch (error) { throw new Error('Синтаксис блоку ' + (i+1) + ': ' + error.message); }
  }
  for (const filename of ['Finmonitoring-support.txt', 'Finmonitoring-request.txt']) {
    const matches = scripts.filter(m => m[2].includes(filename));
    if (matches.length !== 1) throw new Error('Неоднозначний обробник: ' + filename);
    const prefix = matches[0][2].split(filename)[0];
    const guard = prefix.lastIndexOf('if(!window.confirm(');
    if (guard < 0 || !/\)\)return;/.test(prefix.slice(guard)) || prefix.indexOf('new Blob', guard) < 0) throw new Error('Відсутня очікувана структура підтвердження: ' + filename);
  }
  return scripts.length;
}
const count = audit(fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8'));
console.log('Синтаксис: '+count+' блоків; структура підтвердження: 2/2');

function auditFinancial(html) {
  const assert = require('node:assert/strict');
  const blocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].filter(m => /\bid="fm99-script"/.test(m[1]));
  assert.equal(blocks.length, 1);
  const script = blocks[0][2];
  // Виконуємо справжні функції сайту, без дублювання формул.
  const start = script.indexOf('function metrics(v)');
  const end = script.indexOf('validateFinancialArchive=validateFinancial;');
  assert.ok(start >= 0 && end > start);
  const elements = new Map();
  const document = {getElementById(id) { if (!elements.has(id)) elements.set(id, {}); return elements.get(id); }};
  const {metrics, validateFinancial} = new Function('document', script.slice(start,end) + ';return {metrics,validateFinancial};')(document);
  const v = {assets:10000,current:4000,liabilities:6000,short:2000,revenue:8000,profit:1200};
  assert.deepEqual(metrics(v), [2,.6,.15,2000]);
  assert.equal(metrics({...v,profit:-1200})[2], -.15);
  assert.deepEqual(metrics({...v,short:0,assets:0,revenue:0}), [null,null,null,4000]);
  assert.deepEqual(metrics({...v,current:null,profit:null}), [null,.6,null,null]);
  const row = {year:2025,source:'Тест',v};
  const data = {caseId:'TEST',type:'ЮО',financial:[row]};
  assert.deepEqual(validateFinancial(data)[0].vals,[2,.6,.15,2000]);
  assert.throws(()=>validateFinancial({...data,financial:[{...row,v:{...v,current:11000}}]}), /Неузгоджений баланс/);
  assert.throws(()=>validateFinancial({...data,financial:[{...row,v:{...v,short:7000}}]}), /Неузгоджений баланс/);
  assert.throws(()=>validateFinancial({...data,financial:[{...row,v:{...v,assets:-1}}]}), /Некоректний фінансовий показник/);
  assert.throws(()=>validateFinancial({...data,financial:[row,row]}), /Некоректний фінансовий запис/);
  assert.throws(()=>validateFinancial({...data,financial:Array.from({length:11},(_,i)=>({...row,year:2000+i}))}), /Некоректна фінансова історія/);
  assert.deepEqual(validateFinancial({}),[]);
  console.log('Фінансові регресії: 11/11');
}
auditFinancial(fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8'));

function auditAML(html) {
  const assert = require('node:assert/strict');
  const blocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].filter(m => m[2].includes('function score(w,a)'));
  assert.equal(blocks.length, 1);
  const script = blocks[0][2];
  const take = (start, end) => {
    const a = script.indexOf(start), b = script.indexOf(end,a);
    assert.ok(a >= 0 && b > a);
    return script.slice(a,b);
  };
  const model = {criteria:[],indicators:[],special:[],max:4};
  const elements = new Map();
  const by = id => {if(!elements.has(id)) elements.set(id,{addEventListener(type,fn){this['on'+type]=fn;}});return elements.get(id);};
  const {score,level,summary,update} = new Function('model','by',take('function score(w,a)','by(\'fm87-xlsx\').onchange')+take('function hasDocumentedEvidence(raw)','by(\'fm88-report\').onclick')+';return {score,level,summary,update};')(model,by);
  for (let w=1;w<=4;w++) {
    assert.deepEqual(['','Ні','Частково','Так','Не встановлено'].map(a=>score(w,a)),[0,0,Math.max(1,w-1),w,w]);
  }
  assert.deepEqual([0,.1999,.2,.4499,.45,.6999,.7,1].map(level),['Низький','Низький','Середній','Середній','Високий','Високий','Неприйнятно високий','Неприйнятно високий']);
  const criterion = {weight:4,critical:true,answer:{value:''},evidence:{value:''},card:{dataset:{}}};
  model.criteria=[criterion];
  update(); assert.match(by('fm87-level').textContent,/не завершено/);
  assert.equal(summary().preliminary,'НЕ ЗАПОВНЕНО');
  criterion.answer.value='Так'; update();
  assert.match(by('fm87-level').textContent,/Критичний сигнал/);
  assert.equal(summary().critical,1);
  assert.equal(criterion.card.dataset.flag,'yes');
  criterion.answer.value='Не встановлено'; criterion.evidence.value='Тест'; update();
  assert.match(by('fm87-level').textContent,/невирішені фактори/);
  assert.equal(summary().points,4);
  criterion.answer.value='Ні'; update();
  assert.match(by('fm87-level').textContent,/Низький/);
  assert.equal(summary().documented,1);
  assert.equal(criterion.card.dataset.flag,'no');
  // Регресії підсумку звіту: докази та пріоритет критичного сигналу.
  criterion.evidence.value='';
  assert.match(summary().preliminary,/ОЦІНКУ НЕ ЗАВЕРШЕНО/);
  criterion.evidence.value='Тест';
  assert.equal(summary().preliminary,'Низький');
  criterion.answer.value='Частково';
  assert.match(summary().preliminary,/ПОТРІБЕН РОЗГЛЯД/);
  criterion.answer.value='Не встановлено';
  assert.match(summary().preliminary,/ПОТРІБЕН РОЗГЛЯД/);
  criterion.answer.value='Так';
  model.criteria.push({...criterion,answer:{value:''},evidence:{value:''}});
  assert.equal(summary().preliminary,'Неприйнятно високий');
  criterion.answer.value='Ні';
  assert.equal(summary().preliminary,'НЕ ЗАПОВНЕНО');
  model.criteria=[criterion];
  criterion.answer.value='Ні';
  criterion.evidence.value='Тест';
  const field = value => ({c:{value}});
  const row = {inputs:[field(''),field('')]};
  model.special=[row];
  assert.equal(summary().specialPending,1);
  assert.match(summary().preliminary,/незавершені спеціальні перевірки/);
  update(); assert.match(by('fm87-level').textContent,/незавершені спеціальні перевірки/);
  row.inputs[0].c.value='Перевірено';
  row.inputs[1].c.value='   ';
  assert.equal(summary().specialPending,1);
  row.inputs[1].c.value='Джерело';
  assert.equal(summary().specialPending,0);
  assert.equal(summary().preliminary,'Низький');
  assert.equal(summary().points,0);
  row.inputs[1].c.value='';
  criterion.answer.value='Так';
  assert.equal(summary().preliminary,'Неприйнятно високий');
  // Заглушки не є доказами завершення спеціальної перевірки.
  for (const [value,pending] of [
    ['—',1], ['Н/Д',1], ['N/A',1], ['Не встановлено.',1],
    ['НЕ ПЕРЕВІРЕНО',1], ['невідомо',1], ['немає даних',1],
    ['не застосовується',1], ['Не застосовується: клієнт не є юридичною особою',0],
    ['Витяг з реєстру, перевірено',0]
  ]) {
    criterion.answer.value='Ні';
    row.inputs[1].c.value=value;
    assert.equal(summary().specialPending,pending,value);
    assert.equal(summary().points,0);
    update();
    if(pending) {
      assert.match(summary().preliminary,/незавершені спеціальні перевірки/);
      assert.match(by('fm87-level').textContent,/незавершені спеціальні перевірки/);
    } else {
      assert.equal(summary().preliminary,'Низький');
      assert.match(by('fm87-level').textContent,/Низький/);
    }
  }
  console.log('AML: заглушки спеціальних перевірок — 10/10');
  // Дата перегляду ПЕП-КБВ: календарна коректність та узгодженість звіту.
  row.inputs[1].label='Дата перегляду';
  for (const [value,pending] of [
    ['2026-12-05',0], ['2027-01-01',0], ['2024-02-29',0],
    ['2026-02-29',1], ['2026-04-31',1], ['2026-13-01',1],
    ['',1], ['Н/Д',1], ['0000-01-01',1]
  ]) {
    row.inputs[1].c.value=value;
    assert.equal(summary().specialPending,pending,value);
    assert.equal(summary().points,0);
    update();
    assert.match(summary().preliminary,pending?/незавершені спеціальні перевірки/:/Низький/);
    assert.match(by('fm87-level').textContent,pending?/незавершені спеціальні перевірки/:/Низький/);
  }
  delete row.inputs[1].label;
  row.inputs[1].c.value='Джерело';
  console.log('AML: календарні дати перегляду — 9/9');
  // ПЕП-КБВ: визначені відповіді, обґрунтування та узгодженість звіту.
  model.special=[{module:'PEP-КБВ',inputs:[
    {label:'Відповідь',c:{value:''}},
    {label:'Документований висновок',c:{value:''}},
    {label:'Дата перегляду',c:{value:'2027-01-01'}},
    {label:'Джерело',c:{value:'Витяг з реєстру'}}
  ]}];
  const pep=model.special[0].inputs;
  for(const [answer,reason,pending] of [
    ['Так','Витяг',0],['Ні','Витяг',0],['Не встановлено','Витяг',1],
    ['','Витяг',1],['довільно','Витяг',1],
    ['Не застосовується','Клієнт ФО',0],['Не застосовується','Н/Д',1],['Так','',1]
  ]){
    pep[0].c.value=answer;pep[1].c.value=reason;
    update();
    assert.equal(summary().specialPending,pending);
    assert.equal(summary().points,0);
    assert.match(summary().preliminary,pending?/незавершені спеціальні перевірки/:/Низький/);
    assert.match(by('fm87-level').textContent,pending?/незавершені спеціальні перевірки/:/Низький/);
  }
  model.special=[row];
  console.log('AML: відповіді ПЕП-КБВ — 8/8');
  const dueStatus = new Function(take('function validReviewDate','function specialReview')+';return reviewDueStatus')();
  for(const [date,expected] of [
    ['','Дата не визначена'],['2026-02-30','Дата не визначена'],
    ['2026-12-04','Прострочено'],['2026-12-05','Строк сьогодні'],
    ['2026-12-06','Наближається строк'],['2027-01-04','Наближається строк'],
    ['2027-01-05','Строк не настав'],['2028-02-29','Строк не настав']
  ]) assert.equal(dueStatus(date,'2026-12-05'),expected);
  assert.match(html,/id="fm88-due"/);
  assert.match(script,/reassessmentDue:by\('fm88-due'\).value/);
  assert.match(script,/reassessmentStatus:reviewDueStatus/);
  assert.match(script,/savedFields=\['fm88-due'/);
  console.log('AML: строки переоцінки — 8/8');
  const calcDue = new Function(take('function validReviewDate','function reviewDueStatus')+';return calculateReviewDue')();
  for(const [date,months,expected] of [
    ['2026-01-31',1,'2026-02-28'],['2028-01-31',1,'2028-02-29'],
    ['2026-12-05',12,'2027-12-05'],['2026-12-05',0,''],
    ['2026-02-30',1,''],['2026-12-05',1.5,''],['2026-12-05',121,''],
    ['2026-12-31',1,'2027-01-31'],['2028-02-29',12,'2029-02-28'],
    ['2026-12-05',120,'2036-12-05'],['',1,'']
  ]) assert.equal(calcDue(date,months),expected);
  assert.match(html,/id="fm88-calc-due"/);
  assert.match(script,/savedFields=\['fm88-due','fm88-last','fm88-period'/);
  console.log('AML: калькулятор переоцінки — 11/11');
  const eligible = new Function(take('function eligibleReviewRisk','function calculateReviewDue')+';return eligibleReviewRisk')();
  for(const [risk,expected] of [['Низький',true],['Середній',true],['Високий',true],['Неприйнятно високий',false],['',false],['інший',false]]) assert.equal(eligible(risk),expected);
  assert.match(html,/id="fm88-approved-risk"/);
  assert.match(script,/reassessmentApprovedRisk:by\('fm88-approved-risk'\).value/);
  assert.match(script,/reassessmentIntervalMonths:by\('fm88-period'\).value/);
  assert.match(script,/if\(!eligibleReviewRisk\(risk\)\)/);
  console.log('AML: погоджений рівень ризику — 6/6');





  // Індикатори не додають балів, але незавершена перевірка потребує розгляду.
  criterion.answer.value='Ні';
  row.inputs[1].c.value='Джерело';
  const indicator = {answer:{value:''},evidence:{value:''}};
  model.indicators=[indicator];
  for (const [answer,evidence,pending] of [
    ['','',1], ['Ні','   ',1], ['Так','',1],
    ['Не встановлено','Джерело',1], ['Ні','Джерело',0], ['Так','Джерело',0]
  ]) {
    indicator.answer.value=answer;
    indicator.evidence.value=evidence;
    const q=summary();
    assert.equal(q.indicatorPending,pending);
    assert.equal(q.points,0);
    assert.equal(q.indicatorsDetected,answer==='Так'?1:0);
    update();
    if(pending) {
      assert.match(q.preliminary,/незавершені або невизначені індикатори/);
      assert.match(by('fm87-level').textContent,/незавершені або невизначені індикатори/);
    } else if(answer==='Так') {
      assert.match(q.preliminary,/підтверджені індикатори/);
      assert.match(by('fm87-level').textContent,/підтверджені індикатори/);
      assert.match(q.preliminary,/Низький/);
    } else {
      assert.equal(q.preliminary,'Низький');
      assert.doesNotMatch(by('fm87-level').textContent,/підтверджені індикатори/);
      assert.match(by('fm87-level').textContent,/Низький/);
    }
  }
  indicator.answer.value='';
  criterion.answer.value='Так';
  assert.equal(summary().preliminary,'Неприйнятно високий');
  update(); assert.match(by('fm87-level').textContent,/Критичний сигнал/);
  // Єдиний контроль доказів: критерії та індикатори, інтерфейс і звіт.
  criterion.answer.value='Ні';
  for (const [evidence,valid] of [
    ['',false], ['—',false], ['Н/Д',false], ['N/A',false],
    ['Не перевірено.',false], ['невідомо',false],
    ['Н / Д',false], ['Н.Д.',false], ['N.A.',false],
    ['Не\u200b перевірено',false], ['\uFEFFН/Д',false],
    ['ЄДР, витяг 05.12.2026',true],
    ['Не застосовується: клієнт ФО',true]
  ]) {
    indicator.answer.value='Ні';
    indicator.evidence.value='Джерело';
    criterion.evidence.value=evidence;
    update();
    let q=summary();
    assert.equal(q.documented,valid?1:0,evidence);
    assert.equal(q.points,0);
    assert.equal(by('fm87-complete').textContent,valid?'1 / 1':'0 / 1');
    assert.match(q.preliminary,valid?/Низький/:/ОЦІНКУ НЕ ЗАВЕРШЕНО/);
    assert.match(by('fm87-level').textContent,valid?/Низький/:/не завершено/);
    criterion.evidence.value='Джерело';
    indicator.evidence.value=evidence;
    update();
    q=summary();
    assert.equal(q.indicatorsDocumented,valid?1:0,evidence);
    assert.equal(q.indicatorPending,valid?0:1,evidence);
    assert.equal(q.points,0);
    assert.match(q.preliminary,valid?/Низький/:/незавершені або невизначені індикатори/);
    assert.match(by('fm87-level').textContent,valid?/Низький/:/незавершені або невизначені індикатори/);
  }
  criterion.answer.value='Так';
  criterion.evidence.value='—';
  indicator.evidence.value='Н/Д';
  update();
  assert.equal(summary().preliminary,'Неприйнятно високий');
  assert.equal(summary().points,4);
  assert.match(by('fm87-level').textContent,/Критичний сигнал/);
  model.special=[{module:'Санкції-терор',inputs:[{label:'Результат',c:{value:'Підтверджений збіг'}},{label:'Джерело',c:{value:''}}]}];
  for(const answer of ['','Ні','Так','Не встановлено']){
    criterion.answer.value=answer;
    update();
    assert.equal(summary().sanctionsConfirmed,1);
    assert.match(summary().preliminary,/КРИТИЧНИЙ САНКЦІЙНИЙ/);
    assert.match(by('fm87-level').textContent,/Критичний санкційний/);
    assert.equal(summary().points,score(4,answer));
  }
  console.log('AML: єдиний контроль доказів — 27/27');
  console.log('AML: індикатори — 7/7');
  console.log('AML: спеціальні перевірки — 8/8');
  console.log('AML: 6 регресій підсумку звіту — пройдено');
  console.log('AML: ваги, пороги, критичні та невирішені фактори — пройдено');
}

auditAML(fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8'));

async function auditSpecialImport(html) {
  const assert = require('node:assert/strict');
  const start = html.indexOf("const special=[];for(const [sheetNo,name]");
  const end = html.indexOf("const previousModel=model,containers=",start);
  assert.ok(start >= 0 && end > start);
  const run = new Function('sheets','rows','get','ss','by','node','control',
    'return (async()=>{'+html.slice(start,end)+'return special;})()');
  const names = ['Ризик-профіль','Індикатори','PEP-КБВ','Санкції-терор'];
  const pep = [{A:'Питання'},{A:'Тест ПЕП'}];
  const sanctions = [{A:'Об’єкт перевірки'},{A:'Тест санкцій'}];
  const execute = (p,s,n=names) => run(n,x=>x,async x=>x.endsWith('sheet3.xml')?p:s,[],
    ()=>({replaceChildren(){},append(){}}),()=>({append(){}}),()=>[{},{}]);
  const result = await execute(pep,sanctions);
  assert.deepEqual(result.map(x=>x.module),names.slice(2));
  assert.deepEqual(result.map(x=>x.inputs.length),[6,6]);
  await assert.rejects(()=>execute(pep.slice(0,1),sanctions),/не містить позицій/);
  await assert.rejects(()=>execute(pep,sanctions.slice(0,1)),/не містить позицій/);
  await assert.rejects(()=>execute([...pep.slice(0,1),{A:'   '}],sanctions),/не містить позицій/);
  await assert.rejects(()=>execute([],sanctions),/Невідомий формат/);
  await assert.rejects(()=>execute(pep,sanctions,names.slice(0,3)),/Відсутній модуль/);
  console.log('Імпорт спеціальних модулів: 7/7');
}
auditSpecialImport(fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8')).catch(error=>{console.error(error);process.exitCode=1;});

function auditIndicatorCodes(html) {
  const assert = require('node:assert/strict');
  const matches = html.match(/function validateIndicatorCodes\(ind\)\{[^\n]+\}/g) || [];
  assert.equal(matches.length, 1);
  const validate = new Function(matches[0] + ';return validateIndicatorCodes;')();
  const rows = Array.from({length:47}, (_,i)=>({A:'I-'+(i+1)}));
  assert.doesNotThrow(()=>validate(rows));
  assert.throws(()=>validate(rows.slice(1)), /Очікується 47/);
  assert.throws(()=>validate([...rows,{A:'I-48'}]), /Очікується 47/);
  for (const code of ['I-1',' i-1 ','I–1','Ｉ-１']) {
    assert.throws(()=>validate([...rows.slice(0,46),{A:code}]), /дублюються/);
  }
  console.log('Унікальність кодів індикаторів: 7/7');
}
auditIndicatorCodes(fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8'));

async function auditRepeatImport(html) {
  const assert = require('node:assert/strict');
  const start=html.indexOf("by('fm87-xlsx').onchange=");
  const end=html.indexOf(";by('fm87-body').addEventListener",start);
  assert.ok(start>=0 && end>start);
  for(const accepted of [false,true]){
    const previous={criteria:[{answer:{value:'Так'}}]};
    const elements=new Map();
    const by=id=>{if(!elements.has(id))elements.set(id,{hidden:false});return elements.get(id);};
    const status={textContent:'Попередня оцінка'};
    let calls=0;
    const run=new Function('by','status','confirm','unzip','model',html.slice(start,end)+';return {handler:by("fm87-xlsx").onchange,current:()=>model};');
    const {handler,current}=run(by,status,()=>accepted,async()=>{calls++;throw Error('Тест пошкодженого файлу');},previous);
    const target={files:[{}],value:'test.xlsx',disabled:false};
    await handler({target});
    assert.equal(calls,accepted?1:0);
    assert.equal(current(),previous);
    assert.equal(current().criteria[0].answer.value,'Так');
    assert.equal(by('fm87-body').hidden,false);
    assert.equal(target.disabled,false);
    assert.equal(target.value,'');
    assert.equal(status.textContent,accepted?'Імпорт не виконано: Тест пошкодженого файлу':'Попередня оцінка');
  }
  console.log('Повторний імпорт: 2/2');
}
auditRepeatImport(fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8')).catch(error=>{console.error(error);process.exitCode=1;});

function auditImportCommit(html) {
  const assert = require('node:assert/strict');
  const start=html.indexOf('const previousModel=model,containers=');
  const end=html.indexOf('throw commitError}',start)+'throw commitError}'.length;
  assert.ok(start>=0 && end>start);
  const execute=new Function('by','model','host','ih','special','type','max','criteria','indicators','status','update',
    'try{'+html.slice(start,end)+';return {model};}catch(error){return {model,error};}');
  const ids=['fm87-rows','fm87-indicators','fm88-pep','fm88-sanctions'];
  const fields=['fm88-reassess','fm87-judgment','fm87-filter'];
  const summaries=['fm87-complete','fm87-score','fm87-critical','fm87-level'];
  for(const fail of [...ids,'update',null]){
    const previous={criteria:[{answer:{value:'Так'}}]};
    const elements=new Map();
    let failed=false;
    const by=id=>{
      if(!elements.has(id))elements.set(id,{childNodes:[{value:'old-'+id}],value:'old-'+id,textContent:'old-'+id,hidden:true,
        replaceChildren(...nodes){if(id===fail&&!failed){failed=true;throw Error('test failure');}this.childNodes=nodes;}});
      return elements.get(id);
    };
    const oldNodes=ids.map(id=>by(id).childNodes[0]);
    const stage=()=>({childNodes:[{value:'new'}]});
    const special=[{module:'PEP-КБВ',stage:stage()},{module:'Санкції-терор',stage:stage()}];
    const result=execute(by,previous,stage(),stage(),special,'ЮО',4,[],[],{},()=>{
      for(const id of summaries)by(id).textContent='new';
      if(fail==='update')throw Error('test failure');
    });
    if(fail){
      assert.match(result.error.message,/test failure/);
      assert.equal(result.model,previous);
      ids.forEach((id,i)=>assert.equal(by(id).childNodes[0],oldNodes[i]));
      fields.forEach(id=>assert.equal(by(id).value,'old-'+id));
      summaries.forEach(id=>assert.equal(by(id).textContent,'old-'+id));
      assert.equal(by('fm87-body').hidden,true);
    }else{
      assert.equal(result.error,undefined);
      assert.equal(result.model.type,'ЮО');
      ids.forEach(id=>assert.equal(by(id).childNodes[0].value,'new'));
      fields.forEach(id=>assert.equal(by(id).value,''));
      assert.equal(by('fm87-body').hidden,false);
    }
  }
  console.log('Заміна AML: 6/6');
}
auditImportCommit(fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8'));

async function auditZip(html) {
  const assert = require('node:assert/strict');
  const {TextDecoder} = require('node:util');
  const start=html.indexOf('async function unzip(f)');
  const end=html.indexOf('function node(tag,value)',start);
  assert.ok(start>=0 && end>start);
  const unzip=new Function('text',html.slice(start,end)+';return unzip;')(new TextDecoder());
  // Синтетичний ZIP: один незжатий запис a з вмістом x.
  function fixture() {
    const b=new Uint8Array(101), v=new DataView(b.buffer);
    v.setUint32(0,0x04034b50,true);
    v.setUint16(26,1,true); b[30]=97; b[31]=120;
    v.setUint32(32,0x02014b50,true);
    v.setUint32(52,1,true); v.setUint32(56,1,true);
    v.setUint16(60,1,true); b[78]=97;
    v.setUint32(79,0x06054b50,true);
    v.setUint16(87,1,true); v.setUint16(89,1,true);
    v.setUint32(91,47,true); v.setUint32(95,32,true);
    return {b,v,file:{size:b.length,arrayBuffer:async()=>b.buffer}};
  }
  const get=await unzip(fixture().file);
  assert.equal(await get('a'),'x');
  assert.equal(await get('missing'),'');
  for(const [offset,value,width,pattern] of [
    [89,0,16,/розмір ZIP-каталогу/],
    [89,2,16,/Пошкоджений ZIP/],
    [91,46,32,/межі ZIP-запису/],
    [91,48,32,/межі ZIP-каталогу/],
    [74,3,32,/межі ZIP-запису/]
  ]) {
    const {v,file}=fixture();
    if(width===16)v.setUint16(offset,value,true);else v.setUint32(offset,value,true);
    await assert.rejects(()=>unzip(file),pattern);
  }
  const truncated=fixture();
  truncated.v.setUint16(28,2,true);
  const read=await unzip(truncated.file);
  await assert.rejects(()=>read('a'),/Обрізаний ZIP-запис/);
  console.log('Межі ZIP/XLSX: 8/8');
}
auditZip(fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8')).catch(error=>{console.error(error);process.exitCode=1;});

async function auditZipLimits(html) {
  const assert = require('node:assert/strict');
  const {TextDecoder} = require('node:util');
  const start=html.indexOf('async function unzip(f)');
  const end=html.indexOf('function node(tag,value)',start);
  assert.ok(start>=0 && end>start);
  let cancelled=0, reads=0, chunks=[];
  const BlobMock=class {
    constructor(parts){this.parts=parts;}
    stream(){return {pipeThrough:()=>({getReader:()=>({
      read:async()=>{reads++;return chunks.length?{done:false,value:chunks.shift()}:{done:true};},
      cancel:async()=>{cancelled++;}
    })})};}
    async arrayBuffer(){return Uint8Array.from(this.parts.flatMap(p=>Array.from(p))).buffer;}
  };
  const unzip=new Function('text','Blob','DecompressionStream',html.slice(start,end)+';return unzip;')(new TextDecoder(),BlobMock,class {});
  function fixture(sizes){
    const n=sizes.length, central=32*n, end=central+47*n;
    const b=new Uint8Array(end+22),v=new DataView(b.buffer);
    sizes.forEach((raw,i)=>{
      const off=32*i,p=central+47*i;
      v.setUint32(off,0x04034b50,true);v.setUint16(off+26,1,true);
      b[off+30]=97+i;
      v.setUint32(p,0x02014b50,true);v.setUint16(p+10,8,true);
      v.setUint32(p+20,1,true);v.setUint32(p+24,raw,true);
      v.setUint16(p+28,1,true);v.setUint32(p+42,off,true);b[p+46]=97+i;
    });
    v.setUint32(end,0x06054b50,true);v.setUint16(end+8,n,true);v.setUint16(end+10,n,true);
    v.setUint32(end+12,47*n,true);v.setUint32(end+16,central,true);
    return {size:b.length,arrayBuffer:async()=>b.buffer};
  }
  await unzip(fixture([8000000,8000000,8000000,8000000]));
  await assert.rejects(()=>unzip(fixture([8000000,8000000,8000000,8000000,1])),/32 МБ/);
  await assert.rejects(()=>unzip(fixture([8000001])),/Завеликий/);
  const get=await unzip(fixture([2]));
  chunks=[Uint8Array.of(120),Uint8Array.of(121)];
  assert.equal(await get('a'),'xy');
  assert.equal(cancelled,0);
  chunks=[Uint8Array.of(120,121,122),Uint8Array.of(123)];
  reads=0;
  await assert.rejects(()=>get('a'),/Некоректний розпакований розмір/);
  assert.equal(cancelled,1);assert.equal(reads,1);
  chunks=[Uint8Array.of(120)];
  await assert.rejects(()=>get('a'),/Некоректний розпакований розмір/);
  assert.equal(cancelled,1);
  console.log('Ліміти розпакування XLSX: 6/6');
}
auditZipLimits(fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8')).catch(error=>{console.error(error);process.exitCode=1;});
