'use strict';
// ============================================================================
// test/ui-design-client-terms.test.js — UI-DESIGN-CLIENT-TERMS (٢٨ ديسمبر ٢٠٢٦)
//   بند «شروط العرض عند العميل»: كان فيه حقل pay_terms في نموذج العرض بس،
//   ومفيش شاشة ولا راوت للعميل. اتضاف GET /api/portal/requests/:code/terms
//   (نفس فحص ملكية الطلب) + شاشة #/terms/:code في public/app.js.
//   التيست بيقيس الرد الحقيقي: القيم المخزّنة زي ما هي، ومن غير أي حقل داخلي.
//   node test/ui-design-client-terms.test.js
// ============================================================================
const H = require('./_evharness').boot('client-terms');
const D = require('../db');
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  H.ins('parties', { code: 'CL-TM', name: 'عميل شروط', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'CL-TM2', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  const today = H.D.now().slice(0, 10);
  H.ins('offers', { code: 'OF-TM1', client: 'CL-TM', status: 'جديد', approval: 'معتمد', market: 'نعم', date: today, pay_terms: 'آجل', credit_days: 30, advance_pct: 15, special_terms: 'التحميل على العميل', ins_type: 'uninsured', cargo_value: 25000, trucks_needed: 1 });
  H.ins('offers', { code: 'OF-TM2', client: 'CL-TM2', status: 'جديد', approval: 'معتمد', market: 'نعم', date: today, pay_terms: 'فوري', trucks_needed: 1 });
  H.D.bump();

  const ck = H.sess(H.user('tm_client', 'portal', { party: 'CL-TM', perms: JSON.stringify({ owner: true }) }));

  const r1 = await H.call('GET', '/api/portal/requests/OF-TM1/terms', { cookie: ck });
  ok(r1.status === 200, '١) شروط عرضه ٢٠٠', r1.status + ' ' + r1.body.slice(0, 160));
  const t = r1.json || {};
  ok(t.code === 'OF-TM1', '١) الكود صح', t.code);
  ok(t.pay_terms === 'آجل', '١) شروط السداد زي ما هي مخزّنة', t.pay_terms);
  ok(t.pay_terms_i18n && t.pay_terms_i18n.en === 'Credit', '١) ومعاها مقابل إنجليزي', JSON.stringify(t.pay_terms_i18n));
  ok(t.credit_days === 30, '١) مدة السداد ٣٠', t.credit_days);
  ok(t.advance_pct === 15, '١) المقدم ١٥٪', t.advance_pct);
  ok(String(t.special_terms || '').length > 0, '١) الشروط الخاصة موجودة', t.special_terms);
  ok(t.cargo_value === 25000, '١) قيمة البضاعة زي ما هي', t.cargo_value);
  ok(!!t.offer_expires_at && typeof t.offer_expires_in_h === 'number', '١) صلاحية العرض محسوبة', JSON.stringify({ at: t.offer_expires_at, h: t.offer_expires_in_h }));
  ok(t.offer_valid_hours === 48, '١) نافذة الصلاحية الافتراضية ٤٨', t.offer_valid_hours);

  const leak = ['approval', 'approved_at', 'margin', 'supplier_price', 'cost', 'take', 'commission', 'client_price', 'price'].filter((k) => k in t);
  ok(leak.length === 0, '١) مفيش حقل داخلي/سعر في رد الشروط', leak.join(','));

  const r2 = await H.call('GET', '/api/portal/requests/OF-TM2/terms', { cookie: ck });
  ok(r2.status === 404, '٢) شروط طلب طرف تاني ٤٠٤', r2.status + ' ' + r2.body.slice(0, 120));
  const r3 = await H.call('GET', '/api/portal/requests/OF-NOPE/terms', { cookie: ck });
  ok(r3.status === 404, '٣) طلب مش موجود ٤٠٤', r3.status);
  const r4 = await H.call('GET', '/api/portal/requests/OF-TM1/terms');
  ok(r4.status === 401 || r4.status === 403, '٤) من غير جلسة ممنوع', r4.status);

  // بنيوي (مش دليل سلوك): الشاشة والراوت موجودين في الباندل
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(APP.indexOf("'/terms'") > -1, 'بنيوي: الشاشة بتنده مسار الشروط', 'api call');
  ok(/k === 'terms' && parts\[1\]/.test(APP), 'بنيوي: الراوت #/terms/:code موصول', 'route');
  ok(/href: '#\/terms\/' \+ encodeURIComponent\(code\)/.test(APP), 'بنيوي: زرار «شروط العرض» من صفحة الطلب', 'button');

  console.log('\n' + (fails ? 'FAILED ' + fails + '/' + checks : 'OK ' + checks + '/' + checks));
  H.done(null, { pass: checks - fails, fail: fails });
})();
