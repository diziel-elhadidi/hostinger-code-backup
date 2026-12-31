'use strict';
// بوابة الائتمان — credit_gate_mode (block افتراضي · warn · off) · 2026-12-23
// ٢٥ ديسمبر ٢٠٢٦ ٥:١٢ م (قرار محمد): الافتراضي بقى «منع» — الفحص القديم كان بيثبت «off افتراضي».
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-credit-gate-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, isDrillDir: () => true, DRILL_ROOT: DIR } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}
const D = require(path.join(ROOT, 'db'));
const C = require(path.join(ROOT, 'collect'));
const now = D.now();
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,credit_limit) VALUES(?,?,?,?,?,?)').run('Z-0', 'عميل بحد صفر', 'عميل', 'نشط', now, 0);
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,credit_limit) VALUES(?,?,?,?,?,?)').run('L-1', 'عميل بحد كافي', 'عميل', 'نشط', now, 50000);

ok(C.creditMode() === 'block', 'الوضع الافتراضي منع (block) — قرار محمد ٢٥ ديسمبر ٢٠٢٦ ٥:١٢ م «منع فوق الحد»');
const r0 = C.blockReason('Z-0', 1000);
// ٢٥ ديسمبر ٢٠٢٦ (قرار محمد — عبر main): عميل ائتمانه صفر (الافتراضي لكل عميل) مبيطلعش له أي
// سبب ولا تحذير خالص؛ البوابة بتشتغل بس على عميل ائتمانه أكبر من صفر. التوقع القديم (سبب مكتوب
// لحد صفر) اتغيّر بقرار محمد — مش عشان الفحص كان غلط في وقته.
// ٢٥ ديسمبر ٢٠٢٦ ١٠:٤٩م (قرار محمد — msg 256973555): صفر ائتمان = منع (٤٠٩) مش تعدية.
// السطر ده كان بيتوقع العكس (تعدية بلا سبب). القرار ده أحدث، فالتوقع اتعدّل — الكود مااتلمسش.
// ٣٠ ديسمبر ٢٠٢٦ (قرار محمد — عبر main، msg 312477061): «الكاش أو شرط غير محدد يعدّي، البوابة على الآجل بس».
// السطر اللي تحت كان بيتوقع المنع لعميل بحد صفر من غير شرط دفع. الشرط غير المحدد بقى **كاش**،
// فالتوقع اتعدّل مع القرار — الكود اتغيّر في credit-gate.js:178 (terms !== 'credit') والفحص ده بيتابع نفس القرار.
// المنع لسه قايم وبنفس الشدة على الآجل الصريح: الشكل القديم (limit=0 + آجل) متغطي في credit-gate-cash-1230.test.js حالة (٣).
ok(r0.blocked === false, 'عميل بحد صفر وطلب ١٠٠٠ من غير شرط دفع ⇒ بيعدّي (غير المحدد = كاش · قرار محمد ٣٠/١٢ · 312477061)', r0.why);
ok(r0.limit === 0 && r0.after === 1000, 'الأرقام صح: الحد ٠ والمستحق بعد الطلب ١٠٠٠', JSON.stringify(r0));
const r1 = C.blockReason('L-1', 1000);
ok(r1.blocked === false && r1.why === '', 'عميل بحد ٥٠٠٠٠ وطلب ١٠٠٠ ⇒ مسموح من غير سبب', JSON.stringify(r1));
const rc = C.blockReason('Z-0', 1000, { payTerms: 'عند التسليم' });
ok(rc.blocked === false, 'الدفع عند التسليم مش بيع بالأجل — مش بيتمنع', JSON.stringify(rc));
D.setSetting('credit_gate_mode', 'warn'); ok(C.creditMode() === 'warn', 'warn بيتقرا من الإعدادات');
D.setSetting('credit_gate_mode', 'block'); ok(C.creditMode() === 'block', 'block بيتقرا من الإعدادات');
D.setSetting('credit_gate_mode', 'x'); ok(C.creditMode() === 'block', 'قيمة غير معروفة = الافتراضي (منع) — مش بتفتح بالغلط');
console.log(fail ? ('FAIL ' + fail + ' من ' + (pass + fail)) : ('كله نجح (' + pass + ')'));
process.exit(fail ? 1 : 0);
