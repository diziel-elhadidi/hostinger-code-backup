'use strict';
// ============================================================================
// C4E2A3A-CLOSE-06-MSG — القفل المالي ممنوع على دور operations من الـAPI
//   كان بيعدي بصمت: دور التشغيل يقفل النقلة ماليًا من مسار تغيير الحالة.
//   التيست بينادي المسار الحقيقي بدور operations ويتأكد من 403 ورسالة الدور.
//   الإصلاح: 4982e9ca · الأب: 4982e9ca^
// ============================================================================
const H = require('./_evharness').boot('close06');
let pass = 0, fail = 0;
const CODE = 'C4E2A3A-CLOSE-06-MSG';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); } };
(async () => {
  try {
    const opsUid = H.user('qa-ops', 'operations');
    const opsCk = H.sess(opsUid);
    const admUid = H.user('qa-adm2', 'admin');
    const admCk = H.sess(admUid);
    H.ins('operations', { code: 'OP-C06', status: 'جاري التنفيذ', approval: 'معتمد', start_date: '2026-12-20', c_cur: 'EGP', c_rate: 1000, tons: 10 });
    const r = await H.call('PUT', '/api/operations/OP-C06', { cookie: opsCk, body: { status: 'مقفلة مالياً' } });
    let b = (r && (r.body || r.json)) || {};
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    ok('الأوبرشن مايقفلش ماليًا (403)', r && r.status === 403, { status: r && r.status, body: String(JSON.stringify(b)).slice(0, 120) });
    ok('والرسالة بتقول القفل المالي للحسابات أو الإدارة', /القفل المالي/.test(String(b.error || b.message || '')), b.error || b.message);
    const D = require('../db');
    const row = D.db.prepare("SELECT status FROM operations WHERE code='OP-C06'").get() || {};
    ok('وحالة النقلة ما اتغيرتش', row.status === 'جاري التنفيذ', row.status);
    // الإدارة تقدر (القفل مش مقفول على الكل)
    const r2 = await H.call('PUT', '/api/operations/OP-C06', { cookie: admCk, body: { status: 'مقفلة مالياً' } });
    ok('الأدمن مش متقفل بحارس الدور (مش 403)', r2 && r2.status !== 403, { status: r2 && r2.status });
  } catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
  console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
