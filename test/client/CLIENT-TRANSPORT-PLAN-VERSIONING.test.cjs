'use strict';
// ============================================================================
// بند CLIENT-TRANSPORT-PLAN-VERSIONING — تعديل الخطة بإصدار جديد مع حفظ القديم
//   node test/client/CLIENT-TRANSPORT-PLAN-VERSIONING.test.cjs
//   بيثبت: تعديل خطة معتمدة/شغالة بيعمل إصدار جديد (version+1) وبيقفل القديم
//   «مستبدلة»، والطلبات القديمة تفضل مربوطة بإصدارها، والإصدار الجديد محتاج اعتماد.
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-ver-'));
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

// خطة كمية معتمدة واشتغلت مرة
const made = call('POST', '', { from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 30, qty_total: 60, qty_trips: 2 });
const id = made.json.id;
call('POST', id + '/approve', {});
const o1 = call('POST', id + '/order', {});
ok(o1.status === 200, 'الخطة اشتغلت مرة (شغالة)', o1.status + ' ' + (o1.error || ''));
eq(o1.json.plan.version, 1, 'الإصدار الأول = ١');

// ---- ١) تعديل خطة شغالة = إصدار جديد ----
const upd = call('PUT', String(id), { tons: 20, qty_total: 80, qty_trips: 4 });
ok(upd.status === 200, 'التعديل نجح', upd.status + ' ' + (upd.error || ''));
const v2 = upd.json;
ok(v2.id !== id, 'الإصدار الجديد صف جديد', v2.id);
eq(v2.version, 2, 'رقم الإصدار = ٢');
eq(v2.qty_total, 80, 'الكمية الجديدة اتحفظت');
eq(v2.status, TP.STATUS.PRICED, 'الإصدار الجديد لسه محتاج اعتماد');
eq(v2.approved_price, null, 'السعر المجمّد ماانتقلش للإصدار الجديد');
eq(v2.superseded_id, id, 'الإصدار الجديد عارف اللي استبدله');

// ---- ٢) القديم محفوظ ومقفول ----
const old = call('GET', String(id)).json;
eq(old.status, TP.STATUS.SUPERSEDED, 'القديم بقى «مستبدلة»');
eq(old.locked, true, 'القديم اتقفل');
eq(old.qty_total, 60, 'بيانات القديم مااتغيرتش');
eq(old.superseded_by, v2.id, 'القديم بيشاور على الجديد');

// ---- ٣) الطلبات القديمة على إصدارها ----
const offer = db.prepare('SELECT code,plan_id FROM offers WHERE client=?').get('CL-P1');
eq(offer.plan_id, id, 'الطلب القديم لسه مربوط بالإصدار القديم');

// ---- ٤) الإصدار الجديد محتاج اعتماد قبل الطلب ----
eq(call('POST', v2.id + '/order', {}).status, 409, 'طلب على إصدار مش معتمد مرفوض');
ok(call('POST', v2.id + '/approve', {}).status === 200, 'الإصدار الجديد بيتعتمد عادي');

// ---- ٥) سلسلة الإصدارات ----
const chain = call('GET', id + '/versions');
eq(chain.status, 200, 'مسار الإصدارات شغال');
eq(chain.json.versions.length, 2, 'السلسلة فيها إصدارين');
eq(chain.json.versions[0].version, 1, 'الأول إصدار ١');
eq(chain.json.versions[1].version, 2, 'التاني إصدار ٢');

// ---- ٦) تعديل مسودة كمية = في نفس الصف (مفيش إصدار) ----
const draft = call('POST', '', { from_place: 'القاهرة', to_place: 'أسيوط', tons: 10, qty_total: 20 });
const same = call('PUT', String(draft.json.id), { tons: 12 });
eq(same.json.id, draft.json.id, 'المسودة بتتعدل في نفس الصف');
eq(same.json.version, 1, 'ومفيش إصدار جديد');

console.log(fails ? '\nFAILED ' + fails : '\nALL OK');
process.exit(fails ? 1 : 0);
