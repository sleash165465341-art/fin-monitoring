'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const names = ['score','level','validReviewDate','calculateReviewDue','reviewDueStatus','hasDocumentedEvidence','reviewApprovalWarning'];
// Extract only the named, single-line pure functions; fail closed if their layout changes.
const source = names.map(name => {
  const matches = [...html.matchAll(new RegExp('function '+name+'\\([^\\n]*?\\}(?=function |by\\(|\\r?\\n)', 'g'))];
  assert.equal(matches.length, 1, 'Expected exactly one function: '+name);
  return matches[0][0];
}).join('\n');
const f = vm.runInNewContext(source+'\n({'+names.join(',')+'})', {}, {timeout: 1000});
let count = 0;
function eq(actual, expected) { assert.equal(actual, expected); count++; }
for (const [ratio, expected] of [[0,'Низький'],[.1999,'Низький'],[.2,'Середній'],[.4499,'Середній'],[.45,'Високий'],[.6999,'Високий'],[.7,'Неприйнятно високий'],[1,'Неприйнятно високий']]) eq(f.level(ratio),expected);
for (const w of [1,2,3,4]) {
  eq(f.score(w,'Так'),w);
  eq(f.score(w,'Не встановлено'),w);
  eq(f.score(w,'Частково'),Math.max(1,w-1));
  eq(f.score(w,'Ні'),0);
  eq(f.score(w,''),0);
}
for (const [date,months,expected] of [['2024-01-31',1,'2024-02-29'],['2025-01-31',1,'2025-02-28'],['2024-02-29',12,'2025-02-28'],['2026-12-31',1,'2027-01-31'],['2025-02-29',1,''],['2026-01-01',0,''],['2026-01-01',121,''],['9999-12-31',1,'']]) eq(f.calculateReviewDue(date,months),expected);
for (const [date,expected] of [['2026-12-12','Прострочено'],['2026-12-13','Строк сьогодні'],['2027-01-12','Наближається строк'],['2027-01-13','Строк не настав'],['','Дата не визначена']]) eq(f.reviewDueStatus(date,'2026-12-13'),expected);
for (const value of ['', '  ', 'Н/Д', 'Не встановлено', 'todo', '...']) eq(f.hasDocumentedEvidence(value),false);
eq(f.hasDocumentedEvidence('Витяг з реєстру 2026-12-13'),true);
const q = {sanctionsConfirmed:0,critical:0,uncertain:0,specialPending:0,indicatorPending:0,detected:0,indicatorsDetected:0,answered:3,total:3,documented:3,preliminary:'Низький'};
eq(f.reviewApprovalWarning(q,'Низький',''),'');
for (const patch of [{sanctionsConfirmed:1},{critical:1},{uncertain:1},{specialPending:1},{indicatorPending:1},{documented:2},{answered:2,documented:2},{total:0},{critical:NaN},{detected:1},{indicatorsDetected:1},{detected:undefined},{indicatorsDetected:-1},{preliminary:'НЕ ЗАПОВНЕНО'}]) eq(Boolean(f.reviewApprovalWarning({...q,...patch},'Низький','')),true);
eq(Boolean(f.reviewApprovalWarning(q,'Середній','')),true);
eq(f.reviewApprovalWarning(q,'Середній','Документоване рішення відповідального працівника'),'');
console.log('AML regression checks passed: '+count);

const freshFn=html.match(/function dossierFreshness\(last,due,trigger,evidence,today\)\{[\s\S]*?\}\nconst get=/);
assert.ok(freshFn);
const fresh=vm.runInNewContext('('+freshFn[0].replace(/\nconst get=$/,'')+')');
assert.equal(fresh('2026-01-01','2026-12-25','none','Доказ','2026-12-26'),'Плановий строк прострочено');
assert.equal(fresh('2026-01-01','2026-12-26','none','Доказ','2026-12-26'),'Плановий строк сьогодні');
assert.equal(fresh('2026-01-01','2027-01-01','ownership','Доказ','2026-12-26'),'Потрібен позаплановий перегляд');
assert.equal(fresh('2026-01-01','2027-01-01','none','','2026-12-26'),'Недостатньо даних про актуальність');
assert.equal(fresh('2026-02-30','2027-01-01','none','Доказ','2026-12-26'),'Недостатньо даних про актуальність');
assert.match(html,/get\('code'\)\.readOnly=true/);
assert.match(html,/x\.needsReview=true/);
console.log('Dossier identity and freshness regression checks passed');
