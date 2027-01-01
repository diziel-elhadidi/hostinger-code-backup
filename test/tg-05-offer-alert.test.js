'use strict';
// test/tg-05-offer-alert.test.js — 2026-12-22 · TG-05 (نصف الطلب الجديد)
//
// العيب: طلب جديد كان بيعمل مهمة + إشعار جرس جوه التطبيق بس (db.js:698)، ومفيش تليجرام.
// الإصلاح: ops/offeralert.js + النداء من db.js لحظة إنشاء الطلب.
// نصف البند التاني (عرض مورد جديد) مكانه quotes.js — ملف مش في نطاقي (وكيل تاني شغال عليه).
//
// بيفشل على الكود القديم (مفيش offeralert.js ولا النداء) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

let O = null;
try { O = require(path.join(ROOT, 'ops', 'offeralert')); } catch (e) { O = null; }
ok(!!O && typeof O.notifyNewOffer === 'function', 'فيه تنبيه طلب جديد: ops/offeralert.js');
if (!O) { console.log('\nFAILED: مفيش offeralert.js'); process.exit(1); }

(async function main() {
  const sent = [];
  const send = async (o) => { sent.push(o); return { sent: true, via: 'telegram' }; };
  const D = {};
  const row = { client: 'شركة النور', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', tons: 25, date: '2026-12-22', status: 'جديد' };

  const r = await O.notifyNewOffer({ D, code: 'OF-1234', row, send });
  ok(r.sent === true && sent.length === 1, 'الطلب الجديد بيتبعت على غرفة التحكم', JSON.stringify(r));
  ok(sent[0].key === 'offer:new:OF-1234', 'المفتاح مربوط بكود الطلب', sent[0].key);
  ok(/OF-1234/.test(sent[0].body) && /شركة النور/.test(sent[0].body), 'الرسالة فيها الكود والعميل');
  ok(/القاهرة ← الإسكندرية/.test(sent[0].body), 'الرسالة فيها المسار', sent[0].body);
  ok(/25/.test(sent[0].body), 'الرسالة فيها الحمولة');

  const t = await O.notifyNewOffer({ D, code: 'OF-9999', row: Object.assign({}, row, { is_test: 1 }), send });
  ok(t.sent === false && t.reason === 'test' && sent.length === 1, 'طلب اختبار ما بيبعتش', JSON.stringify(t));

  const db = read('db.js');
  ok(/ops\/offeralert'\)\.notifyNewOffer\(/.test(db), 'db.js بينادي التنبيه عند إنشاء الطلب');
  // ١ يناير ٢٠٢٧: الحارس بقى على مفتاح الحالة (statuskeys) بدل النص — نفس المعنى وأوسع شوية
// (بيغطي «جَديد» بالتشكيل وأي صيغة تانية). الشرط لسه مقصور على الطلب الجديد.
ok(/e === 'offers' && SK\.keyOf\(String\(obj\.status \|\| 'جديد'\)\) === 'submitted'/.test(db.split("ops/offeralert")[0].slice(-400)), 'النداء على الطلب الجديد بس');

  console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
  process.exit(fail ? 1 : 0);
})();
