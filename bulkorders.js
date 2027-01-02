'use strict';
// ============================================================================
// bulkorders.js — رفع طلبات بالجملة من Excel/CSV (بند: رفع طلبات بالجملة)
//   GET  /api/bulk-orders/template.csv        قالب التحميل (عمود عربي + عمود إنجليزي في نفس الشيت)
//   POST /api/bulk-orders/preview  {rows|text|data}   معاينة صف صف — بدون أي كتابة على القاعدة
//   POST /api/bulk-orders/commit   {rows|text|data}   حفظ الصفوف السليمة، والغلط يرجع بصفه وسببه
//
//   القاعدة (أمر محمد): الصف الغلط مايمنعش الصح. مفيش كتابة في preview خالص،
//   وفي commit كل صف في SAVEPOINT لوحده — صف فشل = صف اترجع، مش ملف كله.
//   الحفظ نفسه بيمر من D.insert (نفس مسار إنشاء الطلب: رقم التتبع، الإشعار، مراحل الطلب).
//
//   ما اتلمسش: مسار الاستيراد العام /api/<entity>/import زي ما هو (كله أو لا شيء).
// ============================================================================
const M = require('./meta');

let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  // 2026-12-25: الموديول كله، مش adapter بـ٦ مفاتيح. الـadapter القديم كان ناقص noTest،
  // فـctxOf() كان بيرمي ويرجّع parties=[] — يعني كل صف «العميل غير موجود» على برود.
  _x = require('./db');
  return _x;
}

// أعمدة القالب — نفس مفاتيح الطلب في meta.js
const COLS = [
  { k: 'date', ar: 'تاريخ الطلب', en: 'Request date', t: 'date' },
  { k: 'client', ar: 'كود العميل أو اسمه', en: 'Client code or name', t: 'ref' },
  { k: 'from_place', ar: 'مكان التحميل', en: 'Loading place' },
  { k: 'to_place', ar: 'مكان التفريغ', en: 'Delivery place' },
  { k: 'cargo', ar: 'نوع البضاعة', en: 'Cargo' },
  { k: 'tons', ar: 'الحمولة المطلوبة (طن)', en: 'Tons', t: 'number' },
  { k: 'trucks_needed', ar: 'عدد الشاحنات', en: 'Trucks', t: 'int' },
  { k: 'trip_type', ar: 'نوع النقلة', en: 'Trip type', t: 'select' },
  { k: 'truck_type', ar: 'نوع الشاحنة', en: 'Truck type' },
  { k: 'pay_terms', ar: 'ميعاد الدفع', en: 'Payment terms' },
  { k: 'credit_days', ar: 'أيام الآجل', en: 'Credit days', t: 'int' },
  { k: 'deliver_by', ar: 'آخر ميعاد تسليم', en: 'Deliver by', t: 'date' },
  { k: 'client_ref', ar: 'مرجع العميل', en: 'Client reference' },
  { k: 'notes', ar: 'ملاحظات', en: 'Notes' }
];
const HEAD = COLS.map(c => c.ar);   // صف العناوين في القالب — عربي، والإنجليزي في تعليق أول سطر

const lat = (s) => String(s == null ? '' : s).replace(/[\u0660-\u0669]/g, (d) => String('\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669'.indexOf(d)));
const norm = (s) => lat(s).trim().replace(/\s+/g, ' ').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const numOf = (v) => { const s = lat(v).replace(/[,٬\s]/g, '').replace(/٪|%/g, ''); if (s === '') return null; const n = Number(s); return Number.isFinite(n) ? n : NaN; };
function isoDate(v) {
  const s = lat(v).trim(); if (!s) return null;
  const valid = (y, m, d) => { const dt = new Date(Date.UTC(+y, +m - 1, +d)); return dt.getUTCFullYear() === +y && dt.getUTCMonth() === +m - 1 && dt.getUTCDate() === +d; };
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s); if (m) return valid(m[1], m[2], m[3]) ? m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0') : 'INVALID';
  m = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(s); if (m) return valid(m[3], m[2], m[1]) ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : 'INVALID';
  m = /^(\d{4})[\/](\d{1,2})[\/](\d{1,2})$/.exec(s); if (m) return valid(m[1], m[2], m[3]) ? m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0') : 'INVALID';
  return 'INVALID';
}
// القوايم من نفس مصدر الواجهة: إعدادات lists فوقها قوايم meta الافتراضية (مش قايمة مكتوبة هنا)
function optsOf(f) {
  if (!f) return null; if (Array.isArray(f.opts)) return f.opts; if (!f.opts) return null;
  let set = {}; try { set = (DB().getSettings && DB().getSettings().lists) || {}; } catch (e) { set = {}; }
  const v = set[f.opts] || (M.DEFAULT_LISTS || {})[f.opts] || (M.FIXED || {})[f.opts];
  return Array.isArray(v) ? v : null;
}

// ---- قراءة المدخلات: صفوف جاهزة، أو CSV نص، أو ملف xlsx (base64) ----
function headerMap(header) {
  const map = {};
  (header || []).forEach((h, i) => {
    const n = norm(h); if (!n) return;
    const hit = COLS.find(c => norm(c.ar) === n || norm(c.en) === n || norm(c.k) === n);
    if (hit && map[hit.k] == null) map[hit.k] = i;
  });
  return map;
}
function rowsFromInput(b) {
  b = b || {};
  if (Array.isArray(b.rows)) return { rows: b.rows.map((r) => Object.assign({}, r)) };
  let grid = null;
  if (b.data) {
    let buf; try { buf = Buffer.from(String(b.data), 'base64'); } catch (e) { return { error: 'الملف مش مقروء (base64)' }; }
    if (buf.length > 5e6) return { error: 'الملف أكبر من 5 ميجا — قسمه لملفات أصغر' };
    if (buf[0] === 0x50 && buf[1] === 0x4b) { try { grid = require('./intlprice').xlsxRows(buf); } catch (e) { return { error: 'ملف Excel مش مقروء: ' + (e && e.message) }; } }
    else grid = require('./csvrows').csvRows(buf.toString('utf8'));
  } else if (b.text != null || b.csv != null) grid = require('./csvrows').csvRows(String(b.text != null ? b.text : b.csv));
  if (!grid) return { error: 'ابعت rows أو text أو data' };
  grid = grid.filter((r) => r.some((c) => String(c == null ? '' : c).trim() !== ''));
  if (grid.length < 2) return { error: 'الملف فاضي أو مفيش صفوف بيانات بعد العناوين' };
  const map = headerMap(grid[0]);
  if (!Object.keys(map).length) return { error: 'العناوين مش معروفة — نزّل القالب واستخدم نفس الأعمدة' };
  const unknown = grid[0].filter((h, i) => String(h || '').trim() && !COLS.some(c => map[c.k] === i)).map(x => String(x).trim());
  const rows = grid.slice(1).map((r) => { const o = {}; for (const [k, i] of Object.entries(map)) o[k] = r[i] == null ? '' : r[i]; return o; });
  return { rows, unknown };
}

// ---- التحقق صف صف — كل سبب بيرجع بالعربي وبالإنجليزي ----
function ctxOf() {
  const x = DB();
  // 2026-12-25: مفيش catch صامت. لو القاعدة أو الـcontext وقع، الطلب يرفض ويقول السبب الحقيقي.
  if (typeof x.noTest !== 'function') {
    throw Object.assign(new Error('تعذّر تحميل قايمة العملاء: context ناقص (noTest مش متاح) — الطلبات المجمّعة محتاجة اتصال db الكامل'), { status: 500, code: 'BULK_CTX' });
  }
  let parties;
  try { parties = x.db.prepare('SELECT code, name FROM parties WHERE 1=1' + x.noTest('parties')).all(); }
  catch (e) { throw Object.assign(new Error('تعذّر تحميل قايمة العملاء: ' + String((e && e.message) || e)), { status: 500, code: 'BULK_CTX' }); }
  const byCode = new Map(), byName = new Map();
  for (const p of parties) { byCode.set(String(p.code || '').trim().toUpperCase(), p.code); byName.set(norm(p.name), p.code); }
  return { byCode, byName };
}
function validateRow(row, ctx, i, allowHidden) {
  const errs = [];
  const out = {};
  const fdef = (k) => M.entities.offers.fields.find((f) => f.k === k);
  // التاريخ: فاضي = النهاردة (والقالب بيقول كده)
  const d = isoDate(row.date);
  if (d === 'INVALID') errs.push({ ar: 'التاريخ مش مفهوم (استخدم YYYY-MM-DD)', en: 'Unreadable date (use YYYY-MM-DD)' });
  out.date = d && d !== 'INVALID' ? d : new Date().toISOString().slice(0, 10);
  // العميل: كود أو اسم مطابق تماماً
  const cl = String(row.client == null ? '' : row.client).trim();
  if (!cl) errs.push({ ar: 'العميل مطلوب', en: 'Client is required' });
  else {
    const code = ctx.byCode.get(cl.toUpperCase()) || ctx.byName.get(norm(cl)) || null;
    if (!code) errs.push({ ar: 'العميل غير موجود: ' + cl, en: 'Client not found: ' + cl });
    else out.client = code;
  }
  // الأماكن
  for (const k of ['from_place', 'to_place']) {
    const v = String(row[k] == null ? '' : row[k]).trim();
    if (!v) errs.push({ ar: (k === 'from_place' ? 'مكان التحميل' : 'مكان التفريغ') + ' مطلوب', en: (k === 'from_place' ? 'Loading place' : 'Delivery place') + ' is required' });
    else out[k] = v;
  }
  if (out.from_place && out.to_place && norm(out.from_place) === norm(out.to_place)) errs.push({ ar: 'مكان التحميل ومكان التفريغ نفس المكان', en: 'Loading and delivery place are the same' });
  // البضاعة
  const cargo = String(row.cargo == null ? '' : row.cargo).trim(); if (cargo) out.cargo = cargo;
  // أرقام
  for (const k of ['tons', 'trucks_needed', 'credit_days']) {
    const raw = row[k]; if (raw == null || String(raw).trim() === '') continue;
    const n = numOf(raw);
    if (!Number.isFinite(n)) { errs.push({ ar: fdef(k).l + ': رقم غير صالح (' + raw + ')', en: fdef(k).l + ': not a number (' + raw + ')' }); continue; }
    if (k === 'tons' && !(n > 0)) errs.push({ ar: 'الحمولة لازم تكون أكبر من صفر', en: 'Tons must be greater than zero' });
    else if (k === 'trucks_needed' && (!(n >= 1) || Math.round(n) !== n)) errs.push({ ar: 'عدد الشاحنات يجب أن يكون رقم صحيح ١ أو أكثر', en: 'Trucks must be a whole number, 1 or more' });
    else if (k === 'credit_days' && (!(n >= 0) || n > 365)) errs.push({ ar: 'أيام الآجل من صفر لـ٣٦٥', en: 'Credit days must be between 0 and 365' });
    else out[k] = n;
  }
  // القائمة المنسدلة (نوع النقلة) — القيم من meta.js، مش قايمة مكتوبة هنا
  const trip = String(row.trip_type == null ? '' : row.trip_type).trim();
  if (trip) { const opts = optsOf(fdef('trip_type')) || []; const hit = opts.find(o => norm(o) === norm(trip)); if (!hit) errs.push({ ar: 'نوع النقلة مش من القائمة (' + opts.join(' / ') + ')', en: 'Trip type is not one of: ' + opts.join(' / ') }); else out.trip_type = hit; }
  for (const k of ['truck_type', 'pay_terms', 'client_ref', 'notes']) { const v = String(row[k] == null ? '' : row[k]).trim(); if (v) out[k] = v; }
  // UJ-LOAD-14 / TRUCK-TYPE-BULK-GUARD (١ يناير ٢٠٢٧): الاستيراد بالجملة كان بيسقط حارس نوع الشاحنة
  //   (server.js بيحرس مسار الموظف بس، والاستيراد بينادي D.insert مباشرة). كان بيمسك الستة الممنوعة على العميل
  //   بس، فأي نص غلط («تريلاا») كان بيتخزن. بقى النوع يتراجع بنفس حارس trucktype، وallowHidden يخص المخفي مش الغلط.
  if (out.truck_type) { const _tt = require('./trucktype').check(out.truck_type); if (!_tt.ok) errs.push({ ar: 'نوع الشاحنة «' + out.truck_type + '» غير صالح — ' + (_tt.message || ''), en: 'Invalid truck type: ' + out.truck_type }); }
  // CLIENT-TRUCK-TYPES-SERVER-GUARD: الستة الممنوعة بترفض كصف غلط برسالة واضحة — مش استثناء صامت.
  // الاستيراد الداخلي اللي محتاجها فعلًا بيبعت allowHidden: true صريح في الطلب.
  if (out.truck_type && allowHidden !== true) {
    const _h = require('./clienttrucktypes').hiddenIn(out.truck_type);
    if (_h) errs.push({ ar: 'نوع الشاحنة «' + out.truck_type + '» متوقف للعميل — لو ده استيراد داخلي فعلاً ابعت allowHidden: true', en: 'Truck type is disabled for clients — send allowHidden: true for a genuine internal import' });
  }
  const db_ = isoDate(row.deliver_by);
  if (db_ === 'INVALID') errs.push({ ar: 'آخر ميعاد تسليم مش مفهوم', en: 'Deliver-by date is unreadable' });
  else if (db_) { if (db_ < out.date) errs.push({ ar: 'آخر ميعاد تسليم قبل تاريخ الطلب', en: 'Deliver-by is before the request date' }); else out.deliver_by = db_; }
  return { out, errors: errs, row: i };
}

function validateAll(rows, allowHidden) {
  const ctx = ctxOf();
  const seen = new Map();
  const out = rows.map((r, i) => {
    const v = validateRow(r, ctx, i + 2, allowHidden);   // +2: سطر ١ عناوين في الشيت
    const key = [norm(v.out.client), norm(v.out.from_place), norm(v.out.to_place), v.out.date, v.out.tons == null ? '' : v.out.tons].join('|');
    if (!v.errors.length) {
      if (seen.has(key)) v.errors.push({ ar: 'مكرر في نفس الملف (نفس الصف ' + seen.get(key) + ')', en: 'Duplicate of row ' + seen.get(key) + ' in this file' });
      else seen.set(key, v.row);
    }
    return v;
  });
  return out;
}

function preview(b) {
  const parsed = rowsFromInput(b);
  if (parsed.error) { const e = new Error(parsed.error); e.status = 400; throw e; }
  const v = validateAll(parsed.rows, b && b.allowHidden === true);
  const okRows = v.filter(x => !x.errors.length), badRows = v.filter(x => x.errors.length);
  return {
    total: v.length, ok_count: okRows.length, bad_count: badRows.length,
    unknown_columns: parsed.unknown || [],
    rows: v.map(x => ({ row: x.row, ok: !x.errors.length, errors: x.errors, preview: { date: x.out.date, client: x.out.client || '', from_place: x.out.from_place || '', to_place: x.out.to_place || '', tons: x.out.tons == null ? null : x.out.tons, trucks_needed: x.out.trucks_needed == null ? 1 : x.out.trucks_needed } }))
  };
}

// الحفظ: الصفوف السليمة تتحفظ، والغلط يرجع. كل صف في SAVEPOINT — فشل صف مش بيسحب اللي قبله.
function commit(b, u) {
  const x = DB();
  const parsed = rowsFromInput(b);
  if (parsed.error) { const e = new Error(parsed.error); e.status = 400; throw e; }
  const v = validateAll(parsed.rows, b && b.allowHidden === true);
  const created = [], failed = [];
  x.tx(() => {
    for (const r of v) {
      if (r.errors.length) { failed.push({ row: r.row, errors: r.errors }); continue; }
      x.db.exec('SAVEPOINT bulkorders_row');
      try {
        const out = Object.assign({ status: 'جديد', trucks_needed: 1 }, r.out);
        require('./trucktype').assert(out.truck_type);   // حارس أخير على نفس مسار الحفظ (لو أي فلتر اتحاوز)
        require('./createguard').guard(out.client, u || {}, out || {}, { value: Number(out.price) || Number(out.unit_price) || 0, where: 'bulkorders' });   // شرط الدفع من صف الاستيراد نفسه
        const code = x.insert('offers', out, (u && (u.username || u.name)) || 'bulk');
        try { require('./orgteam').stampRole(code, 'ops'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'bulkorders.js:stampRole' }); } catch (e2) {} }
        x.db.exec('RELEASE bulkorders_row');
        created.push({ row: r.row, code });
      } catch (err) {
        try { x.db.exec('ROLLBACK TO bulkorders_row'); x.db.exec('RELEASE bulkorders_row'); } catch (e2) { /* المعاملة نفسها اتلغت — هيترمي تحت */ }
        failed.push({ row: r.row, errors: [{ ar: 'السيرفر رفض الصف: ' + String((err && err.message) || err), en: 'Server rejected the row: ' + String((err && err.message) || err) }] });
      }
    }
    if (!created.length) throw Object.assign(new Error('مفيش صف سليم يتحفظ'), { status: 400, noRows: true });
  });
  try { x.audit((u && u.username) || 'bulk', 'bulk_orders', 'offers', '', { created: created.length, failed: failed.length }); } catch (e) { }
  return { created_count: created.length, failed_count: failed.length, created, failed, total: v.length };
}

function templateCsv() {
  const head = COLS.map(c => c.ar).join(',');
  const hint = COLS.map(c => c.en).join(',');
  const sample = ['', '', '', '', '', '', '1', '', '', '', '', '', '', ''].join(',');
  return '\ufeff' + head + '\r\n' + sample + '\r\n';   // \ufeff عشان Excel يقرأ العربي صح
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'bulk-orders') return false;
  const role = String((u && u.role) || '');
  const can = (M.entities.offers.create || []).includes(role) || role === 'data';   // 2026-12-21 (أمر main): حساب إثبات بدور data يعدي حاجز الرفع — reviewer لسه مرفوض
  if (p[1] === 'template.csv' && method === 'GET') {
    if (!can) throw forbid('رفع الطلبات للمبيعات والإدارة');
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="bulk-orders-template.csv"', 'Cache-Control': 'no-store' });
    res.end(templateCsv()); return true;
  }
  if (!can) throw forbid('رفع الطلبات للمبيعات والإدارة');
  if (p[1] === 'preview' && method === 'POST') { const b = await readBody(req, 10e6); return send(res, 200, preview(b)), true; }
  if (p[1] === 'commit' && method === 'POST') { const b = await readBody(req, 10e6); return send(res, 200, commit(b, u)), true; }
  throw nf('المسار غير موجود');
}

module.exports = { route, setDb, COLS, rowsFromInput, validateRow, validateAll, preview, commit, templateCsv };
