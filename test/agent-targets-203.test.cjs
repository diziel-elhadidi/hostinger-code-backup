'use strict';
// test/agent-targets-203.test.cjs — بند ٢٠٣ (FM-41): أهداف وعمولات وإحالات شبكة الوكلاء.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.AT_DIR || path.join(__dirname, '..', '.testdata-at203');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
const A = require('../agenttargets');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;

// وكيلين + شغل
db.prepare("INSERT INTO agents(code,name,status) VALUES('AG-001','وكيل أول','نشط')").run();
db.prepare("INSERT INTO agents(code,name,status) VALUES('AG-002','وكيل تاني','نشط')").run();
const P = A.thisPeriod();
// علاقة الوكيل بالعربيات ← ومنها الملاك والسواقين (نفس مصدر agent.js)
db.exec("CREATE TABLE IF NOT EXISTS truck_agents (truck TEXT, agent TEXT, status TEXT)");
db.exec("CREATE TABLE IF NOT EXISTS driver_links (truck TEXT, driver TEXT, status TEXT)");
const colsT = db.prepare('PRAGMA table_info(trucks)').all().map((c) => c.name);
const insT = (o) => { const use = Object.keys(o).filter((k) => colsT.includes(k)); if (use.length) db.prepare('INSERT INTO trucks(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => o[k])); };
insT({ code: 'TR-A1', supplier: 'SP-A1', status: 'متاحة' });
db.prepare("INSERT INTO truck_agents(truck,agent,status) VALUES('TR-A1','AG-001','نشط')").run();
db.prepare("INSERT INTO driver_links(truck,driver,status) VALUES('TR-A1','DR-A1','active')").run();
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-A1','مالك وكيل','مورد','نشط','معتمد')").run();
db.prepare("INSERT INTO drivers(code,name,status,approval) VALUES('DR-A1','سواق وكيل','نشط','معتمد')").run();
const insOp = (code, agent, value, status) => {
  const cols = db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
  const row = { code, status: status || 'تم التسليم', approval: 'معتمد', c_rate: value, tons: 1, qty_plan: 1, calc: 'للنقلة', c_cur: 'جنيه', start_date: P + '-10', delivery_date: P + '-12', driver: 'DR-A1', supplier: 'SP-A1' };
  const use = Object.keys(row).filter((k) => cols.includes(k));
  db.prepare('INSERT INTO operations(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k]));
};
insOp('OP-A1', 'AG-001', 10000);
insOp('OP-A2', 'AG-001', 15000);
insOp('OP-A3', 'AG-002', 5000);   // نفس السواق/المورد ⇒ بيتحسب لـAG-001 (الربط هو المصدر، مش عمود نصي)
insOp('OP-A4', 'AG-001', 9000, 'ملغاة');          // ملغاة: ما تتحسبش

// ---- ١) ضبط الهدف ----
let e = null; try { A.setTarget({ agentCode: 'AG-999', period: P, targetOps: 5, targetValue: 100000, commissionPct: 2, user: { username: 'adm' } }); } catch (x) { e = x; }
ok(e && e.status === 404, 'وكيل غير موجود → 404');
e = null; try { A.setTarget({ agentCode: 'AG-001', period: '2026-13', targetOps: 5, targetValue: 1, commissionPct: 2, user: { username: 'adm' } }); } catch (x) { e = x; }
ok(e && e.status === 400, 'شهر غلط → 400');
e = null; try { A.setTarget({ agentCode: 'AG-001', period: P, targetOps: 5, targetValue: 1, commissionPct: 80, user: { username: 'adm' } }); } catch (x) { e = x; }
ok(e && e.status === 400, 'عمولة ٨٠٪ → مرفوضة');
const t = A.setTarget({ agentCode: 'AG-001', period: P, targetOps: 4, targetValue: 40000, commissionPct: 2.5, note: 'هدف الشهر', user: { username: 'adm', name: 'admin' } });
ok(t.ok && t.commission_pct === 2.5, 'الهدف اتضبط', JSON.stringify(t));

// ---- ٢) الحساب ----
const rows = A.progress(P);
const a1 = rows.find((x) => x.agent_code === 'AG-001'), a2 = rows.find((x) => x.agent_code === 'AG-002');
ok(!!a1 && !!a2, 'التقرير فيه الوكيلين');
ok(a1.achieved_ops === 3, 'نقلات AG-001 المحققة = ٣ (الملغاة مش محسوبة)', String(a1 && a1.achieved_ops));
ok(a1.achieved_value > 0, 'قيمة AG-001 محسوبة من الشغل الفعلي (>٠)', String(a1 && a1.achieved_value));
ok(a1.commission_due === Math.round(a1.achieved_value * 0.025 * 100) / 100, 'العمولة = القيمة × ٢.٥٪ بالظبط', String(a1 && a1.commission_due));
ok(a1.ops_pct === 75, 'إنجاز عدد النقلات = ٧٥٪ من هدف ٤', String(a1 && a1.ops_pct));
ok(a1.value_pct > 0, 'إنجاز القيمة محسوب (٪)', String(a1 && a1.value_pct));
ok(a2.has_target === false && a2.achieved_ops === 0, 'وكيل من غير شغل/هدف: صفر ومفيش هدف', JSON.stringify({ has: a2.has_target, ops: a2.achieved_ops }));

// ---- ٣) الإحالات ----
const rows2 = A.progress(P); const a1b = rows2.find((x) => x.agent_code === 'AG-001');
ok(a1b.referrals.drivers === 1 && a1b.referrals.parties === 1, 'إحالات الوكيل (سواق + مالك) من جداول الربط', JSON.stringify(a1b.referrals));

// ---- ٤) الصلاحيات ----
(async () => {
  const mk = (u, method, p, body, url) => { let sent = null; return { ctx: { req: { url: url || '/api/agent-targets' }, res: {}, p, method, u, send: (r, c, b) => { sent = { c, b }; }, readBody: async () => body || {}, forbid: (m) => Object.assign(new Error(m || 'forbidden'), { status: 403 }), bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) }, out: () => sent }; };
  let x = mk({ id: 9, username: 'ops1', role: 'operations' }, 'GET', ['agent-targets']);
  let code = 0; try { await A.route(x.ctx); } catch (err) { code = err.status; }
  ok(code === 403, 'الأوبريشن ممنوع من شاشة أهداف الوكلاء', String(code));
  x = mk({ id: 5, username: 'sales1', role: 'sales' }, 'GET', ['agent-targets']);
  await A.route(x.ctx);
  ok(x.out() && x.out().c === 200 && Array.isArray(x.out().b.rows), 'السيلز بيشوف التقرير');
  x = mk({ id: 5, username: 'sales1', role: 'sales' }, 'POST', ['agent-targets'], { agent_code: 'AG-001', period: P, target_ops: 9 });
  code = 0; try { await A.route(x.ctx); } catch (err) { code = err.status; }
  ok(code === 403, 'السيلز ما يضبطش هدف (للمدير/التنفيذي/مدير المبيعات)', String(code));
  x = mk({ id: 2, username: 'sm', role: 'sales_mgr' }, 'POST', ['agent-targets'], { agent_code: 'AG-001', period: P, target_ops: 6, target_value: 50000, commission_pct: 3 });
  await A.route(x.ctx);
  ok(x.out() && x.out().c === 200 && x.out().b.target_ops === 6, 'مدير المبيعات بيضبط الهدف');
  console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
