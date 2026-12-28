'use strict';
// ============================================================================
// بند CLIENT-TRANSPORT-PLAN-APPROVAL — مسودة ← متسعّرة ← معتمدة ← شغالة
//   node test/client/CLIENT-TRANSPORT-PLAN-APPROVAL.test.cjs
//   بيثبت: الخطة الكمية مابتتحولش لطلب قبل اعتماد العميل للسعر، والاعتماد بيجمّد
//   السعر، والخطة العادية (من غير كمية) زي ما هي — مفيش كسر للشغل القديم.
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-approve-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec('CREATE TABLE offers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, client TEXT, tons REAL, status TEXT, plan_id INTEGER)');

let offerSeq = 0;
let priceOn = true;
const TP = require('../../transportplans');
const inst = TP.create({
  db,
  now: () => '2026-12-28T10:00:00Z',
  audit: () => {},
  pricing: { get: () => ({ enabled: priceOn }), quote: () => ({ price: 15000, per_ton: 500, km: 200 }) },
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

// ---- ١) الحالات الجديدة ----
eq(TP.STATUS.APPROVED, 'معتمدة', 'حالة «معتمدة» موجودة');
eq(TP.STATUS.ACTIVE, 'شغالة', 'حالة «شغالة» موجودة');

// ---- ٢) خطة كمية: مفيش طلب قبل الاعتماد ----
const made = call('POST', '', { from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 30, qty_total: 60, qty_trips: 2 });
ok(made.status === 200, 'الخطة اتعملت', made.status + ' ' + (made.error || ''));
const id = made.json.id;
eq(made.json.status, TP.STATUS.PRICED, 'الخطة اتسعرت ولسه مش معتمدة');
eq(made.json.can_approve, true, 'العميل يقدر يعتمدها');
const beforeApprove = call('POST', id + '/order', {});
eq(beforeApprove.status, 409, 'طلب قبل الاعتماد مرفوض');
ok(/اعتماد/.test(String(beforeApprove.error || '')), 'رسالة الرفض بتقول اعتماد', beforeApprove.error);

// ---- ٣) الاعتماد ----
const ap = call('POST', id + '/approve', {});
ok(ap.status === 200, 'الاعتماد نجح', ap.status + ' ' + (ap.error || ''));
eq(ap.json.status, TP.STATUS.APPROVED, 'الحالة بقت معتمدة');
eq(ap.json.approved_price, 15000, 'السعر اتجمّد عند الاعتماد');
ok(!!ap.json.approved_at, 'وقت الاعتماد اتسجل');
const again = call('POST', id + '/approve', {});
eq(again.status, 200, 'الاعتماد التاني مابيكسرش');
eq(again.json.approved_price, 15000, 'السعر المجمّد مااتغيرش');

// ---- ٤) بعد الاعتماد: الطلب بيمشي والخطة بتبقى شغالة ومش مقفلة ----
const o1 = call('POST', id + '/order', {});
ok(o1.status === 200, 'الطلب بعد الاعتماد نجح', o1.status + ' ' + (o1.error || ''));
eq(o1.json.plan.status, TP.STATUS.ACTIVE, 'الخطة بقت شغالة');
eq(o1.json.plan.locked, false, 'الخطة الكمية مابتتقفلش بعد أول طلب');
eq(o1.json.plan.meter.qty_open, 30, 'العدّاد شاف الطلب');

// ---- ٥) خطة من غير كمية: سلوكها القديم زي ما هو (مفيش اعتماد مطلوب) ----
const plain = call('POST', '', { from_place: 'القاهرة', to_place: 'طنطا', tons: 10 });
const o2 = call('POST', plain.json.id + '/order', {});
ok(o2.status === 200, 'الخطة العادية بتتحول لطلب من غير اعتماد');
eq(o2.json.plan.status, TP.STATUS.USED, 'الخطة العادية بتتقفل مستخدمة زي الأول');
eq(call('POST', plain.json.id + '/approve', {}).status, 400, 'اعتماد خطة من غير كمية مرفوض');

// ---- ٦) اعتماد خطة لسه ماتسعرتش مرفوض ----
priceOn = false;
const unpriced = call('POST', '', { from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, qty_total: 40 });
priceOn = true;
eq(unpriced.json.status, TP.STATUS.DRAFT, 'خطة من غير سعر = مسودة');
eq(call('POST', unpriced.json.id + '/approve', {}).status, 409, 'اعتماد مسودة مرفوض');

console.log(fails ? '\nFAILED ' + fails : '\nALL OK');
process.exit(fails ? 1 : 0);
