'use strict';
// ============================================================================
// بند CLIENT-TRANSPORT-PLAN-ENTITY — كيان خطة النقل المعتمدة
//   node test/client/CLIENT-TRANSPORT-PLAN-ENTITY.test.cjs
//   بيثبت: الكمية الإجمالية · عدد النقلات · المقاول (تحديد ديزل) · الجدول الزمني
//   كأعمدة/جداول على `transport_plans` نفسها، والعميل مايحددش مبالغ السداد.
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-entity-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec('CREATE TABLE offers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, client TEXT, tons REAL, status TEXT, plan_id INTEGER)');
db.exec('CREATE TABLE parties (code TEXT PRIMARY KEY, name TEXT)');
db.prepare('INSERT INTO parties(code,name) VALUES(?,?)').run('CL-P1', 'عميل الكيان');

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

// عميل بوابي: نفس اللي portal.js بيعمله
function call(method, sub, body) {
  const p = ['portal', 'plans'].concat(String(sub || '').split('/').filter(Boolean));
  let out = null;
  const send = (r, code, obj) => { out = { status: code, json: obj }; };
  const err = (st) => (m) => { const e = new Error(m); e.status = st; throw e; };
  try {
    const handled = inst.serve(p, method, {
      u: { username: 'client1' }, b: body || {}, res: {}, send,
      bad: err(400), nf: err(404), forbid: err(403),
      context: () => ({ kind: 'client', p: { code: 'CL-P1' } }),
    });
    return Object.assign({ handled }, out || {});
  } catch (e) { return { handled: true, status: e.status || 500, error: e.message }; }
}

// ---- ١) الأعمدة والجداول موجودة على نفس الجدول (مفيش جدول موازي) ----
const cols = db.prepare("SELECT name FROM pragma_table_info('transport_plans')").all().map((c) => c.name);
for (const c of ['qty_total', 'qty_trips', 'contractor_party', 'contractor_locked']) ok(cols.includes(c), 'عمود transport_plans.' + c);
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((t) => t.name);
for (const t of ['transport_plan_timeline', 'transport_plan_schedule']) ok(tables.includes(t), 'جدول ' + t);

// ---- ٢) الإنشاء بالكمية والنقلات ----
const made = call('POST', '', { from_place: 'القاهرة', to_place: 'الإسكندرية', cargo_type: 'جاف', truck_type: 'تريلا ستارة', tons: 30, qty_total: 60, qty_trips: 4 });
ok(made.status === 200 && made.json && made.json.id, 'خطة بكمية ٦٠ طن و٤ نقلات اتعملت', made.status + ' ' + (made.error || ''));
const planId = made.json.id;
eq(made.json.qty_total, 60, 'الكمية الإجمالية اتحفظت');
eq(made.json.qty_trips, 4, 'عدد النقلات اتحفظ');
eq(made.json.meter.qty_total, 60, 'العدّاد بيقرا الإجمالي');
eq(made.json.meter.qty_done, 0, 'مفيش منقول لسه');
eq(made.json.meter.qty_remaining, 60, 'الباقي = الإجمالي في الأول');

// ---- ٣) تحقق الكمية ----
eq(call('POST', '', { from_place: 'القاهرة', to_place: 'طنطا', tons: 10, qty_total: 0 }).status, 400, 'كمية صفر بتترفض');
eq(call('POST', '', { from_place: 'القاهرة', to_place: 'طنطا', tons: 10, qty_total: 'abc' }).status, 400, 'كمية مش رقم بتترفض');
eq(call('POST', '', { from_place: 'القاهرة', to_place: 'طنطا', tons: 10, qty_total: 60, qty_trips: 0 }).status, 400, 'صفر نقلات بيترفض');

// ---- ٤) المقاول: تحديد ديزل بس ----
const withContractor = call('POST', '', { from_place: 'القاهرة', to_place: 'طنطا', tons: 10, qty_total: 20, contractor_party: 'SP-999' });
ok(withContractor.status === 200, 'الإنشاء بيمشي حتى لو العميل بعت مقاول', withContractor.status + ' ' + (withContractor.error || ''));
eq(withContractor.json.contractor_party, null, 'المقاول اللي العميل بعته بيتجاهل (ديزل بس اللي بتحدده)');
ok(inst.setContractor('CL-P1', planId, 'SP-001', 'ops1').ok, 'ديزل بتحدد المقاول');
eq(call('GET', String(planId)).json.contractor_party, 'SP-001', 'العميل بيشوف المقاول في خطته');
eq(inst.setContractor('CL-P1', planId, 'SP-002', 'ops1').status || 200, 409, 'المقاول مايتغيرش بعد الاعتماد/القفل');

// ---- ٥) الجدول الزمني (العميل بيكتبه) ----
eq(call('POST', planId + '/timeline', { from_date: '2027-01-10', to_date: '2027-01-05', trucks: 1 }).status, 400, 'جدول زمني بنهاية قبل البداية بيترفض');
eq(call('POST', planId + '/timeline', { from_date: '2027-01-05', to_date: '2027-01-10', trucks: 0 }).status, 400, 'جدول زمني بصفر عربيات بيترفض');
ok(call('POST', planId + '/timeline', { from_date: '2027-01-05', to_date: '2027-01-10', trucks: 2, note: 'الدفعة الأولى' }).status === 200, 'صف جدول زمني اتحفظ');
ok(call('POST', planId + '/timeline', { from_date: '2027-02-05', to_date: '2027-02-10', trucks: 2 }).status === 200, 'صف تاني اتحفظ');
const v = call('GET', String(planId)).json;
eq(v.timeline.length, 2, 'الجدول الزمني راجع في الخطة');
eq(v.timeline[0].from_date, '2027-01-05', 'الجدول مرتب بالدور');
eq(v.timeline[1].seq, 2, 'التسلسل ماشي');

// ---- ٦) السداد: مبالغ ديزل بس ----
eq(call('POST', planId + '/schedule', { due_date: '2027-01-01', amount: 5000, method: 'تحويل' }).status, 403, 'العميل مايكتبش صف سداد');
const sc = inst.setSchedule('CL-P1', planId, [
  { due_date: '2027-01-01', amount: 30000, method: 'تحويل بنكي' },
  { due_date: '2027-02-01', amount: 30000, method: 'شيك' },
], 'ops1');
ok(sc.ok, 'ديزل حطت جدول السداد');
const v2 = call('GET', String(planId)).json;
eq(v2.schedule.length, 2, 'جدول السداد راجع للعميل');
eq(v2.schedule[0].amount, 30000, 'مبلغ أول صف');
eq(v2.schedule[0].status, 'مجدول', 'صف السداد بيبدأ مجدول');

// ---- ٧) مفيش حقول داخلية في رد العميل ----
const raw = JSON.stringify(v2);
for (const bad of ['cost', 'commission', 'supplier_price', 'insurance', 'driver_phone', 'margin']) ok(!new RegExp(bad, 'i').test(raw), 'رد العميل مفيهوش ' + bad);

console.log(fails ? '\nFAILED ' + fails : '\nALL OK');
process.exit(fails ? 1 : 0);
