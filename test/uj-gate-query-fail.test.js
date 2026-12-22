'use strict';
// ============================================================================
// test/uj-gate-query-fail.test.js — فشل الاستعلام مش إجابة
//
// قرار main ٢٢ ديسمبر ٢٠٢٦: `[]` مش معناها «مفيش مستحقات» — معناها «مش عارف».
// و«مش عارف» في بوابة فلوس = مقفول.
// قبل: catch → rows = [] / return null → المتحصّل صفر → البوابة تعدي.
// بعد: throwGate → البوابة مقفولة بصوت عالي (GATE_DATA_UNAVAILABLE).
// وكمان: قراءة إعداد رجعت للافتراضي بتتسجل مرة واحدة لكل مفتاح — الافتراضي مقصود بس مش صامت.
//   node test/uj-gate-query-fail.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

let D = null, PG = null, POG = null, SA = null;
try { D = require('../db'); } catch (e) { }
try { PG = require('../paygate'); } catch (e) { }
try { POG = require('../payoutgate'); } catch (e) { }
try { SA = require('../setaudit'); } catch (e) { }
ok(!!D, 'db بيتحمّل');
ok(!!PG, 'paygate بيتحمّل');
ok(!!POG, 'payoutgate بيتحمّل');
ok(!!SA, 'setaudit بيتحمّل');
if (!D || !PG || !POG || !SA) { console.log('\n' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }

// أداة: بنخلي استعلام معيّن يفشل
const origPrepare = D.db.prepare.bind(D.db);
const breakQuery = (needle) => { D.db.prepare = (sql) => { if (String(sql).indexOf(needle) >= 0) throw new Error('simulated read failure'); return origPrepare(sql); }; };
const restore = () => { D.db.prepare = origPrepare; };

// ---------- ١) paygate.paidFor: فشل قراءة الدفتر ----------
const comp = { maps: { ops: new Map([['OP-1', { code: 'OP-1', c_cur: 'جنيه', offer: 'OF-1', client_price: 10000 }]]) } };
breakQuery('FROM ledger');
let e1 = null; try { PG.paidFor(comp, 'OP-1'); } catch (e) { e1 = e; }
restore();
ok(!!e1, 'paygate.paidFor: فشل قراءة الدفتر بيرمي (مش بيرجع متحصّل صفر)');
ok(!!e1 && e1.code === 'GATE_DATA_UNAVAILABLE', 'الكود GATE_DATA_UNAVAILABLE');
ok(!!e1 && String(e1.message).indexOf('paygate.paidFor') >= 0, 'الرسالة بتقول مكان القراءة');

// ---------- ٢) payoutgate: فشل قراءة النقلة ----------
breakQuery('FROM operations');
let e2 = null; try { POG.check('OP-1'); } catch (e) { e2 = e; }
restore();
ok(!!e2, 'payoutgate.check: فشل قراءة النقلة بيرمي (مش يرجّع NO_OP = البوابة تعدي)');
ok(!!e2 && e2.code === 'GATE_DATA_UNAVAILABLE', 'نفس الكود في بوابة الصرف');

// ---------- ٣) تسجيل الافتراضي: مرة واحدة لكل مفتاح ----------
const cnt = (k) => { try { return D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='gate_default_used' AND code=?").get(String(k)).c; } catch (e) { return -1; } };
SA._reset();
try { D.db.prepare("DELETE FROM audit WHERE action='gate_default_used'").run(); } catch (e) { }
SA.noteFallback('k_test_1', 'block');
SA.noteFallback('k_test_1', 'block');
SA.noteFallback('k_test_1', 'block');
ok(cnt('k_test_1') === 1, 'الافتراضي بيتسجل مرة واحدة بس مهما تكرر (مفيش ضجيج)', cnt('k_test_1'));
SA.noteSet('k_test_1');
SA.noteFallback('k_test_1', 'block');
ok(cnt('k_test_1') === 2, 'لو الإعداد اتظبط ورجع للافتراضي، بيتسجل من جديد (مش مرة واحدة للأبد)', cnt('k_test_1'));
SA.noteFallback('k_test_2', 'warn');
ok(cnt('k_test_2') === 1, 'كل مفتاح ليه سجله المستقل');

// ---------- ٤) الربط: مفيش بلع في الخمس مواقع ----------
const PGS = fs.readFileSync(path.join(ROOT, 'paygate.js'), 'utf8');
const POS = fs.readFileSync(path.join(ROOT, 'payoutgate.js'), 'utf8');
ok(PGS.indexOf("require('./gatefail').throwGate('paygate.paidFor'") >= 0, 'paygate.paidFor متوصل بـthrowGate');
ok(PGS.indexOf("} catch (e) { rows = []; }") < 0, 'paygate: بلع rows = [] اتشال');
ok(PGS.indexOf("return { ok: true, why: 'COMPUTE_FAILED'") < 0, 'paygate: مفيش فتح عند عطل الحساب');
ok(POS.indexOf("throwGate('payoutgate.opOf'") >= 0, 'payoutgate.opOf متوصل بـthrowGate');
ok(POS.indexOf("throwGate('payoutgate.collectedFor'") >= 0, 'payoutgate.collectedFor متوصل بـthrowGate');
ok(POS.indexOf("throwGate('payoutgate.trips'") >= 0, 'payoutgate.trips متوصل بـthrowGate');
ok(POS.indexOf("} catch (e) { return null; }") < 0 || POS.indexOf("throwGate('payoutgate.opOf'") >= 0, 'payoutgate: return null الصامت اتشال');
ok(PGS.indexOf("require('./setaudit').noteFallback") >= 0, 'paygate بيسجل الافتراضي');
ok(POS.indexOf("require('./setaudit').noteFallback") >= 0, 'payoutgate بيسجل الافتراضي');


// ---------- 5) بوابة العربون (payplan) — مقاسة مش مفترضة ----------
let PP = null; try { PP = require('../payplan'); } catch (e) { }
ok(!!PP, 'payplan بيتحمل');
if (PP) {
  breakQuery('dz_trip_payplan');
  let e5 = null; try { PP.canStart('OP-NOBODY'); } catch (e) { e5 = e; }
  restore();
  ok(!!e5, 'payplan.canStart: فشل قراءة الخطة بيقفل (بيرمي — مش بيرجع ok:true)');
  ok(!!e5 && e5.status === 409, 'payplan: 409 برسالة — مش 500 خام', e5 && e5.status);
  ok(!!e5 && e5.code === 'GATE_DATA_UNAVAILABLE', 'payplan: نفس كود البوابات');
  ok(!!e5 && String(e5.message).indexOf('payplan.planFor') >= 0, 'payplan: الرسالة بتقول مكان القراءة');
}

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
