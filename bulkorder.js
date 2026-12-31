'use strict';
// ============================================================================
// bulkorder.js — طلب مجمع من ملف (بند 2639 CLIENT-BULK-ORDER-EXCEL)
//
// العميل بيرفع شيت فيه كذا نقلة مرة واحدة. القواعد:
//   ١) **الصف الغلط بيترفض لوحده بسطر وسببه** — الملف كله ما بيترماش.
//   ٢) **معاينة قبل الحفظ**: نفس الفاليديشن بيشتغل في المعاينة والتنفيذ (دالة واحدة).
//   ٣) **الملف المرفوض** بيتنزّل فيه نفس الأسباب (CSV: نفس الأعمدة + سبب الرفض).
//
// الشيت بيتقبل CSV نصي أو مصفوفة صفوف جاهزة. الأعمدة (بالعربي أو الإنجليزي):
//   من · إلى · التاريخ · البضاعة · الوزن · العدد · ملاحظات
// ============================================================================
const D = require('./db');

const COLS = {
  from: ['من', 'from', 'from_place', 'منين'],
  to: ['إلى', 'الى', 'to', 'to_place', 'لفين'],
  date: ['التاريخ', 'date', 'تاريخ'],
  cargo: ['البضاعة', 'cargo', 'بضاعة'],
  weight: ['الوزن', 'weight', 'weight_kg', 'وزن'],
  pieces: ['العدد', 'pieces', 'عدد'],
  notes: ['ملاحظات', 'notes', 'note', 'ملاحظة'],
};
const normKey = (s) => String(s == null ? '' : s).trim().toLowerCase();
const pickCol = (header) => {
  const map = {};
  header.forEach((h, i) => { const k = normKey(h); for (const f of Object.keys(COLS)) if (COLS[f].some((c) => normKey(c) === k) && map[f] == null) map[f] = i; });
  return map;
};

// CSV بسيط: فواصل , أو ; أو tab، مع دعم علامات التنصيص
function parseCsv(text) {
  const src = String(text == null ? '' : text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!src) return { header: [], rows: [] };
  const sep = (() => { const l = src.split('\n')[0]; const c = [',', ';', '\t'].map((s) => [s, l.split(s).length]); c.sort((a, b) => b[1] - a[1]); return c[0][1] > 1 ? c[0][0] : ','; })();
  const lines = src.split('\n').filter((l) => l.trim() !== '');
  const split = (line) => {
    const out = []; let cur = ''; let q = false;
    for (let i = 0; i < line.length; i++) { const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === sep) { out.push(cur); cur = ''; } else cur += ch; }
    out.push(cur); return out.map((x) => String(x).trim());
  };
  const header = split(lines[0]);
  const rows = lines.slice(1).map((l, i) => ({ row: i + 2, cells: split(l) }));
  return { header, rows };
}

const numOrNull = (v) => { const s = String(v == null ? '' : v).replace(/[,٬\s]/g, ''); if (s === '') return null; const n = Number(s); return Number.isFinite(n) ? n : NaN; };
const dateOk = (v) => { const s = String(v == null ? '' : v).trim(); if (!s) return null; const t = Date.parse(s); return Number.isFinite(t) ? s.slice(0, 10) : NaN; };

// فاليديشن صف واحد — بيرجّع { ok, errors[], data }
function validateRow(cells, map) {
  const get = (f) => (map[f] == null ? '' : String(cells[map[f]] == null ? '' : cells[map[f]]).trim());
  const errors = [];
  const from = get('from'); const to = get('to');
  if (from.length < 2) errors.push('«من» ناقص أو قصير');
  if (to.length < 2) errors.push('«إلى» ناقص أو قصير');
  const dRaw = get('date'); const d = dateOk(dRaw);
  if (dRaw && d === null) errors.push('التاريخ فاضي');
  if (dRaw && Number.isNaN(d)) errors.push('التاريخ مش مفهوم: ' + dRaw);
  const w = numOrNull(get('weight')); if (Number.isNaN(w)) errors.push('الوزن مش رقم: ' + get('weight')); else if (w != null && !(w > 0)) errors.push('الوزن لازم أكبر من صفر');
  const pc = numOrNull(get('pieces')); if (Number.isNaN(pc)) errors.push('العدد مش رقم: ' + get('pieces')); else if (pc != null && !(pc > 0)) errors.push('العدد لازم أكبر من صفر');
  const cargo = get('cargo'); const notes = get('notes');
  if (cargo.length > 200) errors.push('البضاعة أطول من ٢٠٠ حرف');
  return { ok: errors.length === 0, errors,
    data: { from_place: from, to_place: to, date: (d && !Number.isNaN(d)) ? d : null, cargo: cargo || '', weight_kg: w == null || Number.isNaN(w) ? null : w, pieces: pc == null || Number.isNaN(pc) ? null : pc, notes: notes || '' } };
}

// المعاينة والتنفيذ على نفس الدالة — مفيش فاليديشن تاني في مكان تاني
function review(input) {
  const csvText = typeof input === 'string' ? input : (input && input.csv);
  const parsed = Array.isArray(input)
    ? { header: (input.header || []), rows: input.map((r, i) => ({ row: i + 2, cells: Array.isArray(r) ? r : Object.values(r) })) }
    : parseCsv(csvText);
  const map = Array.isArray(input) && Array.isArray(input.header) ? pickCol(input.header) : (parsed.header.length ? pickCol(parsed.header) : null);
  const m = map || (Array.isArray(input) && Array.isArray(input.header) ? pickCol(input.header) : null);
  const rows = parsed.rows.map((r) => { const v = validateRow(r.cells, m || {}); return { row: r.row, ok: v.ok, errors: v.errors, data: v.data }; });
  const okRows = rows.filter((x) => x.ok);
  return { rows, ok: okRows.length, rejected: rows.length - okRows.length, valid: okRows.map((x) => x.data) };
}

// تنفيذ: كل صف سليم بيبقى طلب. بيرجّع كود لكل صف + أسباب المرفوض
function commit(input, ctx) {
  const c = ctx || {};
  const rv = review(input);
  const made = [];
  const rejected = [];
  for (const r of rv.rows) {
    if (!r.ok) { rejected.push({ row: r.row, errors: r.errors }); continue; }
    let code = null;
    try {
      // CREATE-GUARD-ALL-PATHS (٣١ ديسمبر ٢٠٢٦): الطلب المجمّع كان بيعمل صفوف في offers بلا حارس
      require('./createguard').guard(String(c.client || ''), { username: c.user || null }, r.data || {}, { value: 0, where: 'bulkorder.row' });
      code = D.insert('offers', {
        client: c.client, from_place: r.data.from_place, to_place: r.data.to_place,
        date: r.data.date || D.now().slice(0, 10), cargo: r.data.cargo, weight_kg: r.data.weight_kg,
        pieces: r.data.pieces, notes: r.data.notes || ('طلب مجمع — سطر ' + r.row), status: 'جديد',
        created_at: D.now(),
      }, c.user || 'portal');
      made.push({ row: r.row, code: String(code) });
    } catch (e) { rejected.push({ row: r.row, errors: ['فشل الحفظ: ' + String(e && e.message || e).slice(0, 120)] }); }
  }
  try { D.bump(); } catch (e) { }
  return { created: made, rejected, ok: made.length, failed: rejected.length };
}

// ملف المرفوض: نفس الأسباب بنفس التخطيط — بيتنزّل للعميل
function rejectedCsv(rejected) {
  const head = 'السطر,سبب الرفض';
  const lines = (rejected || []).map((r) => '"' + r.row + '","' + String((r.errors || []).join(' · ')).replace(/"/g, '""') + '"');
  return [head, ...lines].join('\n');
}

module.exports = { parseCsv, validateRow, review, commit, rejectedCsv, COLS };
