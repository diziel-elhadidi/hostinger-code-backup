'use strict';
// test/credit-limit-portal-path.test.js — CREDIT-LIMIT-NOT-ON-PORTAL-PATH (٢٥ ديسمبر ٢٠٢٦)
//   العيب: بوابة حد الائتمان (collect.blockReason) كانت موصولة بـ POST /api/offers بس.
//   مسار طلب العميل من البوابة (POST /api/portal/requests) كان بينادي collect.guard بس،
//   وده حارس توقف الخدمة (تأخير/سوقف) مش حد الائتمان — فعميل عدّى حده يفتح طلب من بوابته.
//   الإصلاح: portalCreditGate على مسار البوابة، وبتحترم credit_gate_mode حرفيًا:
//     off = مفيش فحص · warn = سطر تدقيق والطلب بيعدي (الافتراضي) · block = منع بالسبب.
//   node test/credit-limit-portal-path.test.js
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.CLP_DIR || path.join(require('node:os').homedir(), '.dz-test-clp');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const PT = require('../portal');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db, now = D.now();

const party = D.insert('parties', { code: 'CL-CL', type: 'عميل مباشر', name: 'عميل حد الائتمان', status: 'نشط', approval: 'معتمد', credit_limit: 1000, credit_days: 30, created_at: now, is_test: 0 }, 'test');
const h = D.hashPw('Pw123456!');
const uid = Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run('cl_limit', 'عميل الحد', 'portal', party, h.salt, h.hash).lastInsertRowid);
const bossId = Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run('cl_boss', 'مالك', 'admin', null, h.salt, h.hash).lastInsertRowid);
const userOf = (id) => db.prepare('SELECT * FROM users WHERE id=?').get(id);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const setMode = async (m) => { D.setSetting('credit_gate_mode', m, 'test'); try { D.bump(); } catch (e) { } await wait(1100); };
const warns = () => { try { return db.prepare("SELECT count(*) c FROM audit WHERE action='credit_warn'").get().c; } catch (e) { return -1; } };
const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');

(async () => {
  ok(/portalCreditGate\(party\.code, u, b \|\| \{\}/.test(src), 'CREDIT-LIMIT-NOT-ON-PORTAL-PATH: البوابة متنادية على مسار طلب العميل (portal.js)', 'مش متنادية');

  ok(typeof PT.portalCreditGate === 'function', 'CREDIT-LIMIT-NOT-ON-PORTAL-PATH: بوابة الائتمان موجودة كدالة على البوابة');
  if (typeof PT.portalCreditGate !== 'function') { console.log('\ncredit-limit-portal-path: ' + pass + ' passed, ' + fail + ' failed'); process.exit(1); }

  await setMode('off');
  const before0 = warns();
  const off = PT.portalCreditGate(party, userOf(uid), {}, 2000);
  ok(off.mode === 'off' && off.blocked === false, 'CREDIT-LIMIT-NOT-ON-PORTAL-PATH: off — مفيش فحص خالص والطلب بيعدي', JSON.stringify(off));
  ok(warns() === before0, 'CREDIT-LIMIT-NOT-ON-PORTAL-PATH: off — مفيش سطر تدقيق', String(warns()));

  await setMode('warn');
  const beforeW = warns();
  const warn = PT.portalCreditGate(party, userOf(uid), {}, 2000);
  ok(warn.mode === 'warn' && warn.blocked === false, 'CREDIT-LIMIT-NOT-ON-PORTAL-PATH: warn — تحذير والطلب بيعدي (مش متوقف)', JSON.stringify(warn));
  ok(!!warn.why && /1,000|1000/.test(warn.why), 'CREDIT-LIMIT-NOT-ON-PORTAL-PATH: warn — السبب فيه الحد بالأرقام', String(warn.why).slice(0, 120));
  ok(warns() === beforeW + 1, 'CREDIT-LIMIT-NOT-ON-PORTAL-PATH: warn — سطر credit_warn اتكتب في التدقيق', beforeW + ' → ' + warns());

  await setMode('block');
  const block = PT.portalCreditGate(party, userOf(uid), {}, 2000);
  ok(block.mode === 'block' && block.blocked === true, 'CREDIT-LIMIT-NOT-ON-PORTAL-PATH: block — الطلب بيترفض على مسار البوابة', JSON.stringify(block));
  ok(/1,000|1000/.test(block.why || ''), 'CREDIT-LIMIT-NOT-ON-PORTAL-PATH: block — السبب فيه الحد والالتزام بالأرقام', String(block.why).slice(0, 140));

  const override = PT.portalCreditGate(party, userOf(bossId), { credit_override: 'استثناء إداري معتمد من المالك' }, 2000);
  ok(override.blocked === false, 'CREDIT-LIMIT-NOT-ON-PORTAL-PATH: block + مسؤول مالي بسبب مكتوب → بيعدي', JSON.stringify(override));
  const shortOverride = PT.portalCreditGate(party, userOf(bossId), { credit_override: 'خ' }, 2000);
  ok(shortOverride.blocked === true, 'CREDIT-LIMIT-NOT-ON-PORTAL-PATH: block + سبب قصير (أقل من ٥) → لسه مرفوض', JSON.stringify(shortOverride));

  const cash = PT.portalCreditGate(party, userOf(uid), { pay_terms: 'on_delivery' }, 2000);
  ok(cash.blocked === false, 'CREDIT-LIMIT-NOT-ON-PORTAL-PATH: بيع كاش/عند التسليم مش بيع بالأجل → مش بيتقفل', JSON.stringify(cash));

  console.log('\ncredit-limit-portal-path: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
