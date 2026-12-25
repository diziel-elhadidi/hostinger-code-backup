'use strict';
// custodyack-swallowed-audit.test.js — CUSTODYACK-SWALLOWED-AUDIT
// إقرار العهدة كان بيرجّع نجاح وسطر التدقيق بيتبلع لو فشل. المطلوب: سطر تدقيق (مين · امتى · من أنهي جهاز)
// يتكتب جوه نفس الترانزاكشن قبل النجاح، ولو فشل الإقرار يفشل والصف مايتغيّرش (fail-closed).
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const { ST } = require(path.join(ROOT, 'statuses'));
const CA = require(path.join(ROOT, 'custodyack'));

CA.ensure();
const mkOp = (code) => {
  D.db.prepare("INSERT INTO operations(code,has_custody,load_arrived_at,custody_delegations,status) VALUES(?,?,?,?,'جاري التنفيذ')")
    .run(code, ST.YES, '2026-12-25T10:00:00Z', JSON.stringify([{ side: 'client', name: 'مفوّض الحسابات', delegate_user: 'acc1', status: 'accepted', active: true }]));
};
const ackOf = (code) => D.db.prepare('SELECT custody_client_ack FROM operations WHERE code=?').get(code).custody_client_ack;
const auditRows = (code) => D.db.prepare("SELECT * FROM audit WHERE code=? AND action='custody_client_ack'").all(code);

mkOp('OP-CA1');
const user = { username: 'acc1', role: 'accountant', name: 'مفوّض' };
const r = CA.clientAck({ op: 'OP-CA1', user, note: 'دفعت كاش', ip: '10.0.0.9' });
ok(r.ok === true, 'الإقرار بينجح', r.ok);
const rows = auditRows('OP-CA1');
ok(rows.length === 1, 'سطر تدقيق واحد اتكتب للإقرار', rows.length);
ok(rows[0] && rows[0].user === 'acc1', 'سطر التدقيق فيه مين أكّد', rows[0] && rows[0].user);
ok(rows[0] && /10\.0\.0\.9/.test(String(rows[0].detail || '')), 'وفيه الجهاز اللي أكّد منه', rows[0] && rows[0].detail);
ok(!!ackOf('OP-CA1'), 'والإقرار نفسه محفوظ على النقلة', ackOf('OP-CA1'));

// fail-closed: لو كتابة التدقيق فشلت، الإقرار يفشل والصف مايتغيّرش
mkOp('OP-CA2');
const realAudit = D.audit;
D.audit = () => { throw new Error('audit down'); };
let failed = null;
try { CA.clientAck({ op: 'OP-CA2', user, note: 'دفعت', ip: '10.0.0.10' }); } catch (e) { failed = e; }
D.audit = realAudit;
ok(!!failed, 'لو سطر التدقيق فشل: الإقرار بيرمي خطأ', failed && failed.message);
ok(ackOf('OP-CA2') === null, 'والصف رجع لحاله — مفيش إقرار بلا أثر (rollback)', ackOf('OP-CA2'));
ok(auditRows('OP-CA2').length === 0, 'ومفيش سطر تدقيق نصّ-نصّ', auditRows('OP-CA2').length);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
