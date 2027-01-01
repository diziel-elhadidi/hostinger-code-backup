'use strict';
/* ============================================================================
   ownerdash-plans.js — تجميع أرقام «الخطط» من snapshot الشيت (منطق خالص)
   ----------------------------------------------------------------------------
   مدخلات: snapshot من تاب «خطة الإقفال النهائية» — صف لكل بند:
     [الكود, الحالة (عمود F), البند الكبير (عمود Y), المرحلة (عمود Z), يمنع الإطلاق (عمود AB)]
   مخرجات: مراحل بخمسة أعمدة + أبواب بعددها ونسبتها + إجمالي.
   مفيش أي رقم مكتوب هنا — كل حاجة بتتحسب من الصفوف.
   الملف ده مفيهوش أي اعتماد على قاعدة البيانات، فبيتقاس لوحده في التيست.
   ========================================================================== */

const PHASES = [
  { key: 'tomorrow', ar: 'بكرة', en: 'Tomorrow' },
  { key: 'this_week', ar: 'الأسبوع ده', en: 'This week' },
  { key: 'before_launch', ar: 'قبل الإطلاق', en: 'Before launch' },
  { key: 'after_launch', ar: 'بعد الإطلاق', en: 'After launch' },
  { key: 'eng_track', ar: 'مسار منفصل (هندسي)', en: 'Engineering track' },
];

// «مقفول» = مقفول بدليل فعلي. «مبني — مستني إثبات» مش مقفول، وبيتعدّ لوحده.
const CLOSED = ['مقفول — بدليل', 'مقفول', 'مقفول — دليل تشغيلي'];
const BUILT = ['مبني — مستني إثبات'];
const YES = ['نعم', 'yes', 'YES', 'true', 'TRUE', '1'];

const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const pct = (a, b) => (b ? r2((a / b) * 100) : 0);

function aggregate(snap) {
  const rows = (snap && Array.isArray(snap.rows)) ? snap.rows : [];
  const byPhase = new Map(PHASES.map((p) => [p.key, { total: 0, closed: 0, built: 0 }]));
  const doors = new Map();
  const byStatus = {};
  let items = 0, closed = 0, built = 0, blockers = 0, blockerUnknown = 0;

  for (const row of rows) {
    if (!row || !row[0]) continue;
    items++;
    const st = String(row[1] || '').trim() || 'غير محدد';
    const isClosed = CLOSED.includes(st);
    const isBuilt = BUILT.includes(st);
    byStatus[st] = (byStatus[st] || 0) + 1;
    if (isClosed) closed++;
    if (isBuilt) built++;

    const b = String(row[4] || '').trim();
    if (!b) blockerUnknown++; else if (YES.includes(b)) blockers++;

    const door = String(row[2] || '').trim() || 'غير مصنف';
    if (!doors.has(door)) doors.set(door, { ar: door, total: 0, closed: 0, built: 0, by_phase: {} });
    const d = doors.get(door);
    d.total++; if (isClosed) d.closed++; if (isBuilt) d.built++;

    const phaseAr = String(row[3] || '').trim();
    const ph = PHASES.find((p) => p.ar === phaseAr);
    if (ph) {
      d.by_phase[ph.key] = (d.by_phase[ph.key] || 0) + 1;
      const p = byPhase.get(ph.key);
      p.total++; if (isClosed) p.closed++; if (isBuilt) p.built++;
    }
  }

  return {
    rows_read: rows.length,
    totals: { items, closed, built, open: items - closed - built, pct: pct(closed, items), blockers, blocker_unknown: blockerUnknown, by_status: byStatus },
    phases: PHASES.map((p) => {
      const v = byPhase.get(p.key);
      return { key: p.key, ar: p.ar, en: p.en, total: v.total, closed: v.closed, built: v.built, pct: pct(v.closed, v.total) };
    }),
    doors: [...doors.values()]
      .map((d) => ({ ar: d.ar, total: d.total, closed: d.closed, built: d.built, pct: pct(d.closed, d.total), by_phase: d.by_phase }))
      .sort((a, b) => b.total - a.total || String(a.ar).localeCompare(String(b.ar))),
  };
}

module.exports = { aggregate, PHASES, CLOSED, BUILT };
