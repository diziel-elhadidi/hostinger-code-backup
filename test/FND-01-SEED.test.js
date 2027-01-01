'use strict';
// ============================================================================
// FND-01-SEED — زرع بيانات العرض لازم **يكتب** صفوف، مش بس يرجّع ok.
//   البند: FND-01 «زر زرع بيانات العرض مش بيزرع أي صف».
//   الجذر (١ يناير ٢٠٢٧): صفوف الزرع موسومة is_test=1، و`db.prepare` بيضيف فلتر `is_test=0`
//   على القراءة إلا جوه سياق العرض (`D.withTest`) — فالشاشة كانت بتقرا صفر. وكمان `ledger`
//   كان بيرفض الصف كله بأعمدة مش موجودة، و`trailers` مكانش في TEST_ENTITIES فالوسم كان بيضيع.
//   node test/FND-01-SEED.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('fnd01seed');
const D = H.D;
const DM = require(path.join(__dirname, '..', 'demo'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const ENT = ['operations', 'offers', 'trucks', 'trailers', 'drivers', 'parties', 'ledger'];

const before = DM.count();
ok(ENT.every((e) => before[e] === 0), 'قبل الزرع: كل العدادات صفر', before);

const r = DM.seed('admin');
ok(r && r.ok === true, 'الزرع رجّع ok', r && r.ok);

const after = DM.count();
for (const e of ENT) ok(after[e] > 0, 'بعد الزرع: ' + e + ' > صفر', after[e]);

// الصفوف موجودة فعلاً على القرص — مش العدّاد بس
D.withTest(() => {
  const disk = ENT.map((e) => { try { return [e, D.db.prepare('SELECT COUNT(*) c FROM "' + e + '" WHERE notes=?').get(DM.MARK).c]; } catch (x) { return [e, -1]; } });
  ok(disk.every(([, n]) => n > 0), 'كل جدول فيه صفوف العرض على القاعدة', JSON.stringify(disk));
});

// مفيش شيل بالسكوت: الحقول الناقصة بتترجع للمستدعي
ok(Array.isArray(r.dropped), 'الزرع بيرجّع قايمة الحقول الناقصة', typeof r.dropped);
ok(r.dropped.every((d) => d && d.entity && Array.isArray(d.fields) && d.fields.length), 'كل عنصر فيه الكيان والحقول', r.dropped && r.dropped[0]);

// الزرع المكرر بيترفض بدل ما يكرر الصفوف
const again = DM.seed('admin');
ok(again && again.ok === false, 'زرع تاني بيرفض (البيانات موجودة)', again && again.error);
const still = DM.count();
ok(ENT.every((e) => still[e] === after[e]), 'الرفض ماتركش صفوف زيادة', { before: after, after: still });

// المسح بيرجّع كل حاجة لصفر
const p = DM.purge('admin');
ok(p && p.ok === true, 'المسح رجّع ok', p && p.ok);
const zero = DM.count();
ok(ENT.every((e) => zero[e] === 0), 'بعد المسح: كل العدادات صفر', zero);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
H.done(null, { pass, fail });
