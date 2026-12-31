'use strict';
// test/bol-five-copies.test.js — BOL-FIVE-COPIES (٢٩ ديسمبر ٢٠٢٦)
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const a = SRC.indexOf('const COPIES = {');
const b = SRC.indexOf('\n};', a) + 3;
const src = a > -1 ? SRC.slice(a, b) : '';
let COPIES = null; try { COPIES = new Function(src + '\nreturn COPIES;')(); } catch (e) { }
ok(!!COPIES, 'BOL-FIVE-COPIES: لقيت COPIES');
if (COPIES) {
  const keys = Object.keys(COPIES);
  ['client', 'agent', 'owner', 'driver', 'receiver', 'internal'].forEach((k) => ok(keys.indexOf(k) > -1, 'BOL-FIVE-COPIES: نسخة «' + k + '» موجودة'));
  const required = ['client','agent','owner','driver','receiver','internal'];
  ok(required.every((k) => keys.indexOf(k) > -1), 'BOL-FIVE-COPIES: خمس نسخ للأطراف + نسخة ديزل داخلية = ٦ أساسية', keys);
  const bad = keys.filter((k) => !COPIES[k] || !COPIES[k].label || !COPIES[k].color || !COPIES[k].doc);
  ok(bad.length === 0, 'BOL-FIVE-COPIES: كل نسخة ليها اسم ولون ورقم مستند', bad);
}
const la = SRC.indexOf('const COPY_LAYOUT =');
const lb = SRC.indexOf('\n', la);
let LAY = null; try { LAY = new Function(SRC.slice(la, lb) + '\nreturn COPY_LAYOUT;')(); } catch (e) { }
ok(!!LAY, 'BOL-FIVE-COPIES: لقيت خريطة التخطيط');
if (LAY) {
  const allowed = ['client', 'carrier', 'consignee'];
  const bad = Object.keys(LAY).filter((k) => allowed.indexOf(LAY[k]) < 0);
  ok(bad.length === 0, 'BOL-FIVE-COPIES: كل نسخة بتطبع بتخطيط من التلاتة المعتمدين', bad);
  ['client', 'agent', 'owner', 'driver', 'receiver', 'internal'].forEach((k) => ok(!!LAY[k], 'BOL-FIVE-COPIES: تخطيط نسخة «' + k + '» متحدد'));
}
console.log('\nbol-five-copies: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
