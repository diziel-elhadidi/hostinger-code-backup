'use strict';
// test/credit-limits-screen.test.js — قايمة حدود الائتمان (قراءة بس) · CREDIT-GATE-IS-DOC-NOT-GATE
//
// محمد: «وممكن نرفع الائتمان لعملاء محدودين نقدر نختارهم من داخل النظام».
// القايمة بتوريك: العميل · الحد · أيام السداد · الرصيد · الحالة · مين حدده · امتى.
// قراءة بس — أي محاولة كتابة بترجع ٤٠٠، وغير الأدمن/المدير المالي ٤٠٣.
const H = require('./_evharness').boot('crlimits');

(async () => {
  H.ins('parties', { code: 'CL-1', name: 'عميل بحد', type: 'عميل مباشر', kind: 'client', status: 'نشط', credit_limit: 50000, credit_days: 30, balance: 12000 });
  H.ins('parties', { code: 'CL-2', name: 'عميل بدون حد', type: 'عميل مباشر', kind: 'client', status: 'نشط', credit_limit: null, balance: 0 });
  H.ins('parties', { code: 'CL-3', name: 'عميل متجاوز', type: 'عميل مباشر', kind: 'client', status: 'نشط', credit_limit: 1000, balance: 9000 });
  try { H.ins('audit', { action: 'credit_change', entity: 'parties', code: 'CL-1', user: 'admin', at: '2026-12-20T10:00:00Z', detail: JSON.stringify({ field: 'credit_limit', from: 0, to: 50000 }) }); } catch (e) {}

  const admin = H.user('qa-cl-admin', 'admin', { email_verified: 1 });
  const ops = H.user('qa-cl-ops', 'operations', { email_verified: 1 });
  const ckA = H.sess(admin), ckO = H.sess(ops);

  const r = await H.call('GET', '/api/credit-limits', { cookie: ckA });
  const j = r.json || {};
  H.ok(r.status === 200, '١) الأدمن بيقرا القايمة (٢٠٠)', r.status + ' ' + String(j.error || '').slice(0, 120));
  H.ok(Array.isArray(j.rows) && j.rows.length >= 3, '٢) القايمة فيها العملاء', j.rows && j.rows.length);
  const c1 = (j.rows || []).find((x) => x.code === 'CL-1') || {};
  H.ok(Number(c1.limit) === 50000, '٣) الحد بيظهر صح', c1.limit);
  H.ok(c1.status === 'داخل الحد', '٤) الحالة محسوبة من الرصيد', c1.status);
  H.ok(c1.set_by === 'admin' && String(c1.set_at || '').slice(0, 4) === '2026', '٥) مين حدده وامتى ظاهرين', c1.set_by + ' / ' + c1.set_at);
  // الرصيد مش عمود في parties — بييجي من compute. الفيكستشر مافيهوش فواتير، فبنحقن compute
  // مزيّف ونقيس قاعدة الحالة نفسها (تجاوز/داخل الحد).
  // CREDIT-LIMIT-PER-CLIENT-DEFAULT-ZERO (١ يناير ٢٠٢٧): مصدر المديونية بقى رقم البوابة نفسه
  // (credit-gate.debtOf = الرصيد + الالتزامات) مش رصيد compute لوحده. الفيكستشر مافيهوش فواتير،
  // فبنحقن البوابة ونقيس قاعدة الحالة نفسها (تجاوز/داخل الحد).
  const cgPath = require.resolve('../credit-gate');
  const _bal = { 'CL-1': 12000, 'CL-2': 0, 'CL-3': 9000 };
  require.cache[cgPath] = { id: cgPath, filename: cgPath, loaded: true, exports: { debtOf: (code) => ({ client: code, name: code, limit: 0, days: 0, balance: _bal[code] || 0, open_wo_value: 0, held: 0, open: _bal[code] || 0 }) } };
  const CL = require('../creditlimits');
  const rows2 = CL.list();
  const c3b = rows2.find((x) => x.code === 'CL-3') || {};
  H.ok(c3b.status === 'تجاوز', '٦) المتجاوز معروف (رصيد ٩٠٠٠ على حد ١٠٠٠)', c3b.status + ' / bal=' + c3b.balance);
  const c1b = rows2.find((x) => x.code === 'CL-1') || {};
  H.ok(c1b.status === 'داخل الحد', '٦-ب) اللي جوه الحد معروف', c1b.status + ' / bal=' + c1b.balance);
  const c2 = (j.rows || []).find((x) => x.code === 'CL-2') || {};
  H.ok(c2.status === 'بدون حد' && Number(c2.limit) === 0, '٧) بدون حد = صفر مش فراغ', JSON.stringify(c2).slice(0, 120));
  H.ok(j.totals && j.totals.with_limit === 2 && j.totals.no_limit === 1, '٨) العدّادات صح', JSON.stringify(j.totals));

  const r2 = await H.call('GET', '/api/credit-limits', { cookie: ckO });
  H.ok(r2.status === 403, '٩) دور غير مخوّل بياخد ٤٠٣', r2.status);

  const r3 = await H.call('POST', '/api/credit-limits', { cookie: ckA, body: { code: 'CL-2', limit: 999 } });
  H.ok(r3.status === 400, '١٠) القايمة قراءة بس — أي كتابة ٤٠٠', r3.status);

  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
