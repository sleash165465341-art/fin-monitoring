'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
const readme = fs.readFileSync(path.join(root, 'README.txt'), 'utf8');
const results = fs.readFileSync(path.join(root, 'TEST_RESULTS.txt'), 'utf8');
const render = fs.readFileSync(path.join(root, 'render.yaml'), 'utf8');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/quality.yml'), 'utf8');

const title = html.match(/<title>Finmonitoring ([\d.]+) — публічна демонстрація<\/title>/);
assert.ok(title, 'Не знайдено очікуваний заголовок публічної демонстрації');
const version = title[1];
assert.ok(readme.startsWith('# Finmonitoring ' + version + ' — публічна статична демонстрація'), 'README має відповідати версії сторінки');
assert.match(html, /<html lang="uk"/, 'Інтерфейс сторінки має бути українською');
assert.match(readme, /не є виробничою системою/);
assert.match(readme, /Використовуйте лише вигадані/);
assert.match(readme, /Повноцінне автоматичне отримання відомостей з ЄДР[^\n]*не підключено/);
assert.match(readme, /не підтверджує/);
assert.doesNotMatch(readme, /\b7\.[12]\b/, 'README містить застарілу версію 7.x');
assert.doesNotMatch(readme, /Публічний URL ще не створено/, 'Не можна без перевірки стверджувати, що URL не існує');

assert.match(render, /runtime:\s*static/);
assert.match(render, /buildCommand:\s*test -f public\/index\.html/);
assert.match(render, /staticPublishPath:\s*\.\/public/);
for (const header of ['X-Content-Type-Options', 'Referrer-Policy', 'X-Frame-Options']) {
  assert.ok(render.includes('name: ' + header), 'Відсутній заголовок безпеки: ' + header);
  assert.ok(readme.includes(header), 'README не описує заголовок безпеки: ' + header);
}
assert.ok(readme.includes('test -f public/index.html'));
assert.ok(readme.includes('./public'));

const scriptCount = [...html.matchAll(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi)].length;
assert.equal(scriptCount, 51, 'Оновіть TEST_RESULTS.txt після зміни кількості script-блоків');
assert.ok(results.includes('JavaScript syntax: ' + scriptCount + '/' + scriptCount + ' PASS'));

const clean = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
const ids = new Set();
const links = [];
for (const match of clean.matchAll(/<([a-z][\w:-]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)) {
  const attrs = new Map();
  for (const attr of match[2].matchAll(/([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    attrs.set(attr[1].toLowerCase(), attr[2] ?? attr[3] ?? attr[4] ?? '');
  }
  if (attrs.has('id')) ids.add(attrs.get('id'));
  if (match[1].toLowerCase() === 'a' && attrs.get('href')?.startsWith('#') && attrs.get('href').length > 1) {
    links.push(attrs.get('href').slice(1));
  }
}
const missingAnchors = links.filter(id => {
  try { return !ids.has(decodeURIComponent(id)); } catch { return true; }
});
assert.equal(links.length, 41, 'Оновіть TEST_RESULTS.txt після зміни кількості внутрішніх посилань');
assert.equal(missingAnchors.length, 0, 'Відсутні внутрішні цілі: ' + missingAnchors.join(', '));
assert.ok(results.includes('Internal anchor references: ' + links.length + '/' + links.length + ' PASS'));

const assets = [...new Set([...html.matchAll(/assets\/[A-Za-z0-9._-]+/g)].map(match => match[0]))];
assert.equal(assets.length, 10, 'Оновіть TEST_RESULTS.txt після зміни кількості локальних ресурсів');
for (const asset of assets) {
  assert.ok(fs.existsSync(path.join(root, 'public', asset)), 'Відсутній локальний ресурс: ' + asset);
}
assert.ok(results.includes('Local assets: ' + assets.length + '/' + assets.length + ' PASS'));
assert.ok(assets.includes('assets/d846011d396c.png'), 'Не знайдено оригінальний файл логотипу');
assert.ok(assets.includes('assets/f106c27ddabb.png'), 'Не знайдено оригінальний файл знака бренду');

// Reviewed inventory: any new network call or changed options require review.
assert.doesNotMatch(html, /\bXMLHttpRequest\b|\bWebSocket\b|\bsendBeacon\b/);
const expectedNetwork = ['fm-source-health-script','fm-lei-search-script','fm-unified-script','fm-public-search','fm-dataset-script','fm-reserve-discover'];
const observedNetwork = [];
for (const block of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
  const calls = [...block[2].matchAll(/\bfetch\s*\(/g)];
  if (!calls.length) continue;
  assert.equal(calls.length, 1, 'Review changed network call count');
  const id = block[1].match(/\bid="([^"]+)"/)?.[1] || (block[2].includes("getElementById('fm-reserve-discover')") ? 'fm-reserve-discover' : '');
  assert.ok(expectedNetwork.includes(id), 'Unreviewed network script: '+id);
  observedNetwork.push(id);
  assert.match(block[2], /credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'/);
  assert.match(block[2], /AbortController/);
}
assert.deepEqual(observedNetwork.sort(), expectedNetwork.sort());
assert.ok(results.includes('Network fetch call sites in public/index.html: 6'));


const publicDir = path.join(root, 'public');
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}
const forbidden = walk(publicDir).filter(file => /\.(?:pdf|xlsx?|sqlite3?|db|py|pem|key|p12|pfx)$/i.test(file) || /(?:^|\/)\.env(?:\.|$)/i.test(file));
assert.deepEqual(forbidden, [], 'У public/ не можна додавати внутрішні документи, бази чи секрети');

for (const changedPath of ["README.txt", "TEST_RESULTS.txt"]) {
  assert.ok(workflow.includes("'" + changedPath + "'"), 'CI не запускається після зміни ' + changedPath);
}
assert.ok(workflow.includes('node tests/check-docs.cjs'), 'CI має запускати перевірку документації');
console.log('Documentation consistency checks passed: version, Ukrainian locale, Render config, security notes, 51 scripts, 41 anchors, 10 assets, original branding, public-folder hygiene and CI triggers.');
