'use strict';
// uj-rf-7-sharp.test.js — UJ-RF-7 «منع التحايل» في برنامج الإحالة.
// السلوك المطلوب: حساب بيحيل نفسه، أو الإحالة بتيليفون/إيميل متكرر، أو دايرة إحالة مقفولة —
// كلها بتتكشف وتتسجل بسبب واضح، والمكافأة بتتحجب. الإحالة السليمة (بيانات مختلفة) ما بتتعلّمش.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-rf7-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const R = require(path.join(ROOT, 'referral'));

ok(typeof R.fraudReason === 'function', 'فيه كاشف تحايل صريح (fraudReason)', typeof R.fraudReason);
ok(typeof R.fraudScan === 'function', 'وفيه مسح شامل (fraudScan)', typeof R.fraudScan);

// ١) حساب بيحيل نفسه
ok(R.fraudReason({ id: 5, referrer_user: 5 }) === 'self', 'حساب بيحيل نفسه = self', R.fraudReason({ id: 5, referrer_user: 5 }));
// ٢) نفس التليفون
ok(R.fraudReason({ id: 5, referrer_user: 9, phone: '0100 111 2222', username: 'a' }, { id: 9, phone: '01001112222', username: 'b' }) === 'same_phone', 'نفس التليفون = same_phone');
// ٣) نفس الإيميل
ok(R.fraudReason({ id: 5, referrer_user: 9, email: 'X@Y.com', username: 'a' }, { id: 9, email: 'x@y.com', username: 'b' }) === 'same_email', 'نفس الإيميل = same_email');
// ٤) دايرة مقفولة (المُحيل نفسه محال بواسطة اللي إحاله)
ok(R.fraudReason({ id: 5, referrer_user: 9, username: 'a' }, { id: 9, referrer_user: 5, username: 'b' }) === 'cycle', 'دايرة إحالة = cycle');
// ٥) الإحالة السليمة ما بتتعلّمش
ok(R.fraudReason({ id: 5, referrer_user: 9, phone: '01000000001', email: 'a@x.com', username: 'a' }, { id: 9, phone: '01000000002', email: 'b@x.com', username: 'b' }) === null, 'إحالة سليمة = null');
// ٦) اللي ملهوش مُحيل ما بيتحسبش تحايل
ok(R.fraudReason({ id: 5, referrer_user: null }) === null, 'من غير مُحيل = null');

// ٧) المسح بيرجّع القايمة والقاعدة المكتوبة (مش بيسيب الحساب مفتوح ولا بيقفل حد لوحده)
const scan = R.fraudScan();
ok(scan && Array.isArray(scan.flagged), 'المسح بيرجّع flagged[]', scan && typeof scan);
ok(scan && typeof scan.rule === 'string' && scan.rule.length > 10, 'المسح بيعلن القاعدة (الحساب ما بيتقفلش، المكافأة بتتحجب)');
ok(scan && scan.blocked_rewards && typeof scan.blocked_rewards.count === 'number', 'وبيرجّع عدد المكافآت المحجوبة');

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
