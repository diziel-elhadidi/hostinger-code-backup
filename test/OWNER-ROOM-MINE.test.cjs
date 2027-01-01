'use strict';
// OWNER-ROOM-MINE — صاحب العربية بيشوف أرقامه هو بس (قرار main ١ يناير ٢٠٢٧)
// الضابط السالب الأساسي: صاحب عربية مايشوفش عربية تانية.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdataom');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };

const D = require('../db');
const OD = require('../ownerdash');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

// بيانات: طرفين ملاك + عربيتين + نقلتين + مستحقات مقفولة
const ins = (t, o) => { const ks = Object.keys(o); D.db.prepare('INSERT INTO ' + t + '(' + ks.join(',') + ') VALUES(' + ks.map(() => '?').join(',') + ')').run(...ks.map((k) => o[k])); };
ins('parties', { code: 'OW-A', name: 'مالك أ', type: 'مالك فرد', status: 'نشط' });
ins('parties', { code: 'OW-B', name: 'مالك ب', type: 'مالك فرد', status: 'نشط' });
ins('trucks', { code: 'TR-A', head_plate: 'أ أ أ', owner1: 'OW-A' });
ins('trucks', { code: 'TR-B', head_plate: 'ب ب ب', owner1: 'OW-B' });
D.db.prepare("INSERT INTO operations(code,status,truck,c_rate,c_cur) VALUES(?,?,?,?,?)").run('OP-A', 'تم التسليم', 'TR-A', 10000, 'جنيه');
D.db.prepare("INSERT INTO operations(code,status,truck,c_rate,c_cur) VALUES(?,?,?,?,?)").run('OP-B', 'تم التسليم', 'TR-B', 20000, 'جنيه');
const pay = (op, amount, ded) => D.db.prepare("INSERT INTO owner_payables(operation,version,currency,supplier_price,deductions,amount,status,locked_at) VALUES(?,?,?,?,?,?,?,?)")
  .run(op, 1, 'جنيه', amount + ded, ded, amount, 'مقفول', '2027-01-01');
pay('OP-A', 8000, 500);
pay('OP-B', 15000, 1000);

const UA = { username: 'ow-a', role: 'owner', party: 'OW-A' };
const UB = { username: 'ow-b', role: 'owner', party: 'OW-B' };
const USTAFF = { username: 'staff1', role: 'sales', party: '' };

// (أ) صاحب العربية بيشوف أرقامه
{ const m = OD.mine(UA);
  ok(m.trucks.length === 1 && m.trucks[0] === 'TR-A', '(أ) عربياته بس', m.trucks);
  ok(m.operations.length === 1 && m.operations[0].operation === 'OP-A', '(أ) نقلاته بس', m.operations.map((x) => x.operation));
  ok(m.totals.net === 8000 && m.totals.gross === 8500 && m.totals.deductions === 500, '(أ) أرقامه صح', m.totals); }

// (ب) الضابط السالب: صاحب عربية مايشوفش عربية تانية
{ const m = OD.mine(UA);
  ok(!m.operations.some((x) => x.operation === 'OP-B'), '(ب) مايشوفش OP-B (عربية تانية)');
  ok(!m.trucks.includes('TR-B'), '(ب) مايشوفش TR-B'); }
{ const m = OD.mine(UB);
  ok(m.totals.net === 15000 && m.operations.length === 1, '(ب) المالك التاني بيشوف أرقامه هو', m.totals); }

// (ج) دور مالوش عربيات ⇒ فاضي مش ٤٠٣
{ const m = OD.mine(USTAFF);
  ok(m.trucks.length === 0 && m.operations.length === 0 && m.totals.net === 0, '(ج) دور بلا عربيات ⇒ فاضي', m); }

// (د) الغرفة المشتركة ما اتغيّرتش: صاحب العربية لسه ممنوع منها
ok(OD.canSee(UA) === false, '(د) canSee لصاحب العربية لسه false — الغرفة المشتركة ما اتلمستش');
ok(OD.canSee({ username: 'x', role: 'admin' }) === true, '(د) canSee للأدمن true');
ok(OD.canSee({ username: 'y', role: 'executive' }) === true, '(د) canSee للتنفيذي true');

// (هـ) عملتين مختلفتين ما بيتجمعوش
{ D.db.prepare("INSERT INTO operations(code,status,truck,c_rate,c_cur) VALUES(?,?,?,?,?)").run('OP-A2', 'تم التسليم', 'TR-A', 5000, 'دولار');
  D.db.prepare("INSERT INTO owner_payables(operation,version,currency,supplier_price,deductions,amount,status,locked_at) VALUES(?,?,?,?,?,?,?,?)")
    .run('OP-A2', 1, 'دولار', 3000, 0, 3000, 'مقفول', '2027-01-01');
  const m = OD.mine(UA);
  ok(m.operations.length === 2 && m.totals.net === 8000, '(هـ) عملتين مختلفتين ما بيتجمعوش في نفس الإجمالي', m.totals); }

console.log(fail ? ('OWNER-ROOM-MINE: ' + fail + ' فحص فاشل') : 'OWNER-ROOM-MINE PASS');
process.exit(fail ? 1 : 0);
