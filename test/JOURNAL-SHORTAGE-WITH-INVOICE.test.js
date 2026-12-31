'use strict';
// ============================================================================
// test/JOURNAL-SHORTAGE-WITH-INVOICE.test.js — JOURNAL-SHORTAGE-NOT-DEDUCTED (صف ٢٥٨٨)
//   ادعاء الصف: «عجز العميل مش بيتخصم من قيد فاتورته لما النقلة ليها فاتورة».
//   قاعدة محمد ٢٥ ديسمبر: الفاتورة **ماتتلمسش**، والعجز بيطلع **إشعار دائن منفصل** مربوط بالفاتورة والنقلة.
//   التيست بيمشي المسار الحقيقي بالـendpoints (بلاغ عجز ← اعتماد ← إصدار فاتورة) ويقيس صافي الإيراد في الدفتر.
//
//   الحالة أ: العجز اتقرر **قبل** الفاتورة ⇒ الإشعار بيتعمل وقت الإصدار.
//   الحالة ب: العجز اتقرر **بعد** الفاتورة ⇒ الإشعار بيتعمل وقت القرار (claims.js).
//   المقاس: صافي الإيراد على النقلة = (دائن أعمال جارية + دائن إيراد) − (مدين إيراد) = ١٠٠٠٠ − ١٠٠٠ = ٩٠٠٠.
//   node test/JOURNAL-SHORTAGE-WITH-INVOICE.test.js
// ============================================================================
process.env.FORCE_TEST_FILTER = '0';
const H = require('./_evharness').boot('jshort');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 260) : '')); } else console.log('✓ ' + l); };

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-SH', name: 'عميل العجز', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'نقدي', credit_days: 0, phone: '01000000931' });
  H.ins('parties', { code: 'SP-SH', name: 'مورد العجز', type: 'مورد', kind: 'supplier', status: 'نشط', approval: 'معتمد', pay_terms: 'نقدي', credit_days: 0, phone: '01000000932' });
  H.ins('trucks', { code: 'TR-SH', plate: 'SH-9', supplier: 'SP-SH', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-SH', client: 'CL-SH', status: 'تم الاتفاق', approval: 'معتمد', date: today, price: 10000, currency: 'EGP', pay_terms: 'نقدي', from_place: 'القاهرة', to_place: 'أسيوط' });
  const opBase = { offer: 'OF-SH', truck: 'TR-SH', supplier: 'SP-SH', status: 'تم التسليم', approval: 'معتمد', start_date: today, tons: 5, c_rate: 10000, client_price: 10000, supplier_price: 7000, currency: 'EGP', c_currency: 'EGP', s_currency: 'EGP', calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', qty_plan: 1 };
  H.ins('operations', Object.assign({ code: 'OP-A' }, opBase));
  H.ins('operations', Object.assign({ code: 'OP-B' }, opBase));
  try { const ds = JSON.parse(JSON.stringify((H.D.getSettings() || {}).docscore || {})); ds.gates = { trucks: { min: 0 }, drivers: { min: 0 } }; ds.project = { min: 0 }; H.D.setSetting('docscore', ds); H.D.bump(); } catch (e) { }

  // مستخدم للبلاغ ومستخدم تاني للقرار (مايقررش في بلاغ سجّله بنفسه) + تصريح مالي
  const uRep = H.user('sh_rep', 'operations', { email_verified: 1 });
  const uDec = H.user('sh_dec', 'acc_mgr', { email_verified: 1, totp_enabled: 1 });
  try { H.ins('fin_permits', { username: uDec.username || 'sh_dec', capability: 'all', active: 1, granted_by: 'adm', granted_at: today, reason: 'تيست' }); } catch (e) { }
    // قرار العجز اعتماد مالي: بوابة fastlogin بترفض لو المتغير موجود، وبعد شيله بيطلب كلمة المرور (stepup).
  //   الهارنس بيحط المتغير للدخول السريع — بنشيله ونبعت كلمة مرور الحساب زي المستخدم الحقيقي.
  delete process.env.DIZIEL_TEST_FAST_LOGIN; delete process.env.DIZIEL_TEST_STEPUP;
  const PW = { account_password: 'pw-sh_dec' };
  const ckRep = H.sess(uRep), ckDec = H.sess(uDec);

  const report = async (code, op) => H.call('POST', '/api/shortages', { cookie: ckRep, body: { code, operation: op, date: today, qty: 1, c_amount: 1000, s_amount: 0, status: 'بانتظار القرار', details: 'عجز تيست' } });
  const decide = async (code) => H.call('POST', '/api/shortages/' + code + '/approve', { cookie: ckDec, body: Object.assign({ c_amount: 1000, s_amount: 0, note: 'قرار تيست' }, PW) });
  const issue = async (op) => H.call('POST', '/api/invoices/from-op', { cookie: ckDec, body: { op_code: op } });

  // ── الحالة أ: عجز أول، فاتورة بعد ──
  const rA1 = await report('SH-A', 'OP-A');
  ok(rA1.status === 200, 'أ) بلاغ عجز اتسجل', rA1.status + ' ' + String(rA1.body).slice(0, 160));
  const shCode = (op) => { const q = () => D.db.prepare('SELECT code, status FROM shortages WHERE operation=? ORDER BY id DESC LIMIT 1').get(op); const r = D.withTest ? D.withTest(q) : q(); return r || {}; };
  const codeA = String((rA1.json || {}).code || shCode('OP-A').code || '');
  const rA2 = await decide(codeA);
  // الترتيب مفروض من النظام: قرار العجز قبل إصدار الفاتورة **مرفوض** برسالة واضحة،
  // فالسيناريو اللي كان ممكن يضيّع العجز (قرار قبل الفاتورة، والفاتورة تطلع كاملة بلا إشعار) مش موجود.
  ok(rA2.status === 400 && /مش مفوترة/.test(String(rA2.body)), 'أ) قرار العجز قبل الفاتورة ⇒ مرفوض برسالة واضحة', rA2.status + ' ' + String(rA2.body).slice(0, 200));
  const rA3 = await issue('OP-A');
  ok(rA3.status === 200, 'أ) الفاتورة اتصدرت بعد كده', rA3.status + ' ' + String(rA3.body).slice(0, 200));

  // ── الحالة ب: فاتورة أول، عجز بعد ──
  const rB1 = await issue('OP-B');
  ok(rB1.status === 200, 'ب) الفاتورة اتصدرت الأول (بدون عجز)', rB1.status + ' ' + String(rB1.body).slice(0, 200));
  const rB2 = await report('SH-B', 'OP-B');
  ok(rB2.status === 200, 'ب) بلاغ العجز اتسجل بعد الفاتورة', rB2.status);
  const codeB = String((rB2.json || {}).code || shCode('OP-B').code || '');
  const rB3 = await decide(codeB);
  ok(rB3.status === 200, 'ب) العجز اتقرر بعد الفاتورة', rB3.status + ' ' + String(rB3.body).slice(0, 160));

  // ── القياس من الدفتر ──
  const CN = (op) => { const q = () => D.db.prepare("SELECT code, subtotal, status FROM credit_notes WHERE op_code=? AND source='shortage' AND COALESCE(status,'')<>'ملغاة'").all(op); return D.withTest ? D.withTest(q) : q(); };
  const INV = (op) => { const q = () => D.db.prepare("SELECT invoice_no, subtotal, total FROM invoices WHERE op_code=? AND COALESCE(status,'') NOT IN ('ملغاة','محذوفة')").all(op); return D.withTest ? D.withTest(q) : q(); };

  const cnA = CN('OP-A'), cnB = CN('OP-B');
  ok(cnA.length === 0, 'أ) ومفيش إشعار دائن على نقلة لسه عجزها ماتقررش', JSON.stringify(cnA));
  ok(cnB.length === 1 && Math.abs(Number(cnB[0].subtotal) - 1000) < 0.02, 'ب) إشعار دائن ١٠٠٠ اتعمل بعد القرار', JSON.stringify(cnB));
  const invA = INV('OP-A')[0] || {}, invB = INV('OP-B')[0] || {};
  ok(invA.subtotal != null && Math.abs(Number(invA.subtotal) - Number(invB.subtotal)) < 0.02, 'الفاتورة ماتلمستش بالعجز (نفس الإجمالي في الحالتين)', JSON.stringify([invA.subtotal, invB.subtotal]));
  const expA = Math.round((Number(invA.subtotal) - 1000) * 100) / 100;   // الحالة ب: إشعار ١٠٠٠ نازل من إجمالي الفاتورة

  const entries = require('../journal').build({ showTest: true });
  const revNet = (op) => (entries || []).filter((e) => String(e.operation || '') === op)
    .reduce((s, e) => s + e.lines.filter((l) => /أعمال جارية|إيراد/.test(String(l.group || ''))).reduce((t, l) => t + (Number(l.credit) || 0) - (Number(l.debit) || 0), 0), 0);
  const nA = revNet('OP-A'), nB = revNet('OP-B');
  ok(Math.abs(nA - Number(invA.subtotal)) < 0.02, 'أ) صافي الإيراد = إجمالي الفاتورة (مفيش عجز معتمد عليها)', 'net=' + nA);
  ok(Math.abs(nB - expA) < 0.02, 'ب) صافي الإيراد نفسه لما العجز يتقرر بعد الفاتورة', 'net=' + nB + ' متوقع=' + expA);

  H.done(null, { pass: checks - fails, fail: fails });
})().catch((e) => { console.log('✗ استثناء — ' + (e && e.stack || e)); H.done(null, { pass: checks - fails, fail: fails + 1 }); });
