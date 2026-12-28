'use strict';
// ============================================================================
// clientimport.js — استيراد بيانات العميل (بند 2638 CLIENT-DATA-IMPORT)
//
// قاعدة القرار (محمد ٢٨ ديسمبر عبر main): **استيراد مرجعية بس** —
// مفيش أوامر ولا نقاط سابقة. العميل بيستورد بياناته المرجعية (أماكنه · أنواع بضاعته ·
// جهات الاتصال)، وممنوع يرفع طلبات أو نقلات أو قيود أو نقاط تتبع أو أي حركة سابقة.
//
// نفس قواعد 2639: الصف الغلط بيترفض **لوحده بسطر وسببه** · **معاينة قبل الحفظ** ·
// **الملف المرفوض بيتنزّل فيه نفس الأسباب**.
// ============================================================================
const D = require('./db');
const BO = require('./bulkorder');

// الأنواع المسموحة: مرجعية بس. أي نوع تاني بيترفض برسالة القاعدة.
const KINDS = {
  places: {
    label: 'أماكني',
    table: 'client_places',
    cols: { label: ['الاسم', 'name', 'label', 'اسم'], addr: ['العنوان', 'addr', 'address', 'عنوان'], city: ['المدينة', 'city', 'مدينة'], notes: ['ملاحظات', 'notes'] },
    need: ['label'],
    key: (r) => String(r.label || '').trim(),
  },
  cargo_types: {
    label: 'أنواع بضاعتي',
    table: 'client_cargo_types',
    cols: { name: ['النوع', 'name', 'cargo', 'نوع'] },
    need: ['name'],
    key: (r) => String(r.name || '').trim(),
  },
  contacts: {
    label: 'جهات الاتصال',
    table: 'client_addresses',
    cols: { label: ['الاسم', 'name', 'label', 'اسم'], line: ['العنوان', 'line', 'address', 'عنوان'], city: ['المدينة', 'city'], notes: ['ملاحظات', 'notes'] },
    need: ['label'],
    key: (r) => String(r.label || '').trim(),
  },
};
// اللي ممنوع يتستورد — حركات وأوامر ونقاط سابقة
const BLOCKED = ['offers', 'operations', 'orders', 'trips', 'ledger', 'invoices', 'payments', 'custody', 'track_points', 'expenses', 'settlements', 'bols'];
const BLOCKED_MSG = 'استيراد مرجعية بس — مفيش أوامر ولا نقلات ولا قيود ولا نقاط سابقة. ارفع أماكنك أو أنواع بضاعتك أو جهات اتصالك.';

const normKey = (s) => String(s == null ? '' : s).trim().toLowerCase();
function mapCols(header, spec) {
  const map = {};
  (header || []).forEach((h, i) => { const k = normKey(h); for (const f of Object.keys(spec.cols)) if (spec.cols[f].some((c) => normKey(c) === k) && map[f] == null) map[f] = i; });
  return map;
}

// نوع الاستيراد: مسموح ولا ممنوع
function kindOf(kind) {
  const k = String(kind || '').trim().toLowerCase();
  if (BLOCKED.includes(k)) return { ok: false, code: 'REFERENCE_ONLY', message: BLOCKED_MSG };
  const spec = KINDS[k];
  if (!spec) return { ok: false, code: 'UNKNOWN_KIND', message: 'نوع الاستيراد «' + k + '» مش معروف. المتاح: ' + Object.keys(KINDS).join(' · ') };
  return { ok: true, kind: k, spec };
}

// معاينة: نفس الفاليديشن اللي بيشتغل في الحفظ — صف بسطر وسبب
function review(kind, textOrRows) {
  const kk = kindOf(kind);
  if (!kk.ok) return { ok: false, code: kk.code, message: kk.message, rows: [], valid: [], rejected: [] };
  const parsed = Array.isArray(textOrRows) ? { header: Object.keys(textOrRows[0] || {}), rows: textOrRows.map((r) => Object.values(r)) } : BO.parseCsv(textOrRows);
  const map = mapCols(parsed.header, kk.spec);
  const missingCols = kk.spec.need.filter((f) => map[f] == null);
  if (missingCols.length) return { ok: false, code: 'MISSING_COLUMNS', message: 'الملف ناقص عمود: ' + missingCols.join(' · '), rows: [], valid: [], rejected: [] };
  const valid = [], rejected = [];
  parsed.rows.forEach((raw, i) => {
    const cells = Array.isArray(raw) ? raw : ((raw && raw.cells) || []);   // parseCsv بيرجّع {row, cells}
    const line = (raw && raw.row) || (i + 2);   // ١ = العناوين
    const r = {};
    for (const f of Object.keys(kk.spec.cols)) if (map[f] != null) r[f] = String(cells[map[f]] == null ? '' : cells[map[f]]).trim();
    const why = [];
    for (const f of kk.spec.need) if (!r[f]) why.push('خانة «' + kk.spec.cols[f][0] + '» فاضية');
    if (r.label && r.label.length > 120) why.push('الاسم أطول من ١٢٠ حرف');
    if (why.length) rejected.push({ line, row: r, reason: why.join(' · ') });
    else valid.push({ line, row: r });
  });
  return { ok: true, kind: kk.kind, label: kk.spec.label, header: parsed.header, total: parsed.rows.length, valid, rejected };
}

// الحفظ: المرجعية بس، وكل صف بيتكتب على العميل صاحب الجلسة — مش على اسم مبعوت في الملف
function commit(partyCode, kind, textOrRows) {
  const code = String(partyCode || '').trim();
  if (!code) return { ok: false, code: 'NO_PARTY', message: 'مفيش حساب عميل على الجلسة.' };
  const rev = review(kind, textOrRows);
  if (!rev.ok) return rev;
  const spec = KINDS[rev.kind];
  const t = D.now();
  let written = 0, skipped = 0;
  for (const v of rev.valid) {
    const key = spec.key(v.row);
    let exists = false;
    try {
      const col = rev.kind === 'cargo_types' ? 'name' : 'label';
      exists = !!D.db.prepare('SELECT 1 FROM ' + spec.table + ' WHERE party_code=? AND ' + col + '=?').get(code, key);
    } catch (e) { exists = false; }
    if (exists) { skipped++; continue; }
    try {
      if (rev.kind === 'places') D.db.prepare('INSERT INTO client_places(party_code,label,name,addr,city,notes,uses,last_used,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(code, key, key, v.row.addr || null, v.row.city || null, v.row.notes || null, 0, t, t);
      else if (rev.kind === 'cargo_types') D.db.prepare('INSERT INTO client_cargo_types(party_code,name,created_at) VALUES(?,?,?)').run(code, key, t);
      else D.db.prepare('INSERT INTO client_addresses(party_code,label,line,city,notes,created_at) VALUES(?,?,?,?,?,?)').run(code, key, v.row.line || null, v.row.city || null, v.row.notes || null, t);
      written++;
    } catch (e) { rev.rejected.push({ line: v.line, row: v.row, reason: 'تعذّر الحفظ: ' + ((e && e.message) || e) }); }
  }
  try { D.audit('client', 'client_data_import', spec.table, code, { kind: rev.kind, written, skipped, rejected: rev.rejected.length }); } catch (e) { }
  return { ok: true, kind: rev.kind, written, skipped, total: rev.total, rejected: rev.rejected, valid: rev.valid };
}

// الملف المرفوض: نفس الأسباب، CSV يتنزّل
function rejectedCsv(rev) {
  const rows = (rev && rev.rejected) || [];
  if (!rows.length) return '';
  const cols = Object.keys(rows[0].row || {});
  const esc = (v) => { const s = String(v == null ? '' : v); return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const out = ['السطر,' + cols.join(',') + ',سبب الرفض'];
  for (const r of rows) out.push([r.line].concat(cols.map((c) => esc(r.row[c]))).join(',') + ',' + esc(r.reason));
  return out.join('\n') + '\n';
}

function kinds() {
  return Object.keys(KINDS).map((k) => ({ kind: k, label: KINDS[k].label, columns: Object.keys(KINDS[k].cols).map((f) => ({ field: f, aliases: KINDS[k].cols[f] })), required: KINDS[k].need }));
}

module.exports = { KINDS, BLOCKED, BLOCKED_MSG, kindOf, review, commit, rejectedCsv, kinds };
