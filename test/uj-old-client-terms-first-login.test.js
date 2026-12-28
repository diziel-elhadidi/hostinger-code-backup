'use strict';
// ============================================================================
// test/uj-old-client-terms-first-login.test.js — OLD-CLIENT-TERMS-FIRST-LOGIN
//
// قرار محمد ٢٨ ديسمبر ٢٠٢٦ (رسالة 282561682 عبر main): «إشعار + موافقة. العميل القديم يشوف
// إشعار بالشروط الجديدة عند أول دخول، ومايقدمش طلب جديد غير بعد الموافقة.»
//
// التيست ده بيشتغل على سيرفر حقيقي وقاعدة حقيقية (in-process) وبيقيس:
//   ١) عميل قديم (ماوافقش على الإصدار الحالي) → عند الدخول بيتعلّم terms_need=1
//   ٢) GET /api/terms/status بيرجّع الإشعار + الإصدار + الرابط
//   ٣) POST /api/portal/requests قبل الموافقة → 403 need_terms_accept
//   ٤) POST /api/terms/accept → 200 وبيسجّل الإصدار في terms_accept
//   ٥) بعد الموافقة: الحالة «مش محتاج» والطلب بيعدي
//   ٦) موافقة على إصدار قديم (محاكاة عميل وافق على شروط أقدم) → يرجع محتاج تاني
//
//   node test/uj-old-client-terms-first-login.test.js
// ============================================================================
const H = require('./_evharness').boot('termsfirst');
const D = H.D;
const OB = require('../onboard');

const DELIVER_BY = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
const BODY = {
  from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة جافة', tons: 4, trucks_needed: 1, deliver_by: DELIVER_BY,
  calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', ins_type: 'insured', cargo_value: 100000,
  from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18,
  unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو',
  pay_terms_accept: true,   // الموافقة على شروط الدفع — مش موضوع البند ده، مفتوحة عشان نعزل بوابة الشروط
};

(async () => {
  H.ins('parties', { code: 'CL-T1', name: 'عميل قديم', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000901', credit_limit: 0, client_class: 'فرد' });
  H.ins('attachments', { entity: 'parties', ref_code: 'CL-T1', kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const uid = H.user('cl-t1', 'portal', { party: 'CL-T1' });
  const before = D.db.prepare('SELECT terms_need FROM users WHERE id=?').get(uid) || {};

  // ١) عميل قديم من غير أي سطر terms_accept ⇒ عند الدخول بيتعلّم terms_need
  H.ok('١) العميل القديم داخل بلا موافقة مسجّلة', (D.db.prepare('SELECT COUNT(*) c FROM terms_accept WHERE user_id=?').get(uid) || {}).c === 0, before);
  const lg = await H.call('POST', '/api/login', { body: { username: 'cl-t1', password: 'pw-cl-t1' } });
  H.ok('١) الدخول نجح', lg.status === 200, lg.status + ' · ' + String(lg.body).slice(0, 200));
  const ck = H.sess(uid);   // جلسة من الهارنس — الدخول نفسه اتقاس فوق
  const after = D.db.prepare('SELECT terms_need FROM users WHERE id=?').get(uid) || {};
  H.ok('١) terms_need اتعلّم ١ عند أول دخول', Number(after.terms_need) === 1, JSON.stringify(after));
  H.ok('١) الإشعار اتسجل في التدقيق', !!D.db.prepare("SELECT 1 FROM audit WHERE action='terms_notice_first_login' AND code='cl-t1'").get(), 'no audit row');

  // ٢) مسار الحالة اللي التطبيق بيقرا منه الإشعار
  const st = await H.call('GET', '/api/terms/status', { cookie: ck });
  const sj = st.json || {};
  H.ok('٢) GET terms/status = ٢٠٠', st.status === 200, st.status + ' · ' + String(st.body).slice(0, 160));
  H.ok('٢) الحالة «محتاج موافقة»', sj.need === true, JSON.stringify(sj));
  H.ok('٢) الإصدار الحالي في الرد', String(sj.version || '') === String(OB.TERMS_VERSION), sj.version);
  H.ok('٢) الإشعار مكتوب (مش فاضي)', /إصدار/.test(String(sj.notice || '')), sj.notice);
  H.ok('٢) رابط الشروط في الرد', String(sj.url || '') === String(OB.TERMS_URL), sj.url);

  // ٣) البوابة: مفيش طلب جديد قبل الموافقة
  const blocked = await H.call('POST', '/api/portal/requests', { cookie: ck, body: BODY });
  const bj = blocked.json || {};
  H.ok('٣) إنشاء طلب قبل الموافقة = ٤٠٣', blocked.status === 403, blocked.status + ' · ' + String(blocked.body).slice(0, 200));
  H.ok('٣) الرد بيقول للتطبيق إنه محتاج موافقة (need_terms_accept)', bj.need_terms_accept === true, JSON.stringify(bj).slice(0, 200));
  H.ok('٣) مفيش طلب اتكتب في الجدول', (D.db.prepare("SELECT COUNT(*) c FROM offers WHERE client='CL-T1'").get() || {}).c === 0, 'offer written');

  // ٤) الموافقة
  const acc = await H.call('POST', '/api/terms/accept', { cookie: ck, body: { accept: true, source: 'first-login' } });
  H.ok('٤) POST terms/accept = ٢٠٠', acc.status === 200, acc.status + ' · ' + String(acc.body).slice(0, 160));
  const row = D.db.prepare('SELECT version, source FROM terms_accept WHERE user_id=? ORDER BY id DESC LIMIT 1').get(uid) || {};
  H.ok('٤) الموافقة مسجّلة بالإصدار الحالي', String(row.version || '') === String(OB.TERMS_VERSION), JSON.stringify(row));
  H.ok('٤) المصدر مسجّل (first-login)', String(row.source || '') === 'first-login', JSON.stringify(row));

  // ٥) بعد الموافقة: مفيش إشعار والطلب بيعدي
  const st2 = await H.call('GET', '/api/terms/status', { cookie: ck });
  H.ok('٥) الحالة بقت «مش محتاج»', (st2.json || {}).need === false, JSON.stringify(st2.json).slice(0, 160));
  H.ok('٥) الإصدار الموافق عليه ظاهر', String((st2.json || {}).accepted_version || '') === String(OB.TERMS_VERSION), (st2.json || {}).accepted_version);
  const okReq = await H.call('POST', '/api/portal/requests', { cookie: ck, body: BODY });
  H.ok('٥) الطلب عدّى بعد الموافقة', okReq.status === 200, okReq.status + ' · ' + String(okReq.body).slice(0, 220));

  // ٦) محاكاة عميل وافق على إصدار أقدم ⇒ الإشعار بيرجع
  D.db.prepare("UPDATE terms_accept SET version='2025-01-01' WHERE user_id=?").run(uid);
  D.db.prepare('UPDATE users SET terms_need=0 WHERE id=?').run(uid);
  D.bump();
  const lg2 = await H.call('POST', '/api/login', { body: { username: 'cl-t1', password: 'pw-cl-t1' } });
  const ck2 = H.sess(uid);
  H.ok('٦) دخول تاني بعد إصدار أقدم = ٢٠٠', lg2.status === 200, lg2.status);
  H.ok('٦) terms_need رجع ١ (الإصدار مختلف)', Number((D.db.prepare('SELECT terms_need FROM users WHERE id=?').get(uid) || {}).terms_need) === 1, D.db.prepare('SELECT terms_need FROM users WHERE id=?').get(uid));
  const st3 = await H.call('GET', '/api/terms/status', { cookie: ck2 });
  H.ok('٦) الإشعار رجع للعميل اللي وافق على إصدار قديم', (st3.json || {}).need === true, JSON.stringify(st3.json).slice(0, 200));

  process.exit(H.done('uj-old-client-terms-first-login'));
})().catch((e) => { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); });
