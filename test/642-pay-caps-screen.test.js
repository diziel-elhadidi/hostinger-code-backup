'use strict';
// test/642-pay-caps-screen.test.js — بند ٦٤٢: سقوف حسابات التحصيل (يومي/شهري) + تعديلها من الشاشة.
//   السلوك المطلوب: الحساب اللي استهلاكه الشهري + المبلغ الجديد يعدّي السقف بيتخطاه الاختيار (pick)،
//   وتعديل السقف من نفس مسار الشاشة (saveAccount) بيتطبق فورًا على الاختيار وعلى أرقام الشاشة.
// التشغيل: node test/642-pay-caps-screen.test.js
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-642');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PT = require('../paytransfer');
// 2026-12-21: app.js في public/ — التيست كان بيقرا من الجذر فكان بيفشل ENOENT دايمًا
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

PT.ensure();
const CH = PT.channels()[0];
const now = new Date();
const MONTH_KEY = now.getUTCFullYear() + '-' + String(now.getUTCMonth() + 1).padStart(2, '0');
const TODAY = now.toISOString().slice(0, 10);
const admin = { username: 't642-admin', role: 'admin' };
const bad = (m) => Object.assign(new Error(m), { status: 400 });

// حساب تحصيل: سقف شهري ٥٠٠٠ ومستهلك ٤٨٠٠
const id = PT.saveAccount(admin, { channel: CH, holder: 'ديزل', bank: 'بنك اختبار', account_no: '123456', active: true, daily_limit: 1000, monthly_limit: 5000 }, bad).accounts
  ? null : null;
const accId = D.db.prepare('SELECT id FROM pay_transfer_accounts ORDER BY id DESC LIMIT 1').get().id;
D.db.prepare('UPDATE pay_transfer_accounts SET used_month=?, used_month_key=?, used_today=0, used_today_date=? WHERE id=?').run(4800, MONTH_KEY, TODAY, accId);

// ===== ١) جوّه السقف: الحساب بيتعرض ويُختار =====
let n = PT.numbers().find((a) => a.id === accId);
ok(!!n && Number(n.monthly_limit) === 5000, 'الشاشة بتقرا السقف الشهري من الحساب', n && n.monthly_limit);
ok(!!n && Number(n.used_month_now) === 4800, 'وبتعرض المستهلك الشهري', n && n.used_month_now);
ok(!!n && n.room === true, 'وعند ٤٨٠٠ من ٥٠٠٠ لسه فيه متاح', n && n.room);
let p = PT.pick(CH, 100);
ok(!!p && Number(p.id) === Number(accId), 'مبلغ ١٠٠ جوّه السقف → الحساب بيتختار', p && p.id);
p = PT.pick(CH, 300);
ok(p === null, 'مبلغ ٣٠٠ كان هيعدّي ٥٠٠٠ → الحساب بيتخطى (٤٨٠٠+٣٠٠)', p);

// ===== ٢) تعديل السقف من الشاشة (نفس مسار الحفظ) =====
PT.saveAccount(admin, { id: accId, channel: CH, holder: 'ديزل', bank: 'بنك اختبار', account_no: '123456', active: true, daily_limit: 1000, monthly_limit: 6000 }, bad);
n = PT.numbers().find((a) => a.id === accId);
ok(Number(n.monthly_limit) === 6000, 'السقف الشهري اتعدل لـ٦٠٠٠ من مسار الحفظ', n.monthly_limit);
p = PT.pick(CH, 300);
ok(!!p && Number(p.id) === Number(accId), 'بعد رفع السقف ٣٠٠ بيعدّي (٤٨٠٠+٣٠٠ ≤ ٦٠٠٠)', p && p.id);
p = PT.pick(CH, 1300);
ok(p === null, 'و١٣٠٠ لسه فوق السقف → يتخطى', p);

// ===== ٣) السقف اليومي بيشتغل كمان =====
D.db.prepare('UPDATE pay_transfer_accounts SET used_today=950 WHERE id=?').run(accId);
n = PT.numbers().find((a) => a.id === accId);
ok(Number(n.used_today_now) === 950 && n.room === true, 'المستهلك اليوم ٩٥٠ من ١٠٠٠', n && n.used_today_now);
p = PT.pick(CH, 60);
ok(p === null, '٦٠ فوق السقف اليومي (٩٥٠+٦٠ > ١٠٠٠) → يتخطى', p);
p = PT.pick(CH, 40);
ok(!!p, 'و٤٠ بيعدّي', p && p.id);

// ===== ٤) الشاشة موجودة ومربوطة بالمسار الفعلي =====
ok(/function pagePayAccounts/.test(APP), 'الشاشة موجودة في app.js (pagePayAccounts)');
ok(/payaccounts/.test(APP), 'ومضافة في قائمة التنقل (payaccounts)');
ok(/api\('pay\/transfer-accounts'/.test(APP), 'وبتنادي نفس مسار الـAPI بتاع حسابات التحصيل');
ok(/monthly_limit/.test(APP) && /daily_limit/.test(APP), 'وفيها حقول السقف اليومي والشهري للتعديل');

console.log('\n642: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
