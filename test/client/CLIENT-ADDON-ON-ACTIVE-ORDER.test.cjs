'use strict';
// ============================================================================
// بند CLIENT-ADDON-ON-ACTIVE-ORDER — خدمة إضافية على طلب شغال
//   node test/client/CLIENT-ADDON-ON-ACTIVE-ORDER.test.cjs
//   بيثبت: الإضافة بتتربط بالطلب الأصلي (مفيش طلب جديد)، السعر من ديزل بس،
//   مفيش قبول قبل التسعير، ومفيش أي حقل داخلي في رد العميل.
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'addon-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec('CREATE TABLE offers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, client TEXT, status TEXT, from_place TEXT, to_place TEXT)');
db.prepare('INSERT INTO offers(code,client,status) VALUES(?,?,?)').run('OF-1', 'CL-P1', 'في الطريق');
db.prepare('INSERT INTO offers(code,client,status) VALUES(?,?,?)').run('OF-CLOSED', 'CL-P1', 'ملغي');
db.prepare('INSERT INTO offers(code,client,status) VALUES(?,?,?)').run('OF-OTHER', 'CL-P2', 'في الطريق');

const OA = require('../../orderaddons');
const inst = OA.create({ db, now: () => '2026-12-28T12:00:00Z', audit: () => {} });
inst.ensure();

function call(method, sub, body, query) {
  const p = ['portal', 'order-addons'].concat(String(sub || '').split('/').filter(Boolean));
  let out = null;
  const send = (r, code, obj) => { out = { status: code, json: obj }; };
  const err = (st) => (m) => { const e = new Error(m); e.status = st; throw e; };
  try {
    const handled = inst.serve(p, method, { u: { username: 'client1' }, b: body || {}, res: {}, send, bad: err(400), nf: err(404), forbid: err(403), query: query || {}, context: () => ({ kind: 'client', p: { code: 'CL-P1' } }) });
    return Object.assign({ handled }, out || {});
  } catch (e) { return { handled: true, status: e.status || 500, error: e.message }; }
}

// ---- ١) الجدول موجود ----
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((t) => t.name);
ok(tables.includes('order_addons'), 'جدول order_addons اتعمل');

// ---- ٢) إضافة على طلب شغال ----
const made = call('POST', '', { order: 'OF-1', kind: 'انتظار', description: 'انتظار ساعتين على التحميل', qty: 2 });
ok(made.status === 200 && made.json && made.json.id, 'الإضافة اتعملت', made.status + ' ' + (made.error || ''));
const id = made.json.id;
eq(made.json.status, 'مطلوب', 'الحالة مطلوب');
eq(made.json.order_code, 'OF-1', 'مربوطة بالطلب الأصلي');
eq(made.json.price, null, 'مفيش سعر قبل تسعير ديزل');
eq(made.json.can_accept, false, 'مفيش قبول قبل السعر');

// ---- ٣) مفيش طلب جديد اتفتح ----
eq(db.prepare('SELECT COUNT(*) c FROM offers').get().c, 3, 'عدد الطلبات زي ما هو — مفيش طلب جديد');

// ---- ٤) العميل مايكتبش سعر ----
const withPrice = call('POST', '', { order: 'OF-1', kind: 'تحميل', description: 'تحميل إضافي', price: 5000 });
eq(withPrice.json.price, null, 'السعر اللي العميل بعته بيتجاهل');

// ---- ٥) طلب مقفول أو مش بتاعه ----
eq(call('POST', '', { order: 'OF-CLOSED', kind: 'تحميل', description: 'حاجة' }).status, 409, 'إضافة على طلب ملغي مرفوضة');
eq(call('POST', '', { order: 'OF-OTHER', kind: 'تحميل', description: 'حاجة' }).status, 404, 'إضافة على طلب عميل تاني مرفوضة');
eq(call('POST', '', { order: 'OF-1', kind: 'تحميل', description: '   ' }).status, 400, 'إضافة من غير وصف مرفوضة');

// ---- ٦) ديزل بتسعّر، وبعدها العميل يقبل ----
eq(call('POST', id + '/accept', {}).status, 409, 'قبول قبل التسعير مرفوض');
const priced = inst.price('CL-P1', id, 1500, 'ops1');
eq(priced.status, 'متسعّر', 'بعد التسعير: متسعّر');
eq(priced.price, 1500, 'السعر ظهر');
eq(priced.can_accept, true, 'القبول متاح');
eq(call('POST', id + '/reject', { reason: 'غالي' }).status, 400, 'رفض بسبب قصير مرفوض');
const acc = call('POST', id + '/accept', {});
eq(acc.json.status, 'مقبول', 'العميل قبل الإضافة');

// ---- ٧) التنفيذ ----
eq(inst.fulfil('CL-P1', id, 'ops1').status, 'منفذ', 'الإضافة اتنفذت');

// ---- ٨) القايمة والفلوس الداخلية ----
const list = call('GET', '', null, { order: 'OF-1' });
ok(list.json.addons.length >= 2, 'القايمة بترجع إضافات الطلب', list.json.addons.length);
const raw = JSON.stringify(list.json);
for (const bad of ['cost', 'commission', 'margin', 'supplier', 'driver_phone', 'profit']) ok(!new RegExp(bad, 'i').test(raw), 'رد العميل مفيهوش ' + bad);

console.log(fails ? '\nFAILED ' + fails : '\nALL OK');
process.exit(fails ? 1 : 0);
