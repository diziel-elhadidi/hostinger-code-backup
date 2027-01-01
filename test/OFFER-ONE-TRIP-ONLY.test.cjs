'use strict';
// OFFER-ONE-TRIP-ONLY — عرض «تم الاتفاق» بيعمل نقلة واحدة بس. قبل كده POST تاني كان بيرد ٢٠٠
// وعدّاد النقلات على العرض يوصل ٢ (نقلتين لنفس العرض = ازدواج في الحساب والتقارير).
const DIR = require('./_drill').mk('onetrip-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('onetrip');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };

(async () => {
  try {
    const u = H.user('owner-ot', 'admin'); const ck = H.sess(u);
    H.ins('parties', { code: 'CL-OT', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
    H.ins('trucks', { code: 'TRK-OT1', head_plate: 'س ص ع 5001', type: 'جامبو', status: 'متاحة', tons: 25 });
    H.ins('offers', { code: 'OF-OT', date: '2026-12-29', client: 'CL-OT', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', tons: 20, calc: 'بالوزن (طن)', unit: 'طن', qty_plan: 20, price: 10000, sales_emp: 'sales1' });
    // النقلة الأولى مزروعة مباشرة (بوابة توثيق العربية ليها تيستها) — اللي بنقيسه هنا قاعدة «عرض واحد = نقلة واحدة»
    H.ins('operations', { code: 'OP-OT1', offer: 'OF-OT', truck: 'TRK-OT1', status: 'جاري التنفيذ', start_date: '2026-12-30' });
    ok(H.D.db.prepare("SELECT count(*) c FROM operations WHERE offer='OF-OT'").get().c === 1, '١) عرض عليه نقلة واحدة في القاعدة', 1);

    const body = { offer: 'OF-OT', truck: 'TRK-OT1', status: 'جاري التنفيذ', start_date: '2026-12-31' };
    const r2 = await H.call('POST', '/api/operations', { cookie: ck, body });
    ok(r2.status === 409, '٢) نقلة تانية على نفس العرض ⇒ ٤٠٩', r2.status + ' ' + JSON.stringify(r2.json).slice(0, 120));
    ok(/عليه نقلة بالفعل|عرض واحد = نقلة واحدة/.test(String((r2.json && r2.json.error) || '')), '٣) رسالة واضحة بتسمّي إن العرض عليه نقلة', r2.json && r2.json.error);
    ok(H.D.db.prepare("SELECT count(*) c FROM operations WHERE offer='OF-OT'").get().c === 1, '٤) مفيش صف تاني اتكتب', 1);

    // ٥) لما النقلة الأولى تتلغي، نقلة جديدة مسموحة (القاعدة مش قافلة للأبد)
    H.D.db.prepare("UPDATE operations SET status='ملغاة' WHERE code='OP-OT1'").run();
    const r3 = await H.call('POST', '/api/operations', { cookie: ck, body });
    const cancelledPassed = r3.status === 200 || r3.status === 201;
    const blockedByDocs = r3.status === 400 && /توثيق العربية/.test(String((r3.json && r3.json.error) || ''));
    ok(cancelledPassed || blockedByDocs, '٥) بعد الإلغاء: مفيش ٤٠٩ (إما بتنجح أو بتوقف على توثيق العربية بس)', r3.status + ' ' + String((r3.json && r3.json.error) || '').slice(0, 100));
    ok(!/عليه نقلة بالفعل/.test(String((r3.json && r3.json.error) || '')), '٦) ورسالة «عليه نقلة» اختفت بعد الإلغاء', r3.json && r3.json.error);
  } catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
