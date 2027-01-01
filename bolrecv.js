'use strict';
// ============================================================================
// bolrecv.js — لينك عام لنسخة المستلم + تسجيل حالة الاستلام
//
// قرار محمد ٢٩ ديسمبر ٢٠٢٦ (بعد تصحيحه):
//   • لينك عام مختصر بيرندر **نسخة المستلم بس** (BOL-R-v1) من غير تسجيل دخول.
//   • وظيفته إن المستلم **يسجل حالة الاستلام** — مش مربوط بصرف المستحقات خالص.
//   • التسجيل: اسم المستلم وصفته · الوقت من السيرفر · ملاحظة اختيارية · صورة/توقيع استلام لو متاح.
//   • التسجيل بيتكتب في **نفس مكان إثبات التسليم (POD)** اللي النظام بيقراه
//     (attachments: entity='operations' · ref_code=كود النقلة · kind=POD_KIND) — مش جدول معزول.
//   • بعد التسجيل: اللينك يفضل **للعرض بس** (مفيش استمارة تانية) — والتسجيل مايتكررش.
//   • سقف ٩٠ يوم + إلغاء يدوي.
//   • كل فتح وكل محاولة تسجيل بتتسجل (وقت · IP · جهاز).
// ============================================================================
const crypto = require('node:crypto');
const D = require('./db');
const db = D.db;
const now = () => new Date().toISOString();
const MAX_DAYS = 90;

function ensure() {
  db.exec(`CREATE TABLE IF NOT EXISTS bol_recv_links(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT UNIQUE NOT NULL,
    bol_no TEXT NOT NULL,
    version INTEGER NOT NULL,
    created_by TEXT, created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    received_at TEXT, received_by TEXT, received_capacity TEXT, received_note TEXT
  )`);
  for (const [c, t] of [['received_at', 'TEXT'], ['received_by', 'TEXT'], ['received_capacity', 'TEXT'], ['received_note', 'TEXT']]) {
    try { const cols = db.prepare('PRAGMA table_info(bol_recv_links)').all().map((x) => x.name); if (!cols.includes(c)) db.exec(`ALTER TABLE bol_recv_links ADD COLUMN ${c} ${t}`); } catch (e) {}
  }
  db.exec(`CREATE TABLE IF NOT EXISTS bol_recv_opens(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT NOT NULL, bol_no TEXT,
    at TEXT NOT NULL, ip TEXT, ua TEXT, kind TEXT
  )`);
  try { const c = db.prepare('PRAGMA table_info(bol_recv_opens)').all().map((x) => x.name); if (!c.includes('kind')) db.exec('ALTER TABLE bol_recv_opens ADD COLUMN kind TEXT'); } catch (e) {}
  db.exec('CREATE INDEX IF NOT EXISTS ix_bol_recv_token ON bol_recv_links(token)');
  db.exec('CREATE INDEX IF NOT EXISTS ix_bol_recv_opens ON bol_recv_opens(token)');
}
ensure();

function bolOf(key) {
  const B = require('./bol');
  const k = String(key || '').trim();
  if (!k) return null;
  let b = null;
  try { b = /^OP-/i.test(k) ? ((B.listByOp(k) || [])[0] || null) : B.getByNo(k); } catch (e) { b = null; }
  return b ? B.get(b.id) : null;
}

// توليد اللينك — من شاشة البوليصة (زر «رابط المستلم») للتشغيل/الستاف بس.
function create(bolKey, user, opts) {
  const b = bolOf(bolKey);
  if (!b) { const e = new Error('BOL_NOT_FOUND'); e.status = 404; throw e; }
  const days = Math.min(MAX_DAYS, Math.max(1, Number((opts && opts.days) || MAX_DAYS)));
  const token = crypto.randomBytes(24).toString('base64url');   // 32 حرف عشوائي — مش قابل للتخمين
  const at = now();
  const exp = new Date(Date.now() + days * 86400000).toISOString();
  db.prepare('INSERT INTO bol_recv_links(token,bol_no,version,created_by,created_at,expires_at) VALUES(?,?,?,?,?,?)')
    .run(token, b.bol_no, b.version, user || 'system', at, exp);
  try { D.audit(user || 'system', 'bol_recv_link_created', 'bols', b.bol_no, { version: b.version, expires_at: exp }); } catch (e) {}
  return { token, url: '/r/' + token, bol_no: b.bol_no, version: b.version, expires_at: exp, max_days: MAX_DAYS };
}

function linkOf(token) { const t = String(token || '').trim(); if (!t) return null; return db.prepare('SELECT * FROM bol_recv_links WHERE token=?').get(t) || null; }

// فحص اللينك (من غير تسجيل فتح)
function resolve(token) {
  const row = linkOf(token);
  if (!row) return { ok: false, reason: 'not_found' };
  if (row.revoked_at) return { ok: false, reason: 'revoked' };
  if (Date.parse(row.expires_at) <= Date.now()) return { ok: false, reason: 'expired' };
  const b = bolOf(row.bol_no);
  if (!b) return { ok: false, reason: 'not_found' };
  if (String(b.status) !== 'valid') return { ok: false, reason: 'not_valid' };
  return { ok: true, bol: b, link: row, received: !!row.received_at };
}

const ipOf = (req) => (req && (req.headers && (String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress)))) || null;
const uaOf = (req) => (req && req.headers && String(req.headers['user-agent'] || '').slice(0, 200)) || null;

function logOpen(token, req, kind) {
  try { db.prepare('INSERT INTO bol_recv_opens(token,bol_no,at,ip,ua,kind) VALUES(?,?,?,?,?,?)').run(String(token || ''), (linkOf(token) || {}).bol_no || null, now(), ipOf(req), uaOf(req), kind || 'open'); } catch (e) {}
}

// فتح اللينك من الصفحة العامة: بيسجل الفتح وبعدها بيرجع النتيجة.
function open(token, req) {
  const r = resolve(token);
  logOpen(token, req, r.ok ? 'open' : 'denied');
  try { D.audit('anon', r.ok ? 'bol_recv_open' : 'bol_recv_denied', 'bols', (r.link && r.link.bol_no) || String(token || ''), JSON.stringify({ reason: r.ok ? null : r.reason, ip: ipOf(req) })); } catch (e) {}
  return r;
}

// تسجيل الاستلام — بيتكتب في نفس مكان POD اللي النظام بيقراه.
function record(token, body, req) {
  const r = resolve(token);
  if (!r.ok) return { ok: false, code: r.reason, status: 404 };
  if (r.received) return { ok: false, code: 'ALREADY_RECEIVED', status: 409, received_at: r.link.received_at, received_by: r.link.received_by };
  const b = r.bol;
  const o = body || {};
  const name = String(o.name || '').trim().slice(0, 120);
  const capacity = String(o.capacity || '').trim().slice(0, 120);
  const note = String(o.note || '').trim().slice(0, 500);
  if (name.length < 2) return { ok: false, code: 'NAME_REQUIRED', status: 400 };

  let file = null;
  if (o.photo && String(o.photo).startsWith('data:')) {
    try { file = require('./extras').storeUpload(o.photo_name || 'استلام.jpg', o.photo, (m) => { const e = new Error(m); e.status = 400; return e; }, ['.jpg', '.jpeg', '.png', '.pdf']); }
    catch (e) { return { ok: false, code: 'PHOTO_REJECTED', status: 400, message: String(e.message || e) }; }
  }
  const at = now();
  const label = 'استلام المستلم — ' + name + (capacity ? ' (' + capacity + ')' : '');
  const detail = ['من لينك المستلم', 'الوقت: ' + at, capacity ? 'الصفة: ' + capacity : null, note ? 'ملاحظة: ' + note : null].filter(Boolean).join(' · ');
  let attId = null;
  try {
    const kind = require('./compute').POD_KIND;
    const ins = db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)")
      .run('operations', String(b.op_code), kind, file ? file.name : label, file ? file.mime : null, file ? file.size : 0, file ? file.stored : '', detail, at, 'receiver-link');
    attId = Number(ins.lastInsertRowid);
  } catch (e) { return { ok: false, code: 'POD_WRITE_FAILED', status: 500, message: String(e.message || e) }; }
  // CLOSE-05-2-POD-BLOCKED (١ يناير ٢٠٢٧): قبول المستلم من اللينك كان بيكتب إثبات التسليم في
  // attachments بس، ومابيسجّلش توقيع المستلم في bol_signatures. فـhasCompletePod (gates.js:39) كانت
  // بترجّع false والاقفال يرجّع ٤٠٠ «مفيش إثبات تسليم» رغم إن الإثبات مرفوع والمستلم ردّ باسمه.
  try {
    const _brow = db.prepare('SELECT id, version FROM bols WHERE bol_no=?').get(String(b.bol_no));
    if (_brow) db.prepare('INSERT OR IGNORE INTO bol_signatures(bol_id,version,role,signer_name,method,signed_at,signed_by) VALUES(?,?,?,?,?,?,?)')
      .run(_brow.id, _brow.version, 'receiver', String(name || 'المستلم'), 'receiver_link', at, 'receiver-link');
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'bolrecv.js:126' }); } catch (e2) { } }
  // SIGN-RECV-NOT-LINKED-TO-CLOSE (٢ يناير ٢٠٢٧): الإثبات كان بيتكتب في attachments وbol_signatures بس،
  //   ومابيلمسش proof_doc_id/closed_at — فالنقلة تفضل مفتوحة رغم إن المستلم ردّ باسمه. بقى يمرّ على
  //   نفس مسار القفل بتاع البورتال (pflow.linkProof) بمصدر «المستلم»، والاسم والصفة من التوقيع نفسه
  //   لأن اللينك العام مفيهوش مستخدم مسجل.
  let _closed = null;
  try { _closed = require('./pflow').linkProof(String(b.op_code), 'recipient', name + (capacity ? ' (' + capacity + ')' : ''), attId, 'استلام من لينك المستلم', 'receiver-link'); }
  catch (e) { try { require('./auditfail').write({ action: 'bolrecv_linkproof_failed', entity: 'operations', entity_id: String(b.op_code) }, e); } catch (x) { } }
  db.prepare('UPDATE bol_recv_links SET received_at=?, received_by=?, received_capacity=?, received_note=? WHERE token=?')
    .run(at, name, capacity || null, note || null, String(token));
  logOpen(token, req, 'record');
  try { D.audit('anon', 'bol_receiver_received', 'operations', String(b.op_code), JSON.stringify({ bol_no: b.bol_no, name, capacity: capacity || null, attachment_id: attId, ip: ipOf(req) })); } catch (e) {}
  return { ok: true, at, name, capacity: capacity || null, attachment_id: attId, pod: true, photo: !!file, closed_at: (_closed && _closed.closed_at) || null, closed: !!(_closed && _closed.ok) };
}

const opensOf = (token) => { try { return db.prepare('SELECT at,ip,ua,kind FROM bol_recv_opens WHERE token=? ORDER BY id DESC').all(String(token || '')); } catch (e) { return []; } };
const revoke = (token, user) => { const t = String(token || '').trim(); const r = db.prepare('UPDATE bol_recv_links SET revoked_at=? WHERE token=? AND revoked_at IS NULL').run(now(), t); try { D.audit(user || 'system', 'bol_recv_link_revoked', 'bols', t, null); } catch (e) {} return { revoked: !!r.changes }; };

const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function shell(title, body, code, extraHead) {
  return {
    status: code,
    html: `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="robots" content="noindex, nofollow"><style>
body{font-family:system-ui,sans-serif;background:#eef1f5;margin:0;padding:16px}.msg{max-width:560px;margin:60px auto;background:#fff;border-radius:12px;padding:24px;text-align:center;color:#1f2a44}
h1{font-size:20px;margin:0 0 8px}p{color:#5a6478;font-size:15px;margin:0}
.rcv{max-width:720px;margin:0 auto 14px;background:#fff;border:1px solid #d7dae2;border-radius:12px;padding:16px;color:#1f2a44}
.rcv h2{font-size:17px;margin:0 0 10px}.rcv label{display:block;font-size:13px;color:#5a6478;margin:8px 0 4px}
.rcv input,.rcv textarea{width:100%;box-sizing:border-box;border:1px solid #cfd6e2;border-radius:8px;padding:9px 10px;font:inherit;font-size:14px}
.rcv button{margin-top:12px;background:#0B3D4A;color:#fff;border:0;border-radius:8px;padding:11px 18px;font:600 15px system-ui;cursor:pointer;width:100%}
.rcv .ok{background:#E8F6EE;border:1px solid #B7E2C8;border-radius:8px;padding:12px;font-size:14px}
.rcv .err{color:#B00020;font-size:13px;margin-top:8px;min-height:18px}
.rcv .hint{font-size:12px;color:#5a6478;margin-top:6px}
${extraHead || ''}
</style></head><body>${body}</body></html>`,
  };
}

// CSS الاستمارة/الإقرار — بيتحقن جوه مستند البوليصة نفسه (نفس مستند الطباعة بالظبط)
const RECV_CSS = `
.rcvbol{width:210mm;margin:6mm auto 0;background:#fff;border:1px solid #d7dae2;border-radius:3mm;padding:5mm;font-size:13px;line-height:1.6;color:#1f2a44}
.rcvbol h2{font-size:17px;margin:0 0 2mm;font-weight:700}
.rcvbol label{display:block;font-size:12px;color:#5a6478;margin:3mm 0 1mm;font-weight:700}
.rcvbol input,.rcvbol textarea{width:100%;box-sizing:border-box;border:1px solid #cfd6e2;border-radius:2mm;padding:2mm;font:inherit;font-size:13px}
.rcvbol button{margin-top:4mm;background:#0B3D4A;color:#fff;border:0;border-radius:2mm;padding:3mm 5mm;font:700 14px Cairo,system-ui;cursor:pointer;width:100%}
.rcvbol button[disabled]{opacity:.6}
.rcvbol .ok{background:#E8F6EE;border:1px solid #B7E2C8;border-radius:2mm;padding:3mm;font-size:13.5px}
.rcvbol .err{color:#B00020;font-size:12.5px;margin-top:2mm;min-height:16px}
.rcvbol .hint{font-size:11.5px;color:#5a6478;margin-top:2mm}
`;

// وقت مقروء بتوقيت القاهرة للعرض (التخزين بيفضل ISO)
function fmtTime(iso) {
  const t = Date.parse(iso);
  if (!t) return String(iso || '');
  try {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(t));
    const g = (k) => (p.find((x) => x.type === k) || {}).value || '';
    return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')} (القاهرة)`;
  } catch (e) { return new Date(t).toISOString().slice(0, 16).replace('T', ' '); }
}

function formBlock() {
  return `<div class="rcvbol screen-only"><h2>تأكيد الاستلام</h2>
<label>اسم المستلم</label><input id="nm" maxlength="120" placeholder="الاسم بالكامل">
<label>الصفة</label><input id="cap" maxlength="120" placeholder="مثال: أمين مخزن / مدير الموقع / المالك">
<label>ملاحظة (اختياري)</label><textarea id="nt" rows="2" maxlength="500" placeholder="أي ملاحظة على حالة البضاعة أو الاستلام"></textarea>
<label>صورة أو توقيع الاستلام (اختياري)</label><input id="ph" type="file" accept="image/*,application/pdf">
<button id="go">تأكيد الاستلام</button><div class="err" id="er"></div>
<p class="hint">الوقت بيتسجل من السيرفر وقت التأكيد — مش من جهازك. بعد التأكيد الصفحة بتفضل للعرض بس.</p></div>
<script>
(function(){
  var b=document.getElementById('go'),er=document.getElementById('er');
  if(!b) return;
  function readFile(f){return new Promise(function(res){ if(!f) return res(null); var r=new FileReader(); r.onload=function(){res(r.result)}; r.readAsDataURL(f); });}
  b.addEventListener('click', async function(){
    b.disabled=true; er.textContent='';
    var f=document.getElementById('ph').files[0];
    var payload={name:document.getElementById('nm').value,capacity:document.getElementById('cap').value,note:document.getElementById('nt').value,photo:await readFile(f),photo_name:f?f.name:null};
    try{
      var res=await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      var j=await res.json();
      if(j.ok){ location.reload(); } else { er.textContent=j.message||'تعذّر تسجيل الاستلام — راجع البيانات وحاول تاني.'; b.disabled=false; }
    }catch(e){ er.textContent='تعذّر الاتصال — حاول مرة أخرى.'; b.disabled=false; }
  });
})();
</script>`;
}

function receiptBlock(l) {
  return `<div class="rcvbol screen-only"><h2>تم تسجيل الاستلام</h2><div class="ok">سجّل الاستلام: <b>${esc(l.received_by)}</b>${l.received_capacity ? ' — ' + esc(l.received_capacity) : ''}<br>الوقت: <b>${esc(fmtTime(l.received_at))}</b>${l.received_note ? '<br>ملاحظة: ' + esc(l.received_note) : ''}</div><p class="hint">الصفحة دي للعرض بس — الاستلام متسجل عند ديزل ومش محتاج تسجله تاني.</p></div>`;
}

// صفحة عامة: نسخة المستلم + استمارة الاستلام (أو إقرار التسجيل لو اتسجل).
// ملاحظة مهمة: الاستمارة بتتحقن **جوه مستند البوليصة نفسه** بكلاس screen-only،
// عشان الطباعة تطلع نفس الورقتين بالظبط من غير أي إزاحة.
function page(token, req) {
  const r = open(token, req);
  if (!r.ok) {
    const msg = (r.reason === 'expired')
      ? ['انتهت صلاحية الرابط', 'الرابط ده انتهت صلاحيته — اطلب نسخة جديدة من ديزل.']
      : ['الرابط غير صالح', 'الرابط غير صحيح أو اتلغى.'];
    return shell(msg[0], `<div class="msg"><h1>${msg[0]}</h1><p>${msg[1]}</p></div>`, 404);
  }
  let doc = '';
  try { doc = require('./bol').printHtml(r.bol, 'receiver', { gate: false }) || ''; } catch (e) { doc = ''; }
  if (!doc) return shell('تعذّر التحميل', '<div class="msg"><h1>تعذّر تحميل البوليصة</h1><p>حاول تاني بعد شوية.</p></div>', 500);
  doc = doc.replace(/<div class="pbar[^"]*"[\s\S]*?<\/div>/g, '');   // شريط أزرار النظام — مش للصفحة العامة
  doc = doc.replace(/<button[\s\S]*?<\/button>/gi, '');
  const block = r.received ? receiptBlock(r.link) : formBlock();
  const i = doc.indexOf('</style>');
  if (i >= 0) doc = doc.slice(0, i) + RECV_CSS + doc.slice(i);
  else doc = doc.replace('</head>', `<style>${RECV_CSS}</style></head>`);
  if (/<body[^>]*>/.test(doc)) doc = doc.replace(/<body([^>]*)>/, (m, a) => `<body${a}>${block}`);
  else doc = block + doc;
  return { status: 200, html: doc };
}

module.exports = { ensure, create, resolve, open, record, page, opensOf, revoke, MAX_DAYS, linkOf };
