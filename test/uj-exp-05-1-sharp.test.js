'use strict';
// uj-exp-05-1-sharp.test.js — UJ-EXP-05-1 «شحن المحفظة»: الشحن محتاج صلاحية محفظة الوقود وتأكيد بنكي،
// وبيتسجل «بانتظار اعتماد الإدارة» — الرصيد ما بيتغيرش قبل الاعتماد.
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




const F = require(path.join(ROOT, 'fuel'));
F.ensureTables();
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
const ctx = { bad: (m) => { const e = new Error(m); e.status = 400; return e; }, forbid: (m) => { const e = new Error(m); e.status = 403; return e; }, nf: (m) => { const e = new Error(m); e.status = 404; return e; } };
const u = { id: 1, username: 'مالك', name: 'مالك' }, party = { code: 'SUP1' };
let f = null; try { F.addTopup(ctx, u, party, 'supplier', {}, { amount: 5000, bank_confirmed: true }); } catch (e) { f = e; }
ok(f && f.status === 403, 'من غير صلاحية محفظة الوقود = ٤٠٣', f && f.message);
const ctx2 = Object.assign({}, ctx, { perms: { fuel_wallet: true } });
let b = null; try { F.addTopup(ctx2, u, party, 'supplier', {}, { amount: 5000 }); } catch (e) { b = e; }
ok(b && b.status === 400 && !/\d{7,}/.test(b.message) && /واتساب|التواصل/.test(b.message), 'من غير تأكيد بنكي = ٤٠٠ · الرسالة من غير رقم · وبتوجّه للتواصل بواتساب', b && b.message);
const before = D.db.prepare('SELECT balance FROM fuel_wallets LIMIT 1').get().balance;
const r = F.addTopup(ctx2, u, party, 'supplier', {}, { amount: 5000, bank_confirmed: true, method: 'تحويل بنكي', ref: 'TR-9' });
ok(r && r.code && r.pending === true, 'الشحن اتسجل بانتظار الاعتماد', r);
const row = D.db.prepare('SELECT * FROM fuel_topups WHERE code=?').get(r.code);
ok(row && +row.amount === 5000 && row.state === 'بانتظار الاعتماد', 'والمبلغ والحالة صح', row && [row.amount, row.state]);
ok(+D.db.prepare('SELECT balance FROM fuel_wallets LIMIT 1').get().balance === +before, 'والرصيد ما اتغيرش قبل الاعتماد', D.db.prepare('SELECT balance FROM fuel_wallets LIMIT 1').get().balance);
ok(D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='fuel_topup_request' AND code=?").get(r.code).n === 1, 'والشحن مسجّل في التدقيق');
done();
