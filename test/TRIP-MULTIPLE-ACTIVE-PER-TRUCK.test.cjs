'use strict';
// TRIP-MULTIPLE-ACTIVE-PER-TRUCK — عربية واحدة ما تاخدش أكتر من نقلة نشطة في نفس الوقت.
// قبل كده كان ممكن ٣ نقلات نشطة على نفس العربية (مفيش حارس على مسار إنشاء النقلة).
const DIR = require('./_drill').mk('truckbusy-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('truckbusy');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };

(async () => {
  try {
    const u = H.user('owner-tb', 'admin'); const ck = H.sess(u);
    H.ins('parties', { code: 'CL-TB', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
    H.ins('trucks', { code: 'TRK-TB', head_plate: 'س ص ع 4001', type: 'جامبو', status: 'متاحة', tons: 25 });
    H.ins('offers', { code: 'OF-TB1', date: '2026-12-29', client: 'CL-TB', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', tons: 20, calc: 'بالوزن (طن)', unit: 'طن', qty_plan: 20, price: 10000, sales_emp: 'sales1' });
    H.ins('offers', { code: 'OF-TB2', date: '2026-12-29', client: 'CL-TB', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', tons: 20, calc: 'بالوزن (طن)', unit: 'طن', qty_plan: 20, price: 11000, sales_emp: 'sales1' });
    H.ins('operations', { code: 'OP-TB1', offer: 'OF-TB1', truck: 'TRK-TB', status: 'في الطريق', start_date: '2026-12-30' });

    const r = await H.call('POST', '/api/operations', { cookie: ck, body: { offer: 'OF-TB2', truck: 'TRK-TB', status: 'جاري التنفيذ', start_date: '2026-12-31' } });
    ok(r.status === 409, '١) نقلة تانية على عربية مشغولة ⇒ ٤٠٩', r.status + ' ' + JSON.stringify(r.json).slice(0, 120));
    const msg = String((r.json && r.json.error) || '');
    ok(/مشغولة بنقلة نشطة/.test(msg), '٢) الرسالة بتقول إن العربية مشغولة', msg);
    ok(/OP-TB1/.test(msg), '٣) والرسالة بتسمّي النقلة الشغالة', msg);
    ok(H.D.db.prepare("SELECT count(*) c FROM operations WHERE truck='TRK-TB'").get().c === 1, '٤) مفيش نقلة تانية اتكتبت', 1);

    // ٥) لما النقلة الأولى تتقفل، العربية تفضى
    H.D.db.prepare("UPDATE operations SET status='مقفلة مالياً' WHERE code='OP-TB1'").run();
    const r2 = await H.call('POST', '/api/operations', { cookie: ck, body: { offer: 'OF-TB2', truck: 'TRK-TB', status: 'جاري التنفيذ', start_date: '2026-12-31' } });
    ok(r2.status !== 409, '٥) بعد إقفال النقلة: مفيش ٤٠٩', r2.status + ' ' + String((r2.json && r2.json.error) || '').slice(0, 80));

    // ٦) نقلة ملغاة مش بتعتبر مشغولة
    H.D.db.prepare("UPDATE operations SET status='ملغاة' WHERE code='OP-TB1'").run();
    const r3 = await H.call('POST', '/api/operations', { cookie: ck, body: { offer: 'OF-TB2', truck: 'TRK-TB', status: 'جاري التنفيذ', start_date: '2026-12-31' } });
    ok(r3.status !== 409, '٦) النقلة الملغاة مش بتقفل العربية', r3.status);
  } catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
