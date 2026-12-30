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
  package: ['الحزمة', 'حزمة', 'المرحلة', 'epic', 'phase', 'package'],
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
  // SHEET-ITEMS-035 (قرار main ٣٠ ديسمبر): «ملغى» مش «مقفول» — حالة تالتة عشان الإحصاء ما يختلطش.
  if (/ملغ|ملغي|الغاء|إلغاء/.test(s)) return 'canceled';
  if (/مقفول|مغلق|منته/.test(s)) return 'closed';
  return 'open';
}

function headerMap(cells, packageSource) {
  const out = {};
  const normed = cells.map((c) => norm(c).toLowerCase());
  for (const [key, names] of Object.entries(HEADER_KEYS)) {
    const i = normed.findIndex((h) => names.some((n) => h === n.toLowerCase()));
    if (i >= 0) out[key] = i;
  }
  // SHEET-ITEMS-036: اسم عمود الحزمة بييجي من الإعدادات (items_package_source) — يتغيّر من غير كود.
  const ps = norm(packageSource).toLowerCase();
  if (ps) { const i = normed.findIndex((h) => h === ps); if (i >= 0) out.package = i; }
  return out;
}

// بيحوّل شبكة الشيت لبنود. بيرجّع { header_row, items } — header_row رقم الصف (1-based) في الشيت.
function rowsToItems(grid, opts) {
  const o = opts || {};
  const rows = Array.isArray(grid) ? grid : [];
  let hi = -1;
  for (let i = 0; i < rows.length; i++) {
    const first = norm((rows[i] || [])[0]).toLowerCase();
    if (first === 'الكود' || first === 'code') { hi = i; break; }
  }
  if (hi < 0) return { header_row: null, items: [] };
  const map = headerMap(rows[hi], o.packageSource);
  if (map.code == null) return { header_row: hi + 1, items: [] };
  const items = [];
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const code = norm(r[map.code]);
    if (!code) continue;
    const pick = (k) => (map[k] == null ? '' : norm(r[map[k]]));
    // SHEET-ITEMS-036: الحزمة بتيجي من عمود الشيت لو موجود، وإلا من dept (قرار main).
    const pkg = pick('package') || pick('dept');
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
      package: pkg,
      sort_row: i + 1,
    });
  }
  return { header_row: hi + 1, items };
}

// ---------- حساب خدمة جوجل (SHEET-ITEMS-035) ----------
// قرار main ٣٠ ديسمبر: **مش رابط عام**. المفتاح (JSON حساب الخدمة) بيتقرا من الخزنة
// (secrets.js) باسم items_sheet_sa_key، ولو مش موجود الراوت بيرفض ويسمّي المفتاح الناقص.
const SA_SECRET = 'items_sheet_sa_key';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
let _tok = null;   // { token, exp }

function saKey() {
  let raw = '';
  try { raw = require('./secrets').get(SA_SECRET) || ''; } catch (e) { raw = ''; }
  raw = String(raw || '').trim();
  if (!raw) {
    const e = new Error('مفتاح حساب الخدمة مش موجود في الخزنة: ' + SA_SECRET + ' — لازم يتضاف قبل المزامنة');
    e.status = 400; e.en = 'Service-account key missing from the vault: ' + SA_SECRET; e.code = 'ITEMS_SA_MISSING';
    throw e;
  }
  let j = null;
  try { j = JSON.parse(raw); } catch (e) { j = null; }
  if (!j || !j.client_email || !j.private_key) {
    const e = new Error('المفتاح ' + SA_SECRET + ' مش JSON حساب خدمة صحيح (محتاج client_email و private_key)');
    e.status = 400; e.en = 'Vault secret ' + SA_SECRET + ' is not a valid service-account JSON'; e.code = 'ITEMS_SA_BAD';
    throw e;
  }
  return j;
}

const b64u = (x) => Buffer.from(x).toString('base64url');

function saJwt(sa, now) {
  const iat = Math.floor((now || Date.now()) / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64u(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 }));
  const input = head + '.' + claim;
  const sig = require('node:crypto').createSign('RSA-SHA256').update(input).sign(String(sa.private_key).replace(/\\n/g, '\n'), 'base64url');
  return input + '.' + sig;
}

async function saToken(fetchImpl) {
  if (_tok && _tok.exp > Date.now() + 60000) return _tok.token;
  const sa = saKey();
  const f = fetchImpl || fetch;
  const body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: saJwt(sa) });
  const res = await f('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString(), signal: (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) ? AbortSignal.timeout(20000) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) {
    const e = new Error('جوجل رفض توكن حساب الخدمة (' + res.status + ') — اتأكد إن الشيت متشارك مع ' + sa.client_email);
    e.status = 502; e.en = 'Google rejected the service-account token (' + res.status + ')'; e.code = 'ITEMS_SA_TOKEN';
    throw e;
  }
  _tok = { token: j.access_token, exp: Date.now() + (Number(j.expires_in || 3600) * 1000) };
  return _tok.token;
}

async function fetchGrid(id, name, fetchImpl) {
  const f = fetchImpl || fetch;
  const tok = await saToken(fetchImpl);
  const range = encodeURIComponent(name || 'A:Z');
  const url = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(id) + '/values/' + range + '?majorDimension=ROWS&valueRenderOption=UNFORMATTED_VALUE';
  const res = await f(url, { headers: { Authorization: 'Bearer ' + tok }, signal: (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) ? AbortSignal.timeout(25000) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error('قراءة الشيت من جوجل فشلت (' + res.status + ') — اتأكد إن الشيت متشارك مع حساب الخدمة');
    e.status = 502; e.en = 'Reading the sheet from Google failed (' + res.status + ')'; e.code = 'ITEMS_SHEET_FETCH';
    throw e;
  }
  return (j.values || []).map((r) => (Array.isArray(r) ? r.map((c) => (c == null ? '' : String(c))) : []));
}

function packageSource() {
  try { const st = D.getSettings() || {}; return norm(st.items_package_source); } catch (e) { return ''; }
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
  let grid;
  try {
    grid = await fetchGrid(id, name, o.fetch);
  } catch (e) {
    try { D.db.prepare('INSERT INTO sheet_sync_meta (id, sheet_id, sheet_name, rows, header_row, synced_at, synced_by, error) VALUES (1,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET error=excluded.error, synced_at=excluded.synced_at, synced_by=excluded.synced_by').run(id, name || '', 0, 0, new Date().toISOString(), String(o.by || ''), String(e && e.message || '')); } catch (e2) { }
    throw e;
  }
  const { header_row, items } = rowsToItems(grid, { packageSource: packageSource() });
  if (!items.length) {
    const e = new Error('الشيت اتقرا لكن مفيش صف عناوين فيه «الكود» — مفيش تغيير');
    e.status = 502; e.en = 'Sheet read but no header row with "الكود" was found'; e.code = 'ITEMS_SHEET_NO_HEADER';
    throw e;
  }
  const at = new Date().toISOString();
  const up = D.db.prepare(`INSERT INTO sheet_items (code,title,role,dept,status,state,build_state,evidence_state,evidence,notes,package,sort_row,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(code) DO UPDATE SET title=excluded.title, role=excluded.role, dept=excluded.dept, status=excluded.status,
      state=excluded.state, build_state=excluded.build_state, evidence_state=excluded.evidence_state,
      evidence=excluded.evidence, notes=excluded.notes, package=excluded.package, sort_row=excluded.sort_row, updated_at=excluded.updated_at`);
  D.tx(() => {
    for (const it of items) up.run(it.code, it.title, it.role, it.dept, it.status, it.state, it.build_state, it.evidence_state, it.evidence, it.notes, it.package, it.sort_row, at);
    D.db.prepare('INSERT INTO sheet_sync_meta (id, sheet_id, sheet_name, rows, header_row, synced_at, synced_by, error) VALUES (1,?,?,?,?,?,?,NULL) ON CONFLICT(id) DO UPDATE SET sheet_id=excluded.sheet_id, sheet_name=excluded.sheet_name, rows=excluded.rows, header_row=excluded.header_row, synced_at=excluded.synced_at, synced_by=excluded.synced_by, error=NULL').run(id, name || '', items.length, header_row, at, String(o.by || ''));
  });
  return { ok: true, rows: items.length, header_row, synced_at: at };
}

function meta() {
  try { return D.db.prepare('SELECT sheet_id, sheet_name, rows, header_row, synced_at, synced_by, error FROM sheet_sync_meta WHERE id=1').get() || null; } catch (e) { return null; }
}

// SHEET-ITEMS-035: مزامنة كل ساعة (قرار main) — لو الشيت أو المفتاح مش متظبطين، بيسكت
// وبيسجّل السبب في sheet_sync_meta بدل ما يزعّق كل ساعة في اللوج.
let _lastAuto = 0;
async function maybeRun() {
  if (Date.now() - _lastAuto < 55 * 60 * 1000) return null;
  try { cfg(); saKey(); } catch (e) { return null; }
  _lastAuto = Date.now();
  try { return await sync({ by: 'النظام (كرون كل ساعة)' }); } catch (e) { return null; }
}

module.exports = { parseCsv, rowsToItems, stateOf, sync, meta, csvUrl, cfg, packageSource, saKey, saJwt, fetchGrid, maybeRun, SA_SECRET };
