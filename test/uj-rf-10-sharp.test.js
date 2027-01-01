'use strict';
// uj-rf-10-sharp.test.js — UJ-RF-10 «مفتاح إيقاف البرنامج»: كل أرقام المكافأة ومفتاح التشغيل من الإعدادات،
// والإعداد بيوقف البرنامج فعلًا (enabled=false) وما بيرجعش أرقام من دماغه.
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
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
const c0 = R.rcfg();
ok(c0.enabled === true, 'البرنامج شغال افتراضيًا', c0);
ok(c0.payout === 'credit', 'طريقة الصرف الافتراضية رصيد دائن', c0.payout);
D.setSetting('rewards_enabled', false);
ok(R.rcfg().enabled === false, 'المفتاح بيوقف البرنامج (enabled=false)', R.rcfg().enabled);
D.setSetting('rewards_enabled', true);
D.setSetting('reward_referral_value', 150);
D.setSetting('reward_referee_value', 50);
D.setSetting('reward_cap_egp', 500);
D.setSetting('reward_expiry_days', 30);
const c1 = R.rcfg();
ok(c1.enabled === true && c1.referrer === 150 && c1.referee === 50, 'قيمة المُحيل والمُحال من الإعدادات', c1);
ok(c1.cap === 500 && c1.days === 30, 'والسقف والمدة من الإعدادات', [c1.cap, c1.days]);
ok(R.capAmount(900, c1.cap).amount === 500, 'والسقف من الإعداد بيتطبّق على المكافأة', R.capAmount(900, c1.cap));
D.setSetting('reward_payout_mode', 'discount');
ok(R.rcfg().payout === 'discount', 'وضع الصرف خصم لما الإعداد كده', R.rcfg().payout);
D.setSetting('reward_referral_value', 'abc');
ok(R.rcfg().referrer === 0, 'قيمة مش رقم = صفر مش NaN', R.rcfg().referrer);
done();
