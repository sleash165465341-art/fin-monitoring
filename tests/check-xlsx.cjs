const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
const start = html.indexOf('function zipCrc32(');
const end = html.indexOf('function node(',start);
assert.ok(start >= 0 && end > start, 'Не знайдено модуль ZIP');
const {unzip,zipCrc32} = new Function('text',html.slice(start,end)+';return {unzip,zipCrc32}')(new TextDecoder());
function fixture() {
  const name=Buffer.from('xl/workbook.xml'), data=Buffer.from('<workbook/>');
  let c=0xffffffff;
  for(const byte of data){c^=byte;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}
  const checksum=(c^0xffffffff)>>>0;
  const local=Buffer.alloc(30), central=Buffer.alloc(46), end=Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20,4);
  local.writeUInt32LE(checksum,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(name.length,26);
  central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);
  central.writeUInt32LE(checksum,16);central.writeUInt32LE(data.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(name.length,28);
  const offset=30+name.length+data.length;
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(46+name.length,12);end.writeUInt32LE(offset,16);
  return {bytes:Buffer.concat([local,name,data,central,name,end]),offset,dataOffset:30+name.length};
}
async function main(){
  assert.equal(zipCrc32(Buffer.from('123456789')),0xcbf43926);
  const open=bytes=>unzip(new Blob([bytes]));
  const good=fixture();
  assert.equal(await (await open(good.bytes))('xl/workbook.xml'),'<workbook/>');
  assert.equal(await (await open(good.bytes))('missing'),'');
  const bad=fixture();bad.bytes[bad.dataOffset]^=1;
  await assert.rejects(async()=> (await open(bad.bytes))('xl/workbook.xml'),/CRC32/);
  const local=fixture();local.bytes.writeUInt16LE(8,8);
  await assert.rejects(()=>open(local.bytes),/локального ZIP/);
  const disk=fixture();disk.bytes.writeUInt16LE(1,disk.bytes.length-18);
  await assert.rejects(()=>open(disk.bytes),/Багатотомні/);
  const comment=fixture();comment.bytes.writeUInt16LE(1,comment.bytes.length-2);
  await assert.rejects(()=>open(comment.bytes),/Не XLSX/);
  console.log('ZIP: 7 перевірок пройдено');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
