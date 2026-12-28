'use strict';
// ============================================================================
// test/uj-pay-05.test.js (٢٨ ديسمبر ٢٠٢٦ — بند فلوس ١٩ · UJ-PAY-05)
//   «اللي بيوقف الصرف (credit-gate) + رسوم شحن المستندات + طرق تحويل العميل».
//
//   العيب اللي اتصلح هنا (بقرار محمد عبر main): «رسوم مستندات» كانت بتتعرض في كشف
//   العميل كسطر مستقل وتتحسب **صفر** في مستحقه — الشركة تطبع رسم ومش بتحصّله.
//   التصليح ضيق ومقصود: الرسم بيتحسب مرة واحدة في مستحق نفس النقلة/العملة،
//   والسطر لسه ظاهر في الكشف، والعمولة والإكرامية زي ما هما.
//   node test/uj-pay-05.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('uj-pay-05');
const D = require('../db');
const K = require('../compute');
const OD = require('../origdocs');
const CG = require('../credit-gate');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const CH = { 'x-app-area': 'client' };

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-P05', name: 'عميل مستندات', type: 'عميل شركة', status: 'نشط', approval: 'معتمد', credit_limit: 100000, credit_days: 30 });
  H.ins('trucks', { code: 'TRK-P05', head_plate: 'ص ل ن 5', type: 'نقل', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-P05', client: 'CL-P05', status: 'تم الاتفاق', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 1 });
  H.ins('operations', { code: 'OP-P05', offer: 'OF-P05', client: 'CL-P05', status: 'تم التسليم', truck: 'TRK-P05', driver: 'DR-P05', start_date: today, approval: 'معتمد', delivery_date: today, c_rate: 4000, c_cur: 'EGP' });
  H.D.bump();

  const before = K.computeAll().maps.par.get('CL-P05');
  const beforeBalance = Number(before.balance);
  ok(beforeBalance === 4120, '١) الرصيد قبل = ٤١٢٠ (٤٠٠٠ نقلة + ١٢٠ إداري)', beforeBalance);

  // ٢) شحن المستند كوريير ⇒ رسم ٢٥٠ على العميل
  D.setSetting('docs_courier_fee', 250, { username: 'test' }); D.bump();
  const v = OD.setDoc({ code: 'OP-P05', method: 'كوريير بعقد', ref: 'AWB-9911', holder: 'التشغيل', user: { username: 'test_ops', role: 'operations' }, ip: '10.0.0.1' });
  ok(Number(v.fee) === 250 && v.physical === true, '٢) الرسم اتسجل من مصدره (٢٥٠) والطريقة مادية', JSON.stringify([v.fee, v.physical]));

  await new Promise((r) => setTimeout(r, 1100)); D.bump();   // نافذة كاش compute
  const after = K.computeAll().maps.par.get('CL-P05');
  ok(Number(after.balance) === 4370, '٣) الرصيد بعد = ٤٣٧٠ (زاد ٢٥٠ بالظبط)', after.balance);
  ok(Number(after.balance) - beforeBalance === 250, '٣) والفرق ٢٥٠ بس — مش ضعف ولا ناقص', Number(after.balance) - beforeBalance);
  ok(Number(after.invoiced) - Number(before.invoiced) === 250, '٣) والمستحق (invoiced) زاد بنفس القيمة', Number(after.invoiced) - Number(before.invoiced));

  // ٤) بوابة الائتمان بقت شايفة الـ٢٥٠: حد ٤٢٠٠ ⇒ تجاوز
  D.db.prepare('UPDATE parties SET credit_limit=? WHERE code=?').run(4200, 'CL-P05'); D.bump();
  await new Promise((r) => setTimeout(r, 1100));
  const c4 = K.computeAll(); const p4 = c4.maps.par.get('CL-P05');
  ok(String(p4.credit_status) === 'تجاوز الحد', '٤) حد ٤٢٠٠ ⇒ «تجاوز الحد» (البوابة شايفة الرسم)', p4.credit_status + ' balance=' + p4.balance);
  const ev = CG.evaluate('CL-P05', 1000, { payTerms: 'credit' });
  ok(ev && ev.over === true, '٤) وcredit-gate.evaluate بيقول تجاوز', JSON.stringify(ev && { over: ev.over, limit: ev.limit, after: ev.after }));
  const evCash = CG.evaluate('CL-P05', 1000, { payTerms: 'cash' });
  ok(evCash && evCash.over === false, '٤) والكاش مش بيتقفل بالسقف (نفس قاعدة EX-105)', JSON.stringify(evCash && evCash.over));

  // ٥) طرق تحويل العميل: بيسجلها ويقراها
  const ck = H.sess(H.user('p05_client', 'portal', { party: 'CL-P05', perms: JSON.stringify({ owner: true, accounts: true }) }));
  const rSave = await H.call('POST', '/api/portal/pay-methods', { cookie: ck, headers: CH, body: { kind: 'تحويل بنكي', label: 'بنك مصر', details: 'حساب الشركة 12345', is_default: true } });
  ok(rSave.status === 200, '٥) العميل بيسجل طريقة تحويل ٢٠٠', rSave.status + ' ' + String(rSave.body).slice(0, 140));
  const rm = await H.call('GET', '/api/portal/pay-methods', { cookie: ck, headers: CH });
  const ms = (rm.json || {}).methods || [];
  ok(rm.status === 200 && ms.some((m) => String(m.kind || '') === 'تحويل بنكي' && String(m.label || '') === 'بنك مصر'), '٥) والطريقة راجعة له', JSON.stringify(ms).slice(0, 160));

  // ٦) **بنيوي**: الرسم سطر مستقل في الكشف، وبيتحسب في المستحق مرة واحدة
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');
  ok(SRC.indexOf("const docsLine = (o) =>") > -1, '٦) بنيوي: «رسوم مستندات» لسه سطر مستقل في الكشف', 'docsLine');
  ok(/const docsFee = \(o\) =>/.test(SRC) && /sum\(trips\.filter\(o => tcur\(o\) === cur\), docsFee\)/.test(SRC), '٦) بنيوي: والرسم داخل تجميع المستحق بنفس العملة', 'docsFee');
  ok(SRC.indexOf('const invoiced = round2(sum(lgc, x => x.invoice) + sum(tr, amt) +') > -1, '٦) بنيوي: وتجميع النقلات زي ما هو (العمولة والإكرامية ماتلمستش)', 'tr amt');

  console.log((fails ? 'FAILED ' : 'OK ') + (checks - fails) + '/' + checks);
  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
