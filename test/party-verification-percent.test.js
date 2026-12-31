'use strict';
// ============================================================================
// test/party-verification-percent.test.js — PARTY-VERIFICATION-PERCENT (٢٨ ديسمبر ٢٠٢٦)
//   بند: «نسبة توثيق لكل حساب (٠–١٠٠٪) — أساس الإعفاء من الديبوزيت».
//   القاعدة موجودة أصلاً في docscore.partyScore (فئة «شركة» + ١٠٠٪ بس) وpaygate بيستخدمها.
//   اللي كان ناقص: العميل يشوف **نسبة حسابه** (مش نسبة العربية) وحالة الإعفاء.
//   التيست بيقيس رد /api/portal/home الحقيقي في الحالات التلاتة + شاشة الويب.
//   node test/party-verification-percent.test.js
// ============================================================================
const H = require('./_evharness').boot('verify-pct');
const D = require('../db');
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  // شركة كاملة البيانات (٢ من ٢ — PARTY-DOCS-ARE-TWO) · شركة ناقصة · فرد
  H.ins('parties', { code: 'CL-VF', name: 'شركة موثقة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', commercial_reg: 'CR-1', tax_no: 'TX-1', address: 'القاهرة', phone: '01000000111' });
  H.ins('parties', { code: 'CL-VP', name: 'شركة ناقصة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', commercial_reg: 'CR-2', address: 'الجيزة', phone: '01000000222' });
  H.ins('parties', { code: 'CL-VI', name: 'فرد كامل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد', national_id: '29001010101010', phone: '01000000333' });
  H.D.bump();

  const g = (pc, un) => { const uid = H.user(un, 'portal', { party: pc, perms: JSON.stringify({ owner: true }), phone_verified: 1 }); D.db.prepare("UPDATE users SET phone_verified='1' WHERE id=?").run(uid); return H.sess(uid); };
  // عقد موقّع لطرفين (سجل شركة + فرد) عشان بند «عقد موقّع» يتحسب
  for (const pc of ['CL-VF', 'CL-VI']) { try { H.ins('client_contracts', { party_code: pc, signed_at: H.D.now(), kind: 'طويل', status: 'ساري', created_at: H.D.now() }); } catch (e) { console.log('WARN client_contracts: ' + e.message); } }

  // ١) شركة كاملة ⇒ ١٠٠٪ ومعفية
  const r1 = await H.call('GET', '/api/portal/home', { cookie: g('CL-VF', 'vf_client') });
  ok(r1.status === 200, '١) رئيسية الشركة ٢٠٠', r1.status);
  const j1 = r1.json || {};
  ok(j1.account_docs_pct === 100, '١) النسبة ١٠٠', j1.account_docs_pct);
  // PARTY-DOCS-ARE-TWO (قرار محمد ٣١ ديسمبر ٢٠٢٦، عبر main): ورق الشركة المطلوب = ٢ (السجل التجاري + البطاقة
  // الضريبية) — نفس قايمة بوابة الطلب. كان ٥ قبل القرار، والفحص ده كان مثبّت الـ٥.
  ok(j1.account_docs_done === 2 && j1.account_docs_total === 2, '١) ٢ من ٢', JSON.stringify({ d: j1.account_docs_done, t: j1.account_docs_total }));
  ok((j1.account_docs_missing_ar || []).length === 0, '١) مفيش ناقص', JSON.stringify(j1.account_docs_missing_ar));
  ok(j1.account_docs_exempt === true, '١) معفي من الديبوزيت', j1.account_docs_exempt);
  ok(String(j1.account_docs_exempt_reason || '') === '', '١) ومن غير سبب منع', j1.account_docs_exempt_reason);

  // ٢) شركة ناقصة ⇒ أقل من ١٠٠ ومش معفية بسببه
  const r2 = await H.call('GET', '/api/portal/home', { cookie: g('CL-VP', 'vp_client') });
  const j2 = r2.json || {};
  ok(typeof j2.account_docs_pct === 'number' && j2.account_docs_pct > 0 && j2.account_docs_pct < 100, '٢) نسبة جزئية (٠–١٠٠)', j2.account_docs_pct);
  ok((j2.account_docs_missing_codes || j2.account_docs_missing_ar || []).length > 0, '٢) الناقص مذكور', JSON.stringify(j2.account_docs_missing_ar));
  ok(j2.account_docs_exempt === false, '٢) مش معفي', j2.account_docs_exempt);
  ok(/ناقص/.test(String(j2.account_docs_exempt_reason || '')), '٢) والسبب بيقول ناقص إيه', j2.account_docs_exempt_reason);

  // ٣) فرد كامل البيانات ⇒ ١٠٠٪ بس **مش** معفي (القاعدة: شركة بس)
  const r3 = await H.call('GET', '/api/portal/home', { cookie: g('CL-VI', 'vi_client') });
  const j3 = r3.json || {};
  ok(j3.account_docs_pct === 100, '٣) الفرد ١٠٠٪ كمان', j3.account_docs_pct);
  ok(j3.account_docs_exempt === false, '٣) بس مش معفي (الإعفاء للشركات)', j3.account_docs_exempt);
  ok(String(j3.account_docs_exempt_reason || '').length > 0, '٣) وفيه سبب مكتوب', j3.account_docs_exempt_reason);

  // ٤) النسبة من السيرفر مش محسوبة في الواجهة — فحص بنيوي على الباندل
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(APP.indexOf('account_docs_pct') > -1, 'بنيوي: الشاشة بتقرا النسبة من الرد', 'pct');
  ok(/k === 'verification' && hm\.kind === 'client'/.test(APP), 'بنيوي: راوت #/verification موصول', 'route');
  ok(/items\.push\(\['verification'/.test(APP), 'بنيوي: تاب «نسبة توثيقي» في التنقل', 'nav');
  ok(!/account_docs_pct\s*[-+*/]/.test(APP), 'بنيوي: مفيش أي حساب على النسبة في الواجهة', 'no math');

  console.log('\n' + (fails ? 'FAILED ' + fails + '/' + checks : 'OK ' + checks + '/' + checks));
  H.done(null, { pass: checks - fails, fail: fails });
})();
