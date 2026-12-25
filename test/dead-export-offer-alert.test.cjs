'use strict';
// test/dead-export-offer-alert.test.cjs — DEAD-EXPORT-OFFER-ALERT (٢٥ ديسمبر ٢٠٢٦).
// العيب: ops/offeralert.js فيه notifyNewOffer مكتوبة ومصدّرة و**صفر نداءات** — طلب جديد كان
// بيوصل جرس التطبيق بس، ومفيش تنبيه تليجرام لغرفة التشغيل.
const H = require('./_ujops');
H.boot('offeralert');
const t = H.harness();
const OA = require('../ops/offeralert');

(async () => {
  const sent = [];
  const fakeSend = async (x) => { sent.push(x); return { sent: true, via: 'tg' }; };

  const r1 = await OA.notifyNewOffer({ code: 'OF-2026-000777', row: { client: 'شركة النيل', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', tons: 30, date: '2026-12-26' }, send: fakeSend });
  t.ok(r1 && r1.sent === true, 'تنبيه الطلب الجديد بيتبعت', JSON.stringify(r1));
  t.ok(sent.length === 1, 'نداء إرسال واحد', sent.length);
  const m = sent[0] || {};
  t.ok(m.key === 'offer:new:OF-2026-000777', 'المفتاح مربوط بكود الطلب (منع التكرار)', m.key);
  t.ok(/طلب نقل جديد/.test(String(m.title)) && /شركة النيل/.test(String(m.title)), 'العنوان فيه نوع الحدث واسم العميل', m.title);
  t.ok(/OF-2026-000777/.test(String(m.body)) && /القاهرة/.test(String(m.body)), 'النص فيه الكود والمسار', String(m.body).slice(0, 40));
  t.ok(m.level === 'info', 'المستوى info', m.level);

  const before = sent.length;
  const r2 = await OA.notifyNewOffer({ code: 'OF-TEST-1', row: { is_test: 1, client: 'تجربة' }, send: fakeSend });
  t.ok(r2 && r2.sent === false && r2.reason === 'test', 'طلب تجريبي مابعتش تنبيه', JSON.stringify(r2));
  t.ok(sent.length === before, 'ومفيش نداء إرسال للطلب التجريبي', sent.length);

  const r3 = await OA.notifyNewOffer({ row: {}, send: fakeSend });
  t.ok(r3 && r3.sent === false && r3.reason === 'no_code', 'من غير كود = مفيش تنبيه', JSON.stringify(r3));

  const srv = H.read('server.js');
  t.ok(/ops\/offeralert'\)\.notifyNewOffer\(\{ code, row: out \}\)/.test(srv), 'server.js بينادي notifyNewOffer وقت إنشاء الطلب', 'مش متوصل');
  t.ok(/if \(e === 'offers' && !existing\)/.test(srv), 'التنبيه على الإنشاء بس (مش على كل تعديل)', '');
  t.done();
})();
