'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');
const D = require('./_drill').mk('llmethod');   // 2026-12-19: نفس قاعدة الدريل — يشتغل في الـCI كمان
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
fs.rmSync(D, { recursive: true, force: true });
fs.mkdirSync(D, { recursive: true });
fs.writeFileSync(path.join(D, '.drill'), '');
// 2026-12-18 (أمر main): لو مفيش قاعدة مصدر (زي الـCI) — skip واضح بدل ENOENT.
const SRC_DB = process.env.DZ_SRC_DB || path.join(ROOT, '..', 'ops-data', 'app.db');   // 2026-12-19: مسار الـCI
if (!fs.existsSync(SRC_DB)) { console.error('FAIL: مفيش قاعدة مصدر — ' + SRC_DB + ' — التيست مامتحنش حاجة، والعدّاد الأخضر الكاذب ممنوع (٢٠ ديسمبر ٢٠٢٦). لو التخطّي مقصود في بيئة معينة، حدّد DIZIEL_ALLOW_SKIP=1 صراحةً.'); process.exit(process.env.DIZIEL_ALLOW_SKIP === '1' ? 0 : 1); }
fs.copyFileSync(SRC_DB, path.join(D, 'app.db'));
process.env.DATA_DIR = D;
const LL = require(path.join(ROOT, 'loginlock'));
const DB = require(path.join(ROOT, 'db'));
let u = DB.db.prepare("SELECT id FROM users WHERE username='svc-probe-x'").get();
if (!u) { DB.db.prepare("INSERT INTO users(username,name,role,active,salt,hash,is_test) VALUES('svc-probe-x','probe','operations',1,'s','h',1)").run(); u = DB.db.prepare("SELECT id FROM users WHERE username='svc-probe-x'").get(); }
const key = 'u' + u.id;
const ip = '10.9.9.9';
const T0 = Date.now();
for (let i = 0; i < 12; i++) LL.noteFailAccount(DB, key, ip, T0 + i * 1000);
const asPw = LL.passwordBlocked(DB, key, ip, { method: 'password' });
ok('svc-name with password is locked', asPw.blocked === true, JSON.stringify(asPw));
const asSvc = LL.passwordBlocked(DB, key, ip, { method: 'service_token' });
ok('same account with service token is exempt', asSvc.blocked === false && asSvc.reason === 'service_exempt', JSON.stringify(asSvc));
const asAgent = LL.passwordBlocked(DB, key, ip, { method: 'agent_token' });
ok('agent token exempt', asAgent.blocked === false, JSON.stringify(asAgent));
const noMethod = LL.passwordBlocked(DB, key, ip, {});
ok('no method means locked (safe default)', noMethod.blocked === true, JSON.stringify(noMethod));
fs.rmSync(D, { recursive: true, force: true });
console.log('auth-method: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
