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
const q={sanctionsConfirmed:0,specialPending:0,indicatorPending:0,answered:10,total:10,documented:10,preliminary:'Високий'};
eq(f.reviewApprovalWarning(q,'Високий',''),'');
for(const patch of [{sanctionsConfirmed:1},{specialPending:1},{indicatorPending:1},{answered:9},{documented:9}])eq(Boolean(f.reviewApprovalWarning({...q,...patch},'Високий','')),true);
eq(Boolean(f.reviewApprovalWarning(q,'Низький','невідомо')),true);
eq(f.reviewApprovalWarning(q,'Низький','Документ 123'),'');
eq(Boolean(f.reviewApprovalWarning(null,'Високий','')),true);
eq(f.reviewApprovalWarning({...q,sanctionsConfirmed:1},'Неприйнятно високий',''),'');
for(const [date,months,expected] of [['2024-01-31',1,'2024-02-29'],['2025-01-31',1,'2025-02-28'],['2025-02-29',1,''],['2025-01-01',0,''],['2025-01-01',1.5,'']])eq(f.calculateReviewDue(date,months),expected);
for(const [date,status] of [['2026-12-05','Прострочено'],['2026-12-06','Строк сьогодні'],['2027-01-05','Наближається строк'],['2027-01-06','Строк не настав'],['','Дата не визначена']])eq(f.reviewDueStatus(date,'2026-12-06'),status);
console.log('AML review regression: '+count+' passed');
