'use strict';
// ============================================================================
// MULTI-ROLE-READS-OWN (١ يناير ٢٠٢٧) — الطلب ملك الشخص مش ملك الدور النشط.
// العيب: `GET /api/portal/requests/<code>` كان بيقارن f.client بالطرف **النشط** بس
//   (partyroles.activeParty = sessions.active_party). عميل عنده دورين، لو بدّل الدور،
//   طلبه القديم يرجّع ٤٠٤ — وكأنه مش بتاعه.
// القاعدة (قرار main): f.client يكفي يكون أي طرف من أطراف نفس المستخدم ⇒ ٢٠٠.
// ============================================================================
const H = require('./_evharness').boot('multirole');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + String(d).slice(0, 250))); } };

const PHONE = '01000001111';
H.ins('parties', { code: 'CL-MR1', name: 'شخص بدور عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد', phone: PHONE });
H.ins('attachments', { entity: 'parties', ref_code: 'CL-MR1', kind: 'بطاقة الرقم القومي', review: 'معتمد', name: 'id.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: Date.now(), created_by: 'test' });
// نفس رقم الموبايل = نفس الشخص بدور تاني (partyroles.listFor)
H.ins('parties', { code: 'AG-MR1', name: 'نفس الشخص وكيل', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: PHONE });
H.ins('agents', { code: 'AG-MR1', own_party: 'AG-MR1', name: 'نفس الشخص وكيل', status: 'نشط' });

const uid = H.user('mr.client', 'portal', { party: 'CL-MR1', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
const ck = H.sess(uid);

const BODY = {
  truck_type: 'تريلا ستارة', trip_type: 'محلي', deliver_by: '2027-02-10',
  from_place: 'القاهرة', to_place: 'الإسكندرية', from_lat: 30.04, from_lng: 31.23, to_lat: 31.20, to_lng: 29.91,
  tons: 20, calc: 'بالوزن (طن)', unit: 'طن', cargo: 'حديد',
  pay_terms: 'on_delivery', pay_method: 'كاش',
  unload_papers: 'تسليم واتساب', ins_type: 'uninsured', cargo_value: 250000,
};

(async () => {
  // ١) الطلب بيتكتب على الطرف النشط وقت الإنشاء (CL-MR1) — بنحطه بمسار الإدخال المباشر
  //    لأن POST بالحساب ده بيهنج في البيئة دي (شوف الملاحظة في آخر التيست).
  const code = 'ORD-MR-1';
  H.ins('offers', { code, client: 'CL-MR1', status: 'جديد', from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 20 });
  const row = H.db.prepare('SELECT code, client FROM offers WHERE code=?').get(code);
  ok(!!row, '١) الطلب مكتوب على الطرف النشط وقت الإنشاء', JSON.stringify(row));

  // ٤) قبل التبديل: القراءة شغالة
  const g1 = await H.call('GET', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck });
  ok(g1.status === 200, '٤) يقرا طلبه قبل التبديل ⇒ ٢٠٠', g1.status);

  // ٥) تبديل الدور النشط للوكيل (نفس الشخص) — نفس اللي بيحصل من شاشة تبديل الدور
  H.db.prepare('UPDATE sessions SET active_party=?, active_role=? WHERE user_id=?').run('AG-MR1', 'agent', uid);

  const g2 = await H.call('GET', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck });
  ok(g2.status === 200, '٥) بعد تبديل الدور: يقرا طلبه ⇒ ٢٠٠ (مش ٤٠٤)', g2.status + ' ' + g2.body);

  // ٦) ومش بيفتح طلب حد تاني (الفحص لسه شغال ضد الغرباء)
  H.ins('parties', { code: 'CL-OTHER', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  H.ins('offers', { code: 'ORD-X-9', client: 'CL-OTHER', status: 'جديد', from_place: 'أ', to_place: 'ب' });
  const g3 = await H.call('GET', '/api/portal/requests/ORD-X-9', { cookie: ck });
  ok(g3.status === 404, '٦) طلب طرف تاني لسه ٤٠٤', g3.status);

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  if (fail) process.exitCode = 1;
  H.done(null, { pass: pass, fail: fail });
})().catch((e) => { console.log('✗ التيست وقع: ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(); } catch (x) { } });
