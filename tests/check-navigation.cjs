'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
// Статична перевірка локальних посилань у HTML (без динамічного DOM).
const check = (html)=>{const clean=html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,"");const ids=new Set(),links=[];for(const m of clean.matchAll(/<([a-z][\w:-]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)){const attrs=new Map();for(const a of m[2].matchAll(/([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))attrs.set(a[1].toLowerCase(),a[2]??a[3]??a[4]??"");if(attrs.has("id"))ids.add(attrs.get("id"));if(m[1].toLowerCase()==="a"&&attrs.get("href")?.startsWith("#")&&attrs.get("href").length>1)links.push(attrs.get("href").slice(1));}return {checked:links.length,missing:links.filter(x=>{try{return !ids.has(decodeURIComponent(x))}catch{return true}})}};
const cases = [["<a href='#x'>x</a><div id='x'></div>",1,0],["<a href='#missing'>x</a>",1,1],["<script>let x='<a href=\"#fake\">';</script><a href='#'>x</a>",0,0],["<a href='#%D0%B0'>x</a><div id='а'></div>",1,0]];
for (const [html, checked, missing] of cases) { const result = check(html); assert.equal(result.checked, checked); assert.equal(result.missing.length, missing); }
const result = check(fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8'));
console.log('Перевірено локальних посилань: ' + result.checked);
for (const id of result.missing) console.error('Відсутня ціль: #' + id);
if (result.missing.length || !result.checked) process.exitCode = 1;

 // Регресійна перевірка цілей кнопок головного меню.
const page = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const nav = page.match(/<nav\b[^>]*\bid="fm-topbar"[^>]*>([\s\S]*?)<\/nav>/i);
assert.ok(nav, 'Відсутнє головне меню');
const targets = [...nav[1].matchAll(/\bdata-fm-nav="([^"]+)"/g)].map(m => m[1]);
assert.ok(targets.length >= 7, 'Неповне головне меню');
assert.equal(new Set(targets).size, targets.length, 'Повторні кнопки меню');
const targetCheck = check(page + targets.map(id => '<a href="#' + id + '"></a>').join(''));
assert.equal(targetCheck.missing.length, 0, 'Відсутні цілі: ' + targetCheck.missing.join(', '));
const mobile = page.match(/<script id="fm-mobile-navigation-script">([\s\S]*?)<\/script>/);
assert.ok(mobile, 'Відсутній скрипт мобільного меню');
new (require('node:vm').Script)(mobile[1]);
console.log('Перевірено кнопок меню: ' + targets.length + '; синтаксис мобільного меню коректний');

 // Поведінкова перевірка справжнього скрипту з мінімальним DOM-стендом.
{
 const vm = require('node:vm');
 let focused, observer, scrolled = 0;
 function element() {
  const handlers = new Map(), attrs = new Map();
  return { textContent: '', children: [], addEventListener(k, f) { handlers.set(k, f); },
   emit(k, e = {}) { handlers.get(k)?.(e); },
   getAttribute(k) { return attrs.get(k); }, setAttribute(k,v) { attrs.set(k,v); },
   contains(x) { return x === this || this.children.includes(x); },
   focus() { focused = this; }, getBoundingClientRect() { return {bottom: 400}; },
   scrollIntoView() { scrolled++; } };
 }
 const bar = element(), menu = element(), links = element(), current = element(), doc = element(), compact = element();
 const item = element(), outside = element();
 item.textContent = ' Реєстри '; item.closest = () => item;
 links.children = [item]; links.firstElementChild = item;
 links.querySelector = () => item;
 menu.setAttribute('aria-expanded','false'); compact.matches = true;
 const elements = {'fm-topbar':bar,'fm-menu-toggle':menu,'fm-menu-links':links,'fm-menu-current':current};
 doc.getElementById = id => elements[id];
 Object.defineProperty(doc,'activeElement',{get:()=>focused});
 vm.runInNewContext(mobile[1], {document:doc, matchMedia:()=>compact, innerHeight:600,
  MutationObserver: class { constructor(fn){observer=fn;} observe(){} }}, {timeout:1000});
 const expanded = () => menu.getAttribute('aria-expanded');
 assert.equal(current.textContent,'Реєстри');
 menu.emit('click'); assert.equal(expanded(),'true'); assert.equal(scrolled,1);
 menu.emit('click'); assert.equal(expanded(),'false');
 menu.emit('click'); doc.emit('keydown',{key:'Escape'}); assert.equal(expanded(),'false'); assert.equal(focused,menu);
 menu.emit('click'); doc.emit('pointerdown',{target:item}); assert.equal(expanded(),'true');
 doc.emit('pointerdown',{target:outside}); assert.equal(expanded(),'false');
 menu.emit('click'); links.emit('click',{target:item}); assert.equal(expanded(),'false'); assert.equal(focused,menu);
 menu.emit('click'); doc.emit('focusin',{target:outside}); assert.equal(expanded(),'false');
 item.focus(); compact.emit('change'); assert.equal(focused,menu);
 compact.matches=false; compact.emit('change'); assert.equal(focused,item);
 item.textContent=' AML '; observer(); assert.equal(current.textContent,'AML');
 console.log('Поведінкові сценарії мобільного меню пройдено (DOM-стенд)');
}

const raw=page.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
const intro=raw.match(/<header id="fin-top">([\s\S]*?)<\/header>/);
assert.ok(intro);
assert.doesNotMatch(intro[1],/<(?:form|input|select|textarea)\b/);
assert.match(intro[1],/data-home-open="fm-cap-index"/);
assert.match(intro[1],/data-home-open="fm-case"/);
const tail=raw.slice(raw.indexOf('</main>')+7);
for(const id of ['fm-nazk','fm-fallback-sources','fm-crosscheck','fm-links-evidence','fm-shell-review','fm-financial-analysis','fm-fin-trends','fm-unified-dossier','fm-geo-evidence','fm-esg-reputation-evidence','fm-diagnostics','fm-regulatory-scope']){
 assert.ok(raw.includes('id="'+id+'"'));
 assert.ok(!tail.includes('id="'+id+'"'),'Orphan module: '+id);
}
console.log('Landing and workspace placement regression checks passed');
