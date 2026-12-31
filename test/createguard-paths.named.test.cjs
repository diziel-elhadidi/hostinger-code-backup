'use strict';
// CREATE-GUARD-PATHS — حارس واحد على مسارات إنشاء الطلبات اللي كانت مكشوفة (SERVICE-STOP-NOT-ON-ALL-CREATION-PATHS).
// المسارات المتغطية في الملف ده: tenders.convert · transportplans.order · bulkorders.commit.
//   ١) عميل حده > ٠ ويعدّيه ⇒ منع (٤٠٠ «الحد الائتماني») — ده الدليل على إن البوابة شغالة.
//   ٢) عميل ائتمانه صفر ⇒ يعدّي (صفر = مفيش بوابة) — ده بيثبت إننا مش بنقفل الجداد.
//   ٣) عميل متأخر ووضع إيقاف الخدمة block ⇒ منع.
//
// على الأب (قبل توصيل الحارس): كل فحوص المنع بيفشلوا — الطلب بيتعمل عادي.
//   node test/createguard-paths.named.test.cjs
const N = require('./_named')('CREATE-GUARD-PATHS');
const H = require('./_evharness').boot('cgpaths');
const T = require('../tenders');
const TP = require('../transportplans');
const BO = require('../bulkorders');   // بدون setDb — بنختبر الـadapter الحقيقي بتاع الموديول
const run = (fn) => { try { return { err: null, val: fn() }; } catch (e) { return { err: e, val: null }; } };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
(async () => {
  const u = { username: 'cg_paths', name: 'cg_paths', role: 'sales' };
  H.ins('parties', { code: 'GP-CRED', name: 'عميل بحد', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_limit: 5000, is_test: 0 });
  H.ins('parties', { code: 'GP-ZERO', name: 'عميل ائتمانه صفر', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_limit: 0, is_test: 0 });
  H.ins('parties', { code: 'GP-LATE', name: 'عميل متأخر', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_limit: 0, is_test: 0 });

  // DEF-087: تصنيف + أوراق معتمدة + شرط دفع آجل عشان الطلب يوصل بوابة الائتمان (كان بيقف قبلها)
  for (const _pc of ['GP-CRED', 'GP-LATE', 'GP-ZERO']) { for (const _k of ['السجل التجاري', 'البطاقة الضريبية']) H.ins('attachments', { entity: 'parties', ref_code: _pc, name: _k + '.pdf', kind: _k, review: 'معتمد', stored: 'seed', is_test: 0 }); H.ins('client_contracts', { party_code: _pc, kind: 'عقد توريد', pay_terms: 'credit', status: 'ساري', created_at: new Date().toISOString() }); }  H.ins('invoices', { invoice_no: 'INV-GP-1', party_code: 'GP-LATE', party_name: 'عميل متأخر', issue_date: '2026-01-01', due_date: '2026-02-01', subtotal: 50000, total: 50000, status: 'صادرة', currency: 'جنيه', created_at: '2026-01-01T00:00:00Z' });

  // ---------- المناقصات ----------
  H.ins('tenders', { code: 'TN-GA', title: 'مناقصة حد', issuer_party: 'GP-CRED', status: 'فايزة' });
  H.ins('tender_items', { tender: 'TN-GA', seq: 1, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, trips: 1, unit_price: 6000, awarded: 1, awarded_price: 6000 });
  H.ins('tenders', { code: 'TN-GB', title: 'مناقصة صفر', issuer_party: 'GP-ZERO', status: 'فايزة' });
  H.ins('tender_items', { tender: 'TN-GB', seq: 1, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, trips: 1, unit_price: 6000, awarded: 1, awarded_price: 6000 });
  H.D.bump();
  const tA = H.db.prepare('SELECT * FROM tenders WHERE code=?').get('TN-GA');
  const r1 = run(() => T.convert(tA, {}, u, bad)); const e1 = r1.err;
  N.ok(!!e1 && e1.status === 409 && /(?:الحد|الجدارة) الائتمانية/.test(e1.message), 'مناقصة: عميل حده ٥٠٠٠ وطلب ٦٠٠٠ ⇒ مرفوض', e1 && (e1.status + ' ' + e1.message));
  const tB = H.db.prepare('SELECT * FROM tenders WHERE code=?').get('TN-GB');
  const rB = run(() => T.convert(tB, {}, u, bad)); const outB = rB.val;
  const stB = outB && outB.offers ? (H.db.prepare('SELECT status FROM offers WHERE code=?').get(outB.offers[0]) || {}).status : null;
  // قرار محمد ٢٥ ديسمبر ٢٠٢٦ ١٠:٤٩م (msg 256973555): صفر ائتمان = منع على كل مسار تحويل.
  N.ok(!!rB.err && /(?:الحد|الجدارة) الائتمانية|حده صفر|مفيش آجل/.test(String(rB.err.message || '')), 'مناقصة: عميل ائتمانه صفر ⇒ منع (٤٠٩)', JSON.stringify({ err: rB.err && rB.err.message, st: stB }));

  // ---------- خطط النقل ----------
  const planAcode = H.D.insert('transport_plans', { party_code: 'GP-CRED', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, trucks_count: 1, est_price: 6000, est_cur: 'EGP', status: 'مسودة' }, 'test');
  const planBcode = H.D.insert('transport_plans', { party_code: 'GP-ZERO', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, trucks_count: 1, est_price: 6000, est_cur: 'EGP', status: 'مسودة' }, 'test');
  H.D.bump();
  const planA = (H.db.prepare('SELECT id FROM transport_plans WHERE code=?').get(planAcode) || {}).id;
  const planB = (H.db.prepare('SELECT id FROM transport_plans WHERE code=?').get(planBcode) || {}).id;
  const e2 = run(() => TP.get().order('GP-CRED', planA, {}, u.username)).err;
  N.ok(!!e2 && e2.status === 409 && /(?:الحد|الجدارة) الائتمانية/.test(e2.message), 'خطة نقل: عميل حده ٥٠٠٠ وطلب ٦٠٠٠ ⇒ مرفوض', e2 && (e2.status + ' ' + e2.message));
  const o2 = run(() => TP.get().order('GP-ZERO', planB, {}, u.username)).err;
  N.ok(!!o2 && /(?:الحد|الجدارة) الائتمانية|حده صفر|مفيش آجل/.test(String(o2.message || '')), 'خطة نقل: عميل ائتمانه صفر ⇒ منع (٤٠٩)', o2 && o2.message);

  // ---------- مسار ثالث: طلبات مجمّعة (صف متأخر بيسقط لوحده، والباقي يتحفظ) ----------
  H.D.setSetting('collect', { service_stop_mode: 'block' });
  const row = (client) => ({ date: '2026-12-22', client, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, pay_terms: 'كاش' });
  const mix = run(() => BO.commit({ rows: [row('GP-LATE'), row('GP-ZERO')] }, u));
  const why = JSON.stringify((mix.val && mix.val.failed && mix.val.failed[0]) || {});
  N.ok(mix.val && mix.val.created_count === 1 && mix.val.failed_count === 1 && /(?:الحد|الجدارة) الائتمانية|موقوفة|الخدمة/.test(why), 'طلبات مجمّعة: صف العميل المتأخر سقط لوحده والباقي اتحفظ', JSON.stringify(mix.val && { c: mix.val.created_count, f: mix.val.failed_count }) + ' ' + why.slice(0, 160) + (mix.err ? ' ERR=' + String(mix.err.message).slice(0, 140) : ''));
  H.D.setSetting('collect', { service_stop_mode: 'warn' });

  // ---------- قاعدة مش متوقعة ⇒ منع، مش تخطي (PAYGATE-GUARD-FAILS-OPEN) ----------
  { const { DatabaseSync } = require('node:sqlite');
    const mem = new DatabaseSync(':memory:');
    const TPmem = TP.create({ db: mem, now: () => '2026-12-25T00:00:00Z', settings: () => ({ lists: { truck_types: ['تريلا ستارة'], permit_options: ['لا تصاريح'] } }), audit: (by, action, entity, id, detail) => H.D.audit(by, action, entity, id, detail) });
    TPmem.ensure();
    const pl = TPmem.create('GP-ZERO', { from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, truck_type: 'تريلا ستارة', cargo_type: 'جاف' }, u.username);
    const beforeOffers = H.db.prepare("SELECT COUNT(*) c FROM offers WHERE client='GP-ZERO'").get().c;
    const rf = run(() => TPmem.order('GP-ZERO', pl.id, {}, u.username));
    N.ok(!!rf.err && rf.err.code === 'CREDIT_GATE_FOREIGN_DB', 'خطة نقل على قاعدة مش متوقعة ⇒ منع (409) مش تخطي', rf.err ? (rf.err.code + ' ' + String(rf.err.message).slice(0, 120)) : 'عدّى من غير خطأ');
    N.ok((H.db.prepare("SELECT COUNT(*) c FROM offers WHERE client='GP-ZERO'").get().c) === beforeOffers, 'خطة نقل على قاعدة مش متوقعة: مفيش صف offers جديد', '');
    const aud = H.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='credit_gate_foreign_db'").get().c;
    N.ok(aud >= 1, 'الحالة اتسجلت في التدقيق credit_gate_foreign_db', 'count=' + aud);
  }

  // ---------- عيب المنتج: الـcontext الناقص كان بيرجّع «العميل غير موجود» ويداري العطل ----------
  const plain = run(() => BO.commit({ rows: [row('GP-ZERO')] }, u));
  N.ok(!plain.err && plain.val && plain.val.created_count === 1, 'طلبات مجمّعة: طلب ببيانات صح بيتسجل من غير أي setDb', plain.err ? 'ERR=' + String(plain.err.message).slice(0, 160) : JSON.stringify(plain.val && { c: plain.val.created_count, f: plain.val.failed_count, failed: (plain.val.failed || [])[0] }));
  BO.setDb({ db: H.D.db, insert: H.D.insert, tx: H.D.tx, now: H.D.now, audit: H.D.audit, getSettings: H.D.getSettings });   // context ناقص عن قصد (نفس الـadapter القديم)
  const broke = run(() => BO.preview({ rows: [row('GP-ZERO')] }));
  BO.setDb(H.D);
  const msg = broke.err ? String(broke.err.message) : JSON.stringify(broke.val);
  N.ok(!!broke.err && /context ناقص|تعذّر تحميل قايمة العملاء/.test(msg) && !/العميل غير موجود/.test(msg), 'طلبات مجمّعة: context ناقص ⇒ رفض بخطأ واضح مش «العميل غير موجود»', msg.slice(0, 200));

  N.done();
})();
