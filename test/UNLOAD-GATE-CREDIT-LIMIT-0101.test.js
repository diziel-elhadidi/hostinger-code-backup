'use strict';
// test/UNLOAD-GATE-CREDIT-LIMIT-0101.test.js
// قرار محمد ١ يناير ٢٠٢٧ ٢:٢٦ص (البند UNLOAD-GATE-ON-PAYMENT · صف ٢٤٣٧ · DEF-353):
//   «مفيش تحميل قبل التحصيل — باستثناء عميل له حد ائتماني».
// الحكم اللي بيثبته التيست:
//   • الحد الافتراضي **صفر** (BR-01) ⇒ البوابة مقفولة، والفئة النصية («شركة») مش استثناء.
//   • عميل له حد ائتماني معتمد يغطي الناقص ⇒ التحميل يعدي، **وبيتسجل في التدقيق**.
//   • حد أقل من الناقص ⇒ مقفول، **وبيتسجل الرفض**.
//   • أي سماح أو رفض من غير سطر تدقيق = فشل.
const N = require('./_named')('UNLOAD-GATE-ON-PAYMENT');
const D = N.boot();
const PG = N.req('paygate');

const CLIENT = 'CL-UNLOAD-0101';
const OP = 'OP-UNLOAD-0101';

// عميل «شركة» — عشان نثبت إن الفئة لوحدها مش استثناء زي ما كان في بوابة التسليم
D.db.prepare("INSERT INTO parties(code,name,type,credit_limit) VALUES(?,?,?,?)").run(CLIENT, 'شركة بلا حد', 'شركة', 0);
const opRow = { code: OP, client: CLIENT, status: 'في الطريق', c_rate: 10000, c_cur: 'جنيه', c_class: 'شركة', admin_fee_pct: 0.03, client_price: 10000 };
const comp = () => ({ maps: { ops: new Map([[OP, opRow]]) }, R: { ledger: [] } });

const auditCount = (action) => {
  const r = D.db.prepare('SELECT COUNT(*) c FROM audit WHERE action=? AND code=?').get(action, OP);
  return r ? Number(r.c) : 0;
};
const setLimit = (v) => D.db.prepare('UPDATE parties SET credit_limit=? WHERE code=?').run(v, CLIENT);

// ١) حد صفر (الافتراضي) ⇒ مقفول، والسبب ظاهر: مفيش حد معتمد
let r = PG.check(OP, comp());
N.ok(r && r.ok === false, 'حد صفر: التحميل مقفول', r && { ok: r.ok, why: r.why, missing: r.missing });
N.ok(r && r.credit && r.credit.why === 'NO_LIMIT' && Number(r.credit.limit) === 0, 'حد صفر: السبب «مفيش حد ائتماني» (مش فئة شركة)', r && r.credit);

// ٢) رفض الحارس بيسجل سطر تدقيق
let threw = null;
try { PG.guard(OP, { username: 'tester' }, {}, comp()); } catch (e) { threw = e; }
N.ok(!!threw && threw.code === 'PAY_GATE', 'حد صفر: الحارس بيرمي PAY_GATE', threw && threw.code);
N.ok(/حد ائتمان|حد الائتمان|حد العميل/.test(String(threw && threw.message || '')), 'رسالة الرفض بتقول الحد الائتماني', threw && threw.message);
N.ok(auditCount('load_pay_gate_reject') === 1, 'الرفض اتسجل في التدقيق مرة واحدة', auditCount('load_pay_gate_reject'));

// ٣) حد معتمد يغطي الناقص ⇒ التحميل يعدي + سطر تدقيق للسماح
setLimit(50000);
r = PG.check(OP, comp());
N.ok(r && r.ok === true && r.why === 'CREDIT_LIMIT', 'حد ٥٠٬٠٠٠ يغطي الناقص: التحميل عدّى بالحد الائتماني', r && { ok: r.ok, why: r.why, missing: r.missing, credit: r.credit });
N.ok(r && r.credit && Number(r.credit.limit) === 50000 && Number(r.credit.after) <= 50000, 'الحد والالتزام بعده ظاهرين في القرار', r && r.credit);
const g = PG.guard(OP, { username: 'tester' }, {}, comp());
N.ok(g && g.ok === true && g.why === 'CREDIT_LIMIT', 'الحارس مرّر التحميل بالحد الائتماني', g && { ok: g.ok, why: g.why });
N.ok(auditCount('load_pay_gate_credit_allow') === 1, 'السماح بالحد اتسجل في التدقيق مرة واحدة', auditCount('load_pay_gate_credit_allow'));

// ٤) حد أقل من الناقص ⇒ مقفول تاني (مش أي حد بيفتح)
setLimit(1);
r = PG.check(OP, comp());
N.ok(r && r.ok === false && r.credit && r.credit.why === 'OVER_LIMIT', 'حد ١ جنيه: مقفول — «له حد» مش كفاية، لازم يغطي', r && { ok: r.ok, credit: r.credit });

// ٥) عميل من غير صف حد أصلاً ⇒ صفر (الافتراضي) مش مفتوح
D.db.prepare("INSERT INTO parties(code,name,type) VALUES(?,?,?)").run('CL-UNLOAD-NOLIMIT', 'بلا صف حد', 'شركة');
const op2 = Object.assign({}, opRow, { code: 'OP-UNLOAD-2', client: 'CL-UNLOAD-NOLIMIT' });
const r2 = PG.check('OP-UNLOAD-2', { maps: { ops: new Map([['OP-UNLOAD-2', op2]]) }, R: { ledger: [] } });
N.ok(r2 && r2.ok === false && r2.credit && r2.credit.why === 'NO_LIMIT', 'عميل بلا حد مسجّل = صفر ⇒ مقفول', r2 && r2.credit);

// ٦) صفر تغيير في أرقام البوابة: المطلوب عند التحميل = نسبة العربون من مستحق العميل
N.ok(r && r.required > 0 && r.base > 0 && r.required < r.base, 'المطلوب عند التحميل لسه نسبة من المستحق (مش الكل)', r && { required: r.required, base: r.base, pcts: r.pcts });

N.done();
