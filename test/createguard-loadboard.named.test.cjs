'use strict';
// CREATE-GUARD-LOADBOARD — بوابة الإنشاء على مسار لوحة الأحمال (الموافقة على طلب أخذ حمل).
// العميل صاحب الحمل متأخر + collect.service_stop_mode = block ⇒ الموافقة ترفض قبل أي كتابة.
// على الأب: الموافقة بتعدّي والعرض بيتعمل — الفحص بيفشل.
//   node test/createguard-loadboard.named.test.cjs
const N = require('./_named')('CREATE-GUARD-LOADBOARD');
const H = require('./_evharness').boot('cgload');
const LB = require('../loadboard');
const run = (fn) => { try { return { err: null, val: fn() }; } catch (e) { return { err: e, val: null }; } };
(async () => {
  H.ins('parties', { code: 'CL-LATE', name: 'عميل لوحة متأخر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 0, phone: '01000000971', is_test: 0 });
  H.ins('invoices', { invoice_no: 'INV-CL-1', party_code: 'CL-LATE', party_name: 'عميل لوحة متأخر', issue_date: '2026-01-01', due_date: '2026-02-01', subtotal: 50000, total: 50000, status: 'صادرة', currency: 'جنيه', created_at: '2026-01-01T00:00:00Z' });
  H.ins('parties', { code: 'OW-1', name: 'مالك عربية', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000972', is_test: 0 });
  H.ins('trucks', { code: 'TR-1', supplier: 'OW-1', head_plate: 'س ط ص 1234', type: 'تريلا', tons: 40, status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('load_posts', { code: 'LP-1', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 20, truck_type: 'تريلا', client: 'CL-LATE', status: 'منشور', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' });
  H.ins('load_claims', { code: 'LC-1', load: 'LP-1', party: 'OW-1', truck: 'TR-1', status: 'بانتظار الموافقة', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' });
  const u = { username: 'cg_load_ops', name: 'cg_load_ops', role: 'operations' };
  H.D.bump && H.D.bump();
  const offersOf = () => H.db.prepare("SELECT COUNT(*) c FROM offers WHERE client='CL-LATE'").get().c;
  const before = offersOf();

  H.D.setSetting('collect', { service_stop_mode: 'block' });
  const r = run(() => LB.decide('LC-1', 'approve', {}, u));
  const msg = String((r.err && r.err.message) || '');
  N.ok(!!r.err && /الخدمة|متأخر|موقوف/.test(msg), 'لوحة الأحمال: عميل متأخر ⇒ الموافقة مرفوضة', r.err ? (r.err.status + ' ' + msg.slice(0, 140)) : 'عدّت من غير خطأ');
  N.ok(offersOf() === before, 'لوحة الأحمال: مفيش صف offers اتكتب', 'before=' + before + ' after=' + offersOf());
  H.D.setSetting('collect', { service_stop_mode: 'warn' });

  N.done();
})();
