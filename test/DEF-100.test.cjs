'use strict';
// DEF-100 (HAZARDOUS-CLIENT-ONLY): تسجيل شحنة خطرة مرفوض على السيرفر — مش في التطبيق بس.
const DIR = require('./_drill').mk('def100-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('def100');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };
const HM = require('../hazmat');

(async () => {
  try {
    const u = H.user('d100', 'admin'); const ck = H.sess(u);
    H.ins('parties', { code: 'CL-D100', name: 'عميل خطر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
    for (const k of ['السجل التجاري', 'البطاقة الضريبية']) H.ins('attachments', { entity: 'parties', ref_code: 'CL-D100', kind: k, name: k + '.pdf', stored: 'test/x.pdf', mime: 'application/pdf', size: 10, review: 'معتمد' });

    // عرض جاهز في القاعدة، والفحص على مسار التعديل من الـAPI (نفس مسار الشاشة)
    H.ins('offers', { code: 'OF-D100', date: '2026-12-30', client: 'CL-D100', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', tons: 10, calc: 'بالوزن (طن)' });
    const put = (body) => { const raw = JSON.stringify(body); return H.call('PUT', '/api/offers/OF-D100', { cookie: ck, headers: { 'content-length': String(Buffer.byteLength(raw)) }, body }); };

    // ١) شحنة خطرة من الـAPI ⇒ ٤٠٠ بكود البند
    const r1 = await put({ hazardous: true });
    ok(r1.status === 400, '١) شحنة خطرة من الـAPI ⇒ ٤٠٠', r1.status + ' ' + JSON.stringify(r1.json || {}).slice(0, 140));
    ok(/HAZARDOUS/.test(JSON.stringify(r1.json || {})) || /خطرة/.test(JSON.stringify(r1.json || {})), '٢) الرد بسبب البند (HAZARDOUS)', JSON.stringify(r1.json || {}).slice(0, 140));

    // ٣) نص «نعم» كمان مرفوض (مش بولين فقط)
    const r2 = await put({ hazardous: 'نعم' });
    ok(r2.status === 400, '٣) hazardous:"نعم" مرفوض', r2.status);

    // ٤) تحديث عادي (مش خطرة) بيعدّي
    const r3 = await put({ notes: 'تحديث عادي' });
    ok(r3.status === 200 || r3.status === 204, '٤) تحديث عادي بيعدّي', r3.status + ' ' + JSON.stringify(r3.json || {}).slice(0, 120));

    // ٥) القيمة متسجلتش في القاعدة
    { const cols = H.cols('offers'); if (cols.has('hazardous')) ok(!H.D.db.prepare("SELECT hazardous FROM offers WHERE code='OF-D100'").get().hazardous, '٥) مفيش شحنة خطرة اتسجلت'); else ok(true, '٥) العمود hazardous مش موجود أصلاً على القاعدة دي — مفيش حاجة تتسجل'); }

    // ٦) الدالة نفسها
    let threw = null; try { HM.assertAllowed('yes'); } catch (e) { threw = e; }
    ok(threw && threw.status === 400, '٦) hazmat.assertAllowed بيرفض "yes"');
  } catch (e) { bad++; n++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
