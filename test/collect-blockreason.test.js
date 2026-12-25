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

const r0 = C.blockReason('');
ok(r0 && r0.blocked === true && r0.code === 'NO_PARTY', 'مفيش حساب عميل => مقفول', JSON.stringify(r0));

// ---- collect.guard: مفيش حساب = مقفول، والفشل مقفول في كل الأوضاع ----
const guardThrow = (fn) => { try { fn(); return null; } catch (e) { return e; } };
let ge1 = guardThrow(() => C.guard('', { username: 'u' }, {}));
ok(!!ge1 && ge1.status === 400, 'guard: مفيش حساب عميل => مقفول 400', ge1 && ge1.message);
let ge2 = guardThrow(() => C.guard('CL-CLEAN', { username: 'u' }, {}));
ok(!ge2, 'guard: عميل نضيف => بيعدي', ge2 && ge2.message);

D.setSetting('collect', { service_stop_mode: 'block', service_stop_days: 30, service_stop_min_amount: 1, rate_window_months: 6 });
const old = new Date(Date.now() - 40 * 86400000).toISOString().slice(0, 10);
D.db.prepare("INSERT INTO invoices(invoice_no,op_code,party_code,party_name,issue_date,due_date,currency,subtotal,vat_rate,vat_amount,total,status,is_test,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
  .run('INV-BR-1', 'OP-BR-1', 'CL-BR', 'عميل متأخر', old, old, 'EGP', 5000, 14, 700, 5700, 'صادرة', 0, new Date().toISOString());

const r1 = C.blockReason('CL-BR');
ok(r1 && r1.blocked === true, 'عميل متأخر 40 يوم => مقفول', JSON.stringify(r1));
ok(r1 && r1.code === 'SUSPENDED' && /5,?700/.test(String(r1.why)), 'السبب فيه المبلغ المتأخر', r1 && r1.why);

const r2 = C.blockReason('CL-CLEAN');
ok(r2 && r2.blocked === false && r2.code === 'CLEAR', 'عميل مفيهوش متأخرات => مفتوح', JSON.stringify(r2));

D.setSetting('collect', { service_stop_mode: 'off', service_stop_days: 30, service_stop_min_amount: 1, rate_window_months: 6 });
const r3 = C.blockReason('CL-BR');
ok(r3 && r3.blocked === false && r3.code === 'OFF', 'الوضع off => مفتوح بطلب صريح', JSON.stringify(r3));

D.setSetting('collect', { service_stop_mode: 'block', service_stop_days: 30, service_stop_min_amount: 1, rate_window_months: 6 });
// جدول ناقص = «مفيش فواتير» فعلا => مفتوح. الفشل الحقيقي (عمود ناقص) => مقفول.
D.db.exec('ALTER TABLE invoices DROP COLUMN total');
const r4 = C.blockReason('CL-BR');
ok(r4 && r4.blocked === true, 'قراءة التحصيل فشلت (عمود ناقص) => مقفول (fail-closed)', JSON.stringify(r4));

D.setSetting('collect', { service_stop_mode: 'warn', service_stop_days: 30, service_stop_min_amount: 1, rate_window_months: 6 });
let ge3 = guardThrow(() => C.guard('CL-BR', { username: 'u' }, {}));
ok(!!ge3 && ge3.status === 400, 'guard: فشل قراءة => مقفول حتى في وضع warn', ge3 && ge3.message);
ok(!!ge3 && ge3.code === 'COLLECT_GUARD', 'guard: كود الخطأ معروف', ge3 && ge3.code);

const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
// 2026-12-25: برود بيسقط مقفول في وضع block (blocked: _cgMode === 'block') ويسجل credit_gate_error — مش بلع صامت.
ok(/blocked: _cgMode === 'block'/.test(SRV) && /credit_gate_error/.test(SRV), 'server.js بيسقط مقفول لو الدالة وقعت (في وضع block)');
// 2026-12-25: برود نزّل البوابة في prepodgate.check (fail_closed:true) بدل نداء supplierPayBlock مباشرة.
const PG = fs.readFileSync(path.join(ROOT, 'prepodgate.js'), 'utf8');
ok(/prepodgate'\)\.check\(_po, u\)/.test(SRV) && /fail_closed: true/.test(PG) && /supplierPayBlock/.test(PG), 'ونفس الحكاية لصرف المورد (prepodgate fail-closed)');

console.log(fail ? ('\nFAILED — ' + pass + '/' + (pass + fail)) : ('\nALL OK — ' + pass + ' فحص'));
process.exit(fail ? 1 : 0);
