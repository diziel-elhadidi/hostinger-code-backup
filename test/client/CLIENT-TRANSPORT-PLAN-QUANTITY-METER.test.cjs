'use strict';
// ============================================================================
// بند CLIENT-TRANSPORT-PLAN-QUANTITY-METER — عدّاد الكمية
//   node test/client/CLIENT-TRANSPORT-PLAN-QUANTITY-METER.test.cjs
//   بيثبت: العدّاد بيتحسب من طلبات الخطة نفسها (offers.plan_id)، والمنقول والجاري
//   والباقي والنسبة صح، والطلب اللي يعدي الكمية الإجمالية بيترفض.
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-meter-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec('CREATE TABLE offers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, client TEXT, tons REAL, status TEXT, plan_id INTEGER)');

let offerSeq = 0;
const TP = require('../../transportplans');
const inst = TP.create({
  db,
  now: () => '2026-12-28T10:00:00Z',
  audit: () => {},
  pricing: { get: () => ({ enabled: true }), quote: () => ({ price: 15000, per_ton: 500, km: 200 }) },
  insertOffer: (row) => { const code = 'OF-' + (++offerSeq); db.prepare('INSERT INTO offers(code,client,tons,status,plan_id) VALUES(?,?,?,?,?)').run(code, row.client, row.tons, 'جديد', row.plan_id || null); return code; },
  guard: () => {},
});
inst.ensure();

function call(method, sub, body) {
  const p = ['portal', 'plans'].concat(String(sub || '').split('/').filter(Boolean));
  let out = null;
  const send = (r, code, obj) => { out = { status: code, json: obj }; };
  const err = (st) => (m) => { const e = new Error(m); e.status = st; throw e; };
  try {
    inst.serve(p, method, { u: { username: 'client1' }, b: body || {}, res: {}, send, bad: err(400), nf: err(404), forbid: err(403), context: () => ({ kind: 'client', p: { code: 'CL-P1' } }) });
    return Object.assign({ handled: true }, out || {});
  } catch (e) { return { handled: true, status: e.status || 500, error: e.message }; }
}

// خطة ٦٠ طن على ٣٠ طن للنقلة، معتمدة
const made = call('POST', '', { from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 30, qty_total: 60, qty_trips: 2 });
const id = made.json.id;
call('POST', id + '/approve', {});

// ---- ١) أول طلب: جاري ٣٠ · الباقي ٣٠ · النسبة ٥٠٪ ----
const o1 = call('POST', id + '/order', {});
ok(o1.status === 200, 'الطلب الأول نجح', o1.status + ' ' + (o1.error || ''));
eq(o1.json.plan.meter.qty_done, 0, 'مفيش منقول لسه');
eq(o1.json.plan.meter.qty_open, 30, '٣٠ طن جاري');
eq(o1.json.plan.meter.qty_remaining, 30, 'الباقي ٣٠');
eq(o1.json.plan.meter.pct, 50, 'النسبة ٥٠٪');
eq(o1.json.plan.meter.trips_done, 1, 'نقلة واحدة اتولدت');

// ---- ٢) الطلب يتسلم: المنقول ٣٠ ----
db.prepare("UPDATE offers SET status='تم التسليم' WHERE plan_id=?").run(id);
const after = call('GET', String(id)).json;
eq(after.meter.qty_done, 30, 'المنقول بقى ٣٠');
eq(after.meter.qty_open, 0, 'مفيش جاري');
eq(after.meter.qty_remaining, 30, 'الباقي لسه ٣٠');

// ---- ٣) الطلب التاني بيكمّل الكمية ----
const o2 = call('POST', id + '/order', {});
ok(o2.status === 200, 'الطلب التاني نجح', o2.status + ' ' + (o2.error || ''));
eq(o2.json.plan.meter.qty_used, 60, 'المستخدم ٦٠ = الإجمالي');
eq(o2.json.plan.meter.qty_remaining, 0, 'الباقي صفر');
eq(o2.json.plan.meter.pct, 100, 'النسبة ١٠٠٪');

// ---- ٤) الطلب اللي يعدي الإجمالي مرفوض ----
const o3 = call('POST', id + '/order', {});
eq(o3.status, 409, 'طلب فوق الكمية مرفوض');
ok(/الباقي|الكمية/.test(String(o3.error || '')), 'رسالة الرفض بتوضح الكمية', o3.error);

// ---- ٥) الطلب الملغي مايتحسبش ----
db.prepare("UPDATE offers SET status='ملغي' WHERE plan_id=?").run(id);
const afterCancel = call('GET', String(id)).json;
eq(afterCancel.meter.qty_used, 0, 'الطلبات الملغية خرجت من العدّاد');
eq(afterCancel.meter.qty_remaining, 60, 'الباقي رجع ٦٠');

console.log(fails ? '\nFAILED ' + fails : '\nALL OK');
process.exit(fails ? 1 : 0);
