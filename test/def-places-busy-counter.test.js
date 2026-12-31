'use strict';
// DEF-PLACES-BUSY-COUNTER (٣١ ديسمبر ٢٠٢٦): places.js:137 بيعدّ trucks.status === 'في عملية'،
// ومكانش فيه كود بيحوّلها. القرار: الحالة تتولّد من دورة حياة النقلة، واليدوي (صيانة/موقوف/خارج الخدمة) مقدَّس.
const H = require('./_evharness').boot('truckstate');
const D = H.D, TS = require('../truckstate');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x ? ' — ' + JSON.stringify(x) : '')); } };

H.ins('parties', { code: 'CD-TS', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
H.ins('offers', { code: 'OF-TS', client: 'CD-TS', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-01' });
H.ins('trucks', { code: 'TR-TS', head_plate: 'ط ص 1', type: 'تريلا ستارة', status: 'متاحة', tons: 30 });
H.ins('trucks', { code: 'TR-MAN', head_plate: 'ط ص 2', type: 'تريلا ستارة', status: 'في صيانة', tons: 30 });
H.ins('operations', { code: 'OP-TS', offer: 'OF-TS', status: 'جاري التنفيذ', truck: 'TR-TS', approval: 'معتمد', start_date: '2026-12-02', created_at: D.now() });
H.ins('operations', { code: 'OP-MAN', offer: 'OF-TS', status: 'في الطريق', truck: 'TR-MAN', approval: 'معتمد', start_date: '2026-12-02', created_at: D.now() });
const st = (c) => (D.db.prepare('SELECT status FROM trucks WHERE code=?').get(c) || {}).status;

// ١) نقلة شغالة ⇒ «في عملية»
TS.syncForOp('OP-TS');
ok(st('TR-TS') === 'في عملية', 'نقلة جارية ⇒ العربية «في عملية»', st('TR-TS'));

// ٢) الحالة اليدوية مقدَّسة
TS.syncForOp('OP-MAN');
ok(st('TR-MAN') === 'في صيانة', 'عربية في الصيانة مابتتلمسش حتى لو عليها نقلة', st('TR-MAN'));

// ٣) النقلة خلصت ⇒ ترجع متاحة
D.db.prepare("UPDATE operations SET status='تم التسليم' WHERE code='OP-TS'").run();
TS.syncForOp('OP-TS');
ok(st('TR-TS') === 'متاحة', 'النقلة خلصت ⇒ العربية «متاحة»', st('TR-TS'));

// ٤) نقلة ملغاة ⇒ متاحة
D.db.prepare("UPDATE operations SET status='ملغاة' WHERE code='OP-TS'").run();
TS.syncForOp('OP-TS');
ok(st('TR-TS') === 'متاحة', 'نقلة ملغاة ⇒ متاحة', st('TR-TS'));

// ٥) نقلة مفتوحة من غير أي حركة ومهلة عدّت ⇒ بتتحرّر
D.db.prepare("UPDATE operations SET status='في الطريق' WHERE code='OP-TS'").run();
TS.syncForOp('OP-TS');
ok(st('TR-TS') === 'في عملية', 'رجعنا «في عملية» لنقلة مفتوحة', st('TR-TS'));
// نقلة اتعملت من ٣٠ يوم ومفيش عليها أي حركة = ميتة على الورق
const old = new Date(Date.now() - 30 * 864e5).toISOString();
D.db.prepare("UPDATE operations SET created_at=?, start_date=? WHERE code='OP-TS'").run(old, old.slice(0, 10));
const stale = TS.staleOf('TR-TS', 14);
ok(!!stale, 'نقلة مفتوحة من ٣٠ يوم بلا حركة = قديمة (stale)', stale && stale.code);
TS.syncForOp('OP-TS');
ok(st('TR-TS') === 'متاحة', 'النقلة الميتة مابتسيبش العربية ماسكة', st('TR-TS'));

// ٦) المسح بيصحّح الكل
const sw = TS.sweep({ days: 14 });
ok(sw && typeof sw.busy === 'number', 'sweep بيرجّع أرقام', sw);
ok(st('TR-MAN') === 'في صيانة', 'المسح كمان مابيلمسش اليدوي', st('TR-MAN'));

// ٧) المسار الحقيقي: تسجيل مرحلة بيلف على التوصيل
D.db.prepare("UPDATE operations SET status='جاري التنفيذ' WHERE code='OP-TS'").run();
require('../stages').rec('OP-TS', 3, { user: 't', role: 'admin', reason: 'بدء' });
ok(st('TR-TS') === 'في عملية', 'تسجيل مرحلة عبر stages.rec حرّك العربية', st('TR-TS'));

console.log('النتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
