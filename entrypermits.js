'use strict';
// تصريح دخول من العميل لسواق وعربية معينة (2026-12-14 — قرار محمد عبر Main).
// لكل نقلة لوحدها، بيانات بس (من غير QR ولا نسخة مطبوعة)، ومربوط بالنقلة والسواق والعربية وجهة التحميل.
// ليست تصاريح الطريق الرسمية (permit_req / permit_no) — هذا تصريح دخول من العميل لجهة التحميل.
const D = require('./db'); const K = require('./compute');
const FR = require('./faceref');   // FACE-REF-DEAD-READERS
// 2026-12-14 (قاعدة محمد): التخزين إنجليزي والعرض عربي
const STATUS = ['active', 'cancelled', 'expired'];
const LABEL = { active: 'ساري', cancelled: 'ملغي', expired: 'منتهي' };
const NO_STAFF = ['portal', 'driver', 'applicant', 'agent'];
const WRITE_ROLES = ['admin', 'executive', 'sales_mgr', 'acc_mgr', 'accountant', 'ops_mgr', 'sales', 'operations'];
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const today = () => require('./dzday').today();   // 2026-12-18: يوم القاهرة (dzday)
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '').trim());
const U = (v) => String(v || '').toUpperCase();

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS entry_permits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE, op_code TEXT, driver TEXT, truck TEXT,
    driver_name TEXT, truck_plate TEXT, trailer_plate TEXT, docs TEXT,
    site_name TEXT, site_place TEXT,
    permit_no TEXT, issued_at TEXT, issued_by TEXT, issued_role TEXT,
    valid_from TEXT, valid_until TEXT, status TEXT DEFAULT 'active',
    cancelled_at TEXT, cancelled_by TEXT, cancelled_role TEXT, cancel_reason TEXT,
    warnings TEXT, notes TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT, is_test INTEGER DEFAULT 0)`);
  try { const cols = new Set(D.db.prepare('PRAGMA table_info(entry_permits)').all().map((r) => r.name));
    for (const c of ['warnings', 'driver_name', 'truck_plate', 'trailer_plate', 'docs']) if (!cols.has(c)) D.db.exec('ALTER TABLE entry_permits ADD COLUMN ' + c + ' TEXT'); } catch (e) {}
  ready = true;
}
ensure();

function nextNo() {
  const y = new Date().getFullYear(); const pre = 'EP-' + y + '-';
  const r = D.db.prepare('SELECT code FROM entry_permits WHERE code LIKE ? ORDER BY code DESC LIMIT 1').get(pre + '%');
  const n = r ? parseInt(String(r.code).slice(pre.length), 10) : 0;
  return pre + String(n + 1).padStart(4, '0');
}
const stateOf = (r) => (!r ? null : (r.status === 'cancelled' ? 'cancelled' : (r.valid_until && String(r.valid_until).slice(0, 10) < today() ? 'expired' : 'active')));
function row(code) { return D.db.prepare('SELECT * FROM entry_permits WHERE UPPER(code)=?').get(U(code)) || null; }
const listOf = (v) => { try { const a = v ? JSON.parse(v) : []; return Array.isArray(a) ? a : []; } catch (e) { return []; } };
function view(r) {
  if (!r) return null;
  return { code: r.code, op_code: r.op_code, driver: r.driver, truck: r.truck,
    driver_name: r.driver_name || '', truck_plate: r.truck_plate || '', trailer_plate: r.trailer_plate || '', docs: listOf(r.docs),
    site_name: r.site_name || '', site_place: r.site_place || null,
    permit_no: r.permit_no, issued_at: r.issued_at, issued_by: r.issued_by || '', valid_from: r.valid_from, valid_until: r.valid_until,
    status: stateOf(r), status_label: LABEL[stateOf(r)] || stateOf(r), warnings: (() => { try { const w = r.warnings ? JSON.parse(r.warnings) : []; return Array.isArray(w) ? w : []; } catch (e) { return []; } })(), cancelled_at: r.cancelled_at || null, cancelled_by: r.cancelled_by || null, cancel_reason: r.cancel_reason || null };
}
function ofOp(opCode) {
  const r = D.db.prepare('SELECT * FROM entry_permits WHERE UPPER(op_code)=? ORDER BY id DESC LIMIT 1').get(U(opCode));
  return view(r);
}

// شرط الإصدار: بيانات العربية والسواق متأكدة + ترخيص المركبة ساري — نفس منطق docsNeed + بوابة السواق
// 2026-12-14 (قرار محمد): مانع إصدار (hard) ≠ تحذير (warning). المانع يمنع، التحذير يظهر ملاحظة فقط.
function checks(opCode, c) {
  const cc = c || K.computeAll();
  const o = (cc.R.operations || []).find((x) => U(x.code) === U(opCode));
  if (!o) return { ok: false, blockers: ['النقلة غير موجودة'], warnings: [], op: null };
  const blockers = [], warnings = [];
  if (!String(o.driver || '').trim()) blockers.push('لا سائق مسند للنقلة');
  if (!String(o.truck || '').trim()) blockers.push('لا مركبة مسندة للنقلة');
  const d = o.driver ? cc.maps.drv.get(String(o.driver)) : null;
  const t = o.truck ? cc.maps.trk.get(String(o.truck)) : null;
  if (o.driver && !d) blockers.push('كود السائق غير موجود');
  if (o.truck && !t) blockers.push('كود العربية غير موجود');
  if (d) {
    const dl = String(d.license_exp || '').slice(0, 10);
    if (!isDate(dl) || dl < today()) blockers.push('رخصة السائق منتهية أو غير مسجَّلة');
    const nid = String(d.national_id || '').replace(/\s/g, '');
    if (!/^\d{14}$/.test(nid)) blockers.push('الرقم القومي للسائق غير مسجَّل (١٤ رقمًا)');
    if (String(d.status || '').trim() === 'غير نشط') warnings.push('حساب السواق موقوف/غير نشط');
    // FACE-REF-DEAD-READERS (٢٥ ديسمبر ٢٠٢٦): مرجع لمستند محذوف = نفس تحذير «مفيش صورة معتمدة»
    if (!String(d.face_ref_doc || '').trim() || !String(d.face_ref_approved || '').trim() || !FR.alive(d.face_ref_doc)) warnings.push('لا صورة وجه مرجعية معتمدة للسائق');
    if (d.approval && d.approval !== 'معتمد') warnings.push('بيانات السائق غير معتمدة (' + (d.approval || '') + ')');
  }
  if (t) {
    const he = String(t.head_exp || '').slice(0, 10);
    if (!isDate(he) || he < today()) blockers.push('ترخيص المركبة منتهٍ أو غير مسجَّل');
    if (t.approval && t.approval !== 'معتمد') warnings.push('بيانات المركبة غير معتمدة (' + (t.approval || '') + ')');
  }
  return { ok: blockers.length === 0, blockers, warnings, op: o, driver: d, truck: t };
}
function siteOf(o, c) {
  try {
    if (o.from_place_id) { const p = D.db.prepare('SELECT name FROM places WHERE code=?').get(String(o.from_place_id)); if (p && p.name) return { name: p.name, place: o.from_place_id }; }
  } catch (e) { /* جدول الأماكن مش موجود */ }
  return { name: String(o.from_place || '').trim(), place: o.from_place_id || null };
}

// ENTRY-PERMIT-CLIENT (٢٩ ديسمبر ٢٠٢٦ — قرار محمد): حالة المستندات وقت الإصدار — التسمية والحالة وتاريخ الانتهاء بس.
// مفيش أرقام مستندات ولا رقم قومي ولا أي صورة: الصور مكانها قسم مستندات العميل.
function docsSnapshot(d, t) {
  const t0 = today();
  const one = (label, exp) => { const e = String(exp || '').slice(0, 10); return { label, exp: isDate(e) ? e : null, ok: isDate(e) && e >= t0 }; };
  return [one('رخصة المركبة', t && t.head_exp), one('تأمين المركبة', t && t.insurance_exp), one('رخصة قيادة السواق', d && d.license_exp)];
}

function issue(opCode, { site_name, by, role, c, isTest } = {}) {
  ensure();
  const cc = c || K.computeAll();
  const chk = checks(opCode, cc);
  if (!chk.ok) return { ok: false, blockers: chk.blockers, warnings: chk.warnings };
  const o = chk.op;
  const ex = D.db.prepare("SELECT * FROM entry_permits WHERE UPPER(op_code)=? AND status='active' ORDER BY id DESC LIMIT 1").get(U(o.code));
  if (ex && stateOf(ex) === 'active') return { ok: true, existing: true, warnings: chk.warnings, permit: view(ex) };
  const site = siteOf(o, c);
  const nm = clip(site_name, 160) || site.name;
  if (!nm) return { ok: false, blockers: ['جهة التحميل غير معروفة للنقلة — اكتبها.'], warnings: chk.warnings };
  const now = new Date().toISOString();
  const from = today();
  const untilDay = isDate(String(o.delivery_date || '').slice(0, 10)) ? String(o.delivery_date).slice(0, 10) : (isDate(String(o.start_date || '').slice(0, 10)) ? String(o.start_date).slice(0, 10) : from);
  const until = (untilDay < from ? from : untilDay) + 'T23:59:59.000Z';
  const code = nextNo();
  const wjson = chk.warnings.length ? JSON.stringify(chk.warnings) : null;
  // snapshot وقت الإصدار: اسم السواق ورقم اللوحة وحالة المستندات — التصريح الصادر ما بيتغيّرش لو البيانات اتعدلت بعد كده
  const drvName = clip((chk.driver && chk.driver.name) || '', 120);
  const plate = clip((chk.truck && chk.truck.head_plate) || '', 40);
  const trl = (chk.truck && chk.truck.trailer && cc.maps && cc.maps.trl) ? cc.maps.trl.get(String(chk.truck.trailer)) : null;
  const trailerPlate = clip((trl && trl.plate) || (chk.truck && chk.truck.trailer_plate) || '', 40);
  const docsJson = JSON.stringify(docsSnapshot(chk.driver, chk.truck));
  D.db.prepare('INSERT INTO entry_permits (code,op_code,driver,truck,driver_name,truck_plate,trailer_plate,docs,site_name,site_place,permit_no,issued_at,issued_by,issued_role,valid_from,valid_until,status,warnings,created_at,created_by,updated_at,updated_by,is_test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, o.code, o.driver || null, o.truck || null, drvName || null, plate || null, trailerPlate || null, docsJson, nm, site.place, code, now, by || '', role || '', from, until, 'active', wjson, now, by || '', now, by || '', isTest ? 1 : 0);
  D.bump(); D.audit(by || '', 'entry_permit_issue', 'entry_permits', code, { op: o.code, driver: o.driver, truck: o.truck, site: nm, valid_until: until, warnings: chk.warnings });
  notifyDriver(o, code, nm);
  return { ok: true, warnings: chk.warnings, permit: view(row(code)) };
}

function notifyDriver(o, code, site) {
  try {
    const u = D.db.prepare('SELECT user_id FROM drivers WHERE code=?').get(String(o.driver || ''));
    if (!u || !u.user_id) return;
    require('./notify').notify([u.user_id], { title: 'تصريح دخول' + (require('./notifytext').tripLabel(o).has_route ? ' — ' + require('./notifytext').tripLabel(o).ar : ''), body: 'العميل أصدر تصريح دخول رقم ' + code + ' لجهة ' + site + '. اعرضه عند الدخول.', url: '/driver/#/trip/' + o.code, tag: 'ep-' + code + '-issue', kind: 'entry_permit', ref_type: 'operations', ref_code: o.code });
  } catch (e) { console.error('entryPermit notify:', e && e.message); }
}

const STARTED = ['تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً'];   // بداية النقلة = التحميل بدأ فعلًا، لا مجرد إسناد سائق
function cancel(code, { by, role, reason, c } = {}) {
  ensure();
  const r = row(code); if (!r) throw Object.assign(new Error('التصريح غير موجود'), { status: 404 });
  if (r.status === 'cancelled') throw Object.assign(new Error('التصريح ملغي بالفعل بتاريخ ' + (r.cancelled_at || '')), { status: 409 });
  const cc = c || K.computeAll();
  const o = (cc.R.operations || []).find((x) => U(x.code) === U(r.op_code)) || {};
  if (STARTED.includes(String(o.status || '')) || o.load_arrived_at || o.load_done_at) throw Object.assign(new Error('النقلة بدأت (التحميل بدأ) — مينفعش يتلغي التصريح بعد بداية النقلة.'), { status: 409 });
  const now = new Date().toISOString();
  D.db.prepare('UPDATE entry_permits SET status=?,cancelled_at=?,cancelled_by=?,cancelled_role=?,cancel_reason=?,updated_at=?,updated_by=? WHERE id=?')
    .run('cancelled', now, by || '', role || '', clip(reason, 300) || null, now, by || '', r.id);
  D.bump(); D.audit(by || '', 'entry_permit_cancel', 'entry_permits', r.code, { op: r.op_code, reason: clip(reason, 300) });
  try { const u = D.db.prepare('SELECT user_id FROM drivers WHERE code=?').get(String(r.driver || '')); if (u && u.user_id) require('./notify').notify([u.user_id], { title: 'تصريح الدخول اتلغى', body: 'التصريح ' + r.code + ' لرحلة ' + r.op_code + ' اتلغى. متعرضهوش عند الدخول.', url: '/driver/#/trip/' + r.op_code, tag: 'epc-' + r.code, kind: 'entry_permit', ref_type: 'operations', ref_code: r.op_code }); } catch (e) {}
  return { ok: true, permit: view(row(r.code)) };
}

async function route({ req, res, p, method, send, readBody, bad, forbid, nf, u }) {
  if (p[0] !== 'entry-permits') return false;
  if (!u || NO_STAFF.includes(String(u.role || ''))) throw forbid('شاشة تصاريح الدخول لفريق العمل بس');
  ensure();
  const canWrite = WRITE_ROLES.includes(String(u.role || ''));
  const code = p[1] ? decodeURIComponent(p[1]) : null;
  if (method === 'GET' && !code) {
    const q = new URL(req.url, 'http://x').searchParams;
    const op = clip(q.get('op'), 40), st = clip(q.get('status'), 20);
    let rows = D.db.prepare('SELECT * FROM entry_permits ORDER BY id DESC LIMIT 300').all().map(view);
    if (op) rows = rows.filter((r) => U(r.op_code) === U(op));
    if (st) rows = rows.filter((r) => r.status === st);
    return send(res, 200, { permits: rows, can_write: canWrite, counts: { active: rows.filter((r) => r.status === 'active').length, cancelled: rows.filter((r) => r.status === 'cancelled').length, expired: rows.filter((r) => r.status === 'expired').length }, statuses: STATUS.map((k) => ({ code: k, label: LABEL[k] })) }), true;
  }
  if (method === 'GET' && code && !p[2]) { const r = row(code); if (!r) throw nf('التصريح غير موجود'); return send(res, 200, view(r)), true; }
  if (method === 'POST' && !code) {
    if (!canWrite) throw forbid('إصدار التصريح من هنا للمبيعات والإدارة والحسابات والتشغيل بس');
    const b = await readBody(req); const op = clip(b.op_code || b.op, 40); if (!op) throw bad('كود النقلة مطلوب');
    const r = issue(op, { site_name: b.site_name, by: u.username, role: u.role });
    return send(res, r.ok ? 200 : 400, r), true;
  }
  if (method === 'POST' && code && p[2] === 'cancel') {
    if (!canWrite) throw forbid('إلغاء التصريح من هنا للمبيعات والإدارة والحسابات والتشغيل بس');
    const b = await readBody(req);
    try { return send(res, 200, cancel(code, { by: u.username, role: u.role, reason: b.reason })), true; }
    catch (e) { throw bad(e.message); }
  }
  return false;
}

// ENTRY-PERMIT-CLIENT (٢٩ ديسمبر ٢٠٢٦ — قرار محمد عبر Main): لينك تحقق عام بكود التصريح لجهة التحميل.
// الرد محدود بالقرار: رقم التصريح · رقم النقلة · اسم السواق · اللوحة · جهة التحميل · الصلاحية · الحالة · حالة المستندات.
// **مفيش فلوس ولا عميل ولا تليفون سواق ولا رقم قومي ولا تحذيرات داخلية** — مهما كان في الصف.
function verifyPublic(code) {
  const r = row(String(code || ''));
  if (!r) return null;
  const v = view(r);
  return { permit_no: v.permit_no || v.code, op_code: v.op_code,
    driver_name: v.driver_name || '', truck_plate: v.truck_plate || '', trailer_plate: v.trailer_plate || '',
    site_name: v.site_name || '', valid_from: v.valid_from || null, valid_until: v.valid_until || null,
    status: v.status, status_label: v.status_label, docs: (v.docs || []).map((x) => ({ label: x.label || '', exp: x.exp || null, ok: !!x.ok })) };
}

const PAGE_RE = /^EP-\d{4}-\d{4}$/i;
async function publicRoute({ req, res, p, method, send, ip }) {
  const TR = require('./track');
  if (p[0] === 'public' && p[1] === 'permit' && p[2] && !p[3]) {           // /api/public/permit/<الكود>
    if (method !== 'GET') { send(res, 405, { error: 'طريقة غير مدعومة' }); return true; }
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (TR.tooMany('pubpermit|' + String(ip || '-'), 30)) { send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }); return true; }
    const v = verifyPublic(decodeURIComponent(p[2]));
    if (!v) { send(res, 404, { error: 'التصريح غير موجود بهذا الكود' }); return true; }
    send(res, 200, v); return true;
  }
  return false;
}

// الصفحة مبنية بـtextContent — مفيش أي نص من السيرفر بيتحط كـHTML، والكود بيتقرأ من المسار مش من الرد.
function pageHtml() {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>تصريح دخول · ديزل</title>
<style>body{font-family:"Segoe UI",Tahoma,Arial,sans-serif;background:#f6f8f7;margin:0;padding:18px;color:#111}
.card{background:#fff;border-radius:14px;padding:16px;max-width:520px;margin:0 auto;box-shadow:0 2px 10px rgba(0,0,0,.06)}
h1{font-size:18px;margin:0 0 4px;color:#0b3d2e}.muted{color:#667;font-size:13px}
.row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #eef2f0;font-size:14px}
.row b{color:#0b3d2e}.err{color:#b00020}.ok{color:#0b6b3a}.bad{color:#b00020}
.doc{display:flex;justify-content:space-between;font-size:13px;padding:6px 0;border-bottom:1px dashed #eef2f0}</style></head><body>
<div class="card"><h1>تصريح دخول</h1><div class="muted">ديزل — نقل بري</div>
<div id="c" class="muted" style="margin-top:12px">بيتم التحميل…</div>
<div class="muted" style="margin-top:14px;font-size:12px">ده تصريح دخول من العميل لجهة التحميل على نقلة محددة — مش تصريح طريق رسمي. الكود لوحده هو اللي بيفتح الصفحة، ومفيش هنا أي بيانات فلوس أو أرقام شخصية.</div></div>
<script>
var code = decodeURIComponent(String(location.pathname).split('/').filter(Boolean).pop() || '');
fetch('/api/public/permit/' + encodeURIComponent(code), { headers: { 'Accept': 'application/json' } })
 .then(function (r) { return r.json(); })
 .then(function (d) {
   var c = document.getElementById('c');
   if (!d || d.error) { c.className = 'err'; c.textContent = (d && d.error) || 'رابط غير صالح'; return; }
   c.className = ''; c.textContent = '';
   function row(k, v) { var w = document.createElement('div'); w.className = 'row'; var a = document.createElement('span'); a.textContent = k; var b = document.createElement('b'); b.textContent = (v == null || v === '') ? '—' : String(v); w.appendChild(a); w.appendChild(b); return w; }
   function day(x) { if (!x) return '—'; var s = String(x).slice(0, 10); try { return new Date(s + 'T12:00:00').toLocaleDateString('ar-EG'); } catch (e) { return s; } }
   c.appendChild(row('رقم التصريح', d.permit_no));
   c.appendChild(row('الحالة', d.status_label || d.status));
   c.appendChild(row('رقم النقلة', d.op_code));
   c.appendChild(row('السواق', d.driver_name));
   c.appendChild(row('اللوحة', d.truck_plate));
   if (d.trailer_plate) c.appendChild(row('المقطورة', d.trailer_plate));
   c.appendChild(row('جهة التحميل', d.site_name));
   c.appendChild(row('صالح من', day(d.valid_from)));
   c.appendChild(row('صالح لحد', day(d.valid_until)));
   var ds = d.docs || [];
   if (ds.length) {
     var t = document.createElement('div'); t.className = 'muted'; t.style.marginTop = '12px'; t.textContent = 'المستندات وقت الإصدار'; c.appendChild(t);
     ds.forEach(function (x) {
       var w = document.createElement('div'); w.className = 'doc';
       var a = document.createElement('span'); a.textContent = x.label || '';
       var b = document.createElement('span'); b.className = x.ok ? 'ok' : 'bad';
       b.textContent = (x.ok ? 'ساري' : (x.exp ? 'منتهي' : 'مش مسجّل')) + (x.exp ? ' · ' + day(x.exp) : '');
       w.appendChild(a); w.appendChild(b); c.appendChild(w);
     });
   }
 })
 .catch(function () { var c = document.getElementById('c'); c.className = 'err'; c.textContent = 'مش قادر أوصل للسيرفر — جرّب تاني.'; });
</script></body></html>`;
}

module.exports = { route, ensure, issue, cancel, checks, ofOp, view, row, stateOf, verifyPublic, publicRoute, pageHtml, docsSnapshot, STATUS, LABEL };
