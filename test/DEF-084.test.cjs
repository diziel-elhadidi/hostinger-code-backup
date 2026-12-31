'use strict';
// DEF-084 (UI-207): رابط المشاركة لازم يفتح لزائر من غير جلسة — القراءة العامة بترجّع بيانات النقلة
// (من/إلى/الحالة/المراحل) من غير أي أسعار أو مستندات أو أرقام أشخاص. قبل كده كان ٤٠١ «سجّل الدخول».
const DIR = require('./_drill').mk('def084-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('def084');
const SL = require('../sharelink');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + m); };

(async () => {
  try {
    H.ins('parties', { code: 'CL-SH', name: 'عميل مشاركة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
    H.ins('offers', { code: 'OF-SH', date: '2026-12-30', client: 'CL-SH', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', price: 25000 });
    H.ins('operations', { code: 'OP-SH', offer: 'OF-SH', status: 'في الطريق', start_date: '2026-12-30' });

    const link = SL.create('OP-SH', { username: 'admin' });
    ok(link && link.token && link.token.length >= 20, '١) اللينك اتولّد بتوكن طويل', link && link.token && link.token.length);

    // ٢) زائر بلا جلسة: المسار العام بيرد ٢٠٠
    const r = await H.call('GET', '/api/share/' + link.token, {});
    ok(r.status === 200, '٢) الزائر بيقرا الرابط من غير تسجيل دخول', r.status + ' ' + JSON.stringify(r.json || {}).slice(0, 160));
    const j = r.json || {};
    ok(j.from_place === 'القاهرة' && j.to_place === 'أسيوط', '٣) المسار ظاهر للزائر', JSON.stringify({ f: j.from_place, t: j.to_place }));
    ok(j.code && !/^OP-/.test(String(j.code)), '٤) الرقم العام (DZ…) مش كود النقلة الداخلي', j.code);
    const leaks = JSON.stringify(j).match(/price|cost|amount|commission|phone|mobile|email|invoice|pod|driver|client|supplier|owner|balance/gi) || [];
    ok(leaks.length === 0, '٥) مفيش أي حقل حسّاس في الرد العام', leaks.join(','));

    // ٦) صفحة العرض العامة بتتقدّم
    const pg = await H.call('GET', '/s/' + link.token, {});
    ok(pg.status === 200, '٦) صفحة /s/<token> بتفتح للزائر', pg.status);
    ok(/share\.html|متابعة|html/i.test(String(pg.body || '')) && String(pg.body || '').length > 500, '٧) الصفحة رجّعت HTML فعلي', String(pg.body || '').length);

    // ٨) توكن غلط ⇒ ٤٠٤ مش ٤٠١
    const bad2 = await H.call('GET', '/api/share/' + 'x'.repeat(43), {});
    ok(bad2.status === 404, '٨) توكن غير صالح ⇒ ٤٠٤ (مش ٤٠١)', bad2.status);

    // ٩) الإلغاء بيقفل الرابط
    SL.revoke('OP-SH', { username: 'admin' });   // الإلغاء بكود النقلة، زي شاشة الموظف
    const after = await H.call('GET', '/api/share/' + link.token, {});
    ok(after.status === 404, '٩) بعد الإلغاء ⇒ ٤٠٤', after.status);
  } catch (e) { bad++; n++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
