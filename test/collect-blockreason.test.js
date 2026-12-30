'use strict';
// ============================================================================
// test/collect-blockreason.test.js — COLLECT-BLOCKREASON-MISSING
//   node test/collect-blockreason.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-blockreason-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}

const D = require(path.join(ROOT, 'db'));
const C = require(path.join(ROOT, 'collect'));
require(path.join(ROOT, 'invoices'));   // جدول invoices بيتعمل في ensure بتاع الموديول
ok(typeof C.blockReason === 'function', 'collect.blockReason موجودة (كانت ناقصة خالص)');

// ٢٥ ديسمبر ٢٠٢٦ (أمر main): blockReason رجعت عقدها الأصلي في برود (1f53202d) = **بوابة الائتمان**
// (creditCheck). الفرع كان حوّلها لفحص «إيقاف الخدمة» فبوابة الائتمان بقت ميتة على مسار العروض.
// فحص المتأخرات مكانه status()/guard() — والفحوص اللي تحت بتقيسه هناك.
const r0 = C.blockReason('');
ok(r0 && r0.blocked === false && r0.unknown === true, 'blockReason (ائتمان) من غير كود عميل: مفيش منع — المنع في guard()', JSON.stringify(r0));

// ---- collect.guard: مفيش حساب = مقفول، والفشل مقفول في كل الأوضاع ----
const guardThrow = (fn) => { try { fn(); return null; } catch (e) { return e; } };
let ge1 = guardThrow(() => C.guardOrThrow('', { username: 'u' }, {}));
ok(!!ge1 && ge1.status === 400, 'guard: مفيش حساب عميل => مقفول 400', ge1 && ge1.message);
let ge2 = guardThrow(() => C.guardOrThrow('CL-CLEAN', { username: 'u' }, {}));
ok(!ge2, 'guard: عميل نضيف => بيعدي', ge2 && ge2.message);

D.setSetting('collect', { service_stop_mode: 'block', service_stop_days: 30, service_stop_min_amount: 1, rate_window_months: 6 });
const old = new Date(Date.now() - 40 * 86400000).toISOString().slice(0, 10);
D.db.prepare("INSERT INTO invoices(invoice_no,op_code,party_code,party_name,issue_date,due_date,currency,subtotal,vat_rate,vat_amount,total,status,is_test,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
  .run('INV-BR-1', 'OP-BR-1', 'CL-BR', 'عميل متأخر', old, old, 'EGP', 5000, 14, 700, 5700, 'صادرة', 0, new Date().toISOString());

const me = (party) => ((C.status(party) || {}).clients || []).find((x) => String(x.party) === party) || null;
const m1 = me('CL-BR');
ok(m1 && m1.suspended === true, 'عميل متأخر 40 يوم => موقوف في status()', JSON.stringify(m1));
ok(m1 && /5,?700/.test(String(m1.overdue)), 'المتأخر محسوب في status() (٥٬٧٠٠)', m1 && m1.overdue);
let ge3 = guardThrow(() => C.guardOrThrow('CL-BR', { username: 'u' }, {}));
ok(!!ge3 && ge3.status === 400 && ge3.code === 'SERVICE_STOP', 'guard في وضع block: منع بكود SERVICE_STOP', ge3 && ge3.message);

ok(!me('CL-CLEAN'), 'عميل مفيهوش متأخرات => مش في قائمة الموقوفين', JSON.stringify(me('CL-CLEAN')));

D.setSetting('collect', { service_stop_mode: 'off', service_stop_days: 30, service_stop_min_amount: 1, rate_window_months: 6 });
const gOff = C.guard('CL-BR', { username: 'u' }, {});
ok(gOff && gOff.ok === true && gOff.why === 'OFF', 'الوضع off => الحارس مفتوح بطلب صريح', JSON.stringify(gOff));

D.setSetting('collect', { service_stop_mode: 'block', service_stop_days: 30, service_stop_min_amount: 1, rate_window_months: 6 });
// جدول ناقص = «مفيش فواتير» فعلا => مفتوح. الفشل الحقيقي (عمود ناقص) => مقفول.
D.db.exec('ALTER TABLE invoices DROP COLUMN total');
let ge4 = guardThrow(() => C.guardOrThrow('CL-BR', { username: 'u' }, {}));
ok(!!ge4 && ge4.code === 'COLLECT_UNAVAILABLE', 'قراءة التحصيل فشلت (عمود ناقص) => مقفول في وضع block (fail-closed)', ge4 && ge4.message);
   // اتغيّر بقرار محمد ٢٥ ديسمبر (ب): المنع زي ما هو، الكود والرسالة بيتفرّقوا عشان تبقى للموظف مش للعميل.

D.setSetting('collect', { service_stop_mode: 'warn', service_stop_days: 30, service_stop_min_amount: 1, rate_window_months: 6 });
let ge5 = guardThrow(() => C.guardOrThrow('CL-BR', { username: 'u' }, {}));
ok(!!ge5 && ge5.status === 409, 'guard: فشل قراءة => مقفول حتى في وضع warn', ge5 && ge5.message);   // اتغيّر بقرار محمد ٢٥ ديسمبر (ب): المنع زي ما هو، الكود والرسالة بيتفرّقوا عشان تبقى للموظف مش للعميل.
ok(!!ge5 && ge5.code === 'COLLECT_UNAVAILABLE', 'guard: كود الخطأ معروف', ge5 && ge5.code);   // اتغيّر بقرار محمد ٢٥ ديسمبر (ب): المنع زي ما هو، الكود والرسالة بيتفرّقوا عشان تبقى للموظف مش للعميل.

const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
// 2026-12-25: برود بيسقط مقفول في وضع block (blocked: _cgMode === 'block') ويسجل credit_gate_error — مش بلع صامت.
ok(/blocked: _cgMode === 'block'/.test(SRV) && /credit_gate_error/.test(SRV), 'server.js بيسقط مقفول لو الدالة وقعت (في وضع block)');
// 2026-12-25: برود نزّل البوابة في prepodgate.check (fail_closed:true) بدل نداء supplierPayBlock مباشرة.
const PG = fs.readFileSync(path.join(ROOT, 'prepodgate.js'), 'utf8');
ok(/prepodgate'\)\.check\(_po, u\)/.test(SRV) && /fail_closed: true/.test(PG) && /supplierPayBlock/.test(PG), 'ونفس الحكاية لصرف المورد (prepodgate fail-closed)');

console.log(fail ? ('\nFAILED — ' + pass + '/' + (pass + fail)) : ('\nALL OK — ' + pass + ' فحص'));
process.exit(fail ? 1 : 0);
