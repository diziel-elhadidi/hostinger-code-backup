'use strict';
// MERGE-DROPPED-FUNCTIONS (2026-12-25، أمر main): كل تعريف دالة اتشال (نسخة مكررة أو دمج رجّع
// لقطة قديمة) لازم يبقى إما التعريف موجود مرة واحدة، أو مفيش أي نداء ليه. دالة اتشالت وفضلت
// بتتنادى = ReferenceError وقت أول طلب — اللي حصل فعلًا مع _sgDrillLocal جوه stagingGate.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DROPPED = [
  { file: 'server.js', name: '_sgPeerIp', from: '3665496d' },
  { file: 'server.js', name: '_sgDrillLocal', from: '3665496d' },
  { file: 'opsaccept.js', name: 'ownersOfTruck', from: '3665496d' },
  { file: 'taskplan.js', name: 'esc', from: '3665496d' },
  { file: 'doccenter.js', name: 'esc', from: 'bd7937c4' },
  { file: 'public/app.js', name: 'custodyAckCard', from: 'bd7937c4' },
  { file: 'public/app.js', name: 'drvCustConfirm', from: '7a12eb33' },
];
const read = (f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return null; } };
const q = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function defCount(src, name) {
  let c = 0;
  for (const l of src.split('\n')) {
    if (new RegExp('^(async[ \t]+)?function[ \t]+' + q(name) + '[ \t]*\\(').test(l)) c++;
    else if (new RegExp('^(const|let|var)[ \t]+' + q(name) + '[ \t]*=').test(l)) c++;
  }
  return c;
}
function callCount(src, name) {
  let c = 0;
  for (const l of src.split('\n')) {
    if (new RegExp('(^|[^\\w$.])' + q(name) + '[ \t]*\\(').test(l)) c++;
  }
  return c - defCount(src, name);
}
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
for (const d of DROPPED) {
  const src = read(d.file);
  ok(src !== null, 'MERGE-DROPPED: ' + d.file + ' موجود');
  if (!src) continue;
  const defs = defCount(src, d.name), calls = callCount(src, d.name);
  ok(defs === 1 || calls === 0, 'MERGE-DROPPED: ' + d.file + ' ' + d.name + ' — تعريف=' + defs + ' نداءات=' + calls + ' (اتشال في ' + d.from + ')', { defs, calls });
}
{
  const s = read('server.js') || '';
  const n = (s.match(/if \(_sgDrillLocal\(req\)\) return/g) || []).length;
  ok(n === 1, 'MERGE-DROPPED: stagingGate بينادي _sgDrillLocal مرة واحدة', n);
}
console.log('\nmerge-dropped-functions: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
