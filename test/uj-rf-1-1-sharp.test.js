'use strict';
// uj-rf-1-1-sharp.test.js — UJ-RF-1.1 «مين يشوف كودي واللي جبتهم»: صاحب الكود بيشوف كوده وحساباته المُحالة ببيانات مقنّعة (اسم وتليفون) وإجماليات.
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
const R = require(path.join(ROOT, 'referral'));
R.ensure();
const mkUser = (username, extra) => { const cols = Object.assign({ username, name: username, role: 'client', active: 1 }, extra || {}); const k = Object.keys(cols), v = k.map((x) => cols[x]); return Number(D.db.prepare('INSERT INTO users (' + k.join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...v).lastInsertRowid); };
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
const owner = mkUser('rf11-owner', { name: 'صاحب الكود', phone: '01001112223', party: 'P1' });
const kid = mkUser('rf11-kid', { name: 'محمد أحمد علي', phone: '01009998887', referrer_user: owner });
const v = R.myView(owner, 'https://diziel.app');
ok(v && typeof v.code === 'string' && v.code.length > 3, 'صاحب الحساب بيشوف كوده', v && v.code);
ok(v.brought === 1, 'وبيشوف عدد اللي جابهم = ١', v.brought);
ok(v.accounts && v.accounts.length === 1, 'وقايمة الحسابات فيها الحساب المُحال', v.accounts && v.accounts.length);
const a0 = v.accounts[0];
ok(a0.phone !== '01009998887' && /[*•]/.test(String(a0.phone)), 'التليفون مقنّع مش كامل', a0.phone);
ok(a0.name === 'محمد أحمد', 'والاسم مقنّع (أول كلمتين بس من ثلاث)', a0.name);
ok(typeof a0.reward_count === 'number' && typeof a0.closed_trips === 'number', 'وفيه عدّاد المكافآت والرحلات المقفولة');
ok(v.rewards && typeof v.rewards.value === 'number' && typeof v.rewards.eligible === 'number', 'وفيه إجمالي المكافآت المستحقة والمدفوعة');
ok(typeof v.rule === 'string' && /رحلة/.test(v.rule), 'وفيه القاعدة مكتوبة للعميل');
ok(R.myView(999999) === null, 'حساب مش موجود = null');
done();
