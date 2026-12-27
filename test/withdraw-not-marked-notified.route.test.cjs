'use strict';
// ============================================================================
// WITHDRAW-NOT-MARKED-NOTIFIED — على راوت المورد الحقيقي
//
// البند: «الانسحاب بيبلّغ العميل فعلًا بس مابيسجّلش الإبلاغ — client_notified_at مابيتكتبش».
// الأثر: عدّاد الشاشة (quotes.count: to_notify) بيفضل مفتوح للأبد، والصف بيقول
// «لم يُبلَّغ» بعد ما الشركة بلّغت العميل فعلًا.
//
// السلوك المطلوب (اللي بيتقاس هنا):
//   (أ) عميل ليه حساب بوابة → POST /api/portal/quotes/<code> {cancel:true}:
//       العرض ينسحب · client_notified_at + client_notified_by يتكتبوا · صف إشعار للعميل بالـtag.
//   (ب) عميل بلا حساب بوابة (صفر مستلمين) → السحب ينجح برضه، client_notified_at يفضل فاضي،
//       وبيتسجل صف تدقيق quote_withdraw_client_unnotified (الفرق بين «بلّغنا» و«مقدرناش»).
//
// التشغيل: DZ_ENVGUARD_CI=1 node test/withdraw-not-marked-notified.route.test.cjs
// ============================================================================
const H = require('./_evharness').boot('withdraw-route');
const CODE = 'WITHDRAW-NOT-MARKED-NOTIFIED';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); }
};

(async () => {
  const D = require('../db');
  const now = new Date().toISOString();
  const until = new Date(Date.now() + 30 * 60000).toISOString();

  // ---------- (أ) عميل ليه حساب بوابة ----------
  H.ins('parties', { code: 'CL-WR1', name: 'عميل السحب (بحساب)', type: 'عميل مباشر', tax_class: 'شركة', approval: 'معتمد', status: 'نشط', phone: '01000000041' });
  H.ins('parties', { code: 'SP-WR1', name: 'مورد السحب', type: 'مورد', approval: 'معتمد', status: 'نشط', phone: '01000000042' });
  H.ins('offers', { code: 'OF-WR1', client: 'CL-WR1', status: 'معروض', market: 'نعم', approval: 'معتمد', currency: 'جنيه', s_currency: 'جنيه', tons: 30, trucks_needed: 2, from_place: 'القاهرة', to_place: 'أسيوط' });
  H.ins('supplier_quotes', { code: 'SQ-WR1', offer: 'OF-WR1', supplier: 'SP-WR1', status: 'مقبول', price: 1200, basis: 'للنقلة', trucks: 2, take: 2, accepted_at: now, accepted_via: 'العميل', cancel_until: until, client_price: 1300, requested_at: now, deadline: '2026-12-30' });
  H.user('wr1_client', 'portal', { party: 'CL-WR1', perms: JSON.stringify({ offers: true }) });
  const sp1 = H.user('wr1_supplier', 'portal', { party: 'SP-WR1', perms: JSON.stringify({ quote: true }) });

  // فيكستشر متأكد منه (تحذير main ٢٧ ديسمبر: D.insert بيرجّع كود من غير ما الصف يظهر):
  // كل صف هنقيس عليه بيتأكد هنا بـSELECT COUNT(*) على نفس القاعدة قبل أي نداء.
  const cnt = (sql, ...a) => Number((D.db.prepare(sql).get(...a) || {}).c || 0);
  ok(cnt("SELECT COUNT(*) c FROM parties WHERE code='CL-WR1'") === 1, '(أ) فيكستشر: الطرف CL-WR1 موجود في القاعدة', cnt("SELECT COUNT(*) c FROM parties WHERE code='CL-WR1'"));
  ok(cnt("SELECT COUNT(*) c FROM supplier_quotes WHERE code='SQ-WR1' AND status='مقبول'") === 1, '(أ) فيكستشر: عرض المورد SQ-WR1 موجود وحالته «مقبول»', cnt("SELECT COUNT(*) c FROM supplier_quotes WHERE code='SQ-WR1' AND status='مقبول'"));
  ok(cnt("SELECT COUNT(*) c FROM users WHERE username='wr1_supplier' AND party='SP-WR1'") === 1, '(أ) فيكستشر: مستخدم المورد wr1_supplier موجود ومربوط بالمورد', cnt("SELECT COUNT(*) c FROM users WHERE username='wr1_supplier'"));

  const r1 = await H.call('POST', '/api/portal/quotes/SQ-WR1', { cookie: H.sess(sp1), body: { cancel: true, note: 'العربية عطلت' } });
  ok(r1.status === 200, '(أ) راوت المورد بيرد ٢٠٠ على السحب', r1.status + ' ' + String(r1.body).slice(0, 200));

  const q1 = D.db.prepare("SELECT status, client_notified_at, client_notified_by, withdrawn_at, withdraw_note FROM supplier_quotes WHERE code='SQ-WR1'").get();
  ok(!!q1 && q1.status === 'انسحب المورد', '(أ) حالة العرض بقت «انسحب المورد»', q1 && q1.status);
  ok(!!q1 && !!q1.client_notified_at, '(أ) client_notified_at اتكتب (العميل اتبلّغ فعلًا)', q1 && q1.client_notified_at);
  ok(!!q1 && String(q1.client_notified_by || '') !== '', '(أ) client_notified_by اتكتب (مين بلّغ)', q1 && q1.client_notified_by);

  const n1 = D.db.prepare("SELECT count(*) c FROM notifications WHERE tag='offer-OF-WR1-declined'").get();
  ok(Number(n1.c) >= 1, '(أ) صف إشعار للعميل بالـtag offer-OF-WR1-declined', n1 && n1.c);
  const a1 = D.db.prepare("SELECT count(*) c FROM audit WHERE action='quote_withdraw'").get();
  ok(Number(a1.c) >= 1, '(أ) الانسحاب متسجل في التدقيق (quote_withdraw)', a1 && a1.c);

  // العدّاد اللي الشاشة بتقراه: العرض ده مابقاش «مستني إبلاغ»
  const Q = require('../quotes');
  let toNotify = null;
  try { const s = Q.summary ? null : null; } catch (e) { }
  const stillUnnotified = D.db.prepare("SELECT count(*) c FROM supplier_quotes WHERE status='انسحب المورد' AND (client_notified_at IS NULL OR client_notified_at='')").get();
  ok(Number(stillUnnotified.c) === 0, '(أ) مفيش عرض منسحب فاضل «مستني إبلاغ» بعد السحب', stillUnnotified && stillUnnotified.c);

  // ---------- (ب) عميل بلا حساب بوابة ----------
  H.ins('parties', { code: 'CL-WR2', name: 'عميل بلا حساب', type: 'عميل مباشر', tax_class: 'شركة', approval: 'معتمد', status: 'نشط', phone: '01000000043' });
  H.ins('offers', { code: 'OF-WR2', client: 'CL-WR2', status: 'معروض', market: 'نعم', approval: 'معتمد', currency: 'جنيه', s_currency: 'جنيه', tons: 20, trucks_needed: 1, from_place: 'القاهرة', to_place: 'طنطا' });
  H.ins('supplier_quotes', { code: 'SQ-WR2', offer: 'OF-WR2', supplier: 'SP-WR1', status: 'مقبول', price: 900, basis: 'للنقلة', trucks: 1, take: 1, accepted_at: now, accepted_via: 'العميل', cancel_until: until, client_price: 1000, requested_at: now, deadline: '2026-12-30' });

  ok(cnt("SELECT COUNT(*) c FROM supplier_quotes WHERE code='SQ-WR2' AND status='مقبول'") === 1, '(ب) فيكستشر: عرض المورد SQ-WR2 موجود وحالته «مقبول»', cnt("SELECT COUNT(*) c FROM supplier_quotes WHERE code='SQ-WR2' AND status='مقبول'"));
  ok(cnt("SELECT COUNT(*) c FROM parties WHERE code='CL-WR2'") === 1, '(ب) فيكستشر: الطرف CL-WR2 موجود في القاعدة', cnt("SELECT COUNT(*) c FROM parties WHERE code='CL-WR2'"));
  const r2 = await H.call('POST', '/api/portal/quotes/SQ-WR2', { cookie: H.sess(sp1), body: { cancel: true, note: 'مش قادر أنفذ' } });
  ok(r2.status === 200, '(ب) السحب ينجح برضه لما العميل مالوش حساب بوابة', r2.status + ' ' + String(r2.body).slice(0, 200));
  const q2 = D.db.prepare("SELECT status, client_notified_at FROM supplier_quotes WHERE code='SQ-WR2'").get();
  ok(!!q2 && q2.status === 'انسحب المورد', '(ب) حالة العرض بقت «انسحب المورد»', q2 && q2.status);
  ok(!!q2 && !q2.client_notified_at, '(ب) client_notified_at فاضي — مفيش مستلم فعلي', q2 && q2.client_notified_at);
  const a2 = D.db.prepare("SELECT count(*) c FROM audit WHERE action='quote_withdraw_client_unnotified'").get();
  ok(Number(a2.c) >= 1, '(ب) صف تدقيق quote_withdraw_client_unnotified اتسجل', a2 && a2.c);

  // الحكم بعدّاد الملف نفسه مش بعدّاد الهارنس: نسخة _evharness على الأب الأقدم بتتجاهل
  // العدّاد الممرَّر وبتخرج ٠، فالدليل كان بيبان أخضر وهو فيه فشل. الخروج هنا من عندنا.
  try { H.server.close(); } catch (e) { }
  console.log('\nRESULT ' + CODE + ': ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
