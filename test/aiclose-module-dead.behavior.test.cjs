'use strict';
// ============================================================================
// AICLOSE-MODULE-DEAD — الإغلاق اليومي للمقر بقى متوصل بالسيرفر
//   aiclose.js كان **ميت بالكامل**: صفر ذكر في server.js — لا راوت ولا تايمر.
//   التيست بينادي المسار من السيرفر الحقيقي (مش الموديول مباشرة) ويتأكد إن
//   التقرير بيرجع بعدد المهام الحقيقي في القاعدة.
//   الإصلاح: 8010f042 · الأب: 8010f042^
// ============================================================================
const H = require('./_evharness').boot('aiclose');
let pass = 0, fail = 0;
const CODE = 'AICLOSE-MODULE-DEAD';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); } };
(async () => {
  try {
    const uid = H.user('qa-adm', 'admin');
    const ck = H.sess(uid);
    // ٣ مهام مفتوحة + ١ منفذة
    H.ins('tasks', { code: 'TSK-A1', title: 'مهمة مفتوحة ١', status: 'جديدة', dept: 'تشغيل', created_at: '2026-12-20' });
    H.ins('tasks', { code: 'TSK-A2', title: 'مهمة مفتوحة ٢', status: 'جارية', dept: 'تشغيل', created_at: '2026-12-20' });
    H.ins('tasks', { code: 'TSK-A3', title: 'مهمة مفتوحة ٣', status: 'معلقة', dept: 'تشغيل', created_at: '2026-12-20' });
    H.ins('tasks', { code: 'TSK-A4', title: 'مهمة منفذة', status: 'منفذ', dept: 'تشغيل', created_at: '2026-12-20', done_at: '2026-12-21' });
    const r = await H.call('GET', '/api/aihq/close/report', { cookie: ck });
    let b = (r && (r.body || r.json || r.data)) || {};
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    const rep = b.report || {};
    ok('المسار موجود وبيرد ٢٠٠', r && r.status === 200, { status: r && r.status, keys: Object.keys(b).slice(0, 6) });
    ok('التقرير بيعدّ كل المهام = ٤', +rep.total === 4, rep.total);
    ok('والمفتوحة = ٣', +rep.open_total === 3, rep.open_total);
    const dep = (rep.depts || [])[0] || {};
    ok('وتفصيل القسم فيه ٤ مهام و١ منفذة', +dep.total === 4 && +dep.done === 1, dep);
  } catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
  console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
