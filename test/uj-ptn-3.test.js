'use strict';
// uj-ptn-3.test.js — UJ-PTN-3 «الحصص والنسب» (WP-27)
// حصة لكل شريك، والمجموع ١٠٠٪ بالظبط، ومفيش تكرار ولا نسبة سالبة، والتعديل من الإدارة العليا بس.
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
const admin = { username: 'boss', role: 'admin' }, exec = { username: 'exec1', role: 'executive' }, ops = { username: 'ops1', role: 'operations' };
const bad = (fn) => { try { fn(); return null; } catch (e) { return e; } };

ok(S.list().length === 0 && S.total() === 0, 'من غير حصص: القايمة فاضية والمجموع صفر', S.total());
let empty = bad(() => S.setShares([], admin));
ok(empty && empty.status === 400, 'قايمة فاضية مرفوضة', empty && empty.message);
let notAdmin = bad(() => S.setShares([{ partner_code: 'P-1', pct: 100 }], ops));
ok(notAdmin && notAdmin.status === 403, 'غير الإدارة العليا مايعدلش الحصص (٤٠٣)', notAdmin && notAdmin.message);
let short = bad(() => S.setShares([{ partner_code: 'P-1', pct: 60 }, { partner_code: 'P-2', pct: 30 }], admin));
ok(short && /٩٠|90/.test(short.message), 'مجموع ٩٠٪ مرفوض — لازم ١٠٠٪', short && short.message);
let neg = bad(() => S.setShares([{ partner_code: 'P-1', pct: -5 }, { partner_code: 'P-2', pct: 105 }], admin));
ok(neg && neg.status === 400, 'نسبة سالبة أو فوق ١٠٠ مرفوضة', neg && neg.message);
let dup = bad(() => S.setShares([{ partner_code: 'P-1', pct: 50 }, { partner_code: 'P-1', pct: 50 }], admin));
ok(dup && /متكرر/.test(dup.message), 'نفس الشريك مرتين مرفوض', dup && dup.message);
let noCode = bad(() => S.setShares([{ pct: 100 }], admin));
ok(noCode && /كود شريك/.test(noCode.message), 'صف من غير كود شريك مرفوض', noCode && noCode.message);

const r = S.setShares([{ partner_code: 'P-1', partner_name: 'محمد', pct: 60 }, { partner_code: 'P-2', partner_name: 'شريك تاني', pct: 40 }], exec);
ok(r.ok && r.count === 2 && r.total === 100, '٦٠/٤٠ بتتسجل والمجموع ١٠٠', { c: r.count, t: r.total });
ok(S.list().length === 2 && S.total() === 100, 'القايمة فيها الشريكين والمجموع ١٠٠', S.total());
ok(S.list()[0].partner === 'محمد' && S.list()[0].pct === 60 && S.list()[0].kind === 'حصة', 'الأكبر نسبة الأول والصف نوعه «حصة»', S.list()[0]);
const r2 = S.setShares([{ partner_code: 'P-1', partner_name: 'محمد', pct: 70 }, { partner_code: 'P-2', partner_name: 'شريك تاني', pct: 30 }], admin);
ok(r2.ok && S.list().length === 2 && S.total() === 100, 'تعديل الحصص بيستبدل الطقم كله (مفيش صفوف قديمة سايبة)', S.list().map((x) => [x.partner_code, x.pct]));
ok(S.total([{ pct: 33.33 }, { pct: 33.33 }, { pct: 33.34 }]) === 100, 'المجموع بيتحسب بالتقريب لخانتين (٣٣.٣٣+٣٣.٣٣+٣٣.٣٤ = ١٠٠)', 100);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
