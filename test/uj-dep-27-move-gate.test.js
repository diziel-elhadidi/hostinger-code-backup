'use strict';
// ============================================================================
// test/uj-dep-27-move-gate.test.js — UJ-DEP-27: بوابة «تحرك للتحميل» على السيرفر
//   كانت بتتحسب في الشاشة وبس (GET move-ready + إخفاء الزرار). أي حد بينادي الـAPI
//   مباشرة كان بيعدّي مرحلة ٥ بشروط ناقصة. القاعدة دلوقتي:
//     • الشروط من movegate.readiness() نفسها — مفيش شرط مكتوب مرتين.
//     • move_gate_since: أول تشغيل بيتكتب فيه تاريخ التشغيل؛ النقلات الأقدم بتحذير وتكمل.
//     • الاستثناء: دور مالي + سبب ٥ أحرف على الأقل → يعدّي ويتسجل ويظهر على الكارت.
//   node test/uj-dep-27-move-gate.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-mgate-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
let S = null;
try { S = require(path.join(ROOT, 'stages')); } catch (e) { console.log('✗ تحميل stages فشل: ' + e.message); process.exit(1); }

(async () => {
  ok(typeof S.moveGate === 'function' && typeof S.moveReadyOf === 'function' && typeof S.moveGateSince === 'function',
    '٠) البوابة مبنية كدوال مصدّرة (moveGate · moveReadyOf · moveGateSince)');

  const now = D.now();
  const today = (() => { try { return require(path.join(ROOT, 'dzday')).today(); } catch (e) { return new Date().toISOString().slice(0, 10); } })();
  const oldDay = new Date(Date.now() - 40 * 86400000).toISOString().slice(0, 10);
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('CL-G', 'عميل', 'عميل', 'نشط', now);
  const insOp = (code, extra) => {
    const o = Object.assign({ truck: 'TR-G', driver: 'DR-G', client_ok: null, created_at: now, status: 'جاري التنفيذ' }, extra || {});
    D.db.prepare('INSERT INTO offers(code,client,date,status,created_at) VALUES(?,?,?,?,?)').run('OF-' + code, 'CL-G', today, 'تم الاتفاق', now);
    D.db.prepare('INSERT INTO operations(code,offer,truck,driver,status,client_ok,start_date,created_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(code, 'OF-' + code, o.truck, o.driver, o.status, o.client_ok, today, o.created_at);
  };
  const U_ACC = { username: 'acc1', role: 'accountant' };
  const U_OPS = { username: 'ops1', role: 'operations' };

  // ١) أول تشغيل: الإعداد فاضي → بيتكتب فيه تاريخ التشغيل ويتخزن
  const since1 = S.moveGateSince(true);
  ok(/^\d{4}-\d{2}-\d{2}$/.test(String(since1)), '١) move_gate_since اتكتب بتاريخ التشغيل', since1);
  const since2 = S.moveGateSince(true);
  ok(since2 === since1, '١) مابيتغيرش بعد كده (مش تاريخ كل نداء)', since1 + '→' + since2);
  const stored = String((D.getSettings() || {}).move_gate_since || '');
  ok(stored === since1, '١) الإعداد متخزن في القاعدة', stored);

  // ٢) نقلة جديدة بشروط ناقصة → مرفوضة على السيرفر
  insOp('OP-NEW', { client_ok: null });
  let err = null;
  try { S.moveGate('OP-NEW', null, U_OPS, {}); } catch (e) { err = e; }
  ok(!!err && err.status === 400, '٢) نقلة جديدة من غير موافقة العميل بتترفض على السيرفر', err && err.message.slice(0, 80));
  ok(!!err && err.extra && err.extra.move_gate && err.extra.move_gate.blockers.length >= 1, '٢) الرفض بيرجّع الشروط الناقصة نفسها اللي الشاشة بتعرضها', err && err.extra && JSON.stringify((err.extra.move_gate.blockers || []).map((b) => b.key)));
  ok(!!err && /موافقة العميل/.test(err.message), '٢) الرسالة بتسمّي الشرط الناقص');

  // ٣) نفس النقلة باستثناء مالي + سبب → بتعدّي وبتتسجل
  const r3 = S.moveGate('OP-NEW', null, U_ACC, { move_gate_override: 'اتفقنا مع العميل على العربية بالتليفون' });
  ok(r3 && r3.overridden === true, '٣) الاستثناء بدور مالي + سبب بيعدّي', JSON.stringify(r3 && r3.overridden));
  const ov = S.moveGateOverrideOf('OP-NEW');
  ok(ov && ov.reason && /اتفقنا/.test(ov.reason) && ov.by === 'acc1', '٣) الاستثناء متسجل وبيظهر على كارت النقلة', JSON.stringify(ov));

  // ٤) نفس الاستثناء من دور مش مالي → مرفوض
  insOp('OP-NEW2', { client_ok: null });
  let err4 = null;
  try { S.moveGate('OP-NEW2', null, U_OPS, { move_gate_override: 'التشغيل عايز يحرك' }); } catch (e) { err4 = e; }
  ok(!!err4 && err4.status === 400, '٤) التشغيل مابيعدّيش بالاستثناء — دور مالي بس', err4 && err4.message.slice(0, 60));

  // ٥) سبب قصير → مرفوض حتى للدور المالي
  let err5 = null;
  try { S.moveGate('OP-NEW2', null, U_ACC, { move_gate_override: 'ok' }); } catch (e) { err5 = e; }
  ok(!!err5 && err5.status === 400, '٥) سبب أقل من ٥ أحرف مابيعدّيش');

  // ٦) نقلة قديمة (قبل move_gate_since) → تحذير في التدقيق وتكمل
  insOp('OP-OLD', { client_ok: null, created_at: oldDay + 'T09:00:00.000Z' });
  let err6 = null; let r6 = null;
  try { r6 = S.moveGate('OP-OLD', null, U_OPS, {}); } catch (e) { err6 = e; }
  ok(!err6 && r6 && r6.warned === true, '٦) النقلة القديمة بتكمل بتحذير مش بمنع', err6 && err6.message);
  const warn = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE entity='operations' AND code='OP-OLD' AND action='move_gate_warn'").get().c;
  ok(warn >= 1, '٦) التحذير متسجل في التدقيق', warn);

  // ٧) نقلة مكتملة الشروط → بتعدّي عادي
  insOp('OP-OK', { client_ok: 'موافق' });
  let err7 = null; let r7 = null;
  try { r7 = S.moveGate('OP-OK', null, U_OPS, {}); } catch (e) { err7 = e; }
  ok(!err7 && r7 && r7.can_move === true, '٧) الشروط لما تكتمل البوابة بتفتح', err7 && err7.message);

  // ٨) نفس الدالة اللي الشاشة بتقراها — مفيش شرط مكتوب مرتين
  const ready = S.moveReadyOf('OP-NEW2');
  ok(ready && Array.isArray(ready.conditions) && ready.conditions.some((c) => c.key === 'client'), '٨) moveReadyOf بيرجّع نفس الشروط (client/assign/accept/deposit)');
  const src = fs.readFileSync(path.join(ROOT, 'stages.js'), 'utf8');
  ok(/require\('\.\/movegate'\)\.readiness\(/.test(src), '٨) stages.js بيقرا الشروط من movegate.readiness نفسها');
  ok((src.match(/moveGate\(o\.code, null, u, b\)/g) || []).length === 2, '٨) البوابة متوصلة على مساري التسجيل (المكتب + السواق)');
  ok(/move_gate_override/.test(src) && /move_gate_warn/.test(src), '٨) الاستثناء والتحذير مسجلين في التدقيق');

  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
})();
