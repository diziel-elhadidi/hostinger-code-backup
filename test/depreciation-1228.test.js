'use strict';
// ============================================================================
// test/depreciation-1228.test.js
// قرار محمد ٢٨ ديسمبر ٢٠٢٦: الإهلاك في الدفتر — جدول أصول + قسط شهري ثابت + قيد شهري مربوط بالأصل
//   + يظهر في قائمة الدخل كمصروف، ومن غير ما يغيّر أي مبلغ مدفوع فعلاً. مصدر واحد للحساب.
//   node test/depreciation-1228.test.js
// ============================================================================
const path = require('node:path'); const fs = require('node:fs'); const os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-dep-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const D = require(path.join(ROOT, 'db'));
const DEP = require(path.join(ROOT, 'depreciation'));

// ١) أصل ١٢٬٠٠٠ على ١٢ شهر ⇒ ١٬٠٠٠ شهريًا
const a = DEP.addAsset({ code: 'FA-1', name: 'مقطورة', cost: 12000, salvage: 0, months: 12, start_month: '2026-01' }, { username: 'test' });
ok(a && a.code === 'FA-1', '(١) الأصل اتسجل', a && a.code);
ok(DEP.monthly(a) === 1000, '(١) القسط الشهري = ١٢٬٠٠٠ ÷ ١٢ = ١٬٠٠٠', DEP.monthly(a));
const sch = DEP.schedule(a);
ok(sch.length === 12 && sch[0].period === '2026-01' && sch[11].period === '2026-12', '(١) ١٢ قسط من ٢٠٢٦-٠١ لـ٢٠٢٦-١٢', { first: sch[0], last: sch[11] });
ok(r2(sch.reduce((s, x) => s + x.amount, 0)) === 12000, '(١) مجموع الجدول = ١٢٬٠٠٠ بالقرش', r2(sch.reduce((s, x) => s + x.amount, 0)));

// ٢) الترحيل الشهري: قيد لكل شهر، متوازن، ومربوط بالأصل
const jan = DEP.postMonth('2026-01', { username: 'test' });
ok(jan.length === 1 && jan[0].amount === 1000, '(٢) شهر ٢٠٢٦-٠١ اترحّل بقسط ١٬٠٠٠', jan);
const again = DEP.postMonth('2026-01', { username: 'test' });
ok(again.length === 0, '(٢) نفس الشهر مابيترحّلش مرتين (idempotent)', again);
const e1 = D.db.prepare("SELECT * FROM gl_entries WHERE ref=?").get('DEP-FA-1-2026-01');
const ls = D.db.prepare('SELECT * FROM gl_lines WHERE entry_id=?').all(e1.id);
const dr = r2(ls.reduce((s, l) => s + (+l.debit || 0), 0)), cr = r2(ls.reduce((s, l) => s + (+l.credit || 0), 0));
ok(dr === cr && dr === 1000, '(٢) القيد متوازن (مدين = دائن = ١٬٠٠٠)', { dr, cr });
ok(ls.some(l => l.account_code === DEP.ACC_EXP && +l.debit === 1000) && ls.some(l => l.account_code === DEP.ACC_DEP && +l.credit === 1000), '(٢) مدين مصروف الإهلاك / دائن مجمع الإهلاك', ls.map(l => l.account_code));
ok(String(e1.op_code || '') === '' && String(e1.ref).indexOf('FA-1') > 0, '(٢) القيد مربوط بالأصل', e1.ref);

// ٣) ١٢ شهر ⇒ الإجمالي = تكلفة الأصل
for (let m = 2; m <= 12; m++) DEP.postMonth('2026-' + String(m).padStart(2, '0'), { username: 'test' });
ok(DEP.totalFor('2026-01-01', '2026-12-31') === 12000, '(٣) ١٢ شهر ⇒ إجمالي الإهلاك = ١٢٬٠٠٠', DEP.totalFor('2026-01-01', '2026-12-31'));
ok(DEP.postMonth('2027-01', { username: 'test' }).length === 0, '(٣) بعد نهاية العمر مفيش قسط زيادة');

// ٤) يظهر في قائمة الدخل كمصروف
const ST = require(path.join(ROOT, 'statements'));
const inc = ST.incomeStatement(null, '2026-01-01', '2026-12-31', true);
const depRow = (inc.expenses || []).find(g => g.group === DEP.ACC_EXP);
ok(!!depRow && r2(depRow.amount) === 12000, '(٤) الإهلاك ظاهر في قائمة الدخل كمصروف ١٢٬٠٠٠', depRow);
ok(r2(inc.total_expenses) >= 12000, '(٤) إجمالي المصروفات في القائمة شايل الإهلاك', inc.total_expenses);

// ٥) ما بيغيّرش أي مبلغ مدفوع: مفيش حركة نقدية في القيد
ok(!ls.some(l => /النقدية|العملاء|الموردين/.test(String(l.account_code))), '(٥) القيد مابيلمسش النقدية ولا العملاء ولا الموردين', ls.map(l => l.account_code));

console.log('\n' + pass + ' ✓ · ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
