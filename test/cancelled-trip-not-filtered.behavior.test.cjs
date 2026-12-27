'use strict';
// ============================================================================
// CANCELLED-TRIP-NOT-FILTERED — عدّاد نقلات العربية ما يعدّش الرحلات الملغاة
//   العيب: عدّاد «عدد النقلات» في شاشة تراخيص العربيات كان بيعد كل صفوف operations
//   للعربية، فالنقلة الملغاة بتتحسب نقلة — الرقم اللي الأدمين بيقرر بيه على
//   الترخيص غلط.
//   القياس سلوكي: العدد اللي بيرجع من مسار قايمة التراخيص نفسه.
//   الإصلاح: 539fecef · الأب: 539fecef^
//   node test/cancelled-trip-not-filtered.behavior.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('cancelledtrips-');
const D = require('../db');
const LI = require('../licinput');
let pass = 0, fail = 0;
const CODE = 'CANCELLED-TRIP-NOT-FILTERED';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 200) : '')); } };
(async () => {
  try {
    D.db.prepare("INSERT OR REPLACE INTO trucks (code, head_plate, type, status, approval, owner1, license_exp) VALUES ('TR-CX1','ق ر س ٩٩٩','ستارة','نشط','معتمد','OW-CX1','2027-06-30')").run();
    D.db.prepare("INSERT OR REPLACE INTO parties (code,name,type,phone,status) VALUES ('OW-CX1','مالك العدّاد','مالك عربية','01000008001','نشط')").run();
    const ins = D.db.prepare("INSERT INTO operations (code, offer, truck, status, approval, start_date, c_cur) VALUES (?,?,?,?,?,?,?)");
    ins.run('OP-CX1', null, 'TR-CX1', 'تم التسليم', 'معتمد', '2026-11-01', 'EGP');
    ins.run('OP-CX2', null, 'TR-CX1', 'جاري التنفيذ', 'معتمد', '2026-11-05', 'EGP');
    ins.run('OP-CX3', null, 'TR-CX1', 'ملغاة', 'معتمد', '2026-11-09', 'EGP');
    let out = null, err = null;
    const ctx = { req: {}, res: {}, p: ['trucks', 'license-queue'], method: 'GET', url: new URL('http://x/api/trucks/license-queue'), u: { id: 1, username: 'qa-adm', role: 'admin' },
      send: (r, st, b) => { out = b; return true; }, readBody: async () => ({}), bad: (m) => { const e = new Error(m); e.status = 400; return e; }, forbid: (m) => { const e = new Error(m); e.status = 403; return e; }, nf: () => { const e = new Error('nf'); e.status = 404; return e; } };
    try { await LI.route(ctx); } catch (e) { err = e; }
    const rows = Array.isArray(out) ? out : (out && out.rows) || [];
    const t = rows.find((r) => r.code === 'TR-CX1') || {};
    ok('القايمة رجعت العربية', !!t.code, err && err.message);
    ok('عدد النقلات ٢ (الملغاة مش محسوبة)', t.trips === 2, { trips: t.trips });
  } catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
  console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
