'use strict';
// حقول إضافية على الرحلة بتتعرّف من جوه النظام (من الإعدادات)، وبتتطبّق حسب نوع الرحلة. مكان مفتوح للرحلات الدولية دلوقتي،
// ومن غير كود: الأدمن يضيف الحقل (اسم، نوع، ينطبق على أنهي رحلات)، وبعدين الموظف يملاه على الرحلة.
// التعريف: [{ key, label, type: text|number|date|select, scope: الكل|داخلي|دولي|عقود, opts: [] (للاختيار), required: false }]
// القيم في جدول مستقل (op_extras)، فلا تعديل في جدول الرحلات ولا في حساباته. ولا تدخل في أي حساب مالي.
const D = require('./db');

const TYPES = ['text', 'number', 'date', 'select'];
const SCOPES = ['الكل', 'داخلي', 'دولي', 'عقود'];
const MAX_FIELDS = 40;
const clip = (v, n) => String(v ?? '').trim().slice(0, n);

const defs = () => { const v = D.getSettings().trip_extra_fields; return Array.isArray(v) ? v : []; };
// تنظيف وفحص التعريفات قبل الحفظ
function cleanDefs(list, bad) {
  if (!Array.isArray(list)) throw bad('تعريف الحقول يجب أن يكون قائمة');
  if (list.length > MAX_FIELDS) throw bad('الحد الأقصى ' + MAX_FIELDS + ' حقل');
  const seen = new Set(); const out = [];
  for (const f of list) {
    const key = clip(f && f.key, 30).toLowerCase(); if (!/^[a-z][a-z0-9_]{1,29}$/.test(key)) throw bad('مفتاح الحقل: حروف إنجليزية صغيرة وأرقام و_ (يبدأ بحرف)');
    if (seen.has(key)) throw bad('مفتاح مكرر: ' + key); seen.add(key);
    const label = clip(f.label, 60); if (label.length < 2) throw bad('اكتب اسم الحقل (' + key + ')');
    const type = TYPES.includes(f.type) ? f.type : 'text'; const scope = SCOPES.includes(f.scope) ? f.scope : 'الكل';
    const opts = type === 'select' ? [...new Set((Array.isArray(f.opts) ? f.opts : []).map(x => clip(x, 60)).filter(Boolean))].slice(0, 40) : [];
    if (type === 'select' && opts.length < 2) throw bad('حقل الاختيار محتاج خيارين على الأقل (' + label + ')');
    out.push({ key, label, type, scope, opts, required: !!f.required, active: f.active !== false });
  }
  return out;
}
const applicable = (scope) => defs().filter(f => f.active !== false && (f.scope === 'الكل' || f.scope === scope));
const valuesOf = (op) => Object.fromEntries(D.db.prepare('SELECT k, v FROM op_extras WHERE operation=?').all(op).map(r => [r.k, r.v]));
function view(o) { const vals = valuesOf(o.code); return { operation: o.code, trip_scope: o.trip_scope || 'داخلي', fields: applicable(o.trip_scope || 'داخلي').map(f => Object.assign({}, f, { value: vals[f.key] ?? '' })) }; }
// حفظ قيم (بس للحقول المنطبقة على نوع الرحلة)
function save({ o, values, by, bad }) {
  if (!values || typeof values !== 'object') throw bad('القيم مطلوبة'); const fs = new Map(applicable(o.trip_scope || 'داخلي').map(f => [f.key, f]));
  const clean = {};
  for (const [k, raw] of Object.entries(values)) {
    const f = fs.get(k); if (!f) throw bad('الحقل ' + k + ' غير منطبق على رحلة ' + (o.trip_scope || 'داخلي')); const v = clip(raw, 300);
    if (v === '') { if (f.required) throw bad(f.label + ' مطلوب'); clean[k] = ''; continue; }
    if (f.type === 'number' && !Number.isFinite(+v)) throw bad(f.label + ': رقم'); if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw bad(f.label + ': تاريخ بصيغة 2026-12-31');
    if (f.type === 'select' && !f.opts.includes(v)) throw bad(f.label + ': القيمة ليست من الخيارات'); clean[k] = v;
  }
  D.tx(() => { for (const [k, v] of Object.entries(clean)) { if (v === '') D.db.prepare('DELETE FROM op_extras WHERE operation=? AND k=?').run(o.code, k); else D.db.prepare('INSERT INTO op_extras(operation,k,v,by,at) VALUES(?,?,?,?,?) ON CONFLICT(operation,k) DO UPDATE SET v=excluded.v, by=excluded.by, at=excluded.at').run(o.code, k, v, by, D.now()); } });
  D.audit(by, 'extras_set', 'operations', o.code, { keys: Object.keys(clean) }); return { ok: true };
}
module.exports = { defs, cleanDefs, applicable, view, save, TYPES, SCOPES };
