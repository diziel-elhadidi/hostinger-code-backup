'use strict';
// uj-sls-10-sharp.test.js — UJ-SLS-10 «عرض السعر كعقد»: العرض المقبول بيتحول لعقد عميل لكل سطر فيه سعر —
// بنفس السعر والعملة والشروط وصلاحية العرض، والعقد يدخل «بانتظار العميل»، والتحويل ما يتكررش.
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




const S = require(path.join(ROOT, 'salesquotes'));
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
let sent = null;
try { S.init(); } catch (e) { }
try { D.db.exec("CREATE TABLE IF NOT EXISTS client_contracts (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT, kind TEXT, from_place TEXT, to_place TEXT, cargo TEXT, company TEXT, notes TEXT, status TEXT, price REAL, price_cur TEXT, price_basis TEXT, total_price REAL, valid_until TEXT, ops_terms TEXT, price_by TEXT, price_at TEXT, created_at TEXT, contract_no TEXT)"); } catch (e) { }
const ctx = { send: (res, code, body) => { sent = body; }, bad: (m) => { const e = new Error(m); e.status = 400; return e; }, forbid: (m) => { const e = new Error(m); e.status = 403; return e; } };
const u = { username: 'مبيعات', role: 'sales' };
try { D.db.prepare("INSERT INTO parties (code,name,type,status) VALUES ('C1','عميل أ','client','نشط')").run(); } catch (e) { }
const lines = [{ from: 'القاهرة', to: 'أسوان', price: 5000, currency: 'EGP' }, { from: 'القاهرة', to: 'قنا', price: 4000, currency: 'EGP' }, { from: 'أ', to: 'ب', price: 0 }];
const now = D.now();
D.db.prepare("INSERT INTO sales_quotes (code,no,status,client,lines,info,date,validity,terms,created_by,created_at,updated_at,brand,client_name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'diziel','عميل أ')")
  .run('SQ-1', 'SQ-2026-0001', S.ST.won, 'C1', JSON.stringify(lines), JSON.stringify({ cargo: 'أسمنت', basis: 'للنقلة' }), '2026-12-20', 15, JSON.stringify(['شرط أ', 'شرط ب']), 'مبيعات', now, now);
const row = D.db.prepare('SELECT * FROM sales_quotes WHERE code=?').get('SQ-1');
S.toContracts(ctx, u, row, {});
const made = (sent && sent.contracts) || [];
ok(made.length === 2, 'اتعمل عقد لكل سطر فيه سعر (٢ من ٣)', made.length);
const c1 = D.db.prepare('SELECT * FROM client_contracts WHERE contract_no=?').get(made[0].contract_no);
ok(c1 && +c1.price === 5000 && c1.price_cur === 'EGP', 'السعر والعملة زي العرض بالحرف', c1 && [c1.price, c1.price_cur]);
ok(c1 && c1.status === 'بانتظار العميل', 'والعقد بيدخل «بانتظار العميل»', c1 && c1.status);
ok(c1 && /^CTR-2026-\d{4}$/.test(c1.contract_no), 'ورقم العقد بصيغة CTR-سنة-رقم', c1 && c1.contract_no);
ok(c1 && c1.valid_until === '2027-01-04', 'وصالح لحد تاريخ العرض + ١٥ يوم (٢٠٢٦-١٢-٢٠ → ٢٠٢٧-٠١-٠٤)', c1 && c1.valid_until);
ok(c1 && /شرط أ/.test(String(c1.ops_terms || '')), 'وشروط العرض متنقلة على العقد', c1 && String(c1.ops_terms).slice(0, 20));
ok(c1 && /SQ-2026-0001/.test(String(c1.notes || '')), 'والعقد مكتوب فيه إنه من عرض السعر ده');
const after = D.db.prepare('SELECT contracts FROM sales_quotes WHERE code=?').get('SQ-1');
ok(JSON.parse(after.contracts || '[]').length === 2, 'والعرض اتعلّم عليه إنه اتحول لعقدين', after.contracts && after.contracts.slice(0, 40));
let again = null; try { S.toContracts(ctx, u, Object.assign({}, row, { contracts: after.contracts }), {}); } catch (e) { again = e; }
ok(again && /لعقد قبل كده/.test(again.message), 'التحويل التاني = مرفوض (ما يتكررش)', again && again.message);
let forb = null; try { S.toContracts(ctx, { username: 'سواق', role: 'driver' }, row, {}); } catch (e) { forb = e; }
ok(forb && forb.status === 403, 'دور مالوش صلاحية = ٤٠٣', forb && forb.message);
done();
