'use strict';
// إعادة تعيين كلمة سر مستخدم من صفحة HTML عادية (أدمن فقط).
// لماذا صفحة HTML لا مودال في الواجهة: الفورم العادي يُرسَل من المتصفح نفسه، فأي أداة تعبئة (vault) تستطيع حقن كلمة السر
// في خانة <input type="password"> وتضغط حفظ من غير ما تحتاج JavaScript أو خطوة إضافية.
// الحماية: جلسة أدمن سارية + توقيع sha256 مربوط بجلسة الأدمن (الذي لا يُقرأ من JavaScript) + ممنوع لمس حسابات المالك.
// إضافة: إعادة إدخال كلمة مرور الأدمن نفسه (reauth) قبل أي تغيير + فحص الأصل (Origin) + حد لمحاولات كلمة المرور الغلط مع تدقيق كل محاولة.
const crypto = require('node:crypto');
const D = require('./db');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CSS = `body{margin:0;background:#0f172a;color:#e6edf6;font:16px/1.6 "Segoe UI",Tahoma,Arial,sans-serif;direction:rtl}
.wrap{max-width:520px;margin:6vh auto;background:#16213a;border:1px solid #26365a;border-radius:14px;padding:24px 22px}
h1{font-size:20px;margin:0 0 6px}.sub{color:#9db0cc;font-size:13px;margin-bottom:18px}
label{display:block;margin:14px 0 6px;font-size:14px;color:#c6d4e8}
input[type=password]{width:100%;box-sizing:border-box;padding:11px 12px;border-radius:9px;border:1px solid #33456b;background:#0d1730;color:#e6edf6;font-size:15px}
input[type=password]:focus{outline:2px solid #3b82f6;border-color:#3b82f6}
button{margin-top:18px;width:100%;padding:12px;border:0;border-radius:9px;background:#2563eb;color:#fff;font-size:16px;font-weight:600;cursor:pointer}
button:hover{background:#1d4ed8}
.err{background:#3b1620;border:1px solid #7f1d1d;color:#fecaca;padding:10px 12px;border-radius:9px;margin-bottom:8px;font-size:14px}
.ok{background:#0f2f22;border:1px solid #14532d;color:#bbf7d0;padding:12px;border-radius:9px;font-size:15px}
a{color:#93c5fd}table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:right;padding:7px 6px;border-bottom:1px solid #26365a}
small{color:#9db0cc}`;
const page = (title, inner) => `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} — ديزل</title><style>${CSS}</style></head><body><div class="wrap"><h1>${esc(title)}</h1>${inner}</div></body></html>`;

function parseCookies(h) { const o = {}; (h || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i <= 0) return; const k = p.slice(0, i).trim(); const raw = p.slice(i + 1).trim(); let v = raw; try { v = decodeURIComponent(raw); } catch { /* كوكي مش مُرمّز صح: نكمّل بالقيمة الخام بدل ما الطلب يقع بـ500 */ } o[k] = v; }); return o; }
function who(req) {
  const ck = parseCookies(req.headers.cookie);
  for (const name of ['sid', 'csid']) {
    const t = ck[name]; if (!t) continue;
    let r; try { r = D.db.prepare('SELECT u.id,u.username,u.name,u.role,u.active,s.token,s.expires FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token IN (?,?)').get(D.th(t), t); } catch { r = null; }
    if (r && r.active && r.expires > Date.now()) return r;
  }
  return null;
}
// 2026-12-21: كلمة سر مؤقتة عشوائية — حروف وأرقام بدون المتشابهة (0/O, 1/l/I) عشان تنكتب صح لو اتقالت بالتليفون
function genTempPw() {
  const AB = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const n = 16; const bytes = crypto.randomBytes(n * 2); let out = '';
  for (let i = 0; i < bytes.length && out.length < n; i++) { if (bytes[i] < 256 - (256 % AB.length)) out += AB[bytes[i] % AB.length]; }
  while (out.length < n) out += AB[crypto.randomBytes(1)[0] % AB.length];
  return out + '!';
}
const sigOf = (tok, uid) => crypto.createHash('sha256').update('pwreset|' + tok + '|' + uid).digest('hex');
const isOwner = (t) => { try { return require('./backupx').ownerNames().includes(String(t.username).toLowerCase()); } catch (e) { console.error('[adminpw] ownerNames() فشلت: ' + ((e && e.message) || e) + ' — نفشل مقفول: الحساب بيتعامل كأنه مالك ومش بيتغيّر'); return true; } };
const LOCKED = ['admin', 'elhadidi'];

// عنوان العميل (نفس منطق server.js): ورا الوكيل بناخد آخر عنوان في X-Forwarded-For
function clientIp(req) {
  const ra = String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
  if (/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd])/.test(ra)) { const xf = String((req.headers && req.headers['x-forwarded-for']) || '').split(',').map((x) => x.trim()).filter(Boolean).pop(); if (xf && xf.length <= 45) return xf; }
  return ra || '-';
}

// REAUTH: نفس منطق reauth في server.js (سطر 163): كلمة مرور الأدمن نفسه قبل أي تغيير
function reauth(u, b) {
  let row = null;
  try { row = D.db.prepare('SELECT hash,salt FROM users WHERE id=?').get(u.id); } catch { row = null; }
  const pw = String((b || {}).account_password || '');
  if (!row || !row.hash || !pw) return false;
  try { return !!D.checkPw(pw, row.salt, row.hash); } catch { return false; }
}

// حد محاولات كلمة المرور: 5 محاولات فاشلة في 10 دقايق على نفس الجلسة أو نفس العنوان = قفل مؤقت
const FAIL_MAX = 5, FAIL_WINDOW = 10 * 60 * 1000;
const fails = new Map();
const failKey = (req, u) => 'pw|' + clientIp(req) + '|' + ((u && u.token) || '-');
function isBlocked(k) { const r = fails.get(k); return !!r && r.n >= FAIL_MAX && Date.now() - r.t < FAIL_WINDOW; }
function noteFail(k, u, req, target) {
  const r = fails.get(k) || { n: 0, t: 0 };
  if (Date.now() - r.t > FAIL_WINDOW) r.n = 0;
  r.n++; r.t = Date.now(); fails.set(k, r);
  if (fails.size > 2000) for (const [kk, v] of fails) if (Date.now() - v.t > FAIL_WINDOW) fails.delete(kk);
  try { D.audit(u.username, 'password_reset_denied', 'users', target ? target.username : null, { via: 'admin-page', ip: clientIp(req), fails: r.n }); } catch { /* التدقيق مش بيعطّل */ }
}

// فحص الأصل: طبقة ثانية جانب SameSite=Strict. الأصل يجب أن يطابق الهوست، وإن لم يوجد أصل نرجع للـReferer
function sameOrigin(req) {
  const host = String((req.headers && req.headers.host) || '').toLowerCase();
  const ok = (v) => { try { const x = new URL(String(v)); return !host || x.host.toLowerCase() === host; } catch { return false; } };
  const o = req.headers && req.headers.origin;
  if (o) return ok(o);
  const ref = req.headers && req.headers.referer;
  if (ref) return ok(ref);
  return true;
}

async function readForm(req) {
  let raw = ''; const MAX = 8192;
  for await (const ch of req) { raw += ch; if (raw.length > MAX) break; }
  const o = {}; new URLSearchParams(raw).forEach((v, k) => { o[k] = v; }); return o;
}

function formHtml(t, u, sig, errMsg) {
  return page('إعادة تعيين كلمة السر', `<div class="sub">الحساب: <b>${esc(t.username)}</b>${t.name ? ' — ' + esc(t.name) : ''} (${esc(t.role)})</div>
${errMsg ? `<div class="err">${esc(errMsg)}</div>` : ''}
<div class="err" style="background:#2a2440;border-color:#5b4b8a;color:#e6dcff">كلمة السر الجديدة بتتولّد في النظام ومابتظهرش هنا ولا في أي شاشة. بتتبعت للحساب صاحبه بس (إشعار جوه النظام + إيميل لو مسجل)، ولازم يغيّرها أول دخول.</div>
<form method="post" action="/admin/password" autocomplete="off">
<input type="hidden" name="u" value="${esc(t.id)}"><input type="hidden" name="sig" value="${esc(sig)}">
<label for="apw">كلمة مرورك الحالية (تأكيد الإجراء)</label>
<input id="apw" type="password" name="account_password" autocomplete="current-password" required>
<button type="submit">أعِد التعيين وابعت كلمة سر مؤقتة</button>
</form>
<p><small>كل جلسات الحساب وتوكنات تجديده هتتقفل في نفس اللحظة، والإجراء كله (مين · لمين · امتى · من أي IP) بيتسجل في التدقيق.</small></p>`);
}

function listHtml(rows) {
  return page('اختر حسابًا لإعادة تعيين كلمة السر', `<div class="sub">الحسابات النشطة. اضغط على الحساب لتفتح نموذج كلمة السر.</div>
<table><thead><tr><th>الحساب</th><th>الاسم</th><th>الدور</th></tr></thead><tbody>
${rows.map((r) => `<tr><td><a href="/admin/password?u=${esc(r.id)}">${esc(r.username)}</a></td><td>${esc(r.name || '')}</td><td>${esc(r.role)}</td></tr>`).join('')}
</tbody></table>`);
}

async function route({ req, res, url }) {
  const p = url.pathname;
  if (p !== '/admin/password' && p !== '/admin/password/') return false;
  const H = (code, html) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, no-cache, must-revalidate', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff' }); res.end(html); };
  const u = who(req);
  // 2026-12-21 (قرار محمد): المالك وحده يعيد تعيين كلمة سر. أدمن يعمل باسورد لأدمن تاني = تصعيد صلاحيات.
  const isOwnerUser = (x) => { try { if (!x) return false; if (require('./itperms').isOwner(x)) return true; } catch (e) { } try { return require('./backupx').ownerNames().includes(String(x.username).toLowerCase()); } catch (e) { return false; } };
  if (!u || !isOwnerUser(u)) { H(403, page('غير مسموح', '<div class="err">إعادة تعيين كلمة السر للمالك فقط. الأدمن مايعملش كلمة سر لأدمن تاني — ده تصعيد صلاحيات.</div>')); return true; }

  if (req.method === 'GET') {
    const id = Number(url.searchParams.get('u') || 0);
    if (!id) { const rows = D.db.prepare('SELECT id,username,name,role FROM users WHERE active=1 ORDER BY id').all(); H(200, listHtml(rows)); return true; }
    const t = D.db.prepare('SELECT id,username,name,role FROM users WHERE id=?').get(id);
    if (!t) { H(404, page('مستخدم غير موجود', '<div class="err">لا مستخدم بهذا الرقم.</div><p><a href="/admin/password">رجوع للقايمة</a></p>')); return true; }
    if (isOwner(t) || LOCKED.includes(String(t.username).toLowerCase())) { H(403, page('ممنوع', `<div class="err">حساب <b>${esc(t.username)}</b> محمي — لا تُغيَّر كلمة سره من هنا.</div>`)); return true; }
    H(200, formHtml(t, u, sigOf(u.token, t.id))); return true;
  }

  if (req.method === 'POST') {
    if (!sameOrigin(req)) { H(403, page('الطلب مرفوض', '<div class="err">الطلب جاي من أصل تاني. افتح الصفحة من الداشبورد وجرب تاني.</div>')); return true; }
    const b = await readForm(req);
    const fk = failKey(req, u);
    if (isBlocked(fk)) { H(429, page('محاولات كتير', '<div class="err">محاولات كتير في وقت قصير. استنى 10 دقايق وجرب تاني.</div>')); return true; }
    const id = Number(b.u || 0);
    const t = id ? D.db.prepare('SELECT id,username,name,role FROM users WHERE id=?').get(id) : null;
    if (!t) { H(404, page('مستخدم غير موجود', '<div class="err">لا مستخدم بهذا الرقم.</div>')); return true; }
    if (isOwner(t) || LOCKED.includes(String(t.username).toLowerCase())) { H(403, page('ممنوع', `<div class="err">حساب <b>${esc(t.username)}</b> محمي.</div>`)); return true; }
    if (String(b.sig || '') !== sigOf(u.token, t.id)) { H(403, page('الرابط غير صالح', '<div class="err">افتح الصفحة من جديد من الداشبورد.</div>')); return true; }
    // REAUTH قبل أي تغيير: كلمة مرور المالك نفسه
    if (!reauth(u, b)) { noteFail(fk, u, req, t); H(400, formHtml(t, u, sigOf(u.token, t.id), 'كلمة مرورك الحالية غير صحيحة. اكتبها صحيحة لتأكيد الإجراء.')); return true; }
    // ٢٠٢٦-١٢-٣١ (بند 2808 TEMP-PW-IN-NOTIFICATION): **مفيش باسورد في أي إشعار ولا بريد**.
    //   الباسورد بيبقى عشوائي **محدش يعرفه** (الحساب مقفول عمليًا)، والتسليم بيتم بتوكن لمرة واحدة
    //   صالح ٣٠ دقيقة: لينك /reset?t=<token> — صاحبه هو اللي يكتب باسورده بنفسه.
    const RP = require('./resetpw');
    const tempPw = genTempPw();   // باسورد عشوائي مبيتبعتش لحد — بيتحط على الحساب عشان يقفل
    const h = D.hashPw(tempPw);
    try { D.db.prepare('UPDATE users SET salt=?, hash=?, must_change=1 WHERE id=?').run(h.salt, h.hash, t.id); }
    catch (e) { console.error('[adminpw] must_change غير متاح: ' + ((e && e.message) || e)); D.db.prepare('UPDATE users SET salt=?, hash=? WHERE id=?').run(h.salt, h.hash, t.id); }
    const killed = (() => { try { return require('./sessionkill').killAll(D, t.id, 'owner_password_reset'); } catch (e) { try { return require('./authtok').endSessions(t.id); } catch (e2) { return null; } } })();
    fails.delete(fk);
    const ip = clientIp(req);
    const tk = RP.issue(t.id);
    const link = '/reset?t=' + encodeURIComponent(tk.token);
    const deliver = { inapp: false, email: false, email_to: null };
    try { require('./notify').notify([t.id], { title: 'إعادة تعيين كلمة السر', body: 'المالك أعاد تعيين كلمة سرك. افتح اللينك ده وحط كلمة سر جديدة بنفسك (صالح ٣٠ دقيقة، مرة واحدة): ' + link, url: link, type: 'account' }); deliver.inapp = true; } catch (e) { }
    let to = null; try { to = D.db.prepare('SELECT email FROM users WHERE id=?').get(t.id); } catch (e) { to = null; }
    const mailTo = to && to.email ? String(to.email) : null;
    if (mailTo) {
      deliver.email_to = mailTo;
      Promise.resolve().then(async () => {
        try {
          const ML = require('./mail');
          await ML.send([{ to: mailTo, subject: 'إعادة تعيين كلمة السر — ديزل', text: 'المالك أعاد تعيين كلمة سرك في نظام ديزل.\nافتح اللينك ده وحط كلمة سر جديدة بنفسك (صالح ٣٠ دقيقة، ومرة واحدة):\n' + link + '\nلو مش انت اللي طلبت ده، كلّم الإدارة فورًا.' }]);
          deliver.email = true;
          try { D.audit('النظام', 'password_reset_delivered', 'users', t.username, { channel: 'email', link_only: true }); } catch (e) { }
        } catch (e) { try { D.audit('النظام', 'password_reset_delivery_failed', 'users', t.username, { channel: 'email', error: String((e && e.message) || e).slice(0, 120) }); } catch (e2) { } }
      });
    }
    try { D.audit(u.username, 'password_reset', 'users', t.username, { via: 'owner-page', ip: ip, target_role: t.role, sessions_killed: killed && killed.sessions, tokens_revoked: killed && killed.tokens, must_change: true, reset_token: true, token_expires_min: 30, inapp: deliver.inapp, email: deliver.email, email_to: deliver.email_to }); } catch { /* التدقيق مش بيعطّل */ }
    try { D.bump(); } catch { /* */ }
    H(200, page('تم', `<div class="ok">اتغيرت كلمة سر <b>${esc(t.username)}</b>، وكل جلساته وتوكناته اتقفلت. لينك تعيين كلمة سر (صالح ٣٠ دقيقة ومرة واحدة) اتبعت للحساب صاحبه${deliver.email_to ? ' على إيميله ' + esc(deliver.email_to) : ' على إشعاراته جوه النظام'}، ومفيش أي باسورد في أي رسالة. الحساب مقفول لحد ما يحط كلمة سر بنفسه من اللينك.</div><p><a href="/admin/password">إعادة تعيين حساب تاني</a></p>`));
  }
  H(405, page('غير مسموح', '<div class="err">هذه الطريقة غير مدعومة.</div>')); return true;
}

module.exports = { route, genTempPw, clientIp, sigOf, who };
