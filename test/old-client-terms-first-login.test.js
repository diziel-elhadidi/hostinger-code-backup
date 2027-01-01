'use strict';
// ============================================================================
// test/old-client-terms-first-login.test.js — OLD-CLIENT-TERMS-FIRST-LOGIN (٢٨ ديسمبر ٢٠٢٦)
//   بند: العميل القديم يشوف الشروط ويوافق عليها في **أول دخول قبل أي طلب**، برسالة أوضح.
//   الباندل كان بيقرا terms_version في مسار الدخول بس، والشرط «قبل أي طلب» مكانش متحقق.
//   التيست بيقيس المسار الحقيقي: نصوص منشورة مطلوبة لجمهور العميل ⇒ إنشاء الطلب ٤٠٣
//   برسالة فيها اسم النص؛ وبعد القبول ⇒ الطلب بيعدي؛ ومن غير نصوص منشورة ⇒ مفيش منع.
//   node test/old-client-terms-first-login.test.js
// ============================================================================
const H = require('./_evharness').boot('terms-first');
const D = require('../db');
const L = require('../legal');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 260) : '')); } else console.log('✓ ' + l); };

const body = { price_accepted: true, from_place: 'القاهرة', to_place: 'أسوان', truck_type: 'نقل', tons: 20, trucks_needed: 1, pay_terms: 'immediate' };

(async () => {
  H.ins('parties', { code: 'CL-TF', name: 'عميل شروط أول دخول', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.ins('parties', { code: 'CL-TF2', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  for (const pc of ['CL-TF', 'CL-TF2']) for (const k of ['السجل التجاري', 'البطاقة الضريبية']) {
    H.ins('attachments', { entity: 'parties', ref_code: pc, kind: k, name: k + '.pdf', mime: 'application/pdf', size: 1, stored: 'test/x.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  }
  H.D.bump();
  const uid = H.user('tf_client', 'portal', { party: 'CL-TF', perms: JSON.stringify({ owner: true, request: true }) });
  const ck = H.sess(uid);

  // ٠) من غير نصوص منشورة: الطلب مابيتوقفش
  const r0 = await H.call('POST', '/api/portal/requests', { cookie: ck, body });
  ok(r0.status !== 403 || !((r0.json || {}).need_legal), '٠) من غير نصوص منشورة مفيش منع قانوني', r0.status + ' ' + r0.body.slice(0, 140));

  // ١) نص منشور مطلوب لجمهور العميل
  D.db.prepare("INSERT INTO legal_docs(kind,audience,status,version,title,title_ar,body,body_ar,required,published_at) VALUES('terms','client','published',1,'Terms','شروط الاستخدام','body','النص الكامل',1,?)").run(H.D.now());
  const doc = D.db.prepare("SELECT * FROM legal_docs WHERE kind='terms' AND audience='client' ORDER BY id DESC LIMIT 1").get();
  ok(!!doc, '١) النص المنشور اتسجل', doc && doc.id);

  const r1 = await H.call('POST', '/api/portal/requests', { cookie: ck, body });
  ok(r1.status === 403, '١) طلب من غير قبول الشروط ⇒ ٤٠٣', r1.status + ' ' + r1.body.slice(0, 180));
  const j1 = r1.json || {};
  ok(j1.need_legal === true, '١) الرد معلّم need_legal', JSON.stringify(j1).slice(0, 140));
  ok(/الشروط|شروط الاستخدام/.test(String(j1.error || '')), '١) الرسالة فيها اسم النص', j1.error);
  ok(/النصوص القانونية/.test(String(j1.error || '')), '١) والرسالة بتقول يروح فين', j1.error);
  ok(Array.isArray(j1.pending) && j1.pending.length === 1, '١) النصوص الناقصة في الرد', JSON.stringify(j1.pending));

  // ٢) المسودة كمان مقفولة — «قبل أي طلب» يعني حتى المسودة
  const r2 = await H.call('POST', '/api/portal/requests/draft', { cookie: ck, body: {} });
  ok(r2.status === 403 && (r2.json || {}).need_legal === true, '٢) المسودة ٤٠٣ need_legal', r2.status + ' ' + r2.body.slice(0, 140));

  // ٣) بعد القبول: الطلب بيعدي
  L.record({ id: uid, username: 'tf_client' }, [doc], '127.0.0.1', 'test');
  const r3 = await H.call('POST', '/api/portal/requests', { cookie: ck, body });
  ok(r3.status !== 403 || !((r3.json || {}).need_legal), '٣) بعد القبول مفيش منع قانوني', r3.status + ' ' + r3.body.slice(0, 180));

  // ٤) عميل تاني لسه مقفول (القبول لكل حساب)
  const uid2 = H.user('tf_client2', 'portal', { party: 'CL-TF2', perms: JSON.stringify({ owner: true, request: true }) });
  const ck2 = H.sess(uid2);
  // ٤) القبول لكل حساب لوحده — الفحص على دالة السيرفر نفسها (L.pendingFor) مش على نص
  // الهارنس بيسجّل قبول تلقائي لأي مستخدم جديد — بنمسحه عشان نقيس الحالة الحقيقية لحساب ماعندوش قبول
  D.db.prepare('DELETE FROM legal_accept WHERE user_id=?').run(uid2);
  const p2 = L.pendingFor(D.db.prepare('SELECT * FROM users WHERE id=?').get(uid2));
  const p1 = L.pendingFor(D.db.prepare('SELECT * FROM users WHERE id=?').get(uid));
  ok(p2.length === 1, '٤) عميل تاني لسه عليه نص ناقص', p2.length);
  ok(p1.length === 0, '٤) وعميل واحد خلص قبوله', p1.length);

  // ٥) نفس البوابة على طلب البحث الجديد
  const r5 = await H.call('POST', '/api/portal/search-requests', { cookie: ck2, body: { from_place: 'أ', to_place: 'ب' } });
  ok(r5.status === 200, '٥) طلب البحث مش متأثر ببوابة الشروط (مش «طلب نقل»)', r5.status);

  console.log('\n' + (fails ? 'FAILED ' + fails + '/' + checks : 'OK ' + checks + '/' + checks));
  H.done(null, { pass: checks - fails, fail: fails });
})();
