'use strict';
// test/uj-load-29.test.js — ٢٨ ديسمبر ٢٠٢٦ · UJ-LOAD-29 «إثبات بديل: كود ٤ أرقام»
// القرار: `podpolicy.js` — لما مفيش إثبات تسليم مرفوع، التشغيل بيولّد كود ٤ أرقام ويقراه للعميل على التليفون،
// والكود مابيظهرش للسواق، وبيتستهلك مرة واحدة، وله صلاحية ومحاولات محدودة.
// الفحص سلوكي: بنولّد كود حقيقي ونستخدمه على مسار `issueCode`/`verifyCode` نفسه.
const { boot, harness, seed, code } = require('./_ujops');
const { D } = boot('uj-load-29');
const H = harness();
const s = seed(D);
const PP = require('../podpolicy');
const opOf = (c) => require('../compute').computeAll().maps.ops.get(c);

(async () => {
  D.update('operations', s.op, { status: 'تم التحميل' }, 'test');
  require('../compute').computeAll();

  // ١) التوليد: كود ٤ أرقام على نقلة اتحملت ومفيهاش إثبات
  let iss = null, issErr = null;
  try { iss = PP.issueCode({ username: 'ops1', name: 'تشغيل' }, s.op); } catch (e) { issErr = e.message; }
  H.ok('الكود بيتولد على نقلة اتحملت ومفيهاش إثبات', !!iss && /^\d{4}$/.test(String(iss.code)), issErr || JSON.stringify(iss));
  H.ok('الكود مش بيظهر للسواق — الرد بيقول اقرأه للعميل على التليفون', !!iss && /التليفون/.test(String(iss.note || '')), iss && iss.note);

  // ٢) الاستخدام الصح: الكود الصحيح بيقفل الإثبات
  let ver = null, verErr = null;
  try { ver = PP.verifyCode({ username: 'drv1', name: 'سواق' }, s.op, String(iss && iss.code)); } catch (e) { verErr = e.message; }
  H.ok('الكود الصحيح بيتقبل', !!ver && ver.ok === true, verErr || JSON.stringify(ver));
  H.ok('الإثبات بقى موجود على النقلة بعد الكود', PP.hasProof(opOf(s.op)) === true);

  // ٣) الاستهلاك مرة واحدة
  let again = null; try { PP.verifyCode({ username: 'drv1' }, s.op, String(iss.code)); } catch (e) { again = e.message; }
  H.ok('نفس الكود مايشتغلش تاني (استُخدم بالفعل)', /استُخدم/.test(String(again || '')), again);

  // ٤) الكود الغلط بيزوّد المحاولات ويقول الباقي — على نقلة تانية من غير إثبات
  const op2 = code(D.insert('operations', { offer: s.offer, truck: s.truck, driver: s.driver, status: 'تم التحميل', start_date: '2026-12-20', has_custody: 'لا' }, 'test'));
  require('../compute').computeAll();
  const iss2 = PP.issueCode({ username: 'ops1' }, op2);
  const wrong = String(Number(iss2.code) === 1000 ? 1001 : Number(iss2.code) + 1);
  let w = null; try { PP.verifyCode({ username: 'drv1' }, op2, wrong); } catch (e) { w = e.message; }
  const att = D.db.prepare('SELECT attempts FROM pod_codes WHERE op_code=?').get(op2);
  H.ok('الكود الغلط مرفوض والمحاولة بتتحسب', /غير صحيح/.test(String(w || '')) && Number(att && att.attempts) === 1, JSON.stringify({ w, att }));

  // ٥) نقلة عليها إثبات بالفعل → مفيش كود
  let noNeed = null; try { PP.issueCode({ username: 'ops1' }, s.op); } catch (e) { noNeed = e.message; }
  H.ok('نقلة عليها إثبات بالفعل مابتاخدش كود', /عليها إثبات/.test(String(noNeed || '')), noNeed);

  H.done();
})();
