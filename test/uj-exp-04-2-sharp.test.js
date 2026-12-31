'use strict';
// uj-exp-04-2-sharp.test.js — UJ-EXP-04-2 «صورة إيصال التعبئة»: التعبئة بتاخد صورة الإيصال وتتحفظ مرفقة بكود التعبئة،
// والنوع الغلط (exe) بيترفض.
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
// FUEL-WALLET-SEED (٣١ ديسمبر ٢٠٢٦): بوابة «مفيش صرف أكبر من رصيد المحفظة» اتضافت ٢٧/١٢ بعد ما
// التيستات دي اتكتبت، فبقت ترمي «رصيد المحفظة مش كفاية». بنشحن الرصيد في التحضير (مش بنلمس البوابة).
try { D.db.prepare("UPDATE fuel_wallets SET balance=50000, total_topup=50000").run(); if (!D.db.prepare('SELECT 1 FROM fuel_wallets').get()) D.db.prepare("INSERT INTO fuel_wallets(code,balance,balance_at,total_topup,total_spend,alert_min,price) VALUES('W1',50000,datetime('now'),50000,0,0,15)").run(); } catch (e) { }
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
const T1 = { code: 'P1', head_plate: 'ص و ١', supplier: 'SUP1', expense_cap: 0 };
const c = { R: { trucks: [T1], operations: [] }, maps: { trk: new Map([['P1', T1]]) } };
const ctx = { bad: (m) => { const e = new Error(m); e.status = 400; return e; }, nf: (m) => { const e = new Error(m); e.status = 404; return e; }, prepare: (t, row) => ({ out: row }) };
const u = { id: 1, username: 'سواق', name: 'سواق' }, party = { code: 'SUP1' };
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const r = F.addFill(ctx, u, party, 'supplier', c, { truck: 'P1', liters: 10, price: 15, total: 150, odometer: 10, name: 'receipt.png', data: png });
ok(!!r.code, 'التعبئة اتسجلت ومعاها صورة', r);
const fill = D.db.prepare('SELECT * FROM fuel_fills WHERE code=?').get(r.code);
ok(fill && fill.photo_id, 'والتعبئة مربوطة بمرفق الإيصال', fill && fill.photo_id);
const att = D.db.prepare('SELECT * FROM attachments WHERE id=?').get(fill.photo_id);
ok(att && att.entity === 'fuel_fills' && att.ref_code === r.code, 'المرفق مربوط بكيان التعبئة وكودها', att && [att.entity, att.ref_code]);
ok(att && att.kind === 'فاتورة تعبئة', 'ونوعه «فاتورة تعبئة»', att && att.kind);
ok(att && att.stored && att.mime === 'image/png', 'والصورة متخزنة بنوعها الصح', att && [att.mime, !!att.stored]);
let bad = null; try { F.addFill(ctx, u, party, 'supplier', c, { truck: 'P1', liters: 10, price: 15, total: 150, odometer: 20, name: 'virus.exe', data: png }); } catch (e) { bad = e; }
ok(bad && bad.status === 400, 'ملف بنوع مرفوض = ٤٠٠', bad && bad.message);
done();
