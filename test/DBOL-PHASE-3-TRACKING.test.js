'use strict';
// ============================================================================
// test/DBOL-PHASE-3-TRACKING.test.js — البند: DBOL-PHASE-3-TRACKING
//   «المرحلة ٣ — التشغيل والتتبع: GPS · أحداث تشغيلية · تنبيهات تأخر وانحراف ·
//    لوحة حالة الشحنة»
//   معيار القبول: الشحنة بتبان على الخريطة، وأي تأخر أو انحراف بيطلع تنبيه مربوط بالشحنة.
//   node test/DBOL-PHASE-3-TRACKING.test.js
// ============================================================================
const N = require('./_named')('DBOL-PHASE-3-TRACKING');
const D = N.boot();
const B = N.req('bol');
const T = N.req('dbol');
const db = D.db;

const bol = B.issue({ opCode: 'OP-P3-1', snapshot: { route: { from_place: 'القاهرة', to_place: 'مرسى مطروح' }, cargo: { desc: 'أسمنت', tons: 30 }, truck: { plate: 'TRK-P3' }, money: { client_total: 8000 } }, isTest: true }, 'mohamed');

try {
  // ── أحداث تشغيلية على الشحنة ─────────────────────────────────────────────
  const e1 = T.addEvent(bol.bol_no, { kind: 'تحميل', note: 'العربية اتحملت ٣٠ طن', by_role: 'driver' }, 'driver.user');
  N.ok(e1.op_code === 'OP-P3-1' && e1.kind === 'تحميل', '١) حدث تشغيلي متسجل على النقلة');
  T.addEvent(bol.bol_no, { kind: 'تحرك', note: 'خرجت من المصنع', by_role: 'driver' }, 'driver.user');
  const ev = T.events(bol.bol_no);
  N.ok(ev.events.length === 2, '٢) الأحداث بترجع مرتبة على الشحنة');
  N.ok(ev.events[0].kind === 'تحميل', '٣) أول حدث هو التحميل');

  // ── تنبيهات: مفيش تنبيه لما مفيش بيانات ──────────────────────────────────
  const clean = T.alerts(bol.bol_no, { now: '2026-12-29T10:00:00Z' });
  N.ok(clean && Array.isArray(clean.alerts), '٤) التنبيهات بترجع قايمة فاضية مش خطأ');
  N.ok(clean.alerts.length === 0, '٥) من غير تأخر ولا GPS قديم ⇒ مفيش تنبيه');

  // ── GPS: موقع حديث = الشحنة على الخريطة ─────────────────────────────────
  try { db.prepare('INSERT INTO truck_positions(truck,lat,lng,ts) VALUES(?,?,?,?)').run('TRK-P3', 30.1, 31.2, '2026-12-29T09:30:00Z'); } catch (e) { }
  const fresh = T.alerts(bol.bol_no, { now: '2026-12-29T10:00:00Z' });
  N.ok(!fresh.alerts.some((a) => a.type === 'no_gps'), '٦) موقع حديث ⇒ مفيش تنبيه GPS متأخر');

  // ── GPS قديم = تنبيه ────────────────────────────────────────────────────
  const stale = T.alerts(bol.bol_no, { now: '2026-12-29T18:00:00Z' });
  N.ok(stale.alerts.some((a) => a.type === 'no_gps'), '٧) آخر موقع قديم بأكتر من ساعتين ⇒ تنبيه مربوط بالشحنة', JSON.stringify(stale.alerts));

  // ── انحراف: المسافة للوجهة زادت ─────────────────────────────────────────
  const dev = T.alerts(bol.bol_no, { now: '2026-12-29T10:00:00Z', dest: { lat: 31.35, lng: 27.24 }, prev_km: 50 });
  N.ok(dev.alerts.some((a) => a.type === 'deviation'), '٨) المسافة للوجهة زادت ⇒ تنبيه انحراف', JSON.stringify(dev.alerts));

  // ── لوحة حالة الشحنة ────────────────────────────────────────────────────
  const b = T.board({ now: '2026-12-29T10:00:00Z', limit: 10 });
  N.ok(b.count >= 1, '٩) اللوحة فيها الشحنة');
  const row = b.shipments.find((x) => x.op_code === 'OP-P3-1');
  N.ok(!!row && row.bol_no === bol.bol_no, '١٠) صف الشحنة مربوط برقم البوليصة');
  N.ok(!!row && typeof row.alerts === 'number', '١١) كل صف فيه عدد التنبيهات');

  // ── تأخر: تاريخ تسليم عدّى والنقلة لسه مش مسلّمة ────────────────────────
  // صف النقلة بيتزرع is_test=0 عشان يبان للقراءة المفلترة (فلتر الصفوف التجريبية في النظام).
  try {
    db.prepare("INSERT INTO operations(code,offer,truck,cargo,status,start_date,delivery_date,is_test) VALUES(?,?,?,?,?,?,?,?)")
      .run('OP-P3-LATE', 'OF-P3', 'TRK-P3', 'أسمنت', 'في الطريق', '2026-12-20', '2026-12-25', 0);
    const lateBol = B.issue({ opCode: 'OP-P3-LATE', snapshot: { route: {}, cargo: { desc: 'أسمنت' }, truck: { plate: 'TRK-P3' }, money: { client_total: 100 } }, isTest: true }, 'mohamed');
    const late = T.alerts(lateBol.bol_no, { now: '2026-12-29T10:00:00Z' });
    N.ok(late.alerts.some((a) => a.type === 'delay'), '١٢) تاريخ التسليم عدّى والنقلة مش مسلّمة ⇒ تنبيه تأخر', JSON.stringify(late.alerts));
    N.ok(late.alerts.find((a) => a.type === 'delay').hours > 0, '١٣) التنبيه فيه عدد ساعات التأخر');
  } catch (e) { N.ok(false, 'فحص التأخر وقع', String((e && e.message) || e)); }

  // ── شحنة مش موجودة ──────────────────────────────────────────────────────
  N.ok(T.alerts('DZL-2026-999999') === null, '١٤) شحنة مش موجودة ⇒ null');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
