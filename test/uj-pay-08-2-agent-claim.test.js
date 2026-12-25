'use strict';
// test/uj-pay-08-2-agent-claim.test.js — UJ-PAY-08-2 (مطالبة الوكيل) — إثبات اللي موجود
//   المطلوب: «المعتمد خصمه على الوكيل» — مطالبة النزاع على الوكيل بتتقيد في الدفتر **بانتظار اعتماد**
//   محاسب، وبطرف الحادث نفسه (وكيل/مالك/مورد/عميل) — مش خصم تلقائي.
//   node test/uj-pay-08-2-agent-claim.test.js
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.P082_DIR || path.join(require('node:os').homedir(), '.dz-test-p082');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const CL = require('../claims'); const M = require('../meta');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
const u = { username: 'tester', role: 'accountant' };
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const nf = (m) => Object.assign(new Error(m), { status: 404 });
const post = (code, b) => { try { return { ok: true, v: CL.postClaim(code, u, b, bad, nf) }; } catch (e) { return { ok: false, msg: String(e.message || e) }; } };

const types = (() => { try { const L = (D.getSettings().lists || {}).ledger_types; if (Array.isArray(L) && L.length) return L; } catch (e) { } try { return (M.FIXED && M.FIXED.ledger_types) || []; } catch (e) { return []; } })();
const T = types[0];
ok(!!T, 'UJ-PAY-08-2: فيه أنواع حركة دفتر معرّفة', JSON.stringify(types).slice(0, 120));

db.prepare("INSERT INTO parties(code,type,name,status,approval) VALUES(?,?,?,?,?)").run('AG-82', 'وكيل', 'وكيل المطالبة', 'نشط', 'معتمد');
db.prepare("INSERT INTO incidents(code,date,type,status,title,party,details,claim) VALUES(?,?,?,?,?,?,?,?)").run('INC-82', '2026-12-19', 'نزاع مالي', 'مفتوح', 'خصم على الوكيل', 'AG-82', 'غرامة تأخير', 800);
db.prepare("INSERT INTO incidents(code,date,type,status,title,details,claim) VALUES(?,?,?,?,?,?,?)").run('INC-82B', '2026-12-19', 'نزاع مالي', 'مفتوح', 'بدون طرف', 'بدون طرف', 100);

const r = post('INC-82', { type: T });
ok(r.ok === true, 'UJ-PAY-08-2: مطالبة على الوكيل بتتقيد في الدفتر', JSON.stringify(r).slice(0, 200));
const lg = r.ok ? db.prepare('SELECT * FROM ledger WHERE code=?').get(r.v.ledger) : null;
ok(!!lg && lg.party === 'AG-82', 'UJ-PAY-08-2: القيد على طرف الحادث (الوكيل) نفسه', JSON.stringify(lg && lg.party));
ok(!!lg && Number(lg.net) === 800, 'UJ-PAY-08-2: القيد بمبلغ المطالبة', JSON.stringify(lg && lg.net));
ok(!!lg && lg.review === 'بانتظار الاعتماد', 'UJ-PAY-08-2: القيد بانتظار اعتماد محاسب — مش خصم تلقائي', JSON.stringify(lg && lg.review));

const again = post('INC-82', { type: T });
ok(again.ok === false, 'UJ-PAY-08-2: نفس المطالبة ما تتقيدش مرتين', String(again.msg || '').slice(0, 120));

const noParty = post('INC-82B', { type: T });
ok(noParty.ok === false && /طرف/.test(String(noParty.msg || '')), 'UJ-PAY-08-2: حادث من غير طرف → مرفوض', String(noParty.msg || '').slice(0, 120));

db.prepare("INSERT INTO incidents(code,date,type,status,title,party,details,claim) VALUES(?,?,?,?,?,?,?,?)").run('INC-82C', '2026-12-19', 'نزاع مالي', 'مفتوح', 'نوع غلط', 'AG-82', 'تفاصيل', 100);
const badType = post('INC-82C', { type: 'نوع مخترع' });
ok(badType.ok === false && /نوع الحركة غير معروف/.test(String(badType.msg || '')), 'UJ-PAY-08-2: نوع حركة مش من القايمة → مرفوض', String(badType.msg || '').slice(0, 120));

console.log('\nuj-pay-08-2: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
