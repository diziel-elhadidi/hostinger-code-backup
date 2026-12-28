'use strict';
// بوابة النافذة الزمنية على خطة العميل — «النقل بيتزامن مع الخطة».
//   خطة العميل = إطار زمني (start_date..end_date) + كمية + مواعيد سداد، والنقلات بتتجدول جوّه الإطار.
//   التوليد بتاريخ بره الإطار ممنوع افتراضيًا (plan_window_enforce شغال)،
//   ولو المفتاح مقفول بيمر بتسجيل تحذير — القرار التجاري بيتغير بإعداد مش بكود.
//   node test/contractplans-window.test.cjs
const { DatabaseSync } = require('node:sqlite');
const { create } = require('../contractplans.js');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('✓ ' + name); }
  else { fail++; console.log('✗ ' + name + (extra ? ' — ' + extra : '')); }
};
const throws = (fn, name, status) => {
  try { fn(); fail++; console.log('✗ ' + name + ' — مفيش رفض'); }
  catch (e) {
    if (status && e.status !== status) { fail++; console.log('✗ ' + name + ' — رفض بكود ' + e.status + ' مش ' + status + ': ' + e.message); return; }
    pass++; console.log('✓ ' + name + ' (' + e.message + ')');
  }
};

function boot(opts) {
  const o = opts || {};
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE parties (code TEXT PRIMARY KEY, type TEXT, name_ar TEXT, active INTEGER DEFAULT 1)");
  db.exec("INSERT INTO parties (code,type,name_ar) VALUES ('C1','عميل مباشر','شركة النيل'),('K1','عميل باطن','مقاول الصحراء')");
  const audited = [], offers = [];
  let seq = 0;
  const clock = { t: '2026-12-28T09:00:00.000Z' };
  const settings = Object.assign({ payment_methods: ['نقدي', 'تحويل بنكي', 'إنستاباي', 'شيك'] }, o.settings || {});
  const cp = create({
    db,
    now: () => clock.t,
    audit: (by, action, entity, id, detail) => audited.push({ by, action, entity, id, detail }),
    settings: () => settings,
    insertOffer: (row, by) => { offers.push(Object.assign({ by }, row)); seq += 1; return 'OF-' + String(seq).padStart(4, '0'); },
    guard: () => {},
  });
  cp.ensure();
  return { db, cp, audited, offers, clock, settings };
}

const base = {
  name: 'نقل رمل — ٥٠ نقلة', entity_kind: 'مصنع', entity_name: 'مصنع النيل', from_place: 'الصالحية الجديدة', to_place: 'العاشر من رمضان',
  cargo: 'رمل', truck_type: 'تريلا فرش', contractor: 'K1',
  total_qty: 50, qty_unit: 'نقلة', agreed_price: 4200,
  start_date: '2027-01-01', end_date: '2027-03-31',
  schedule: [
    { due_date: '2027-01-15', amount: 84000, method: 'تحويل بنكي' },
    { due_date: '2027-02-15', amount: 84000, method: 'شيك' },
    { due_date: '2027-03-15', amount: 42000, method: 'نقدي' },
  ],
};

function active(cp, extra) {
  const p = cp.create('C1', Object.assign({}, base, extra || {}), 'client1');
  cp.approve('C1', p.id, 'staff', 'ops1');
  return cp.start('C1', p.id, 'ops1');
}

// 1) المفتاح شغال افتراضيًا (مفيش إعداد) — بره الإطار مرفوض
{
  const { cp, offers, audited } = boot();
  const p = active(cp);
  throws(() => cp.generate('C1', p.id, { count: 1, date: '2026-12-20' }, 'ops1'), 'نقلة قبل بداية الخطة مرفوضة (المفتاح الافتراضي)', 409);
  throws(() => cp.generate('C1', p.id, { count: 1, date: '2027-04-05' }, 'ops1'), 'نقلة بعد نهاية الخطة مرفوضة (المفتاح الافتراضي)', 409);
  ok(offers.length === 0, 'مفيش طلب اتولد من المحاولتين المرفوضتين');
  ok(!audited.some((x) => x.action === 'contract_plan_window_warn'), 'الرفض مش بيسجل تحذير — مفيش مرور');
}

// 2) التاريخ الافتراضي (النهاردة) بره الإطار برضه مرفوض — النهاردة ٢٠٢٦-١٢-٢٨
{
  const { cp, offers } = boot();
  const p = active(cp);
  throws(() => cp.generate('C1', p.id, { count: 1 }, 'ops1'), 'توليد من غير تاريخ والنهاردة بره الإطار مرفوض', 409);
  ok(offers.length === 0, 'مفيش طلب اتولد');
}

// 3) جوه الإطار — بيمر والطلب بياخد تاريخه
{
  const { cp, offers } = boot();
  const p = active(cp);
  const g = cp.generate('C1', p.id, { count: 2, date: '2027-02-01' }, 'ops1');
  ok(g.ok && g.orders.length === 2, 'التوليد جوه الإطار مسموح', String(g.orders.length));
  ok(offers.every((o) => o.date === '2027-02-01'), 'كل طلب بتاريخ النقلة المطلوب', JSON.stringify(offers.map((o) => o.date)));
  ok(Array.isArray(g.window_warnings) && g.window_warnings.length === 0, 'مفيش تحذير على نقلة جوه الإطار');
  ok(g.date === '2027-02-01', 'النتيجة بترجّع تاريخ النقلة', g.date);
}

// 4) حدود الإطار نفسه مسموحة (أول يوم وآخر يوم)
{
  const { cp } = boot();
  const p = active(cp);
  const a = cp.generate('C1', p.id, { count: 1, date: '2027-01-01' }, 'ops1');
  const b = cp.generate('C1', p.id, { count: 1, date: '2027-03-31' }, 'ops1');
  ok(a.ok && b.ok, 'أول يوم وآخر يوم في الإطار مسموحين');
  ok(b.committed === 2 && b.remaining === 48, 'العدّاد اتحدّث على الحدّين', b.committed + '/' + b.remaining);
}

// 5) المفتاح مقفول — بيمر بتسجيل تحذير
{
  const { cp, offers, audited } = boot({ settings: { plan_window_enforce: false } });
  const p = active(cp);
  const g = cp.generate('C1', p.id, { count: 1, date: '2027-05-10' }, 'ops1');
  ok(g.ok && g.orders.length === 1, 'المفتاح مقفول: نقلة بره الإطار بتعدّي', String(g.orders.length));
  ok(offers[0].date === '2027-05-10', 'التاريخ اللي بره الإطار محفوظ على الطلب');
  ok(g.window_warnings.length === 1 && g.window_warnings[0].includes('2027-05-10'), 'التحذير راجع في نتيجة التوليد', JSON.stringify(g.window_warnings));
  ok(audited.some((x) => x.action === 'contract_plan_window_warn'), 'التحذير اتسجل في التدقيق');
  const w = audited.find((x) => x.action === 'contract_plan_window_warn');
  ok(w && w.detail && w.detail.date === '2027-05-10' && w.detail.start_date === '2027-01-01' && w.detail.end_date === '2027-03-31',
    'التدقيق فيه التاريخ والإطار', JSON.stringify(w && w.detail));
}

// 6) المفتاح مقفول والتاريخ جوه الإطار — مفيش تحذير
{
  const { cp, audited } = boot({ settings: { plan_window_enforce: false } });
  const p = active(cp);
  const g = cp.generate('C1', p.id, { count: 1, date: '2027-02-20' }, 'ops1');
  ok(g.ok && g.window_warnings.length === 0, 'جوه الإطار: مفيش تحذير حتى والمفتاح مقفول');
  ok(!audited.some((x) => x.action === 'contract_plan_window_warn'), 'مفيش أثر تحذير في التدقيق');
}

// 7) المفتاح شغال صريح (1 / 'شغال') — بيفضل يرفض
{
  for (const v of [true, 1, '1', 'on', 'شغال']) {
    const { cp } = boot({ settings: { plan_window_enforce: v } });
    const p = active(cp);
    throws(() => cp.generate('C1', p.id, { count: 1, date: '2027-06-01' }, 'ops1'), 'المفتاح = ' + JSON.stringify(v) + ' → رفض', 409);
  }
}

// 8) كل خطة شغالة إطارها كامل: الاعتماد نفسه بيرفض خطة من غير بداية/نهاية.
//    يعني بوابة النافذة دايمًا عندها مدى تقيس عليه (فروع «إطار مفتوح» في الكود دفاعية بس).
{
  const { cp } = boot();
  const noStart = cp.create('C1', Object.assign({}, base, { start_date: null }), 'client1');
  throws(() => cp.approve('C1', noStart.id, 'staff', 'ops1'), 'خطة من غير بداية ما تتعمدش', 400);
  const noEnd = cp.create('C1', Object.assign({}, base, { end_date: null }), 'client1');
  throws(() => cp.approve('C1', noEnd.id, 'staff', 'ops1'), 'خطة من غير نهاية ما تتعمدش', 400);
  const p = active(cp);
  ok(!!p.start_date && !!p.end_date, 'الخطة الشغالة إطارها كامل', p.start_date + ' ← ' + p.end_date);
}

// 10) تاريخ مش سليم — ٤٠٠
{
  const { cp } = boot();
  const p = active(cp);
  throws(() => cp.generate('C1', p.id, { count: 1, date: 'abc' }, 'ops1'), 'تاريخ مش سليم مرفوض', 400);
}

// 11) بوابة النافذة مش بتسبق فحص الكمية — الرسالة لسه بتاعة الكمية
{
  const { cp } = boot();
  const p = active(cp, { total_qty: 5, schedule: [{ due_date: '2027-02-15', amount: 21000, method: 'نقدي' }] });
  try {
    cp.generate('C1', p.id, { count: 6, date: '2027-05-10' }, 'ops1');
    fail++; console.log('✗ توليد أكبر من الكمية مرفوض — مفيش رفض');
  } catch (e) {
    ok(e.status === 409 && e.message.includes('أكبر من المتبقي'), 'الرفض لسه على الكمية مش على النافذة', e.message);
  }
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
