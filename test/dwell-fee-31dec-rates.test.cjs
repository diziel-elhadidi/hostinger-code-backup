'use strict';
// DWELL-FEE — قرار محمد ٣١ ديسمبر ٢٠٢٦ (رسالة 317740080):
//   ٦ ساعات تحميل + ٦ ساعات تفريغ مجانًا — منفصلين · بعدها كل ٦ ساعات بلوك:
//   ٥٠٠ ج فرش · ٧٥٠ ج براد. مثال محمد المؤكَّد: تحميل ٨ + تفريغ ١٠ = بلوك لكل واحد = ١٠٠٠ ج (فرش).
const H = require('./_ujops');
const { D } = H.boot('dwell31');
const t = H.harness();
const DW = require('../dwell');
DW.ensure();
const s = H.seed(D);
const setMarks = (op, loadH, unloadH) => {
  const base = Date.parse('2026-12-20T00:00:00Z');
  const iso = (ms) => new Date(ms).toISOString();
  const marks = {
    load_arrived: { at: iso(base) }, load_done: { at: iso(base + loadH * 3600000) },
    unload_arrived: { at: iso(base + loadH * 3600000) }, unload_done: { at: iso(base + (loadH + unloadH) * 3600000) },
  };
  D.db.prepare('UPDATE operations SET dwell_json=? WHERE code=?').run(JSON.stringify({ marks }), op);
  return D.db.prepare('SELECT * FROM operations WHERE code=?').get(op);
};
const total = (op) => { const r = DW.invoiceLines(op); return { total: r.total, blocks: (r.lines || []).filter((l) => l.kind === 'dwell').map((l) => l.side + ':' + l.blocks + '@' + l.block_fee_egp) }; };

D.db.prepare("UPDATE trucks SET type=? WHERE code=?").run('تريلا فرش (سطحة)', s.truck);
const a = total(setMarks(s.op, 8, 10));
t.ok(a.total === 1000, 'مثال محمد: تحميل ٨ + تفريغ ١٠ (فرش) = بلوك لكل جهة = ١٠٠٠ ج', a);
t.ok(a.blocks.join(',') === 'تحميل:1@500,تفريغ:1@500', 'بلوك واحد لكل جهة بسعر ٥٠٠', a.blocks);

D.db.prepare("UPDATE trucks SET type=? WHERE code=?").run('تريلا مبردة', s.truck);
const b = total(setMarks(s.op, 8, 10));
t.ok(b.total === 1500, 'نفس المثال بعربية براد = بلوكين × ٧٥٠ = ١٥٠٠ ج', b);
t.ok(b.blocks.join(',') === 'تحميل:1@750,تفريغ:1@750', 'سعر البراد ٧٥٠ على الجهتين (نوع العربية مش الجهة)', b.blocks);

D.db.prepare("UPDATE trucks SET type=? WHERE code=?").run('تريلا فرش (سطحة)', s.truck);
const c = total(setMarks(s.op, 24, 0));
t.ok(c.total === 1500, '٢٤ ساعة انتظار على التحميل بس = ١٨ مدفوعة = ٣ بلوكات × ٥٠٠ = ١٥٠٠ ج', c);

const d = total(setMarks(s.op, 6, 6));
t.ok(d.total === 0, '٦ + ٦ = جوّه السماح = صفر', d);
