'use strict';
// ============================================================================
// test/audit-no-code.test.js — AUDIT-NO-CODE
//   العيب: صف التدقيق عند تحويل وحدة الحساب (offer_unit_normalized) كان بيتكتب قبل إنشاء الطلب،
//   فعمود code فاضي والتحويل مش مربوط بأي طلب — لو التحويل غلط مفيش طريقة تعرف على أنهي طلب.
//   الحل: السطر اتأجّل لـafter(code) جوه نفس المعاملة، فبقى شايل كود الطلب اللي اتحوّل.
//   node test/audit-no-code.test.js
// ============================================================================
const H = require('./_evharness').boot('auditnocode');
const D = H.D;

(async () => {
  const uid = H.user('adm-anc', 'admin');
  const cookie = H.sess(uid);
  H.ins('parties', { code: 'CL-AN', name: 'عميل التدقيق', type: 'عميل مباشر', tax_class: 'شركة' });
  // ٣١ ديسمبر ٢٠٢٦: شروط السداد ووسيلتها بقوا إجباريين على العرض (بند 2241) — البند المقيس هنا مش الإجبار.
  const base = { pay_terms: 'immediate', pay_method: 'كاش', client: 'CL-AN', from_place: 'أ', to_place: 'ب', currency: 'EGP', s_currency: 'EGP', tons: 30, trucks_needed: 1, deliver_by: '2027-01-10', weigh_tol: 0.003, start_date: '2026-12-22' };
  const codeOf = (r) => (r.json && (r.json.code || (r.json.row && r.json.row.code) || (r.json.offer && r.json.offer.code))) || null;
  const rows = () => { try { return D.db.prepare("SELECT code, entity, detail, at FROM audit WHERE action='offer_unit_normalized' ORDER BY at DESC").all(); } catch (e) { return []; } };

  // ١) طلب جديد بوحدة حساب محوّلة — لازم سطر تدقيق واحد مربوط بكود الطلب
  const r1 = await H.call('POST', '/api/offers', { cookie, body: Object.assign({}, base, { calc: 'بالوزن (طن)', unit: 'بالوزن (طن)' }) });
  H.ok('١) الطلب اتعمل', r1.status === 200 || r1.status === 201, r1.status + ' · ' + String(r1.body).slice(0, 200));
  const c1 = codeOf(r1);
  H.ok('١) الطلب له كود', !!c1, String(r1.body).slice(0, 160));
  const a1 = rows();
  H.ok('١) سطر تدقيق التحويل اتكتب', a1.length === 1, JSON.stringify(a1));
  H.ok('١) سطر التدقيق شايل كود الطلب نفسه (مش فاضي)', !!a1[0] && a1[0].code === c1 && String(a1[0].code).length > 0, 'audit=' + (a1[0] && a1[0].code) + ' · offer=' + c1);
  H.ok('١) الكيان offers', !!a1[0] && a1[0].entity === 'offers', a1[0] && a1[0].entity);
  H.ok('١) التفاصيل فيها المحوّل والمخزّن', !!a1[0] && /بالوزن/.test(String(a1[0].detail)) && /طن/.test(String(a1[0].detail)), a1[0] && a1[0].detail);

  // ٢) وحدة صحيحة من غير تحويل — مفيش سطر تدقيق جديد
  const r2 = await H.call('POST', '/api/offers', { cookie, body: Object.assign({}, base, { calc: 'بالعدد', unit: 'كيلو', qty_plan: 3 }) });
  H.ok('٢) طلب بوحدة صحيحة اتعمل', r2.status === 200 || r2.status === 201, r2.status + ' · ' + String(r2.body).slice(0, 160));
  H.ok('٢) مفيش سطر تحويل زيادة', rows().length === 1, JSON.stringify(rows().map((x) => x.code)));

  // ٣) تعديل طلب موجود بوحدة محوّلة — السطر ياخد كود الطلب الموجود
  const c2 = codeOf(r2);
  const r3 = c2 ? await H.call('PUT', '/api/offers/' + c2, { cookie, body: { unit: 'بالعدد' } }) : { status: 0, body: 'no code' };
  const a3 = rows();
  H.ok('٣) تعديل بوحدة محوّلة سجّل سطر مربوط بالطلب', r3.status === 200 && a3.length === 2 && a3[0].code === c2, r3.status + ' · ' + JSON.stringify(a3.map((x) => x.code)) + ' · offer=' + c2);

  // ٤) مفيش أي سطر تدقيق تحويل بكود فاضي
  const empty = rows().filter((x) => !x.code || String(x.code).trim() === '');
  H.ok('٤) صفر سطور تحويل بكود فاضي', empty.length === 0, JSON.stringify(empty));

  process.exit(H.done('audit-no-code'));
})().catch((e) => { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); });
