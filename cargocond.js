'use strict';
// 2026-12-15 (قرار main): حالة البضاعة — إقرارين منفصلين: عند الشحن وعند التسليم.
// الشحن يُسجَّل مرة واحدة من السائق قبل التحرك ولا يُعدَّل. والتسليم يُسجَّل عند الاستلام.
const D = require('./db');

const CONDITIONS = ['سليمة', 'تالفة جزئيًا', 'تالفة', 'مختلفة عن الموصوف'];
const KIND = 'حالة البضاعة';
const COLS = {
  loading: ['cargo_condition_loading', 'cargo_condition_loading_note', 'cargo_condition_loading_at', 'cargo_condition_loading_by'],
  delivery: ['cargo_condition_delivery', 'cargo_condition_delivery_note', 'cargo_condition_delivery_at', 'cargo_condition_delivery_by'],
};
let _ok = false;
function ensure() {
  if (_ok) return;
  for (const ph of ['loading', 'delivery']) for (const c of COLS[ph]) { try { D.db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' TEXT'); } catch (e) {} }
  _ok = true;
}

function view(opCode) {
  ensure();
  const r = D.db.prepare('SELECT cargo_condition_loading, cargo_condition_loading_note, cargo_condition_loading_at, cargo_condition_loading_by, cargo_condition_delivery, cargo_condition_delivery_note, cargo_condition_delivery_at, cargo_condition_delivery_by FROM operations WHERE code=?').get(String(opCode || ''));
  if (!r) return null;
  const pack = (ph) => ({ condition: r['cargo_condition_' + ph] || null, note: r['cargo_condition_' + ph + '_note'] || null, at: r['cargo_condition_' + ph + '_at'] || null, by: r['cargo_condition_' + ph + '_by'] || null });
  return { op: opCode, loading: pack('loading'), delivery: pack('delivery'), conditions: CONDITIONS };
}

function photoCount(opCode) {
  try { return D.db.prepare("SELECT count(*) c FROM attachments WHERE entity='operations' AND ref_code=? AND kind=?").get(String(opCode), KIND).c; } catch (e) { return 0; }
}

function record({ op, phase, condition, note, user }) {
  ensure();
  const code = String(op || '').trim();
  const ph = phase === 'delivery' ? 'delivery' : 'loading';
  const label = ph === 'loading' ? 'عند الشحن' : 'عند التسليم';
  const row = D.db.prepare('SELECT cargo_condition_' + ph + ' v FROM operations WHERE code=?').get(code);
  if (!row) { const e = new Error('النقلة غير موجودة. راجع كود النقلة.'); e.status = 404; throw e; }
  if (String(row.v || '').trim()) { const e = new Error('حالة البضاعة ' + label + ' متسجلة بالفعل — الإقرار مايتعدّلش بعد الحفظ.'); e.status = 409; throw e; }
  const cond = String(condition || '').trim();
  if (!CONDITIONS.includes(cond)) { const e = new Error('اختار الحالة من القايمة: ' + CONDITIONS.join(' / ')); e.status = 400; throw e; }
  const nt = String(note || '').trim().slice(0, 500);
  if (cond !== 'سليمة' && nt.length < 3) { const e = new Error('يجب كتابة ملاحظة قصيرة توضح ما رأيته.'); e.status = 400; throw e; }
  if (cond !== 'سليمة' && photoCount(code) < 1) { const e = new Error('تلزم صورة للبضاعة قبل تسجيل حالة غير سليمة.'); e.status = 400; e.code = 'PHOTO_REQUIRED'; throw e; }
  const at = D.now();
  D.tx(() => {
    D.db.prepare('UPDATE operations SET cargo_condition_' + ph + '=?, cargo_condition_' + ph + '_note=?, cargo_condition_' + ph + '_at=?, cargo_condition_' + ph + '_by=? WHERE code=?')
      .run(cond, nt || null, at, user || 'system', code);
    D.audit(user || 'system', 'cargo_condition_' + ph, 'operations', code, { condition: cond, note: nt || null, at });
  });
  try { D.bump(); } catch (e) {}
  return view(code);
}

module.exports = { ensure, record, view, photoCount, CONDITIONS, KIND };
