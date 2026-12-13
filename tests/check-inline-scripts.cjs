// Перевірка синтаксису вбудованих класичних JavaScript-блоків.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

function check(html) {
  const blocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
  let checked = 0;
  const errors = [];
  for (const [index, block] of blocks.entries()) {
    const attrs = block[1];
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const type = attrs.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (type && !/^(?:text\/javascript|application\/javascript|)$/i.test(type[1] ?? type[2] ?? type[3])) {
      errors.push('Блок ' + (index + 1) + ': непідтримуваний тип script; потрібна окрема перевірка');
      continue;
    }
    checked++;
    try {
      new vm.Script(block[2], { filename: 'inline-script-' + (index + 1) + '.js' });
    } catch (error) {
      errors.push('Блок ' + (index + 1) + ': ' + error.message);
    }
  }
  if (!checked) errors.push('Не знайдено класичних JavaScript-блоків');
  return { checked, errors };
}

assert.deepEqual(check('<script>const x = 1;</script>'), { checked: 1, errors: [] });
assert.equal(check('<script>const = ;</script>').errors.length, 1);
assert.equal(check('<html></html>').errors.length, 1);
assert.equal(check('<script type="module">export {};</script>').errors.length, 2);

const result = check(fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8'));
console.log('Перевірено JavaScript-блоків: ' + result.checked);
for (const error of result.errors) console.error(error);
if (result.errors.length) process.exitCode = 1;
