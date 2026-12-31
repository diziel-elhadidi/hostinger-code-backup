'use strict';
// P04 · بوابات الفلوس المقفولة عند العطل — خمسة بنود في حزمة واحدة، وكل فحص باسم بنده:
//   PAYGATE-GUARD-FAILS-OPEN · PAYOUTGATE-OPENS-ON-FAILURE · SUPPLIER-PREPOD-FAILOPEN
//   COLLECT-GUARD-FAIL-CLOSED · UNSET-APPROVAL-DEFAULTS-TO-APPROVED
// القاعدة اللي محمد طالبها: أي بوابة على فلوس، لو الفحص وقع ⇒ **مقفولة** مش مفتوحة.
// كل فحص بينادي الدالة الحقيقية على قاعدة حقيقية وبيقرا نتيجتها.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04moneygates');
  const D = s.D;
  const now = new Date().toISOString();

  // ── PAYGATE-GUARD-FAILS-OPEN: الحساب يقع ⇒ البوابة تقفل، مش تفتح
  const PG = require('../paygate');
  const K = require('../compute');
  const realAll = K.computeAll;
  let r1 = null, t1 = null;
  try {
    K.computeAll = () => { throw new Error('compute down'); };
    try { r1 = PG.guard('OP-NOPE', { username: 'x' }, {}, null); } catch (e) { t1 = e; }
  } finally { K.computeAll = realAll; }
  const closed1 = (r1 && r1.ok === false) || (t1 && /مقفولة|COMPUTE_FAILED|الحساب/.test(String(t1.message || '')));
  console.log('  (paygate.guard مع حساب واقع: ' + JSON.stringify({ ok: r1 && r1.ok, why: r1 && r1.why, threw: t1 && String(t1.message).slice(0, 50) }) + ')');
  ok(!!closed1, 'PAYGATE-GUARD-FAILS-OPEN: حساب واقع ⇒ البوابة مقفولة (مش مفتوحة)', JSON.stringify({ ok: r1 && r1.ok, threw: t1 && String(t1.message).slice(0, 40) }));

  // ── PAYOUTGATE-OPENS-ON-FAILURE: نقلة مش موجودة / ملغاة ⇒ مقفول
  const POG = require('../payoutgate');
  const noOp = POG.check('OP-DOES-NOT-EXIST');
  console.log('  (payoutgate.check لنقلة مش موجودة: ' + JSON.stringify({ ok: noOp.ok, why: noOp.why }) + ')');
  ok(noOp.ok === false && noOp.why === 'NO_OP', 'PAYOUTGATE-OPENS-ON-FAILURE: عطل قراءة ⇒ مقفول (NO_OP)', JSON.stringify({ ok: noOp.ok, why: noOp.why }));
  D.db.prepare("INSERT INTO operations(code,status,created_at,updated_at) VALUES('OP-CXL','ملغاة',?,?)").run(now, now);
  const cxl = POG.check('OP-CXL');
  console.log('  (payoutgate.check لنقلة ملغاة: ' + JSON.stringify({ ok: cxl.ok, why: cxl.why }) + ')');
  ok(cxl.ok === false, 'PAYOUTGATE-OPENS-ON-FAILURE: نقلة ملغاة ⇒ مقفول', JSON.stringify({ ok: cxl.ok, why: cxl.why }));

  // ── SUPPLIER-PREPOD-FAILOPEN: collect يقع ⇒ blocked:true وfail_closed
  const PRE = require('../prepodgate');
  const collect = require('../collect');
  const realBlock = collect.supplierPayBlock;
  let r3;
  try {
    collect.supplierPayBlock = () => { throw new Error('collect down'); };
    r3 = PRE.check({ code: 'OP-NOPE' }, { username: 'x' });
  } finally { collect.supplierPayBlock = realBlock; }
  console.log('  (prepodgate مع collect واقع: ' + JSON.stringify({ blocked: r3 && r3.blocked, fail_closed: r3 && r3.fail_closed }) + ')');
  ok(r3 && r3.blocked === true && r3.fail_closed === true, 'SUPPLIER-PREPOD-FAILOPEN: عطل ⇒ الصرف موقوف (fail_closed)', JSON.stringify(r3 || null).slice(0, 120));

  // ── COLLECT-GUARD-FAIL-CLOSED: قراءة المديونية ترمي ⇒ الخطأ بيرتفع للكالي مش بيتبلع
  let r4 = null, threw = null;
  const realPrepare = D.db.prepare.bind(D.db);
  try {
    D.db.prepare = (sql) => { if (/invoices/i.test(String(sql))) throw new Error('read failed'); return realPrepare(sql); };
    try { r4 = collect.guard('CL-NOPE', { username: 'x' }, {}, null); } catch (e) { threw = e; }
  } finally { D.db.prepare = realPrepare; }
  const readFailed = (r4 && (r4.read_failed || r4.ok === false)) || (threw && (threw.code === 'COLLECT_UNAVAILABLE' || threw.read_failed));
  console.log('  (collect.guard مع قراءة واقعة: ' + JSON.stringify({ ok: r4 && r4.ok, read_failed: r4 && r4.read_failed, threw: threw && threw.code }) + ')');
  ok(!!readFailed, 'COLLECT-GUARD-FAIL-CLOSED: فشل القراءة ⇒ مقفول/بيرتفع (مش بيفتح)', JSON.stringify({ ok: r4 && r4.ok, threw: threw && threw.code }));

  // ── UNSET-APPROVAL-DEFAULTS-TO-APPROVED: عملية بدون approval = بانتظار، مش معتمد
  const AS = require('../approvalstate');
  const unset = AS.normalizeOp({ code: 'OP-X', approval: '' });
  const dueUnset = AS.dueOfOp({ code: 'OP-X', approval: '', status: 'جاري التنفيذ' });
  const dueOk = AS.dueOfOp({ code: 'OP-X', approval: AS.OK, status: 'جاري التنفيذ' });
  console.log('  (approval فاضي ⇒ ' + unset + ' · مستحقة؟ ' + dueUnset + ' · معتمد ⇒ مستحقة؟ ' + dueOk + ')');
  ok(unset === AS.PENDING && dueUnset === false, 'UNSET-APPROVAL-DEFAULTS-TO-APPROVED: بدون approval ⇒ بانتظار ومش مستحقة', unset + '/' + dueUnset);
  ok(dueOk === true, 'UNSET-APPROVAL-DEFAULTS-TO-APPROVED: معتمد ⇒ مستحقة (السلوك الصح لسه شغال)', String(dueOk));

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-moneygates — ' + pass + ' ناجح، ' + fail + ' فاشل');
  if (!pass) { console.log('صفر فحوص = دليل باطل'); process.exit(2); }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
