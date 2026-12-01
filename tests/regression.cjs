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
