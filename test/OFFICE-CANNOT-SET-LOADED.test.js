'use strict';
// ============================================================================
// OFFICE-CANNOT-SET-LOADED — المكتب كان ممنوع يسجل «تم التحميل» (مدير النظام أو السواق بس).
//   قرار main ٣١ ديسمبر ٢٠٢٦: المكتب يسجلها بالنيابة — السواق يفضل الأساس، والمكتب بديل
//   لما السواق مش قادر. «في الطريق» تفضل للسواق/مدير النظام. والتسجيل بالنيابة يتسجل في التدقيق.
//   node test/OFFICE-CANNOT-SET-LOADED.test.js
// ============================================================================
const H = require('./_evharness').boot('offload');
const D = H.D;
const ADMIN = H.sess(H.user('ol_admin', 'admin', {}));
const OPS = H.sess(H.user('ol_ops', 'operations', { employee: 'EMP-OL' }));
const PASS = []; const FAIL = [];
const ok = (c, l, x) => { if (c) { PASS.push(l); console.log('✓ ' + l + (x ? ' — ' + x : '')); } else { FAIL.push(l); console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const S = (r) => r.status + ' ' + String(r.body || '').slice(0, 150).replace(/\n/g, ' ');

// فيكستشر: نقلة مقبولة من المالك والسواق، على عربية
try { H.ins('employees', { code: 'EMP-OL', name: 'موظف تشغيل', role: 'تشغيل', status: 'نشط', created_at: D.now() }); } catch (e) {}
H.ins('operations', { code: 'OP-OL-1', truck: null, driver: null, status: 'جاري التنفيذ', start_date: '2026-12-30', c_rate: 5000, s_rate: 4000, c_cur: 'EGP', s_cur: 'EGP', owner_ok: 'نعم', driver_ok: 'نعم', created_at: D.now() });
try { D.bump(); } catch (e) {}

(async () => {
  const ap = await H.call('POST', '/api/operations/OP-OL-1/approve', { cookie: ADMIN, body: { reason: 'اعتماد إداري لإثبات تسجيل التحميل' } });
  ok(ap.status === 200 || ap.status === 404, 'خطوة الاعتماد الإداري (نجحت أو الراوت مش موجود)', S(ap));

  const r = await H.call('PUT', '/api/operations/OP-OL-1', { cookie: OPS, body: { status: 'تم التحميل' } });
  ok(r.status !== 403 || !/مدير النظام فقط/.test(String(r.body || '')), 'المكتب مش مرفوض بحجة «مدير النظام فقط»', S(r));

  const aud = D.db.prepare("SELECT * FROM audit WHERE action='load_on_behalf' ORDER BY id DESC LIMIT 3").all();
  if (r.status === 200) ok(aud.length >= 1 && /EMP|ol_ops/.test(JSON.stringify(aud)), 'التسجيل بالنيابة مكتوب في التدقيق بمين', JSON.stringify(aud.slice(0, 1)));

  const d = await H.call('PUT', '/api/operations/OP-OL-1', { cookie: OPS, body: { status: 'في الطريق' } });
  ok(d.status === 403, '«في الطريق» لسه للسواق أو مدير النظام', S(d));

  H.done(null, { pass: PASS.length, fail: FAIL.length });
})();
