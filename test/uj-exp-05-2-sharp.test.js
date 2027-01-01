'use strict';
// uj-exp-05-2-sharp.test.js — UJ-EXP-05-2 «كارت العربية»: كارت NFC لكل عربية بسيريال وحالة وسعة تانك،
// والتعديل بيحدّث نفس الكارت، والسعة الغلط بترجع ٤٠٠.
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
const T1 = { code: 'K1', head_plate: 'ك ر ١', supplier: 'SUP1' };
const c = { R: { trucks: [T1] }, maps: { trk: new Map([['K1', T1]]) } };
const ctx = { bad: (m) => { const e = new Error(m); e.status = 400; return e; }, nf: (m) => { const e = new Error(m); e.status = 404; return e; } };
const u = { id: 1, username: 'مالك' }, party = { code: 'SUP1' };
const r = F.setCard(ctx, u, party, 'supplier', c, { truck: 'K1', serial: 'NFC-001', tank_l: 300 });
ok(r.ok === true, 'الكارت اتسجل', r);
const row = D.db.prepare('SELECT * FROM fuel_cards WHERE truck=?').get('K1');
ok(row && row.nfc_serial === 'NFC-001' && +row.tank_l === 300, 'بالسيريال وسعة التانك', row && [row.nfc_serial, row.tank_l]);
ok(row.status === 'مطلوبة', 'والحالة الافتراضية «مطلوبة»', row.status);
const r2 = F.setCard(ctx, u, party, 'supplier', c, { truck: 'K1', status: 'مفعّلة' });
ok(r2.ok === true && D.db.prepare('SELECT COUNT(*) n FROM fuel_cards WHERE truck=?').get('K1').n === 1, 'التعديل بيحدّث نفس الكارت مش بيضيف', r2);
const row2 = D.db.prepare('SELECT * FROM fuel_cards WHERE truck=?').get('K1');
ok(row2.status === 'مفعّلة' && row2.nfc_serial === 'NFC-001', 'والحالة اتغيرت والسيريال فضل', [row2.status, row2.nfc_serial]);
let bad = null; try { F.setCard(ctx, u, party, 'supplier', c, { truck: 'K1', tank_l: 5000 }); } catch (e) { bad = e; }
ok(bad && bad.status === 400, 'سعة تانك مستحيلة = ٤٠٠', bad && bad.message);
let nf = null; try { F.setCard(ctx, u, party, 'supplier', c, { truck: 'NOPE' }); } catch (e) { nf = e; }
ok(nf && nf.status === 404, 'عربية مش تابعة = ٤٠٤');
ok(D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='fuel_card_set'").get().n >= 2, 'والتغييرات متسجلة في التدقيق');
done();
