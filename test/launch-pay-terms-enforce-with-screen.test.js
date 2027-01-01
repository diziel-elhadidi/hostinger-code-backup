'use strict';
// ============================================================================
// test/launch-pay-terms-enforce-with-screen.test.js (٢٨ ديسمبر ٢٠٢٦ — بند فلوس ٥)
//   «إطلاق pay_terms_accept_mode=enforce مع شاشة التطبيق اللي بتعرض شروط الدفع
//    وتبعت الموافقة + شاشة إشعار العميل القديم».
//
//   اللي هنا: مفتاح واحد بيحكم (off · warn · enforce)، والبوابة بتسأل **القبول المسجل**
//   مش وجود الحقل. الافتراضي warn — يعني مفيش عميل بيتقفل قبل قرار الإطلاق.
//   الفحص على الدالة الحقيقية + فحص بنيوي إن البوابة مركّبة على مسار إرسال الطلب
//   وإن الشاشة موجودة.
//   node test/launch-pay-terms-enforce-with-screen.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('payterms-enforce');
const D = require('../db');
const PT = require('../payterms');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  H.ins('parties', { code: 'CL-PT', name: 'عميل شروط ٢', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.D.bump();
  const uid = H.user('pt_client', 'portal', { party: 'CL-PT', perms: JSON.stringify({ owner: true }) });
  const row = () => D.db.prepare('SELECT * FROM users WHERE id=?').get(uid);

  // ١ يناير ٢٠٢٧ (PAYTERMS-NO-TEXT): مفيش نص شروط منشور ⇒ تخطي معلن مش منع (كان بيوقف كل طلب على مستند فاضي).
  //   الفحص القديم (٢٨ ديسمبر) كان بيفترض إن النص موجود؛ بقى بيثبت التخطي الأول، وبعدين بينشر النص
  //   عشان سلم warn/off/enforce يتفحص على حالته الحقيقية.
  const g0 = PT.gate(row());
  ok(g0.ok === true && g0.skipped === 'NO_TEXT', '0) مفيش نص شروط منشور ⇒ تخطي مسجّل (PAYTERMS-NO-TEXT)', JSON.stringify(g0));
  D.setSetting('pay_terms_text', 'الشروط: الدفع قبل التحميل. أي تعديل في الشروط يحتاج موافقة جديدة.', { username: 'test' }); D.bump();

  // ١) الافتراضي warn: مفيش منع، وفيه أثر في التدقيق
  ok(PT.mode() === 'warn', '١) الافتراضي warn — الإطلاق قرار محمد مش افتراض الكود', PT.mode());
  const g1 = PT.gate(row());
  ok(g1.ok === true, '١) من غير قبول: مش بيمنع في warn', JSON.stringify(g1));
  ok(g1.warning === 'PAY_TERMS_NOT_ACCEPTED', '١) وبيقول السبب', g1.warning);
  ok(!!D.db.prepare("SELECT 1 x FROM audit WHERE action='pay_terms_warn'").get(), '١) واتسجل في التدقيق', 'audit');

  // ٢) off: مفيش فحص ولا أثر
  D.setSetting('pay_terms_accept_mode', 'off', { username: 'test' }); D.bump();
  ok(PT.mode() === 'off', '٢) المفتاح اتحول off', PT.mode());
  const g2 = PT.gate(row());
  ok(g2.ok === true && g2.skipped === true, '٢) off: تخطي مسجّل مش صامت', JSON.stringify(g2));

  // ٣) enforce: من غير قبول ⇒ ممنوع
  D.setSetting('pay_terms_accept_mode', 'enforce', { username: 'test' }); D.bump();
  ok(PT.mode() === 'enforce', '٣) المفتاح اتحول enforce', PT.mode());
  const g3 = PT.gate(row());
  ok(g3.ok === false && g3.code === 'PAY_TERMS_NOT_ACCEPTED', '٣) من غير قبول ⇒ ممنوع', JSON.stringify(g3));
  ok(!!g3.required_version, '٣) وبيقول الإصدار المطلوب', g3.required_version);

  // ٤) بعد القبول المسجل ⇒ بيمشي
  PT.record(row(), PT.currentVersion(), {});
  const g4 = PT.gate(row());
  ok(g4.ok === true, '٤) بعد القبول ⇒ الطلب بيمشي', JSON.stringify(g4));

  // ٥) إصدار جديد ⇒ القبول القديم مش كفاية (حتى في enforce)
  D.setSetting('pay_terms_version', 'v9', { username: 'test' }); D.bump();
  const g5 = PT.gate(row());
  ok(g5.ok === false, '٥) إصدار جديد ⇒ ممنوع لحد قبول جديد', JSON.stringify(g5));
  PT.record(row(), 'v9', {});
  ok(PT.gate(row()).ok === true, '٥) وبعد القبول على v9 بيمشي', 'v9');

  // ٦) **بنيوي**: البوابة مركّبة على مسار إرسال الطلب قبل الإنشاء، والشاشة موجودة
  const PORTAL = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
  ok(PORTAL.indexOf("require('./payterms').gate(u)") > -1, '٦) بنيوي: بوابة الشروط متوصّلة في مسار الطلب', 'portal.js');
  const iDocs = PORTAL.indexOf('assertClientDocs(x, bad)');
  const iGate = PORTAL.indexOf("require('./payterms').gate(u)");
  const iCreate = PORTAL.indexOf("readBody(req, ['payments', 'reports']");
  ok(iDocs > -1 && iGate > iDocs && iCreate > iGate, '٦) بنيوي: ومكانها بعد بوابة المستندات وقبل قراءة الطلب وإنشائه', JSON.stringify([iDocs, iGate, iCreate]));
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(APP.indexOf('function payTermsSheet(') > -1 && APP.indexOf("api('pay-terms/accept'") > -1, '٦) بنيوي: شاشة الشروط بتبعت الموافقة للسيرفر', 'app.js');
  ok(APP.indexOf("api('pay-terms')") > -1, '٦) بنيوي: والشاشة بتقرا حالة القبول من السيرفر', 'app.js');

  console.log((fails ? 'FAILED ' : 'OK ') + (checks - fails) + '/' + checks);
  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
