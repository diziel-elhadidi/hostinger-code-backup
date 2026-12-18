'use strict';
// test/641-expense-caps.test.js — بند ٦٤١: سقوف اعتماد المصروفات.
//   القاعدة: الحركة اللي عند/فوق سقف التأكيد (settings.money_confirm_threshold) بتحتاج تأكيد تاني من المالك/دور مالي،
//   والحساب البنكي الجديد كذلك، والاتنين مع بعض بياخدوا reason=both. ومين يقدر يأكّد: دور مالي معتمد، مش اللي طلب،
//   ومش اللي أكّد أول مرة.
// التشغيل: node test/641-expense-caps.test.js
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-641');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const MC = require('../moneyconfirm');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'spendgate.js'), 'utf8');

// ===== ١) السقف من الإعدادات =====
D.setSetting('money_confirm_threshold', 20000);
ok(MC.thresholdOf(D.getSettings()) === 20000, 'السقف بيتقرا من settings.money_confirm_threshold', MC.thresholdOf(D.getSettings()));
D.setSetting('money_confirm_threshold', '');
ok(MC.thresholdOf(D.getSettings()) === MC.DEFAULTS.threshold, 'من غير إعداد → الافتراضي ' + MC.DEFAULTS.threshold, MC.thresholdOf(D.getSettings()));
D.setSetting('money_confirm_threshold', 20000);

// ===== ٢) تحت السقف: مفيش تأكيد تاني =====
let r = MC.needsSecondConfirm({ amount: 19999, threshold: 20000, isNewAccount: false });
ok(r.needed === false, '١٩٬٩٩٩ تحت السقف → مفيش تأكيد تاني', r);

// ===== ٣) عند السقف بالظبط وفوقه: تأكيد تاني إجباري =====
r = MC.needsSecondConfirm({ amount: 20000, threshold: 20000, isNewAccount: false });
ok(r.needed === true && r.reason === 'above_threshold', 'عند السقف بالظبط → تأكيد تاني (السقف شامل)', r);
r = MC.needsSecondConfirm({ amount: 75000, threshold: 20000, isNewAccount: false });
ok(r.needed === true && r.reason === 'above_threshold', '٧٥٬٠٠٠ فوق السقف → تأكيد تاني', r);

// ===== ٤) حساب بنكي جديد =====
r = MC.needsSecondConfirm({ amount: 5000, threshold: 20000, isNewAccount: true });
ok(r.needed === true && r.reason === 'new_account', 'حساب جديد بمبلغ صغير → تأكيد تاني برضه', r);
r = MC.needsSecondConfirm({ amount: 50000, threshold: 20000, isNewAccount: true });
ok(r.needed === true && r.reason === 'both', 'حساب جديد + فوق السقف → both', r);

// ===== ٥) سقف صفر = تعطيل شرط المبلغ =====
r = MC.needsSecondConfirm({ amount: 999999, threshold: 0, isNewAccount: false });
ok(r.needed === false, 'سقف = ٠ → شرط المبلغ متوقف', r);
r = MC.needsSecondConfirm({ amount: 999999, threshold: 0, isNewAccount: true });
ok(r.needed === true && r.reason === 'new_account', 'وسقف ٠ مابيلغيش شرط الحساب الجديد', r);

// ===== ٦) مين يأكّد =====
ok(MC.mayConfirm({ confirmer: 'acc1', role: 'acc_mgr', requester: 'ops1', firstSigners: [] }).ok === true, 'دور مالي معتمد وشخص تاني → يقدر يأكّد');
ok(MC.mayConfirm({ confirmer: 'ops1', role: 'acc_mgr', requester: 'ops1', firstSigners: [] }).reason === 'same_as_requester', 'اللي طلب مايأكّدش بنفسه');
ok(MC.mayConfirm({ confirmer: 'acc1', role: 'acc_mgr', requester: 'ops1', firstSigners: ['acc1'] }).reason === 'same_as_signer', 'اللي أكّد أول مرة مايأكّدش تاني');
ok(MC.mayConfirm({ confirmer: 'x1', role: 'sales', requester: 'ops1', firstSigners: [] }).reason === 'role', 'دور مش مالي → مرفوض');
ok(MC.mayConfirm({ confirmer: '', role: 'acc_mgr', requester: 'ops1', firstSigners: [] }).reason === 'no_user', 'من غير مستخدم معروف → مرفوض');

// ===== ٧) البوابة موصولة بالمسار الفعلي =====
ok(/needsSecondConfirm|MC\.needsSecondConfirm|moneyconfirm/.test(SRC), 'spendgate.js بيستخدم قاعدة السقف من moneyconfirm (مصدر واحد)');
ok(/function check\(/.test(SRC) && /above_tier_ceiling/.test(SRC) && /سقف التأكيد/.test(SRC), 'spendgate.check بيفرّق بين فوق السقف وفوق سقف الشريحة العليا');

console.log('\n641: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
