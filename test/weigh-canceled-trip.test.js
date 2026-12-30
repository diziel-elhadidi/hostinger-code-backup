'use strict';
// ============================================================================
// test/weigh-canceled-trip.test.js — WEIGH-CANCELED-FILTER (٢٢ ديسمبر ٢٠٢٦)
//   weigh.js:143 (استعلام «العربية شغالة خلال ٩٠ يوم») كان من غير فلتر حالة:
//   أي نقلة حديثة — حتى الملغاة — كانت بتخلي بوابة الوزن تشتغل على عربية واقفة.
//   القاعدة: النقلة الملغاة مش موجودة.
//   node test/weigh-canceled-trip.test.js
// ============================================================================
require('./_harness').prepare('weighcancel');
const fs = require('node:fs'); const path = require('node:path');
const D = require('../db');
const W = require('../weigh');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
W.ensure();
const now = D.now();
const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const today = day(0);
const mk = (tag, status, days) => {
  const tr = 'TR-' + tag, op = 'OP-' + tag;
  D.db.prepare('INSERT INTO trucks(code,head_plate,type,empty_kg,status) VALUES(?,?,?,?,?)').run(tr, 'TRUCK ' + tag, 'TYPE-UNKNOWN-' + tag, 8000, 'AVAIL');
  D.db.prepare('INSERT INTO offers(code,client,date,status,created_at) VALUES(?,?,?,?,?)').run('OF-' + tag, null, today, 'DEAL', now);
  D.db.prepare('INSERT INTO operations(code,offer,truck,status,start_date,created_at) VALUES(?,?,?,?,?,?)').run(op, 'OF-' + tag, tr, status, day(days), now);
  D.db.prepare('INSERT INTO weigh_parts(operation,side,net) VALUES(?,?,?)').run(op, 'load', 5000);
  return op;
};
const activeOf = (op) => { try { const r = W.limitCheck(op); return r && r.active_truck; } catch (e) { return 'ERR ' + e.message; } };

// ١) نقلة ملغاة حديثة = مش نشاط
const opC = mk('C', 'ملغاة', 3);
ok(activeOf(opC) === false, '١) نقلة ملغاة حديثة مابتخليش العربية «شغالة»', activeOf(opC));
// ٢) نقلة شغالة حديثة = نشاط
const opL = mk('L', 'جاري التنفيذ', 3);
ok(activeOf(opL) === true, '٢) نقلة شغالة حديثة بتخلي العربية شغالة', activeOf(opL));
// ٣) نقلة مسلّمة حديثة = نشاط (النشاط مش بس المفتوحة)
const opD = mk('D', 'تم التسليم', 5);
ok(activeOf(opD) === true, '٣) نقلة مسلّمة حديثة = نشاط (مش بس المفتوحة)', activeOf(opD));
// ٤) ملغاة قديمة = مش نشاط في الحالتين
const opO = mk('O', 'ملغاة', 200);
ok(activeOf(opO) === false, '٤) ملغاة قديمة مابتعدّش نشاط', activeOf(opO));
// ٥) المصدر: استعلام النشاط نفسه بيفلتر الحالة
const SRC = fs.readFileSync(path.join(__dirname, '..', 'weigh.js'), 'utf8');
ok(!/SELECT 1 FROM operations WHERE truck=\? AND CAST\(COALESCE\(is_test,0\) AS REAL\)=0 AND COALESCE\(delivery_date,start_date\)>=\?/.test(SRC), '٥) استعلام النشاط مابيعدّش الملغاة (فيه فلتر حالة)');
ok(/COALESCE\(status,''\)<>'ملغاة' AND COALESCE\(delivery_date,start_date\)>=\?/.test(SRC), '٥) الملغاة مستثناة بالاسم الصريح');
// ٦) القاعدة على الاستعلامين: المفتوح (سطر ١٤١) والنشاط (سطر ١٤٣)
ok(/status NOT IN \('تم التسليم','مقفلة مالياً','ملغاة'\)/.test(SRC), '٦) استعلام النقلة المفتوحة لسه بيستثني الملغاة');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
