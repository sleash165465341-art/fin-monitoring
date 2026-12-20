'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const scripts = [...html.matchAll(/<script id="fm99-script">([\s\S]*?)<\/script>/g)];
assert.equal(scripts.length, 1);
const script = scripts[0][1];
const bounds = [['metrics',';const by='],['validateFinancial','validateFinancialArchive='],['delta','function drawChart'],['csvCell','function csvRows'],['csvRows',"document.getElementById('fm911-export').onclick"]];
const source = bounds.map(([name,end]) => {
  const start = script.indexOf('function '+name+'(');
  const stop = script.indexOf(end,start);
  assert.ok(start >= 0 && stop > start, 'Missing function: '+name);
  return script.slice(start,stop);
}).join('\n');
const f = vm.runInNewContext('const keys=["assets","current","liabilities","short","revenue","profit"];\n'+source+'\n({metrics,validateFinancial,delta,csvCell,csvRows})', {}, {timeout:1000});
let count=0;
function eq(actual,expected){assert.deepEqual(JSON.parse(JSON.stringify(actual)),expected);count++;}
function rejects(fn){assert.throws(fn);count++;}
const v={assets:1000,current:400,liabilities:600,short:200,revenue:500,profit:-50};
eq(f.metrics(v),[2,.6,-.1,200]);
eq(f.metrics({...v,short:0}),[null,.6,-.1,400]);
eq(f.metrics({...v,assets:null,revenue:0}),[2,null,null,200]);
eq(f.metrics({...v,short:Number.MIN_VALUE}),[null,.6,-.1,400]);
eq(f.metrics({...v,profit:0}),[2,.6,0,200]);
eq(f.delta(120,100),20);
eq(f.delta(80,100),-20);
eq(f.delta(1,0),null);
eq(f.delta(null,100),null);
eq(f.delta(1e15,Number.MIN_VALUE),null);
// Boundary cases: distinguish missing data from a genuine zero or loss.
eq(f.metrics({assets:null,current:null,liabilities:null,short:null,revenue:null,profit:null}),[null,null,null,null]);
eq(f.metrics({assets:100,current:0,liabilities:0,short:10,revenue:100,profit:0}),[0,0,0,-10]);
eq(f.metrics({...v,current:100,short:200}),[.5,.6,-.1,-100]);
eq(f.metrics({...v,assets:100,liabilities:150}),[2,1.5,-.1,200]);
eq(f.metrics({...v,revenue:null}),[2,.6,null,200]);
eq(f.metrics({...v,profit:null}),[2,.6,null,200]);
eq(f.delta(-50,-100),50);
eq(f.delta(-150,-100),-50);
eq(f.delta(50,-100),150);
eq(f.delta(-50,100),-150);
eq(f.delta(0,100),-100);
eq(f.delta(100,null),null);
const row={year:2025,source:'Тест',v};
const d={caseId:'TEST',type:'TEST',financial:[row]};
eq(f.validateFinancial(d)[0].vals,[2,.6,-.1,200]);
eq(f.validateFinancial({}),[]);
rejects(()=>f.validateFinancial({...d,financial:[row,row]}));
for(const patch of [{current:1001},{short:601},{assets:-1},{profit:Infinity},{revenue:1e16},{assets:'1000'}]) rejects(()=>f.validateFinancial({...d,financial:[{...row,v:{...v,...patch}}]}));
for(const x of ['=1+1',' +1','@SUM(1)','-1','\ttext','\uFEFF=1']) eq(f.csvCell(x),'"'+"'"+x+'"');

// Full-width formula prefixes and control characters (OWASP CSV injection).
for(const x of ["＝1+1","＋1","－1","＠SUM(1)"," ＝1","﻿＠SUM(1)","\ntext","\rtext"]) eq(f.csvCell(x),'"'+"'"+x+'"');
eq(f.csvCell(-50),'"-50"');
eq(f.csvCell('a"b'),'"a""b"');
eq(f.csvCell(null),'""');
const rows=f.csvRows([{...row,vals:f.metrics(v)},{...row,year:2027,vals:f.metrics(v)}]).split('\r\n');
eq(rows.length,3);
eq(rows[2].endsWith(';""'),true);

 // Exercise the actual chart renderer with a minimal DOM, without browser dependencies.
function element(){return {children:[],style:{},textContent:'',append(...nodes){this.children.push(...nodes)},replaceChildren(){this.children=[]}}}
const host=element();
const chartStart=script.indexOf('function drawChart(');
const chartEnd=script.indexOf('function render(',chartStart);
assert.ok(chartStart>=0 && chartEnd>chartStart);
const draw=vm.runInNewContext(script.slice(chartStart,chartEnd)+'\ndrawChart',{document:{getElementById:()=>host,createElement:element}},{timeout:1000});
const sample=(year,profit)=>({year,v:{revenue:profit===null?null:Math.abs(profit),assets:1,profit}});
draw([sample(2022,.2),sample(2023,-.1),sample(2024,0),sample(2025,null)]);
const lines=host.children[3].children.slice(1);
const bar=line=>line.children[1].children[1].style;
eq(bar(lines[0]).width,'50%');
eq(bar(lines[1]).width,'25%');
eq(bar(lines[1]).left,'25%');
eq(bar(lines[2]).width,'0%');
eq(lines[3].children.length,1);
eq(lines[3].children[0].textContent,'2025: Немає даних');
draw([sample(2025,0)]);
eq(bar(host.children[3].children[1]).width,'0%');
draw([sample(2024,1e15),sample(2025,-1e15)]);
eq(bar(host.children[3].children[2]).left,'0%');
draw([]);
eq(host.children.length,0);

// Archive import must recompute derived values, never trust stored coefficients.
const imported=f.validateFinancial({...d,financial:[{...row,source:'  Тест  ',vals:[999,999,999,999],caseId:'OTHER',kind:'OTHER'}]})[0];
eq(imported.vals,[2,.6,-.1,200]);
eq(imported.source,'Тест');
eq(imported.caseId,'TEST');
eq(imported.kind,'TEST');
rejects(()=>f.validateFinancial({...d,financial:null}));
rejects(()=>f.validateFinancial({...d,financial:Array.from({length:11},(_,i)=>({...row,year:2000+i}))}));
for(const year of [1899,2101,2025.5,'2025']) rejects(()=>f.validateFinancial({...d,financial:[{...row,year}]}));
for(const source of ['', '   ', 'x'.repeat(201)]) rejects(()=>f.validateFinancial({...d,financial:[{...row,source}]}));
rejects(()=>f.validateFinancial({...d,caseId:' ',financial:[row]}));
rejects(()=>f.validateFinancial({...d,financial:[{...row,v:{}}]}));

// CSV export: preserve numeric losses, quote separators and neutralize source formulas.
const csvYear=(year,source,revenue,profit)=>{const values={...v,revenue,profit};return {year,source,v:values,vals:f.metrics(values)}};
const csvExport=f.csvRows([csvYear(2024,'=1+1',100,-20),csvYear(2025,'Звіт; "річний"',120,0),csvYear(2027,'Тест',0,null)]).split('\r\n');
eq(csvExport.length,4);
eq(csvExport[1],'"2024";"\'=1+1";"1000";"400";"600";"200";"100";"-20";"2";"60";"-20";"200";""');
eq(csvExport[2],'"2025";"Звіт; ""річний""";"1000";"400";"600";"200";"120";"0";"2";"60";"0";"200";"20"');
eq(csvExport[3],'"2027";"Тест";"1000";"400";"600";"200";"0";"";"2";"60";"";"200";""');
eq(f.csvCell('Звіт; "річний"'),'"Звіт; ""річний"""');
eq(f.csvCell('=1+1'),'"\'=1+1"');
eq(f.csvRows([csvYear(2024,'Тест',0,0),csvYear(2025,'Тест',100,0)]).split('\r\n')[2].endsWith(';""'),true);


 // Dossier isolation: exercise the production selector against mixed history.
const isolationStart=script.indexOf('function currentFinancialRows(');
const isolationEnd=script.indexOf('function render(',isolationStart);
assert.ok(isolationStart>=0 && isolationEnd>isolationStart);
const mixed=[
 {caseId:'A',kind:'ЮО',year:2025},
 {caseId:'B',kind:'ЮО',year:2024},
 {caseId:'A',kind:'ФО',year:2023},
 {caseId:'A',kind:'ЮО',year:2022}
];
const history=new Map(mixed.map((x,i)=>[i,x]));
const fields={caseid:{value:' A '},kind:{value:'ЮО'}};
const selectRows=vm.runInNewContext(script.slice(isolationStart,isolationEnd)+'\ncurrentFinancialRows',{history,document:{getElementById:id=>fields[id]}},{timeout:1000});
const selectedYears=()=>selectRows().map(x=>x.year);
eq(selectedYears(),[2022,2025]);
fields.caseid.value='B';
eq(selectedYears(),[2024]);
fields.caseid.value='A';fields.kind.value='ФО';
eq(selectedYears(),[2023]);
fields.caseid.value=' ';
eq(selectedYears(),[]);
fields.caseid.value='A';fields.kind.value='OTHER';
eq(selectedYears(),[]);
fields.kind.value='ЮО';
eq(selectedYears(),[2022,2025]);
eq([...history.values()],mixed);


 // CSV regression checks for evidence and risk-review exports.
function extractCsv(name,next){
  const start=html.indexOf('function '+name+'(');
  const end=html.indexOf(next,start);
  assert.ok(start>=0 && end>start,'Missing CSV function: '+name);
  return html.slice(start,end).trim();
}
const evidenceSource=extractCsv('safeCsv',"$('exportCsv').onclick");
const reviewSource=extractCsv('reviewLogCsv','function exportReviewLog(');
const evidenceCsv=vm.runInNewContext(evidenceSource+'\nsafeCsv',{}, {timeout:1000});
const reviewCsv=vm.runInNewContext(reviewSource+'\nreviewLogCsv',{
  sortReviewLog:entries=>entries,
  logEntryStatus:()=> 'Строк не настав',
  reviewLogDecisionLabel:()=> 'Потребує опрацювання'
},{timeout:1000});
const csvCases=['=1+1','+1','-1','@SUM(1)','＝1','＋1','－1','＠SUM(1)',' ＝1','\uFEFF＠SUM(1)','\ttext','\rtext','\ntext'];
for(const value of csvCases){
  const expected='"'+ "'"+value+'"';
  eq(evidenceCsv(value),expected);
  eq(reviewCsv([{id:1,risk:value}]).split('\r\n').slice(1).join('\r\n').startsWith('"1";'+expected+';'),true);
}
for(const value of ['Звіт; "=1+1"','Звичайний текст','']){
  const expected='"'+value.replace(/"/g,'""')+'"';
  eq(evidenceCsv(value),expected);
  eq(reviewCsv([{id:1,risk:value}]).split('\r\n')[1].startsWith('"1";'+expected+';'),true);
}
eq(evidenceCsv(null),'""');
eq(reviewCsv([{id:-1,risk:'Низький'}]).split('\r\n')[1].startsWith('"-1";'),true);


 // AML review deadlines: exercise production calendar helpers with fixed dates.
const calendarSource=['validReviewDate','calculateReviewDue','reviewDueStatus'].map(name=>{
  const lines=html.split('\n').filter(line=>line.startsWith('function '+name+'('));
  assert.equal(lines.length,1,'Missing or ambiguous calendar helper: '+name);
  return lines[0];
}).join('\n');
const calendar=vm.runInNewContext(calendarSource+'\n({validReviewDate,calculateReviewDue,reviewDueStatus})',{}, {timeout:1000});
for(const date of ['2024-02-29','2026-12-31','0001-01-01']) eq(calendar.validReviewDate(date),true);
for(const date of ['2025-02-29','2026-04-31','0000-01-01','2026-1-01','',null]) eq(calendar.validReviewDate(date),false);
for(const [date,months,expected] of [["2024-01-31",1,"2024-02-29"],["2025-01-31",1,"2025-02-28"],["2024-02-29",12,"2025-02-28"],["2026-12-31",1,"2027-01-31"],["2026-01-01",0,""],["2026-01-01",121,""],["2026-01-01",1.5,""],["9999-12-31",1,""],["2025-02-29",1,""]]) eq(calendar.calculateReviewDue(date,months),expected);
for(const [due,today,expected] of [["2026-12-19","2026-12-20","Прострочено"],["2026-12-20","2026-12-20","Строк сьогодні"],["2026-12-21","2026-12-20","Наближається строк"],["2027-01-19","2026-12-20","Наближається строк"],["2027-01-20","2026-12-20","Строк не настав"],["2026-02-30","2026-12-20","Дата не визначена"],["2026-12-20","invalid","Дата не визначена"]]) eq(calendar.reviewDueStatus(due,today),expected);


 // AML quick-filter accessibility: exercise production state synchronization.
const quickStart=html.indexOf('function syncReviewQuickFilters()');
const quickEnd=html.indexOf('function renderReviewLog()',quickStart);
assert.ok(quickStart>=0 && quickEnd>quickStart);
const quickGroups=[["due","fm88-log-filter",[["all",""],["overdue","Прострочено"],["today","Строк сьогодні"],["upcoming","Наближається строк"]]],["quick","fm88-log-decision",[["all",""],["approved","approved"],["provisional","provisional"],["separate","separate"],["unknown","unknown"]]]];
const quickFields={};
for(const [prefix,field,items] of quickGroups){
  quickFields[field]={value:''};
  for(const [id] of items){
    const key='fm88-'+prefix+'-'+id;
    const tags=[...html.matchAll(new RegExp('<button\\b[^>]*id="'+key+'"[^>]*>','g'))];
    eq(tags.length,1);
    eq(tags[0][0].includes('aria-pressed="'+String(id==='all')+'"'),true);
    quickFields[key]={setAttribute(name,value){this[name]=value;}};
  }
}
const syncQuick=vm.runInNewContext(html.slice(quickStart,quickEnd)+'\nsyncReviewQuickFilters',{by:id=>quickFields[id]},{timeout:1000});
for(const due of [...quickGroups[0][2].map(x=>x[1]),'Дата не визначена']){
  for(const decision of [...quickGroups[1][2].map(x=>x[1]),'pending']){
    quickFields['fm88-log-filter'].value=due;
    quickFields['fm88-log-decision'].value=decision;
    syncQuick();
    for(const [prefix,field,items] of quickGroups){
      for(const [id,value] of items) eq(quickFields['fm88-'+prefix+'-'+id]['aria-pressed'],String(quickFields[field].value===value));
    }
  }
}


// Financial formula boundaries: zero balance, partial data and maximum accepted amounts.
eq(f.metrics({"assets":1000,"current":400,"liabilities":600,"short":200,"revenue":500,"profit":-50}),[2,0.6,-0.1,200]);
eq(f.metrics({"assets":0,"current":0,"liabilities":0,"short":0,"revenue":0,"profit":0}),[null,null,null,0]);
eq(f.metrics({"assets":100,"current":null,"liabilities":50,"short":10,"revenue":100,"profit":20}),[null,0.5,0.2,null]);
eq(f.metrics({"assets":100,"current":20,"liabilities":null,"short":null,"revenue":100,"profit":20}),[null,null,0.2,null]);
eq(f.metrics({"assets":1000000000000000,"current":1000000000000000,"liabilities":1000000000000000,"short":1000000000000000,"revenue":1000000000000000,"profit":-1000000000000000}),[1,1,-1,0]);
console.log('Financial regression checks passed: '+count);
