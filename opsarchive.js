'use strict';
/* ================= UJ-CORE-02 — أرشفة النقلات الأقدم من سنة (٢٩ ديسمبر ٢٠٢٦) =================
 * البند: النظام يشتغل سنة كاملة بسرعة، وبعدها النقلة القديمة تتأرشف مع تصدير Excel — قرار محمد ٢١ ديسمبر.
 * اللي كان موجود: أرشفة يدوية سجل-سجل من زرار (`POST /api/archive`) — مفيش قاعدة عمر، ومفيش تصدير.
 * اللي الموديول ده بيضيفه:
 *  ١) قاعدة اختيار نقية: النقلة تدخل الأرشفة لو (أ) مقفولة مالياً، (ب) أقدم من عدد الشهور،
 *     (ج) مش مؤرشفة قبل كده، (د) مفيهاش نزاع مفتوح (حادثة أو عجز) — واللي مش داخل بيتقال سببه.
 *  ٢) الأرشفة نفسها بتحط الصف في `archived` وتظبط `is_archived` — نفس اللي الزرار بيعمله،
 *     وفي ترانزاكشن واحد، وبـdry-run افتراضي، ومن غير أي حذف.
 *  ٣) تصدير Excel/CSV لكل النقلات المؤرشفة (UTF-8 BOM + فاصلة منقوطة — بيفتح في Excel عربي على طول).
 * ⚠ مفيش أي مساس بالفلوس: الشرط «مقفلة مالياً» بس، ومفيش DELETE ولا تعديل على أي مبلغ.
 */
const LABELS = {
  reasons: {
    NOT_CLOSED: { ar: 'النقلة مش مقفولة مالياً', en: 'Trip is not financially closed' },
    TOO_NEW: { ar: 'أحدث من المدة المحددة', en: 'Newer than the retention period' },
    ARCHIVED: { ar: 'مؤرشفة بالفعل', en: 'Already archived' },
    OPEN_DISPUTE: { ar: 'عليها نزاع أو عجز مفتوح', en: 'Open incident or shortage' },
    NO_DATE: { ar: 'مفيش تاريخ للنقلة', en: 'Trip has no date' },
  },
  columns: {
    code: { ar: 'الكود', en: 'Code' },
    status: { ar: 'الحالة', en: 'Status' },
    start_date: { ar: 'تاريخ البدء', en: 'Start date' },
    client: { ar: 'العميل', en: 'Client' },
    truck: { ar: 'العربية', en: 'Truck' },
    driver: { ar: 'السواق', en: 'Driver' },
    tons: { ar: 'الطن', en: 'Tons' },
  },
};

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

// تاريخ قبل عدد شهور (UTC) بصيغة YYYY-MM-DD
function monthsAgo(nowIso, months) {
  const d = new Date(nowIso || Date.now());
  if (isNaN(d.getTime())) return null;
  const m = Math.max(0, num(months, 12));
  // ٣١ ديسمبر ٢٠٢٦ (نفس عيلة UJ-AQD-6): طرح الشهر من يوم ٢٩–٣١ بيطفح لليوم الأول من الشهر اللي بعده
  // (٣١ ديسمبر − شهر = ٣١ نوفمبر = ١ ديسمبر) ⇒ الحد بيتأخر شهر كامل. بنثبّت اليوم على ١، نطرح،
  // وبعدين نرجّعه لأقصى يوم موجود في الشهر الجديد (٣١ ديسمبر − شهر = ٣٠ نوفمبر).
  const _day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - m);
  const _dim = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(_day, _dim));
  return d.toISOString().slice(0, 10);
}

// قراءة تاريخ النقلة من أي عمود متاح (بدء التشغيل أو آخر تفريغ)
function dateOf(row) {
  const r = row || {};
  const raw = String(r.start_date || r.unload_done_at || r.load_done_at || r.date || '').trim();
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[1] + '-' + m[2] + '-' + m[3] : null;
}

// قلب الاختيار — نقي بالكامل: بياخد صفوف وبيرجّع اللي داخل واللي مش داخل وسببه
function selectDue(rows, opts) {
  const o = opts || {};
  const cutoff = monthsAgo(o.now, o.months != null ? o.months : 12);
  const due = [], kept = [];
  for (const row of (Array.isArray(rows) ? rows : [])) {
    const r = row || {};
    const code = String(r.code || '').trim().toUpperCase();
    if (!code) continue;
    const push = (reason) => kept.push({ code, reason, reason_ar: LABELS.reasons[reason].ar, reason_en: LABELS.reasons[reason].en });
    if (num(r.is_archived, 0) === 1) { push('ARCHIVED'); continue; }
    if (String(r.status || '').trim() !== 'مقفلة مالياً') { push('NOT_CLOSED'); continue; }
    if (num(r.open_incidents, 0) > 0 || num(r.open_shortages, 0) > 0) { push('OPEN_DISPUTE'); continue; }
    const d = dateOf(r);
    if (!d) { push('NO_DATE'); continue; }
    if (cutoff && d > cutoff) { push('TOO_NEW'); continue; }
    due.push({ code, date: d, status: String(r.status || ''), tons: num(r.tons, 0) });
  }
  due.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.code.localeCompare(b.code)));
  const keptBy = {};
  for (const k of kept) keptBy[k.reason] = (keptBy[k.reason] || 0) + 1;
  return { cutoff, months: o.months != null ? o.months : 12, due, kept, counts: { due: due.length, kept: kept.length, by_reason: keptBy } };
}

// CSV يفتح في Excel عربي: BOM + فاصلة منقوطة + اقتباس عند الحاجة
function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function toCsv(rows, columns) {
  const cols = Array.isArray(columns) && columns.length ? columns : ['code', 'status', 'start_date', 'client', 'truck', 'driver', 'tons'];
  const head = cols.map((c) => (LABELS.columns[c] ? LABELS.columns[c].en + ' — ' + LABELS.columns[c].ar : c));
  const lines = [head.map(csvCell).join(';')];
  for (const r of (Array.isArray(rows) ? rows : [])) lines.push(cols.map((c) => csvCell(r ? r[c] : '')).join(';'));
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

// ---------- جزء القاعدة ----------
let D = null;
const db = () => (D || (D = require('./db')));
const ADMIN_ROLES = ['admin', 'executive'];
const canRun = (u) => !!u && ADMIN_ROLES.indexOf(String(u.role || '')) >= 0;
const canView = (u) => !!u && ['admin', 'executive', 'accountant', 'acc_mgr', 'ops_mgr'].indexOf(String(u.role || '')) >= 0;

let ready = false;
function ensure() {   // مفيش جدول جديد: بنستخدم archived + operations.is_archived الموجودين
  if (ready) return;
  db();
  try { D.db.prepare('SELECT 1 FROM archived LIMIT 1').get(); } catch (e) { console.error('opsarchive: archived missing — ' + (e && e.message)); }
  ready = true;
}

// النقلات المرشحة للاختيار: مع عدد النزاعات المفتوحة لكل نقلة
function dueRows() {
  const sql = `SELECT o.code, o.status, o.start_date, o.load_done_at, o.unload_done_at, o.tons,
      CAST(COALESCE(o.is_archived,0) AS REAL) AS is_archived,
      (SELECT COUNT(*) FROM incidents i WHERE i.operation = o.code AND i.status = 'مفتوح') AS open_incidents,
      (SELECT COUNT(*) FROM shortages s WHERE s.operation = o.code AND s.status NOT IN ('معتمد','ملغى')) AS open_shortages
    FROM operations o`;
  try { return D.db.prepare(sql).all(); } catch (e) { console.error('opsarchive dueRows: ' + (e && e.message)); return []; }
}

function runArchive(opts) {
  const o = opts || {};
  const sel = selectDue(dueRows(), { months: o.months, now: o.now });
  if (o.dry_run !== false) return Object.assign({ dry_run: true, archived: 0 }, sel);
  const at = new Date().toISOString();
  let archived = 0;
  D.tx(() => {
    for (const row of sel.due) {
      D.db.prepare('INSERT OR REPLACE INTO archived(ref_e, ref_code, at, by) VALUES (?,?,?,?)').run('operations', row.code, at, o.by || '');
      D.db.prepare('UPDATE operations SET is_archived=1 WHERE code=?').run(row.code);
      archived += 1;
    }
  });
  if (archived) D.audit(o.by || 'system', 'ops_archive_run', 'operations', '', { archived, months: sel.months, cutoff: sel.cutoff });
  D.bump && D.bump();
  return Object.assign({ dry_run: false, archived }, sel);
}

function archivedRows() {
  const sql = `SELECT o.code, o.status, o.start_date, COALESCE(op.client,'') AS client, COALESCE(o.truck,'') AS truck, COALESCE(o.driver,'') AS driver, o.tons
    FROM operations o LEFT JOIN offers op ON op.code = o.offer
    WHERE CAST(COALESCE(o.is_archived,0) AS REAL) = 1
    ORDER BY o.start_date`;
  try { return D.db.prepare(sql).all(); } catch (e) { console.error('opsarchive archivedRows: ' + (e && e.message)); return []; }
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'opsarchive') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');
  if (!canView(u)) throw forbid('أرشيف النقلات للإدارة أو الحسابات أو التشغيل');

  // اللي مستحق للأرشفة الآن (من غير أي كتابة)
  if (p[1] === 'due' && method === 'GET') {
    const url = new URL('http://x' + String(req.url || ''));
    const months = url.searchParams.get('months');
    const sel = selectDue(dueRows(), { months: months != null ? Number(months) : 12 });
    return send(res, 200, { can_run: canRun(u), counts: sel.counts, cutoff: sel.cutoff, months: sel.months, due: sel.due.slice(0, 200), kept: sel.kept.slice(0, 50) }), true;
  }

  // تشغيل الأرشفة: dry-run افتراضي، والتنفيذ الفعلي للإدارة بس
  if (p[1] === 'run' && method === 'POST') {
    if (!canRun(u)) throw forbid('تشغيل أرشفة النقلات للمدير النظام أو التنفيذي');
    const b = (await readBody(req, 20000)) || {};
    const months = b.months != null ? Number(b.months) : 12;
    if (!(months >= 1 && months <= 60)) throw bad('المدة بالشهور بين ١ و٦٠');
    const out = runArchive({ months, now: b.now, dry_run: b.dry_run !== false, by: u.username || '' });
    return send(res, 200, out), true;
  }

  // تصدير Excel/CSV للنقلات المؤرشفة
  if (p[1] === 'export.csv' && method === 'GET') {
    const csv = toCsv(archivedRows());
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="archived-operations.csv"', 'Cache-Control': 'no-store' });
    return res.end(csv), true;
  }

  return false;
}

module.exports = { LABELS, monthsAgo, dateOf, selectDue, csvCell, toCsv, dueRows, runArchive, archivedRows, ensure, route, canRun, canView };
