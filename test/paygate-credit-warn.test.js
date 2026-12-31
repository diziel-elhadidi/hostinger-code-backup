'use strict';
// PAYGATE — بوابة الائتمان بقرار محمد ٢٥ ديسمبر ٢٠٢٦:
//   • الائتمان افتراضي صفر لكل عميل.
//   • عميل ائتمانه صفر ⇒ مفيش تحذير ولا وقف خالص (حتى لو بيدفع ١٠/٥٠/٤٠).
//   • عميل ائتمانه > ٠ ⇒ warn في أول التزام، ومبيتوقفش أبدًا.
//   • عميل آجل بأيام متفق عليها ⇒ معلومة بس.
const H = require('./_evharness').boot('paygate');
const CG = require('../credit-gate');
const S = require('../server');

const bad = (m) => { const e = new Error(m); e.isBad = true; throw e; };
const warns = () => H.db.prepare("SELECT * FROM audit WHERE action='credit_warn'").all();

(async () => {
  H.ins('parties', { code: 'C-ZERO', name: 'عميل صفر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 0, balance: 0, open_wo_value: 0 });
  H.ins('parties', { code: 'C-CRED', name: 'عميل بحد', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 50000, balance: 0, open_wo_value: 0 });
  H.ins('parties', { code: 'C-DAYS', name: 'عميل آجل أيام', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 50000, credit_days: 30, balance: 0, open_wo_value: 0 });
  H.D.bump();

  // ١) عميل ائتمانه صفر: مفيش تحذير ولا وقف
  const ev0 = CG.evaluate('C-ZERO', 10000, { payTerms: 'آجل 30 يوم' });
  // قرار محمد ٢٥ ديسمبر ٢٠٢٦ ١٠:٤٩م (msg 256973555): «القرار دلوقتي منع مش تحذير» — حد صفر ⇒ ok:false بكود CREDIT_LIMIT_ZERO.
  H.ok('PAYGATE · عميل ائتمانه صفر: منع مش تحذير', ev0 && ev0.ok === false && ev0.warn === false && ev0.code === 'CREDIT_LIMIT_ZERO', JSON.stringify(ev0 || {}).slice(0, 160));
  let threw = null; try { S.creditGate({ username: 'qa' }, { client: 'C-ZERO', pay_terms: 'آجل 30 يوم', price: 10000, trucks_needed: 1 }, {}, bad); } catch (e) { threw = e; }
  // نفس القرار: البوابة بتوقف (٤٠٩) — والتحذير لوحده مش كفاية.
  H.ok('PAYGATE · عميل ائتمانه صفر: البوابة بتوقف (٤٠٩)', !!threw && (threw.code === 'CREDIT_LIMIT_ZERO' || /حده صفر|مفيش آجل/.test(String(threw.message || ''))), threw && (threw.code || threw.message));

  // ٢) عميل ائتمانه > ٠: warn في أول التزام + مفيش وقف
  const ev1 = CG.evaluate('C-CRED', 10000, { payTerms: 'آجل 30 يوم' });
  H.ok('PAYGATE · عميل ائتمانه > ٠: warn في أول التزام', ev1 && ev1.warn === true, JSON.stringify(ev1 || {}).slice(0, 140));
  threw = null; try { S.creditGate({ username: 'qa' }, { client: 'C-CRED', pay_terms: 'آجل 30 يوم', price: 10000, trucks_needed: 1 }, {}, bad); } catch (e) { threw = e; }
  H.ok('PAYGATE · عميل ائتمانه > ٠: البوابة بتحذّر ومابتوقفش', !threw, threw && threw.message);
  const w = warns().map((r) => JSON.stringify(r)).join(' ');
  H.ok('PAYGATE · التحذير متسجل في التدقيق', /C-CRED/.test(w), w.slice(0, 160));

  // ٣) عميل آجل بأيام متفق عليها: معلومة بس
  const ev2 = CG.evaluate('C-DAYS', 10000, { payTerms: 'آجل 30 يوم' });
  H.ok('PAYGATE · عميل آجل بأيام: معلومة من غير تحذير', ev2 && ev2.info === true && ev2.warn === false, JSON.stringify(ev2 || {}).slice(0, 160));

  // ٤) الوضع الافتراضي block — قرار محمد ٢٥ ديسمبر ٢٠٢٦ ٥:١٢ م «منع فوق الحد»
  // (الفرع ده كان مكتوب على حالة أقدم: warn كافتراضي. القرار الحديث بيقول block، والفحص اتحدّث عليه)
  H.ok('PAYGATE · وضع البوابة الافتراضي block', CG.mode() === 'block', CG.mode());

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
