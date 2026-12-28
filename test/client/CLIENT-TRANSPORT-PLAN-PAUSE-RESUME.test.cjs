'use strict';
// ============================================================================
// بند CLIENT-TRANSPORT-PLAN-PAUSE-RESUME — إيقاف مؤقت واستئناف
//   node test/client/CLIENT-TRANSPORT-PLAN-PAUSE-RESUME.test.cjs
//   بيثبت: الإيقاف بيوقف الطلبات والتوليد والتنبيهات، والاستئناف بيرجّعها من غير
//   ما الكمية أو الجدول يتأثروا.
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-pause-'));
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

const made = call('POST', '', { from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 30, qty_total: 60, qty_trips: 2, frequency: 'كل أسبوع', next_date: '2026-12-25' });
const id = made.json.id;
call('POST', id + '/approve', {});

// ---- ١) الإيقاف محتاج سبب ----
eq(call('POST', id + '/pause', {}).status, 400, 'إيقاف من غير سبب مرفوض');

// ---- ٢) الإيقاف ----
const pz = call('POST', id + '/pause', { reason: 'العميل بيوقف الشحنة أسبوع' });
ok(pz.status === 200, 'الإيقاف نجح', pz.status + ' ' + (pz.error || ''));
eq(pz.json.paused, true, 'الخطة بقت موقوفة');
eq(pz.json.pause_reason, 'العميل بيوقف الشحنة أسبوع', 'السبب اتسجل');
eq(pz.json.can_order, false, 'مفيش طلب وهي موقوفة');

// ---- ٣) الطلب والتوليد بيتوقفوا ----
const blocked = call('POST', id + '/order', {});
eq(blocked.status, 409, 'طلب على خطة موقوفة مرفوض');
ok(/موقوف/.test(String(blocked.error || '')), 'رسالة الرفض بتقول موقوفة', blocked.error);
const gen1 = inst.generateDue('2026-12-28', 'system', 'CL-P1');
eq(gen1.generated.length, 0, 'التوليد واقف مع الخطة الموقوفة');
const rem1 = inst.reminders('2026-12-28').filter((x) => x.party === 'CL-P1');
eq(rem1.length, 0, 'التنبيهات واقفة مع الخطة الموقوفة');

// ---- ٤) الاستئناف: كل حاجة ترجع زي ما كانت ----
const rs = call('POST', id + '/resume', {});
ok(rs.status === 200, 'الاستئناف نجح', rs.status + ' ' + (rs.error || ''));
eq(rs.json.paused, false, 'الخطة رجعت شغالة');
eq(rs.json.qty_total, 60, 'الكمية مااتأثرتش');
eq(rs.json.frequency, 'كل أسبوع', 'التكرار مااتأثرش');
eq(rs.json.next_date, '2026-12-25', 'الجدول مااتأثرش');
const o1 = call('POST', id + '/order', {});
ok(o1.status === 200, 'الطلب رجع يشتغل بعد الاستئناف', o1.status + ' ' + (o1.error || ''));
const gen2 = inst.generateDue('2026-12-28', 'system', 'CL-P1');
ok(gen2.generated.length >= 1, 'التوليد رجع بعد الاستئناف');
const rem2 = inst.reminders('2026-12-28').filter((x) => x.party === 'CL-P1');
eq(rem2.length, 0, 'التنبيه مايرجعش لخطة اتولّدت خلاص لنفس الموعد');

// ---- ٥) الإيقاف للخطط الكمية بس ----
const plain = call('POST', '', { from_place: 'القاهرة', to_place: 'طنطا', tons: 10 });
eq(call('POST', plain.json.id + '/pause', { reason: 'اختبار' }).status, 400, 'إيقاف خطة من غير كمية مرفوض');

console.log(fails ? '\nFAILED ' + fails : '\nALL OK');
process.exit(fails ? 1 : 0);
