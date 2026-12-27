'use strict';
// ============================================================================
// بند التأمين — UJ-IN-05: تجديد تلقائي (تجهيز وتنبيه آلي، والقرار بيد بشرية)
//   node test/uj-in-renewal.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-in-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const I = require(path.join(ROOT, 'insure'));
I.ensure();
const now = D.now();
const day = (n) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

D.db.prepare("INSERT INTO trucks(code,head_plate,type,status,insurance_policy_no,insurance_company,insurance_exp,insurance_amount_egp) VALUES(?,?,?,?,?,?,?,?)")
  .run('TR-1', 'ط ص ب 1234', 'تريلا', 'نشط', 'POL-OLD', 'شركة قديمة', day(10), 500000);
D.db.prepare("INSERT INTO trucks(code,head_plate,type,status,insurance_policy_no,insurance_company,insurance_exp,insurance_amount_egp) VALUES(?,?,?,?,?,?,?,?)")
  .run('TR-2', 'ط ص ب 5678', 'تريلا', 'نشط', 'POL-OK', 'شركة تانية', day(400), 500000);

// ---------- من غير مهلة مضبوطة: مفيش تجديد مخترع ----------
let due = I.renewalsDue();
ok(due.ok === false && due.code === 'NEED_SETTING', 'UJ-IN-05 · من غير مهلة في الإعدادات مفيش تجديد (مفيش رقم في الكود)', due.code);

// ---------- بمهلة ٣٠ يوم ----------
D.setSetting('insure_renew_lead_days', 30);
due = I.renewalsDue();
ok(due.ok === true && due.lead_days === 30, 'UJ-IN-05 · المهلة من الإعدادات', due.lead_days);
ok(due.rows.length === 1 && due.rows[0].unit_code === 'TR-1', 'UJ-IN-05 · الوحدة اللي وثيقتها هتنتهي جوه المهلة بس', JSON.stringify(due.rows.map((r) => r.unit_code)));
ok(due.rows[0].days_left <= 30, 'UJ-IN-05 · التقرير بيقول باقي كام يوم (السالب مسموح — تجديد متأخر حالة شرعية)', due.rows[0].days_left);

// ---------- التجهيز الدوري ----------
const sw = I.renewalSweep();
ok(sw.ok === true && sw.created === 1, 'UJ-IN-05 · دورة التجديد سجّلت صف تجديد للوحدة', JSON.stringify(sw));
const sw2 = I.renewalSweep();
ok(sw2.created === 0, 'UJ-IN-05 · الدورة التانية مابتكررش الصف');
const pend = I.renewalsList('pending');
ok(pend.length === 1 && pend[0].unit_code === 'TR-1' && pend[0].old_policy_no === 'POL-OLD', 'UJ-IN-05 · صف التجديد فيه الوثيقة القديمة وتاريخها', JSON.stringify(pend[0] && { u: pend[0].unit_code, p: pend[0].old_policy_no, e: pend[0].old_exp }));

// ---------- التجديد بيد بشرية ----------
const user = { username: 'ops_test', role: 'operations' };
let bad = null;
try { I.renew('trucks', 'TR-1', { policy_no: 'POL-NEW', company: 'شركة جديدة', exp: day(5) }, user); } catch (e) { bad = e; }
ok(bad && bad.status === 400, 'UJ-IN-05 · تاريخ جديد قبل القديم مرفوض', bad && bad.message);
bad = null;
try { I.renew('trucks', 'TR-1', { policy_no: '', company: 'شركة', exp: day(400) }, user); } catch (e) { bad = e; }
ok(bad && bad.status === 400, 'UJ-IN-05 · من غير رقم وثيقة مرفوض');
const okRenew = I.renew('trucks', 'TR-1', { policy_no: 'POL-NEW', company: 'شركة جديدة', exp: day(370), amount: 700000 }, user);
ok(okRenew.ok === true && okRenew.exp === day(370), 'UJ-IN-05 · التجديد اتقفل بالوثيقة الجديدة', JSON.stringify(okRenew));
const t = D.db.prepare('SELECT insurance_policy_no, insurance_company, insurance_exp, insurance_amount_egp FROM trucks WHERE code=?').get('TR-1');
ok(t.insurance_policy_no === 'POL-NEW' && t.insurance_company === 'شركة جديدة' && t.insurance_exp === day(370), 'UJ-IN-05 · بيانات الوحدة اتحدّثت بالوثيقة الجديدة');
ok(I.renewalsList('pending').length === 0, 'UJ-IN-05 · صف التجديد بقى «تم» ومش في المعلّق');
ok(I.renewalsDue().rows.length === 0, 'UJ-IN-05 · الوحدة خرجت من قايمة المستحق بعد التجديد');
const src = fs.readFileSync(path.join(ROOT, 'insure.js'), 'utf8');
ok(/insure_renew_lead_days/.test(src), 'UJ-IN-05 · المهلة إعداد مش رقم في الكود');
ok(!/charge|pay\(|invoice/i.test(src.slice(src.indexOf('UJ-IN-05'))), 'UJ-IN-05 · مفيش أي إجراء مالي تلقائي في مسار التجديد');

// ---------- تجديد متأخر: وثيقة منتهية (days_left سالب) لازم تظهر متأخرة مش تتجاهل ----------
D.db.prepare("INSERT INTO trucks(code,head_plate,type,status,insurance_policy_no,insurance_company,insurance_exp,insurance_amount_egp) VALUES(?,?,?,?,?,?,?,?)")
  .run('TR-3', 'ط ص ب 9999', 'تريلا', 'نشط', 'POL-EXP', 'شركة تالتة', day(-5), 400000);
const late = I.renewalsDue();
const lrow = late.rows.find((r) => r.unit_code === 'TR-3');
ok(!!lrow && lrow.days_left < 0 && lrow.expired === true, 'UJ-IN-05 · وثيقة منتهية: days_left سالب وexpired=true ومش متجاهلة', lrow && JSON.stringify({ d: lrow.days_left, e: lrow.expired }));
const lsw = I.renewalSweep();
ok(lsw.ok === true && lsw.created === 1, 'UJ-IN-05 · دورة التجديد بتجهّز صف للوثيقة المنتهية كمان', JSON.stringify(lsw));

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
