'use strict';
// test/uj-load-gate-wire-sharp.test.js — UJ-LOAD-GATE-WIRE
// بوابة الدفع قبل التحميل على مسارَي المراحل والسائق · التعريف المكرر اللي كان بيغطي على الإعداد
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x ? ' — ' + x : '')); } };
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const defs = (src, name) => (src.match(new RegExp('^function ' + name + '\\s*\\(', 'gm')) || []).length;

const pg = read('paygate.js');
ok('checkMove معرّفة مرة واحدة بس (مفيش نسخة مكررة)', defs(pg, 'checkMove') === 1, String(defs(pg, 'checkMove')));
ok('guardMove معرّفة مرة واحدة بس', defs(pg, 'guardMove') === 1, String(defs(pg, 'guardMove')));
ok('الحارس بيقرا moveMode() مش mode()', /const m = moveMode\(\);/.test(pg));
ok('مفتاح الإعداد move_pay_gate_mode موجود', /move_pay_gate_mode/.test(pg));

const st = read('stages.js'), dr = read('driver.js');
const stCalls = (st.match(/guardMove\(/g) || []).length;
ok('مسار المراحل بينده guardMove', stCalls >= 1, String(stCalls));
ok('مسار المراحل بينده على خطوة التحميل (MOVE_LOAD)', /MOVE_LOAD[\s\S]{0,200}guardMove\(/.test(st) || /guardMove\([\s\S]{0,80}MOVE_LOAD/.test(st));
ok('مسار السائق بينده guardMove', /guardMove\(/.test(dr));
ok('بوابة السائق على «في الطريق»', /في الطريق/.test(dr) && /guardMove\(/.test(dr));

const BASELINE = ['doccenter.js:esc', 'opsaccept.js:ownersOfTruck', 'server.js:_sgPeerIp', 'server.js:_sgDrillLocal', 'taskplan.js:esc'];
const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'));
const dup = [];
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const seen = new Map();
  for (const m of src.matchAll(/^function ([A-Za-z_$][\w$]*)\s*\(/gm)) {
    const n = m[1];
    seen.set(n, (seen.get(n) || 0) + 1);
  }
  for (const [n, c] of seen) if (c > 1 && !BASELINE.includes(f + ':' + n)) dup.push(f + ':' + n);
}
ok('مفيش تعريف دالة مكرر بره خط الأساس', dup.length === 0, dup.join(' · '));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
