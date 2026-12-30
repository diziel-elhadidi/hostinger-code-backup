'use strict';
/* ============================================================================
   itemssync.js — SHEET-ITEMS-034 (٣٠ ديسمبر ٢٠٢٦، أمر محمد: «شاشة واحدة بتعرض
   حالات جميع البنود»).

   الاتجاه واحد: **الشيت ← الجدول**. مفيش أي كتابة على الشيت من هنا.
   الشاشة بتقرا من `sheet_items` (عبر itemsapi.js) — مش من جوجل مباشرة،
   عشان تفضل شغالة لو جوجل وقع أو الشيت اتقفل.

   المصدر: تصدير CSV العلني لتاب واحد:
     https://docs.google.com/spreadsheets/d/<id>/gviz/tq?tqx=out:csv&sheet=<اسم التاب>
   الشيت فيه مقدمة قبل العناوين، فبنلاقي صف العناوين بالكود («الكود») وبنبدأ منه.

   الإعدادات (settings): items_sheet_id (إجباري) · items_sheet_name (اختياري).
   مفيش إعداد ⇒ رفض صريح باسم المفتاح — مش صفر ومش شيت افتراضي بالبركة.
   ============================================================================ */
const D = require('./db');

const HEADER_KEYS = {
  code: ['الكود', 'كود', 'code'],
  title: ['البند', 'العنوان', 'title'],
  role: ['الدور', 'role'],
  dept: ['القسم', 'dept'],
  kind: ['النوع', 'kind'],
  status: ['الحالة', 'status'],
  build_state: ['حالة البناء', 'build_state'],
  evidence_state: ['حالة الدليل', 'evidence_state'],
  evidence: ['الدليل', 'evidence'],
  notes: ['ملاحظات', 'notes'],
};

// ---------- CSV (RFC4180) ----------
function parseCsv(text) {
  const src = String(text == null ? '' : text).replace(/^\uFEFF/, '');
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c === '\r') { /* نتجاهله — \r\n */ }
    else cell += c;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

// الحالة اللي الشاشة بتعدّ بيها: مفتوح أو مقفول بس (قرار محمد — مفيش «مبني» كحالة)
function stateOf(status) {
  const s = norm(status);
  if (!s) return 'open';
  if (/مقفول|مغلق|منته|ملغ/.test(s)) return 'closed';
  return 'open';
}

function headerMap(cells) {
  const out = {};
  const normed = cells.map((c) => norm(c).toLowerCase());
  for (const [key, names] of Object.entries(HEADER_KEYS)) {
    const i = normed.findIndex((h) => names.some((n) => h === n.toLowerCase()));
    if (i >= 0) out[key] = i;
  }
  return out;
}

// بيحوّل شبكة الشيت لبنود. بيرجّع { header_row, items } — header_row رقم الصف (1-based) في الشيت.
function rowsToItems(grid) {
  const rows = Array.isArray(grid) ? grid : [];
  let hi = -1;
  for (let i = 0; i < rows.length; i++) {
    const first = norm((rows[i] || [])[0]).toLowerCase();
    if (first === 'الكود' || first === 'code') { hi = i; break; }
  }
  if (hi < 0) return { header_row: null, items: [] };
  const map = headerMap(rows[hi]);
  if (map.code == null) return { header_row: hi + 1, items: [] };
  const items = [];
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const code = norm(r[map.code]);
    if (!code) continue;
    const pick = (k) => (map[k] == null ? '' : norm(r[map[k]]));
    items.push({
      code,
      title: pick('title'),
      role: pick('role'),
      dept: pick('dept'),
      status: pick('status'),
      state: stateOf(pick('status')),
      build_state: pick('build_state'),
      evidence_state: pick('evidence_state'),
      evidence: pick('evidence'),
      notes: pick('notes'),
      sort_row: i + 1,
    });
  }
  return { header_row: hi + 1, items };
}

function cfg() {
  const st = (() => { try { return D.getSettings() || {}; } catch (e) { return {}; } })();
  const id = norm(process.env.ITEMS_SHEET_ID || st.items_sheet_id);
  const name = norm(process.env.ITEMS_SHEET_NAME || st.items_sheet_name);
  if (!id) { const e = new Error('إعداد الشيت مش موجود: items_sheet_id'); e.status = 400; e.en = 'Sheet setting missing: items_sheet_id'; e.code = 'ITEMS_SHEET_NOT_CONFIGURED'; throw e; }
  if (!/^[A-Za-z0-9_-]{20,}$/.test(id)) { const e = new Error('items_sheet_id مش شكل معرّف شيت صحيح'); e.status = 400; e.en = 'items_sheet_id is not a valid spreadsheet id'; throw e; }
  return { id, name };
}

function csvUrl(id, name) {
  const base = 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(id) + '/gviz/tq?tqx=out:csv';
  return name ? base + '&sheet=' + encodeURIComponent(name) : base;
}

async function fetchCsv(id, name, fetchImpl) {
  const f = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!f) { const e = new Error('مفيش fetch متاح في البيئة دي'); e.status = 500; e.en = 'fetch is not available'; throw e; }
  const res = await f(csvUrl(id, name), { redirect: 'follow', signal: (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) ? AbortSignal.timeout(20000) : undefined });
  const text = await res.text();
  if (!res.ok) {
    const e = new Error('قراءة الشيت فشلت (HTTP ' + res.status + ') — اتأكد إن الشيت متشارك للقراءة');
    e.status = 502; e.en = 'Reading the sheet failed (HTTP ' + res.status + ')'; e.code = 'ITEMS_SHEET_FETCH';
    throw e;
  }
  if (/^\s*</.test(text)) {   // جوجل بيرجّع صفحة HTML لما الشيت مش متشارك
    const e = new Error('الشيت مش متاح للقراءة العامة — لازم يتشارك «أي حد عنده الرابط يشوف»');
    e.status = 502; e.en = 'The sheet is not publicly readable'; e.code = 'ITEMS_SHEET_PRIVATE';
    throw e;
  }
  return text;
}

// المزامنة: قراءة + كتابة في ترانزاكشن. لو القراءة فشلت، **مفيش أي تغيير** على الجدول.
async function sync(opts) {
  const o = opts || {};
  const { id, name } = cfg();
  let text;
  try {
    text = await fetchCsv(id, name, o.fetch);
  } catch (e) {
    try { D.db.prepare('INSERT INTO sheet_sync_meta (id, sheet_id, sheet_name, rows, header_row, synced_at, synced_by, error) VALUES (1,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET error=excluded.error, synced_at=excluded.synced_at, synced_by=excluded.synced_by').run(id, name || '', 0, 0, new Date().toISOString(), String(o.by || ''), String(e && e.message || '')); } catch (e2) { }
    throw e;
  }
  const { header_row, items } = rowsToItems(parseCsv(text));
  if (!items.length) {
    const e = new Error('الشيت اتقرا لكن مفيش صف عناوين فيه «الكود» — مفيش تغيير');
    e.status = 502; e.en = 'Sheet read but no header row with "الكود" was found'; e.code = 'ITEMS_SHEET_NO_HEADER';
    throw e;
  }
  const at = new Date().toISOString();
  const up = D.db.prepare(`INSERT INTO sheet_items (code,title,role,dept,status,state,build_state,evidence_state,evidence,notes,sort_row,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(code) DO UPDATE SET title=excluded.title, role=excluded.role, dept=excluded.dept, status=excluded.status,
      state=excluded.state, build_state=excluded.build_state, evidence_state=excluded.evidence_state,
      evidence=excluded.evidence, notes=excluded.notes, sort_row=excluded.sort_row, updated_at=excluded.updated_at`);
  D.tx(() => {
    for (const it of items) up.run(it.code, it.title, it.role, it.dept, it.status, it.state, it.build_state, it.evidence_state, it.evidence, it.notes, it.sort_row, at);
    D.db.prepare('INSERT INTO sheet_sync_meta (id, sheet_id, sheet_name, rows, header_row, synced_at, synced_by, error) VALUES (1,?,?,?,?,?,?,NULL) ON CONFLICT(id) DO UPDATE SET sheet_id=excluded.sheet_id, sheet_name=excluded.sheet_name, rows=excluded.rows, header_row=excluded.header_row, synced_at=excluded.synced_at, synced_by=excluded.synced_by, error=NULL').run(id, name || '', items.length, header_row, at, String(o.by || ''));
  });
  return { ok: true, rows: items.length, header_row, synced_at: at };
}

function meta() {
  try { return D.db.prepare('SELECT sheet_id, sheet_name, rows, header_row, synced_at, synced_by, error FROM sheet_sync_meta WHERE id=1').get() || null; } catch (e) { return null; }
}

module.exports = { parseCsv, rowsToItems, stateOf, sync, meta, csvUrl, cfg };
