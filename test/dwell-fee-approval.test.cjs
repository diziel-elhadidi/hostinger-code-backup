'use strict';
// ============================================================================
// DWELL-FEE-APPROVAL — قرار محمد ٢٥ ديسمبر ٣:١٧م («أ بالمراجعة»)
//   (١) مسار السواق ينادي record() — العطلة بتتسجل.
//   (٢) مبلغ العطلة (٥٠٠ ج/بلوك على dwell_block_fee_egp) يدخل سطر في فاتورة النقلة
//       **بس بعد موافقة الأدمن على المبلغ**. قبل الموافقة: مش في الفاتورة.
//   (٣) العطلة القديمة (c_det) اللي اتخصمت قبل كده ماتتخصمش تاني.
//   (٤) dwell-ack يفضل 410.  (٥) إعادة التسجيل مايعملش خصم مكرر.
//   node test/dwell-fee-approval.test.cjs
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-dwellfee-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, DRILL_ROOT: '/x', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', assertDrill: () => {} } }; } catch (e) {}
const D = require(path.join(ROOT, 'db'));
const DW = require(path.join(ROOT, 'dwell'));
const INV = require(path.join(ROOT, 'invoices'));

D.setSetting('dwell_fee_invoice', 'on');
D.setSetting('dwell_block_fee_egp', 500);
D.setSetting('dwell_block_hours', 6);
D.setSetting('free_load_hours', 6);
D.setSetting('free_unload_hours', 6);

const T0 = '2026-12-20T06:00:00Z', T1 = '2026-12-20T16:00:00Z';
D.db.prepare('INSERT INTO operations(code,offer,truck,status,dwell_system,c_rate,c_cur,qty_plan,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
  .run('OP-DW1', 'OF-DW', 'TR-DW', 'جاري التنفيذ', 'dwell_fee', 1000, 'جنيه', 10, D.now());
DW.record({ op: 'OP-DW1', stage: 'load_arrived', at: T0, user: { username: 'drv1', role: 'driver' }, ip: '-' });
DW.record({ op: 'OP-DW1', stage: 'load_done', at: T1, user: { username: 'drv1', role: 'driver' }, ip: '-' });
const row = () => D.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-DW1');
const dwellLines = (lf) => (lf && lf.lines ? lf.lines : []).filter((l) => /عطلة/.test(String(l.description || '')));

const comp = DW.compute(row());
ok(comp.fee_egp === 500 && comp.billable_blocks === 1, '٠) العطلة محسوبة: بلوك واحد × ٥٠٠', JSON.stringify({ blocks: comp.billable_blocks, fee: comp.fee_egp }));
ok(row().dwell_fee_review === 'بانتظار الاعتماد', '٠ب) مجرد ما المبلغ يظهر على النقلة = بانتظار اعتماد الأدمن', row().dwell_fee_review);

ok(INV.dwellInvoiceLine(row()) === null, '١) من غير اعتماد الأدمن: المبلغ مش في الفاتورة');
ok(dwellLines(INV.linesFor(row())).length === 0, '١ب) linesFor: مفيش سطر عطلة قبل الاعتماد');

const ap = DW.approveFee({ op: 'OP-DW1', user: { username: 'adm1', role: 'admin' } });
ok(ap.approved_egp === 500 && row().dwell_fee_review === 'معتمد' && row().dwell_fee_approved_by === 'adm1', '٢) اعتماد الأدمن ثبّت المبلغ ٥٠٠ على النقلة', JSON.stringify({ egp: ap.approved_egp, by: row().dwell_fee_approved_by }));
const line = INV.dwellInvoiceLine(row());
ok(!!line && line.line_total === 500, '٣) بعد الاعتماد: المبلغ في الفاتورة (٥٠٠)', JSON.stringify(line));
const dl2 = dwellLines(INV.linesFor(row()));
ok(dl2.length === 1 && dl2[0].line_total === 500, '٣ب) سطر عطلة واحد في الفاتورة بـ٥٠٠', JSON.stringify(dl2));

DW.approveFee({ op: 'OP-DW1', user: { username: 'adm1', role: 'admin' } });
DW.record({ op: 'OP-DW1', stage: 'unload_arrived', at: '2026-12-20T18:00:00Z', user: { username: 'drv1', role: 'driver' }, ip: '-' });
const dl3 = dwellLines(INV.linesFor(row()));
ok(dl3.length === 1 && dl3[0].line_total === 500, '٤) إعادة الاعتماد + تسجيل علامة تانية: سطر واحد بـ٥٠٠ — مفيش خصم مكرر', JSON.stringify(dl3));

DW.rejectFee({ op: 'OP-DW1', reason: 'المبلغ مش مطابق للاتفاق', user: { username: 'adm1', role: 'admin' } });
ok(INV.dwellInvoiceLine(row()) === null, '٥) الرفض بيرجّع المبلغ بره الفاتورة');

D.db.prepare('UPDATE operations SET det_hours_c_amt=300 WHERE code=?').run('OP-DW1');
DW.approveFee({ op: 'OP-DW1', user: { username: 'adm1', role: 'admin' } });
ok(INV.dwellInvoiceLine(row()) === null, '٦) عطلة قديمة (c_det) اتخصمت قبل كده: ماتتخصمش تاني كعطلة جديدة');

const src = fs.readFileSync(path.join(ROOT, 'dwell.js'), 'utf8');
ok(/p\[2\] === 'dwell-fee'/.test(src) && /approveFee\(/.test(src), '٧) راوت /api/ops/<op>/dwell-fee/approve|reject موجود');
ok(/const _out = record\(\{ op: o\.code, stage: b\.stage/.test(src), '٨) مسار السواق بينادي record() — العطلة بتتسجل');
ok(/send\(res, 410/.test(src), '٩) dwell-ack لسه 410 (قرار محمد)');
const inv = fs.readFileSync(path.join(ROOT, 'invoices.js'), 'utf8');
ok(/feeInvoiceLine\(raw\)/.test(inv), '١٠) فاتورة العطلة بقت من المبلغ المعتمد بس');

console.log(fail ? ('FAIL ' + fail + ' من ' + (pass + fail)) : ('كله نجح (' + pass + ')'));
process.exit(fail ? 1 : 0);
