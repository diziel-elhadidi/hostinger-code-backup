'use strict';
// ============================================================================
// unloadpermits.js — إذن التفريغ: مستند مربوط بالنقلة، بصلاحيات وأثر كامل
// بند UNLOAD-PERMIT (حزمة «دورة حياة النقلة»).
//
// ليه: التفريغ كان بيحصل من غير مستند. اللي بيستلم البضاعة مش بيسيب أثر، فلو حصل نزاع على
// كمية أو حالة أو وقت، مفيش حاجة تتحاجّ بيها. الإذن هنا **مستند** لا مجرد حالة على النقلة.
//
// القواعد:
//  • الإذن مربوط بنقلة (`op_code`) — مفيش إذن بلا نقلة.
//  • **مين فتحه** (`opened_by` · `opened_at` · `opened_role`) و**مين وقّعه** (`signed_by` · `signed_at` ·
//    `signer_name` · `sign_method`) متسجلين، ومستحيل يتكتبوا من غير اسم.
//  • التوقيع مرة واحدة. الإذن الموقّع مايتعدّلش — التصحيح بإلغاء وإصدار جديد (زي البوليصة).
//  • الإلغاء بسبب مكتوب، والصف الأصلي بيفضل (مفيش حذف).
//  • الأثر في `action_log`: فتح · توقيع · إلغاء — كل واحد بمين وامتى.
//  • السواق والعميل مابيوقّعوش من هنا: التوقيع لمين استلم في الموقع (التشغيل أو المستلم نفسه).
// ============================================================================
const D = require('./db');
const AL = require('./actionlog');

const ST = { open: 'open', signed: 'signed', cancelled: 'cancelled' };
const LABEL = { open: 'مفتوح', signed: 'موقّع', cancelled: 'ملغي' };
const OPEN_ROLES = ['operations', 'ops_mgr', 'admin', 'executive'];
const SIGN_ROLES = ['operations', 'ops_mgr', 'admin', 'executive'];
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const now = () => D.now();
const U = (v) => String(v || '').trim().toUpperCase();

let _ready = false;
function ensure() {
  if (_ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS unload_permits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    op_code TEXT NOT NULL,
    truck TEXT, driver TEXT,
    site_name TEXT, consignee TEXT,
    note TEXT,
    opened_by TEXT, opened_at TEXT, opened_role TEXT,
    signer_name TEXT, signer_phone TEXT, signed_by TEXT, signed_at TEXT, sign_method TEXT, signature_note TEXT,
    cancel_reason TEXT, cancelled_by TEXT, cancelled_at TEXT,
    status TEXT DEFAULT 'open',
    is_test INTEGER DEFAULT 0,
    created_at TEXT, updated_at TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_unload_permit_op ON unload_permits(op_code, id DESC)');
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_unload_permit_code ON unload_permits(code)');
  _ready = true;
}

const rowOf = (code) => { ensure(); return D.db.prepare('SELECT * FROM unload_permits WHERE code=?').get(String(code || '')) || null; };
const codeFor = (op) => { const n = D.db.prepare('SELECT COUNT(*) c FROM unload_permits WHERE op_code=?').get(String(op)).c + 1; return 'UP-' + U(op) + '-' + String(n).padStart(2, '0'); };

function view(r) {
  if (!r) return null;
  return {
    code: r.code, op_code: r.op_code, truck: r.truck || '', driver: r.driver || '',
    site_name: r.site_name || '', consignee: r.consignee || '', note: r.note || '',
    status: r.status, status_label: LABEL[r.status] || r.status,
    opened_by: r.opened_by || '', opened_at: r.opened_at || '', opened_role: r.opened_role || '',
    signer_name: r.signer_name || '', signer_phone: r.signer_phone || '',
    signed_by: r.signed_by || '', signed_at: r.signed_at || '', sign_method: r.sign_method || '', signature_note: r.signature_note || '',
    cancel_reason: r.cancel_reason || '', cancelled_by: r.cancelled_by || '', cancelled_at: r.cancelled_at || '',
    // الأثر المطلوب في البند: مين فتحه · مين وقّعه · امتى
    trail: {
      opened: { by: r.opened_by || null, at: r.opened_at || null, role: r.opened_role || null },
      signed: r.signed_at ? { by: r.signed_by || null, at: r.signed_at, name: r.signer_name || null, method: r.sign_method || null } : null,
      cancelled: r.cancelled_at ? { by: r.cancelled_by || null, at: r.cancelled_at, reason: r.cancel_reason || null } : null,
    },
  };
}

function alog(o) { try { AL.log(o); } catch (e) { } }

function open(opCode, opts) {
  ensure(); opts = opts || {};
  const op = U(opCode);
  if (!op) { const e = new Error('كود النقلة مطلوب'); e.status = 400; throw e; }
  const t = (() => { try { return D.db.prepare('SELECT code,truck,driver,status FROM operations WHERE UPPER(code)=?').get(op); } catch (e) { return null; } })();
  if (!t) { const e = new Error('النقلة ' + op + ' غير موجودة'); e.status = 404; throw e; }
  const live = D.db.prepare("SELECT * FROM unload_permits WHERE op_code=? AND status='open' ORDER BY id DESC LIMIT 1").get(op);
  if (live) return { ok: true, existing: true, permit: view(live) };
  const at = now(), code = codeFor(op);
  D.db.prepare(`INSERT INTO unload_permits(code,op_code,truck,driver,site_name,consignee,note,opened_by,opened_at,opened_role,status,is_test,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(code, op, t.truck || null, t.driver || null, clip(opts.site_name, 120) || null, clip(opts.consignee, 120) || null, clip(opts.note, 400) || null,
      clip(opts.by, 60) || null, at, clip(opts.role, 40) || null, ST.open, 0, at, at);
  alog({ username: opts.by, action: 'unload_permit_open', entity: 'operations', entity_id: op, item_code: code, detail: JSON.stringify({ permit: code, site: opts.site_name || null }) });
  return { ok: true, existing: false, permit: view(rowOf(code)) };
}

function sign(code, opts) {
  ensure(); opts = opts || {};
  const r = rowOf(code);
  if (!r) { const e = new Error('إذن التفريغ مش موجود'); e.status = 404; throw e; }
  if (String(r.status) === ST.cancelled) { const e = new Error('الإذن ملغي — مينفعش يتوقّع'); e.status = 409; throw e; }
  if (String(r.status) === ST.signed) { const e = new Error('الإذن موقّع خلاص — التصحيح بإلغاء وإصدار جديد'); e.status = 409; e.code = 'UP_ALREADY_SIGNED'; throw e; }
  // OWNER-RESERVE (todo-01M9W3TWZ8): مفيش بضاعة تنزل قبل ما حق صاحب العربية يبقى محجوز.
  // الحجز بيتكتب لوحده لو ناقص (نقلة قديمة) — مش بوابة توقف التفريغ.
  let _own = null; try { _own = require('./ownerreserve').beforeUnload(r.op_code, { username: opts.by || 'system' }); } catch (e) { _own = null; }
  const name = clip(opts.signer_name, 120);
  if (name.length < 2) { const e = new Error('اسم المستلم مطلوب للتوقيع'); e.status = 400; throw e; }
  const at = now();
  D.db.prepare("UPDATE unload_permits SET signer_name=?, signer_phone=?, signed_by=?, signed_at=?, sign_method=?, signature_note=?, status=?, updated_at=? WHERE code=?")
    .run(name, clip(opts.signer_phone, 40) || null, clip(opts.by, 60) || null, at, clip(opts.method, 40) || 'في الموقع', clip(opts.note, 300) || null, ST.signed, at, String(code));
  try { if (_own && _own.state) alog({ username: opts.by, action: 'owner_reserved_before_unload', entity: 'operations', entity_id: r.op_code, item_code: String(code), detail: JSON.stringify({ reservation: _own.state.status, amount_expected: _own.state.amount_expected }) }); } catch (e) { }
  alog({ username: opts.by, action: 'unload_permit_sign', entity: 'operations', entity_id: r.op_code, item_code: String(code), detail: JSON.stringify({ signer: name, method: opts.method || 'في الموقع' }) });
  return { ok: true, permit: view(rowOf(code)) };
}

function cancel(code, opts) {
  ensure(); opts = opts || {};
  const r = rowOf(code);
  if (!r) { const e = new Error('إذن التفريغ مش موجود'); e.status = 404; throw e; }
  if (String(r.status) === ST.cancelled) return { ok: true, permit: view(r) };
  const why = clip(opts.reason, 300);
  if (why.length < 5) { const e = new Error('سبب الإلغاء لازم يتكتب (٥ حروف على الأقل)'); e.status = 400; throw e; }
  const at = now();
  D.db.prepare('UPDATE unload_permits SET status=?, cancel_reason=?, cancelled_by=?, cancelled_at=?, updated_at=? WHERE code=?')
    .run(ST.cancelled, why, clip(opts.by, 60) || null, at, at, String(code));
  alog({ username: opts.by, action: 'unload_permit_cancel', entity: 'operations', entity_id: r.op_code, item_code: String(code), detail: JSON.stringify({ reason: why }) });
  return { ok: true, permit: view(rowOf(code)) };
}

const ofOp = (op) => { ensure(); return D.db.prepare('SELECT * FROM unload_permits WHERE op_code=? ORDER BY id DESC').all(U(op)).map(view); };

// نسخة الطباعة — A4، مستند واحد في صفحة واحدة، وفيه مربع توقيع المستلم
function printHtml(code) {
  const r = rowOf(code);
  if (!r) return null;
  const v = view(r);
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // المسار من العرض: operations مالهاش from_place/to_place (الأماكن على العرض)
  const op = (() => { try { return D.db.prepare('SELECT o.code, o.status, f.from_place, f.to_place FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE UPPER(o.code)=?').get(U(r.op_code)) || {}; } catch (e) { return {}; } })();
  const line = (k, val) => `<tr><th>${esc(k)}</th><td>${esc(val || '—')}</td></tr>`;
  // الوقت على المستند بصيغة مقروءة (مش ISO خام بـZ) — ده مستند بيتقرا ويتسلّم
  // المستند بيتسلّم لناس — الاسم مش اسم المستخدم
  const person = (uname) => { const u0 = String(uname || '').trim(); if (!u0) return ''; try { const r0 = D.db.prepare('SELECT name FROM users WHERE username=?').get(u0); const nm = r0 && String(r0.name || '').trim(); return nm || u0; } catch (e) { return u0; } };
  const when = (x) => { const t = String(x || ''); const m = t.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/); return m ? (m[3] + '/' + m[2] + '/' + m[1] + ' · ' + m[4] + ':' + m[5]) : t; };
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>إذن تفريغ ${esc(v.code)}</title>
<style>
@page{size:A4;margin:14mm}
body{font-family:"Segoe UI",Tahoma,Arial,sans-serif;color:#1a1a1a;margin:0}
.h{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0e7490;padding-bottom:6mm;margin-bottom:6mm}
.h h1{font-size:20px;margin:0}
.h .c{font-size:12px;color:#555}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{border:1px solid #cfd6dd;padding:3mm;text-align:right;vertical-align:top}
th{background:#f2f6f8;width:38%;font-weight:600}
.sig{margin-top:10mm;display:flex;gap:8mm}
.sig div{flex:1;border:1px solid #cfd6dd;border-radius:3mm;padding:4mm;min-height:26mm}
.sig b{display:block;margin-bottom:2mm;font-size:12px;color:#0e7490}
.muted{color:#666;font-size:11px}
.st{display:inline-block;padding:1mm 3mm;border-radius:2mm;background:${v.status === 'signed' ? '#e6f4ea' : v.status === 'cancelled' ? '#fdecea' : '#fff6e0'};font-weight:700;font-size:12px}
</style></head><body>
<div class="h"><div><h1>إذن تفريغ</h1><div class="c">رقم الإذن: <b dir="ltr">${esc(v.code)}</b></div></div>
<div class="c">الحالة: <span class="st">${esc(v.status_label)}</span></div></div>
<table>
${line('النقلة', v.op_code)}
${line('المسار', [op.from_place, op.to_place].filter(Boolean).join(' ← '))}
${line('العربية', v.truck)}
${line('السواق', v.driver)}
${line('جهة التفريغ', v.site_name)}
${line('المستلم', v.consignee)}
${line('ملاحظة', v.note)}
</table>
<div class="sig">
  <div><b>فتح الإذن</b>${esc(person(v.opened_by) || '—')}<div class="muted">${esc(when(v.opened_at))}</div></div>
  <div><b>توقيع المستلم</b>${esc(v.signer_name || '—')}<div class="muted">${esc(when(v.signed_at))} ${v.sign_method ? '· ' + esc(v.sign_method) : ''}</div></div>
</div>
${v.status === 'cancelled' ? `<p class="muted">ملغي: ${esc(v.cancel_reason)} — ${esc(person(v.cancelled_by))} · ${esc(when(v.cancelled_at))}</p>` : ''}
<p class="muted">المستند صادر من النظام — أي تعديل عليه يدوي يُلغيه. الأثر الكامل (مين فتح · مين وقّع · امتى) محفوظ في سجل التدقيق.</p>
</body></html>`;
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (!p || p[0] !== 'unload-permits') return false;
  if (!u) throw forbid('سجّل الدخول');
  ensure();
  const role = String(u.role || '');
  const code = p[1] ? decodeURIComponent(p[1]) : null;

  if (method === 'GET' && !code) {
    const q = new URL(req.url, 'http://x').searchParams;
    const op = clip(q.get('op'), 40);
    const rows = op ? ofOp(op) : D.db.prepare('SELECT * FROM unload_permits ORDER BY id DESC LIMIT 200').all().map(view);
    return send(res, 200, { permits: rows, can_open: OPEN_ROLES.includes(role), can_sign: SIGN_ROLES.includes(role) }), true;
  }
  if (method === 'GET' && code && p[2] === 'print') {
    const html = printHtml(code);
    if (!html) throw nf('إذن التفريغ مش موجود');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
    return true;
  }
  if (method === 'GET' && code && !p[2]) {
    const r = rowOf(code); if (!r) throw nf('إذن التفريغ مش موجود');
    return send(res, 200, view(r)), true;
  }
  if (method === 'POST' && !code) {
    if (!OPEN_ROLES.includes(role)) throw forbid('فتح إذن التفريغ للتشغيل والإدارة');
    const b = await readBody(req);
    try { return send(res, 200, open(b.op_code || b.op, { site_name: b.site_name, consignee: b.consignee, note: b.note, by: u.username, role: role })), true; }
    catch (e) { if (e.status === 404) throw e; throw bad(e.message); }
  }
  if (method === 'POST' && code && p[2] === 'sign') {
    if (!SIGN_ROLES.includes(role)) throw forbid('توقيع إذن التفريغ للتشغيل والإدارة');
    const b = await readBody(req);
    try { return send(res, 200, sign(code, { signer_name: b.signer_name || b.name, signer_phone: b.signer_phone || b.phone, method: b.method, note: b.note, by: u.username })), true; }
    catch (e) { if (e.status === 404 || e.status === 409) throw e; throw bad(e.message); }
  }
  if (method === 'POST' && code && p[2] === 'cancel') {
    if (!OPEN_ROLES.includes(role)) throw forbid('إلغاء إذن التفريغ للتشغيل والإدارة');
    const b = await readBody(req);
    try { return send(res, 200, cancel(code, { reason: b.reason, by: u.username })), true; }
    catch (e) { if (e.status === 404) throw e; throw bad(e.message); }
  }
  throw nf();
}

module.exports = { route, ensure, open, sign, cancel, ofOp, view, rowOf, printHtml, ST, LABEL, OPEN_ROLES, SIGN_ROLES };
