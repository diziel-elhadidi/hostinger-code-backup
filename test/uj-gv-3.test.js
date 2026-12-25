'use strict';
// uj-gv-3.test.js — UJ-GV-3 «توزيع الأرباح» (WP-27)
// التوزيع من حصص الشركاء المسجّلة، والمجموع بيطلع بالظبط = المبلغ، ومفيش توزيع على حصص مش ١٠٠٪.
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
const S = require(path.join(ROOT, 'partnershares'));
const P = require(path.join(ROOT, 'profitdist'));
const admin = { username: 'boss', role: 'admin' }, ops = { username: 'ops1', role: 'operations' };
const bad = (fn) => { try { fn(); return null; } catch (e) { return e; } };

let noShares = bad(() => P.compute(1000));
ok(noShares && /حصص/.test(noShares.message), 'من غير حصص: مفيش توزيع', noShares && noShares.message);
S.setShares([{ partner_code: 'P-1', partner_name: 'محمد', pct: 60 }, { partner_code: 'P-2', partner_name: 'شريك', pct: 40 }], admin);
const c1 = P.compute(1000);
ok(c1.rows.length === 2 && c1.rows[0].amount === 600 && c1.rows[1].amount === 400, '٦٠/٤٠ على ١٠٠٠ = ٦٠٠ و٤٠٠', c1.rows);
ok(c1.distributed === 1000 && c1.amount === 1000, 'المجموع الموزّع = المبلغ بالظبط', c1.distributed);
const c2 = P.compute(1000.01);
ok(c2.distributed === 1000.01, 'مبلغ بكسر: المجموع لسه بالظبط (تقريب أكبر باقي)', c2.distributed);
S.setShares([{ partner_code: 'P-1', partner_name: 'أ', pct: 33.33 }, { partner_code: 'P-2', partner_name: 'ب', pct: 33.33 }, { partner_code: 'P-3', partner_name: 'ج', pct: 33.34 }], admin);
const c3 = P.compute(100);
ok(c3.distributed === 100 && c3.rows.length === 3, 'تلاتة بنسب مش متساوية: المجموع ١٠٠ بالظبط', { d: c3.distributed, rows: c3.rows });
let zero = bad(() => P.compute(0));
ok(zero && /أكبر من صفر/.test(zero.message), 'مبلغ صفر مرفوض', zero && zero.message);
let notAdmin = bad(() => P.record({ amount: 500 }, ops));
ok(notAdmin && notAdmin.status === 403, 'تسجيل التوزيع من الإدارة العليا بس', notAdmin && notAdmin.message);
const rec = P.record({ amount: 500, period: '2026-Q4', note: 'أرباح الربع' }, admin);
ok(rec.ok && rec.id > 0 && rec.distributed === 500, 'التوزيع بيتسجل بمعاده', rec);
ok(D.db.prepare('SELECT * FROM profit_distributions WHERE id=?').get(rec.id).amount === 500, 'والصف محفوظ بالمبلغ', true);
// حالة قديمة/مدخلة يدويًا بمجموع ٨٠٪ — التوزيع لازم يرفضها (setShares نفسها بترفض تكتب ٨٠٪ أصلًا)
D.db.prepare("UPDATE partner_shares SET pct=30 WHERE code='PS-02'").run();
let not100 = bad(() => P.compute(100));
ok(not100 && /١٠٠/.test(not100.message), 'حصص مجموعها ٨٠٪ مرفوضة للتوزيع', not100 && not100.message);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
