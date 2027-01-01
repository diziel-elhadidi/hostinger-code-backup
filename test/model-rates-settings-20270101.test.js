'use strict';
// ============================================================================
// test/model-rates-settings-20270101.test.js — MODEL-RATES (١ يناير ٢٠٢٧، أمر main)
//
//   العيب قبل الباتش: نسب الموديل الأربعة (truck_pct · diesel_pct · driver_pct ·
//   client_markup_pct) كانت متزرعة في meta.js:246-253 ومفيش مسار يغيّرها:
//     • مش في KNOWN ⇒ PUT /api/settings بيرفضها «مفتاح إعداد غير معروف».
//     • مش في OWNER_ONLY ولا في قايمة stepup ⇒ لو دخلت، مفيش حماية ولا تأكيد هوية.
//     • مش في شاشة الإعدادات ⇒ المالك مش شايفها أصلاً.
//
//   اللي الفحص ده بيثبته:
//     (١) المالك بيغيّر الأربعة — القيمة بتتحفظ فعلًا في settings.
//     (٢) كل تغيير بيتسجل في التدقيق بالقديم والجديد (action = settings_<key>).
//     (٣) القيمة الغلط بترفض برسالة واضحة ومفيش أي تغيير: 80 بدل 0.80 · تحت الحد ·
//         فوق الحد · نص مش رقم.
//     (٤) غير المالك مرفوض (403) ومفيش كتابة — حتى لو admin.
//     (٥) مفتاح غير معروف لسه بيترفض ومفيش أي تغيير (صفر انحدار على release).
//
//   node test/model-rates-settings-20270101.test.js
// ============================================================================
process.env.CREDIT_GATE_MODE = 'off';
const H = require('./_evharness').boot('modelrates');
const D = H.D;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const near = (a, b) => Math.abs(Number(a) - Number(b)) < 1e-9;
const setting = (k) => { const s = D.getSettings() || {}; return s[k]; };

// المالك: role=admin + صف في owner_accounts (itperms.isOwner)
const ownId = H.user('own-mr-0101', 'admin');
H.ins('owner_accounts', { username: 'own-mr-0101', decision_txt: 'owner', set_by: 'test', at: '2027-01-01' });
const cOwn = H.sess(ownId);
// أدمن مش مالك
const admId = H.user('adm-mr-0101', 'admin');
const cAdm = H.sess(admId);

const put = (cookie, body) => H.call('PUT', '/api/settings', { cookie, body });
const auditOf = (key) => { try { return D.db.prepare('SELECT "user",action,code,detail FROM audit WHERE code=? ORDER BY id DESC LIMIT 5').all(String(key)); } catch (e) { return []; } };

(async () => {
  // ---- ١) المالك بيغيّر truck_pct ----
  const before = setting('truck_pct');
  const r1 = await put(cOwn, { truck_pct: 0.85 });
  ok(r1.status === 200, '١) المالك يغيّر truck_pct (200)', { status: r1.status, body: String(r1.body).slice(0, 160) });
  ok(near(setting('truck_pct'), 0.85), '١) القيمة اتحفظت 0.85', setting('truck_pct'));
  const a1 = auditOf('truck_pct');
  ok(a1.length > 0 && a1[0].action === 'settings_truck_pct', '١) اتحفظ سطر تدقيق settings_truck_pct', a1[0]);
  ok(a1.length > 0 && JSON.parse(a1[0].detail || '{}').after === 0.85, '١) التدقيق فيه القيمة الجديدة', a1[0] && a1[0].detail);
  ok(a1.length > 0 && Number(JSON.parse(a1[0].detail || '{}').before) === Number(before), '١) التدقيق فيه القيمة القديمة', a1[0] && a1[0].detail);

  // ---- ٢) 80 بدل 0.80 = رفض واضح ومفيش تغيير ----
  const keep = setting('truck_pct');
  const r2 = await put(cOwn, { truck_pct: 80 });
  ok(r2.status === 400, '٢) 80 مرفوضة (400)', { status: r2.status });
  ok(/0\.85|الكسر|مش 80/.test(String(r2.body || '')), '٢) الرسالة بتقول الصيغة الصح', String(r2.body).slice(0, 120));
  ok(near(setting('truck_pct'), keep), '٢) القيمة ماتغيّرتش', setting('truck_pct'));

  // ---- ٣) تحت الحد وفوقه = رفض ----
  const r3 = await put(cOwn, { truck_pct: 0.3 });
  ok(r3.status === 400 && near(setting('truck_pct'), keep), '٣) تحت الحد مرفوض ومفيش تغيير', { status: r3.status });
  const r4 = await put(cOwn, { truck_pct: 0.99 });
  ok(r4.status === 400 && near(setting('truck_pct'), keep), '٣) فوق الحد مرفوض ومفيش تغيير', { status: r4.status });
  const r5 = await put(cOwn, { diesel_pct: 'نص' });
  ok(r5.status === 400, '٣) نص مش رقم مرفوض', { status: r5.status });

  // ---- ٤) الباقي: diesel · driver · client_markup ----
  const r6 = await put(cOwn, { diesel_pct: 0.09, driver_pct: 0.12, client_markup_pct: 0.18 });
  ok(r6.status === 200, '٤) التلاتة الباقيين اتحفظوا (200)', { status: r6.status, body: String(r6.body).slice(0, 160) });
  ok(near(setting('diesel_pct'), 0.09) && near(setting('driver_pct'), 0.12) && near(setting('client_markup_pct'), 0.18),
    '٤) القيم التلاتة اتحفظت', { d: setting('diesel_pct'), dr: setting('driver_pct'), m: setting('client_markup_pct') });
  ok(auditOf('diesel_pct').length > 0 && auditOf('driver_pct').length > 0 && auditOf('client_markup_pct').length > 0,
    '٤) التلاتة ليهم سطور تدقيق');

  // ---- ٥) غير المالك مرفوض ----
  const keepD = setting('diesel_pct');
  const r7 = await put(cAdm, { diesel_pct: 0.2 });
  ok(r7.status === 403, '٥) أدمن مش مالك مرفوض (403)', { status: r7.status });
  ok(near(setting('diesel_pct'), keepD), '٥) القيمة ماتغيّرتش بعد محاولة الأدمن', setting('diesel_pct'));

  // ---- ٦) مفتاح غير معروف = رفض ومفيش تغيير (صفر انحدار) ----
  const snap = JSON.stringify(D.getSettings());
  const r8 = await put(cOwn, { not_a_real_key_0101: 0.5 });
  ok(r8.status === 400, '٦) مفتاح غير معروف مرفوض (400)', { status: r8.status });
  ok(JSON.stringify(D.getSettings()) === snap, '٦) مفيش أي إعداد اتغير بعد الرفض');

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('EXC ' + (e && e.stack || e)); process.exit(1); });
