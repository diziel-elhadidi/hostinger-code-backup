'use strict';
// ============================================================================
// P40 · UJ-VENDOR-19 (ذاكرة ديزل — صف 1756) · دور وشاشة شركة التأمين
//   الشركة بتشوف النقلات المؤمَّن عليها عندها والمطالبات المسجلة عليها — قراءة بس.
//   ١) الشركة بتشوف عربيتها المؤمَّنة ونقلتها  ٢) مطالباتها بس
//   ٣) شركة تانية ما تشوفش حاجة غير بتاعتها  ٤) حساب من غير ربط الدور ⇒ ٤٠٣
//   ٥) طرف مش شركة تأمين ⇒ ٤٠٣            ٦) طرف مش موجود ⇒ ٤٠٤
//   ٧) الموظف بيشوف الكل                   ٨) أي كتابة ⇒ ٤٠٥
//   node test/INSURER-PORTAL.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('insportal');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const IP = require(path.join(ROOT, 'insurerportal'));
const CS = require(path.join(ROOT, 'claimstore'));
CS.ensure();

D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('INS-A','شركة الأمان','شركة تأمين','نشط','معتمد')").run();
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('INS-B','شركة النيل','شركة تأمين','نشط','معتمد')").run();
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SUP-X','مزود عادي','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO trucks(code,head_plate,status,insurance_company,insurance_policy_no,insurance_amount_egp) VALUES('TR-IA','IA-1','متاحة','شركة الأمان','POL-A',500000)").run();
D.db.prepare("INSERT INTO trucks(code,head_plate,status,insurance_company,insurance_policy_no) VALUES('TR-IB','IB-1','متاحة','شركة النيل','POL-B')").run();
let opsOk = true;
try {
  D.db.prepare("INSERT INTO operations(code,status,truck,client) VALUES('OP-IA1','في الطريق','TR-IA','CL-1')").run();
  D.db.prepare("INSERT INTO operations(code,status,truck,client) VALUES('OP-IB1','في الطريق','TR-IB','CL-2')").run();
} catch (e) { opsOk = false; console.log('(تنبيه) صف النقلة مش اتكتب: ' + (e && e.message)); }

D.db.prepare("INSERT INTO claims(code,incident,amount,insurer,status) VALUES('CLM-A1','OP-IA1',12000,'شركة الأمان','مفتوحة')").run();
D.db.prepare("INSERT INTO claims(code,incident,amount,insurer,status) VALUES('CLM-B1','OP-IB1',9000,'شركة النيل','مفتوحة')").run();

// ربط الأدوار: ٧١ شركة الأمان · ٧٢ شركة النيل · ٧٣ مزود عادي · ٧٤ من غير ربط
D.db.prepare("INSERT INTO account_role_links(user_id,party,role,set_by,at) VALUES(71,'INS-A','insurer','qa','2026-12-31')").run();
D.db.prepare("INSERT INTO account_role_links(user_id,party,role,set_by,at) VALUES(72,'INS-B','insurer','qa','2026-12-31')").run();
D.db.prepare("INSERT INTO account_role_links(user_id,party,role,set_by,at) VALUES(73,'SUP-X','insurer','qa','2026-12-31')").run();

const A = { id: 71, role: 'portal', party: 'INS-A', username: 'ins.a' };
const B = { id: 72, role: 'portal', party: 'INS-B', username: 'ins.b' };
const X = { id: 73, role: 'portal', party: 'SUP-X', username: 'sup.x' };
const NOLINK = { id: 74, role: 'portal', party: 'INS-A', username: 'ins.none' };
const STAFF = { id: 1, role: 'operations', username: 'qa.ops' };
const status = (fn) => { try { fn(); return 200; } catch (e) { return e.status; } };

(async () => {
  try {
    const sa = IP.screen(A);
    ok(sa.trips.some((t) => t.trip === 'OP-IA1') || (opsOk === false && sa.trips.some((t) => t.unit === 'TR-IA')), '١) شركة الأمان بتشوف عربيتها المؤمَّنة ونقلتها', JSON.stringify(sa.trips[0] || {}));
    ok(sa.claims.length === 1 && sa.claims[0].code === 'CLM-A1', '٢) مطالباتها بس', String(sa.claims.length));

    const sb = IP.screen(B);
    ok(!sb.trips.some((t) => t.unit === 'TR-IA') && sb.claims.every((c) => c.code !== 'CLM-A1'), '٣) شركة النيل ما تشوفش مطالبات الأمان', JSON.stringify(sb.claims.map((c) => c.code)));

    ok(status(() => IP.screen(NOLINK)) === 403, '٤) حساب من غير ربط الدور ⇒ ٤٠٣');
    ok(status(() => IP.screen(X)) === 403, '٥) طرف مش شركة تأمين ⇒ ٤٠٣');
    ok(status(() => IP.screen({ id: 75, role: 'portal', party: 'NOPE', username: 'n' })) === 403 || status(() => IP.screen({ id: 75, role: 'portal', party: 'NOPE', username: 'n' })) === 404, '٦) طرف مش موجود ⇒ ٤٠٣/٤٠٤');

    const ss = IP.screen(STAFF);
    ok(ss.claims.length >= 2 && ss.insurer.code === null, '٧) الموظف بيشوف الكل', String(ss.claims.length));

    let code = 0;
    try { await IP.route({ p: ['insurer', 'portal'], method: 'POST', u: A, send: () => { }, res: {}, req: {} }); } catch (e) { code = e.status; }
    ok(code === 405, '٨) أي كتابة على شاشة الشركة ⇒ ٤٠٥', String(code));
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT INSURER-PORTAL pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
