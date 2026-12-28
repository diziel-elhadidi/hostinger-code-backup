'use strict';
/* ============================================================================
   podreport.js — UJ-RP-11 (بند ٢٢٤): «تقرير إثبات التسليم»
   ----------------------------------------------------------------------------
   تقرير PDF/صفحة قابلة للطباعة بيثبت إن الشحنة اتسلّمت، وفيه:
   النقلة · العميل · السواق · العربية · وقت التحميل · وقت التفريغ ·
   تأكيد/توقيع العميل · صور التسليم (لو موجودة) · كود تحقق زي البوليصة.

   قواعد التنفيذ:
   - الوحدة هي الرحلة: التقرير بيتجمّع من النقلة نفسها (operations) + أحداث مراحل
     السواق (driver_stage_events) + إثباتات التسليم في المرفقات (podpolicy) + صور التفريغ.
   - مفيش اختلاق: أي خانة ناقصة بتظهر «ناقص» في قايمة الجاهزية، والإصدار بيترفض
     لحد ما تأكيد العميل ووقت التفريغ يتسجلوا. الصور اختيارية (لو موجودة).
   - كود التحقق بيتولد هنا، والتحقق العام بيرجع أقل قدر ممكن من البيانات.
   - الطباعة: صفحة HTML مقاس A4 فيها زر طباعة/حفظ PDF — نفس طريقة البوليصة.
   ============================================================================ */
const D = require('./db');
const PP = require('./podpolicy');

const ALT_PREFIX = 'إثبات تسليم';
const READY_STATUS = ['تم التسليم', 'مقفلة مالياً'];
const OPEN_STATUS = 'صادر';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // من غير حروف/أرقام بتتلخبط (I O 0 1)
const VERIFY_RE = /^[A-Za-z0-9-]{4,40}$/;

D.db.exec(`CREATE TABLE IF NOT EXISTS pod_reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT NOT NULL UNIQUE,
  operation   TEXT NOT NULL,
  verify_code TEXT NOT NULL UNIQUE,
  version     INTEGER NOT NULL DEFAULT 1,
  status      TEXT NOT NULL DEFAULT 'صادر',
  snapshot    TEXT NOT NULL,
  issued_at   TEXT NOT NULL,
  issued_by   TEXT,
  is_test     INTEGER DEFAULT 0
)`);
D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ix_pod_reports_op ON pod_reports(operation)');

const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const who = (u) => String((u && (u.username || u.name)) || 'system');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STAFF = ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'acc_mgr', 'fin_mgr', 'reports', 'reviewer'];
const ISSUE_ROLES = ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'acc_mgr', 'fin_mgr'];

function newVerifyCode() {
  const c = require('node:crypto');
  const pick = () => ALPHABET[c.randomInt(ALPHABET.length)];
  let s = '';
  for (let i = 0; i < 8; i++) s += pick();
  return s.slice(0, 4) + '-' + s.slice(4);
}

// النقلة بالشكل المحسوب (اسم العميل والسواق واللوحة بتيجي من compute، مش من صف النقلة)
function opOf(code) {
  const op = String(code || '').trim().toUpperCase();
  try { const o = require('./compute').computeAll().maps.ops.get(op); if (o) return o; } catch (e) { /* compute وقع — نكمّل بالصف الخام */ }
  let row = null;
  try { row = D.db.prepare('SELECT * FROM operations WHERE 1=1' + D.noTest('operations') + ' AND code=?').get(op); } catch (e) { row = null; }
  return row || null;
}

// أوقات المراحل الستة — من العرض لو موجود، وإلا تجميع مباشر من أحداث السواق
function stageTimes(code) {
  const op = String(code || '').trim().toUpperCase();
  const out = { arrive_load_at: null, load_start_at: null, load_end_at: null, arrive_drop_at: null, unload_start_at: null, unload_end_at: null };
  try {
    const v = D.db.prepare('SELECT * FROM driver_stage_times WHERE trip_code=?').get(op);
    if (v) { for (const k of Object.keys(out)) out[k] = v[k] || null; return out; }
  } catch (e) { /* العرض لسه مااتعملش */ }
  try {
    const rows = D.db.prepare("SELECT stage, MIN(captured_at) AS at FROM driver_stage_events WHERE trip_code=? AND action='tap' GROUP BY stage").all(op);
    for (const r of rows) { const k = String(r.stage) + '_at'; if (k in out) out[k] = r.at || null; }
  } catch (e) { /* مفيش جدول أحداث */ }
  return out;
}

// أوقات المراحل مع احتياطي من سجل النقلة نفسه (نقلات قديمة أو من غير أحداث سواق) —
// المصدر بيتسجل لكل وقت عشان التقرير يقول الحقيقة: أحداث السواق ولا سجل النقلة ولا تاريخ التسليم.
function timesOf(o) {
  const st = stageTimes(o.code);
  const out = { arrive_load_at: null, load_start_at: null, load_end_at: null, arrive_drop_at: null, unload_start_at: null, unload_end_at: null };
  const src = {};
  const set = (k, v, s) => { if (v && !out[k]) { out[k] = String(v); src[k] = s; } };
  set('arrive_load_at', st.arrive_load_at, 'stage');
  set('load_start_at', st.load_start_at, 'stage');
  set('load_end_at', st.load_end_at, 'stage');
  set('arrive_drop_at', st.arrive_drop_at, 'stage');
  set('unload_start_at', st.unload_start_at, 'stage');
  set('unload_end_at', st.unload_end_at, 'stage');
  set('load_start_at', o.load_started_at, 'trip');
  set('load_end_at', o.load_done_at, 'trip');
  set('arrive_drop_at', o.unload_arrived_at, 'trip');
  set('unload_start_at', o.unload_started_at, 'trip');
  set('unload_end_at', o.unload_done_at, 'trip');
  set('unload_end_at', o.delivery_date, 'date');
  set('load_start_at', o.start_date, 'date');
  return { times: out, sources: src };
}

// تأكيد العميل: مرفقات «إثبات تسليم…» (توقيع/كود/مرفوع) — نفس مصدر podpolicy
function confirmations(code) {
  const op = String(code || '').trim().toUpperCase();
  try {
    return D.db.prepare("SELECT id,kind,name,mime,size,created_at,created_by FROM attachments WHERE entity='operations' AND ref_code=? AND kind LIKE ? ORDER BY id").all(op, ALT_PREFIX + '%')
      .map((r) => ({ id: r.id, kind: r.kind, name: r.name, mime: r.mime, created_at: r.created_at, created_by: r.created_by || null }));
  } catch (e) { return []; }
}

// صور التسليم: مرفقات صور على النقلة + صور مراحل السواق (التفريغ أولًا)
function photos(code) {
  const op = String(code || '').trim().toUpperCase();
  const out = [];
  try {
    const rows = D.db.prepare("SELECT id,kind,name,mime,created_at FROM attachments WHERE entity='operations' AND ref_code=? AND (mime LIKE 'image/%' OR kind IN ('صور التحميل','صورة','إثبات تسليم (POD)')) ORDER BY id").all(op);
    for (const r of rows) out.push({ source: 'attachment', id: r.id, label: r.kind || r.name || 'صورة', name: r.name || null, at: r.created_at || null, url: '/api/attachments/' + r.id + '/file' });
  } catch (e) { }
  try {
    const rows = D.db.prepare("SELECT stage, captured_at, json_extract(payload_json,'$.slot') AS slot, json_extract(payload_json,'$.name') AS name FROM driver_stage_events WHERE trip_code=? AND kind='photo' ORDER BY CASE stage WHEN 'unload_end' THEN 0 WHEN 'load_end' THEN 1 ELSE 2 END, captured_at").all(op);
    for (const r of rows) out.push({ source: 'driver', id: null, stage: r.stage || null, label: (r.slot || 'صورة') + ' — ' + String(r.stage || ''), name: r.name || null, at: r.captured_at || null, url: null });
  } catch (e) { }
  return out;
}

function build(code) {
  const o = opOf(code);
  if (!o) throw nf('النقلة ' + code + ' غير موجودة');
  const { times, sources } = timesOf(o);
  const conf = confirmations(o.code);
  const pics = photos(o.code);
  const warnings = [];
  const blockers = [];
  if (!o.client_name && !o.client) warnings.push('العميل غير مسجل على النقلة');
  if (!o.driver_name && !o.driver) warnings.push('السواق غير مسجل على النقلة');
  if (!o.plate && !o.truck) warnings.push('العربية غير مسندة للنقلة');
  if (!times.load_start_at) warnings.push('وقت التحميل غير مسجل — الخانة هتطلع «—»');
  if (!times.unload_end_at) warnings.push('وقت التفريغ غير مسجل — الخانة هتطلع «—»');
  if (!pics.length) warnings.push('مفيش صور تسليم مسجلة');
  // اللي بيمنع الإصدار فعلًا: النقلة مش مسلّمة، أو مفيش تأكيد عميل من غير استثناء مكتوب
  if (!conf.length) blockers.push('تأكيد/توقيع العميل غير مسجل — لازم استثناء مكتوب قبل الإصدار');
  if (!READY_STATUS.includes(String(o.status || ''))) blockers.push('حالة النقلة «' + (o.status || '—') + '» — التقرير بعد التسليم');
  // قرار محمد 282423439: POD قراءة مجمّعة من المراحل — المستلَم مقابل المسلَّم + الفرق + العهدة + المستحق
  const cargo_check = (() => {
    try {
      const SG = require('./stages');
      const ev = SG.view(o.code);
      const s8 = ev.find((x) => x.stage === 8) || null, s9 = ev.find((x) => x.stage === 9) || null, s13 = ev.find((x) => x.stage === 13) || null;
      const d = SG.diffVsReceived(o.code, { qty: s13 ? s13.qty : null, weight_kg: s13 ? s13.weight_kg : null, cond: s13 ? s13.cond : null });
      return {
        received: s8 ? { at: s8.event_at, qty: s8.qty, weight_kg: s8.weight_kg, cond: s8.cond, declared_value: s8.value_amount, cur: s8.value_cur } : null,
        delivered: s13 ? { at: s13.event_at, qty: s13.qty, weight_kg: s13.weight_kg, cond: s13.cond } : null,
        diff: d.diff, diff_labels: d.labels, has_diff: d.has_diff, diff_note: s13 ? (s13.diff_note || null) : null,
        custody: s9 ? { amount: s9.value_amount, cur: s9.value_cur, at: s9.event_at } : null,
        due: o.client_price != null ? +o.client_price : (o.cinv != null ? +o.cinv : null), due_cur: o.c_cur || 'EGP',
        collected: (() => { try { const r = require('./paygate').paidFor(require('./compute').computeAll(), o.code); return r ? r.collected : null; } catch (e) { return null; } })()
      };
    } catch (e) { return null; }
  })();
  if (cargo_check && cargo_check.has_diff && !cargo_check.diff_note) warnings.push('فيه فرق بين المستلَم والمسلَّم من غير سبب مسجّل');
  return {
    cargo_check,
    operation: o.code,
    status: o.status || null,
    client: { code: o.client || null, name: o.client_name || null },
    driver: { code: o.driver || null, name: o.driver_name || null },
    truck: { code: o.truck || null, plate: o.plate || null },
    route: { from: o.from_place || null, to: o.to_place || null, distance_km: o.distance_km != null ? o.distance_km : null },
    cargo: o.cargo || null, tons: o.tons != null ? o.tons : null,
    dates: { start_date: o.start_date || null, delivery_date: o.delivery_date || null },
    times,
    time_sources: sources,
    confirmations: conf,
    photos: pics,
    warnings,
    blockers,
    ready: blockers.length === 0,
    missing: warnings.concat(blockers),
  };
}

function existingFor(op) {
  try { return D.db.prepare('SELECT * FROM pod_reports WHERE operation=? ORDER BY version DESC LIMIT 1').get(String(op || '').trim().toUpperCase()) || null; } catch (e) { return null; }
}

function byCode(code) {
  const c = String(code || '').trim();
  try { return D.db.prepare('SELECT * FROM pod_reports WHERE code=? OR verify_code=?').get(c, c.toUpperCase()) || null; } catch (e) { return null; }
}

function view(row) {
  if (!row) return null;
  let snap = {}; try { snap = JSON.parse(row.snapshot || '{}'); } catch (e) { snap = {}; }
  return { code: row.code, operation: row.operation, verify_code: row.verify_code, version: row.version, status: row.status, issued_at: row.issued_at, issued_by: row.issued_by || null, data: snap };
}

// إصدار التقرير: بيترفض لو الجاهزية ناقصة. تقرير واحد لكل نقلة (إعادة الطلب بترجّع نفسه).
function issue(u, code, opts) {
  const o = opOf(code);
  if (!o) throw nf('النقلة ' + code + ' غير موجودة');
  const prev = existingFor(o.code);
  if (prev) return Object.assign(view(prev), { existing: true });
  const data = build(o.code);
  // مسار الاستثناء: تأكيد العميل ناقص مايقفلش التقرير للأبد — بيتصدر باستثناء مكتوب
  // (سبب ١٠ أحرف على الأقل + مين اعتمده وامتى) وبيتطبع على التقرير نفسه.
  const hard = data.blockers.filter((b) => !/تأكيد/.test(b));
  if (hard.length) throw err('التقرير مش جاهز — ' + hard.join(' · '));
  const needExc = data.blockers.some((b) => /تأكيد/.test(b));
  if (needExc) {
    const why = String((opts && opts.exception_reason) || '').trim();
    if (!why) throw err('تأكيد العميل ناقص — التقرير يتصدر باستثناء مكتوب: ابعت exception_reason (١٠ أحرف على الأقل) أو سجّل تأكيد العميل الأول');
    if (why.length < 10) throw err('سبب الاستثناء لازم يتكتب بالحرف (١٠ أحرف على الأقل)');
    data.exception = { reason: why.slice(0, 500), by: who(u), at: D.now() };
    data.ready = true; data.blockers = [];
  }
  const year = D.now().slice(0, 4);
  const out = D.tx(() => {
    const n = D.db.prepare("SELECT COUNT(*) AS n FROM pod_reports WHERE substr(code,1,8)=?").get('POD-' + year).n;
    const rcode = 'POD-' + year + '-' + String(n + 1).padStart(4, '0');
    let vc = newVerifyCode();
    for (let i = 0; i < 5 && D.db.prepare('SELECT 1 FROM pod_reports WHERE verify_code=?').get(vc); i++) vc = newVerifyCode();
    D.db.prepare('INSERT INTO pod_reports(code,operation,verify_code,version,status,snapshot,issued_at,issued_by) VALUES(?,?,?,?,?,?,?,?)')
      .run(rcode, o.code, vc, 1, OPEN_STATUS, JSON.stringify(data), D.now(), who(u));
    return D.db.prepare('SELECT * FROM pod_reports WHERE code=?').get(rcode);
  });
  try { D.audit(who(u), 'pod_report_issue', 'operations', o.code, { report: out.code, verify_code: out.verify_code }); } catch (e) { }
  return view(out);
}

// التحقق العام: أقل بيانات ممكنة — كود موجود؟ + النقلة والتاريخ. مفيش أسعار ولا بيانات شخصية.
function verifyPublic(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!VERIFY_RE.test(c)) return null;
  const row = (() => { try { return D.db.prepare('SELECT code,operation,verify_code,status,issued_at FROM pod_reports WHERE verify_code=?').get(c); } catch (e) { return null; } })();
  if (!row) return null;
  return { verify_code: row.verify_code, report: row.code, operation: row.operation, issued: row.status === OPEN_STATUS, issued_at: row.issued_at };
}

// ---- صفحة الطباعة (A4) ----
function fmt(v) { return v == null || v === '' ? '—' : String(v); }
function fmtTime(v) { if (!v) return '—'; const s = String(v); return s.replace('T', ' ').replace(/\.\d+Z?$/, '').replace(/Z$/, '').slice(0, 16); }
function html(row, opts) {
  const v = view(row); if (!v) throw nf('التقرير غير موجود');
  const d = v.data || {}; const S = (() => { try { return D.getSettings() || {}; } catch (e) { return {}; } })();
  const brand = S.brand_name || S.company_name || 'ديزل';
  const sig = (d.confirmations || []).find((c) => /توقيع/.test(String(c.kind || '')) && c.id);
  const sigImg = sig ? `<img alt="توقيع العميل" style="max-height:110px;max-width:260px;display:block" src="/api/attachments/${esc(sig.id)}/file">` : '';
  const confRows = (d.confirmations || []).map((c) => `<tr><td>${esc(c.kind)}</td><td>${esc(c.created_by || '—')}</td><td dir="ltr">${esc(fmtTime(c.created_at))}</td></tr>`).join('') || '<tr><td colspan="3">—</td></tr>';
  const picRows = (d.photos || []).map((p) => `<li>${p.url ? `<a dir="ltr" href="${esc(p.url)}">${esc(p.name || p.label)}</a>` : esc(p.name || p.label)}${p.at ? ' · <span dir="ltr">' + esc(fmtTime(p.at)) + '</span>' : ''}</li>`).join('') || '<li>مفيش صور مسجلة</li>';
  const times = d.times || {}; const tsrc = d.time_sources || {};
  const srcNote = (k) => tsrc[k] === 'trip' ? ' (سجل النقلة)' : tsrc[k] === 'date' ? ' (تاريخ النقلة)' : '';
  const row2 = (k, val) => `<tr><th>${esc(k)}</th><td>${esc(val)}</td></tr>`;
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>إثبات تسليم ${esc(v.code)}</title>
<style>
 @page{size:A4;margin:12mm}
 body{font:13px/1.7 "Segoe UI",Tahoma,Arial,sans-serif;color:#111a24;margin:0;padding:16px}
 .bar{display:flex;gap:8px;justify-content:space-between;align-items:center;margin-bottom:10px}
 .bar button{padding:9px 16px;border:0;border-radius:8px;background:#1f5fd0;color:#fff;font:inherit;font-weight:700;cursor:pointer}
 h1{font-size:19px;margin:0 0 2px}
 .sub{color:#6b7a8c;font-size:12px;margin:0 0 12px}
 table{width:100%;border-collapse:collapse;margin:0 0 10px}
 th,td{border:1px solid #d7dae2;padding:6px 8px;text-align:start;vertical-align:top}
 th{background:#f2f5f9;font-weight:700;width:34%}
 .grid{display:flex;gap:14px;flex-wrap:wrap}
 .col{flex:1 1 300px;min-width:0}
 table{table-layout:fixed}
 th,td{overflow-wrap:anywhere}
 h2{font-size:14px;margin:14px 0 6px;border-bottom:1px solid #d7dae2;padding-bottom:4px}
 .foot{margin-top:14px;border-top:1px solid #d7dae2;padding-top:8px;font-size:11.5px;color:#6b7a8c;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
 .vc{font-weight:800;letter-spacing:1px;color:#111a24}
 ul{margin:0;padding-inline-start:18px}
 @media print{.bar{display:none}}
</style></head><body>
<div class="bar"><b>${esc(brand)} — إثبات تسليم</b><button type="button" onclick="window.print()">طباعة / حفظ PDF</button></div>
<h1>إثبات تسليم شحنة</h1>
<p class="sub">تقرير رقم <b dir="ltr">${esc(v.code)}</b> · نقلة <b dir="ltr">${esc(fmt(d.operation))}</b> · صادر <span dir="ltr">${esc(fmtTime(v.issued_at))}</span> بواسطة ${esc(v.issued_by || '—')}</p>
<div class="grid">
 <div class="col"><h2>بيانات النقلة</h2><table>
  ${row2('النقلة', fmt(d.operation))}
  ${row2('حالة النقلة', fmt(d.status))}
  ${row2('العميل', fmt((d.client || {}).name || (d.client || {}).code))}
  ${row2('السواق', fmt((d.driver || {}).name || (d.driver || {}).code))}
  ${row2('العربية', fmt((d.truck || {}).plate || (d.truck || {}).code))}
  ${row2('من', fmt((d.route || {}).from))}
  ${row2('إلى', fmt((d.route || {}).to))}
  ${row2('البضاعة', fmt(d.cargo))}
 </table></div>
 <div class="col"><h2>أوقات التحميل والتفريغ</h2><table>
  ${row2('بدء التحميل', fmtTime(times.load_start_at) + srcNote('load_start_at'))}
  ${row2('انتهاء التحميل', fmtTime(times.load_end_at) + srcNote('load_end_at'))}
  ${row2('الوصول للتسليم', fmtTime(times.arrive_drop_at) + srcNote('arrive_drop_at'))}
  ${row2('بدء التفريغ', fmtTime(times.unload_start_at) + srcNote('unload_start_at'))}
  ${row2('انتهاء التفريغ', fmtTime(times.unload_end_at) + srcNote('unload_end_at'))}
 </table><small style="color:#6b7a8c">الأوقات من أحداث السواق؛ ولو مش مسجلة بتتاخد من سجل النقلة أو تاريخ التسليم (معلّم عليها).</small></div>
</div>
<h2>تأكيد العميل</h2>
<table><thead><tr><th>نوع التأكيد</th><th>سجّله</th><th>الوقت</th></tr></thead><tbody>${confRows}</tbody></table>
${sigImg}
<h2>صور التسليم</h2><ul>${picRows}</ul>
${d.exception ? `<div style="margin-top:12px;padding:10px 12px;border:1px solid #f0b8ae;background:#fdeceb;border-radius:8px;color:#a3301f"><b>استثناء موثّق:</b> التقرير صادر بدون تأكيد/توقيع عميل — السبب: ${esc(d.exception.reason)} — اعتمده ${esc(d.exception.by || '—')} في <span dir="ltr">${esc(fmtTime(d.exception.at))}</span></div>` : ''}
<div class="foot"><span>كود التحقق: <b class="vc" dir="ltr">${esc(v.verify_code)}</b></span><span>للتحقق: <span dir="ltr">diziel.app/pod-verify.html?code=${esc(v.verify_code)}</span></span><span>${esc(brand)} · ${esc(S.company_phone || '')}</span></div>
${opts && opts.preview ? '' : ''}
</body></html>`;
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || !p[0]) return false;
  if (p[0] === 'operations' && p[1] && p[2] === 'pod' ) {
    if (!u) throw forbid('محتاج تسجيل دخول');
    if (!STAFF.includes(u.role)) throw forbid('تقرير إثبات التسليم للتشغيل والحسابات');
    const code = decodeURIComponent(p[1]);
    if (method === 'GET') { const prev = existingFor(code); send(ctx.res, 200, { ready: build(code), report: prev ? view(prev) : null }); return true; }
    if (method === 'POST') { if (!ISSUE_ROLES.includes(u.role)) throw forbid('إصدار التقرير للتشغيل والحسابات'); const b = await readBody(ctx.req); send(ctx.res, 200, issue(u, code, b || {})); return true; }
    return false;
  }
  if (p[0] === 'pod-reports' && p[1]) {
    if (!u) throw forbid('محتاج تسجيل دخول');
    if (!STAFF.includes(u.role)) throw forbid('تقرير إثبات التسليم للتشغيل والحسابات');
    const row = byCode(decodeURIComponent(p[1]));
    if (!row) throw nf('تقرير إثبات التسليم غير موجود');
    if (p[2] === 'print' && method === 'GET') {
      ctx.res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      ctx.res.end(html(row));
      return true;
    }
    if (method === 'GET') { send(ctx.res, 200, view(row)); return true; }
    return false;
  }
  return false;
}

module.exports = { build, issue, view, byCode, existingFor, verifyPublic, html, stageTimes, confirmations, photos, newVerifyCode, route, READY_STATUS, ISSUE_ROLES };
