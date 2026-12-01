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
