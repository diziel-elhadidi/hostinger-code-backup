'use strict';
// بند ٤٧٥ — كود الموافقة على الاتفاق: إيميل دلوقتي، وSMS/واتساب في الخطة القريبة.
// القاعدة (أمر main، ١٨ ديسمبر): الكود بيتحقق منه، ومش بيوقّع نيابة عن حد.
// يعني: الموافقة بتتسجل كـ«اتأكد إن صاحب الحساب وافق» (ref + مستخدم + وقت + IP)، والاتفاق نفسه
// بيفضل محتاج توقيع/اعتماد المسار المخصص له. الإرسال عبر channels.js (الإيميل فعّال؛ SMS/واتساب
// واجهة مقفولة لحد ما المالك يوفر مزود — زي كود الدخول بالظبط).
const crypto = require('node:crypto');
const D = require('./db');

const TTL_MS = 10 * 60 * 1000;      // الكود صالح ١٠ دقايق
const MAX_TRIES = 5;                 // ٥ محاولات لكل كود
const COOLDOWN_MS = 30 * 1000;       // مفيش إرسالين ورا بعض في أقل من ٣٠ ثانية
const REF_RE = /^[A-Za-z0-9:_\-.]{3,80}$/;

D.db.exec(`CREATE TABLE IF NOT EXISTS agreement_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL, user_id INTEGER NOT NULL, hash TEXT NOT NULL, salt TEXT NOT NULL,
  expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, channel TEXT, to_addr TEXT,
  created_at TEXT NOT NULL, used_at TEXT, ip TEXT
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS ix_agreement_codes_ref ON agreement_codes(ref, user_id)');
D.db.exec(`CREATE TABLE IF NOT EXISTS agreement_approvals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL, user_id INTEGER NOT NULL, username TEXT, approved_at TEXT NOT NULL,
  ip TEXT, channel TEXT, code_id INTEGER
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS ix_agreement_approvals_ref ON agreement_approvals(ref)');

const sha = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
const hashOf = (u, ref, code, salt) => sha(`${salt}|${u.id}|${ref}|${code}`);
const maskTo = (v) => { const s = String(v || ''); if (s.includes('@')) { const [a, b] = s.split('@'); return String(a).slice(0, 2) + '•••@' + b; } const d = s.replace(/\D/g, ''); return '••••••' + d.slice(-3); };
const nowISO = () => new Date().toISOString();

function channels() { try { return require('./channels'); } catch (e) { return null; } }
function emailOf(u) { return String((u && (u.email || u.contact_email)) || '').trim(); }

// إصدار كود لاتفاق بعينه. بيرجع {sent, channel, to, expires_in} — الكود نفسه ما بيرجعش أبدًا.
async function issue({ ref, user, ip }) {
  const r = String(ref || '').trim();
  if (!REF_RE.test(r)) { const e = new Error('مرجع الاتفاق غير صالح'); e.status = 400; throw e; }
  if (!user || !user.id) { const e = new Error('يجب تسجيل الدخول'); e.status = 401; throw e; }
  const last = (() => { try { return D.db.prepare('SELECT created_at FROM agreement_codes WHERE ref=? AND user_id=? ORDER BY id DESC LIMIT 1').get(r, user.id); } catch (e) { return null; } })();
  if (last && Date.now() - Date.parse(last.created_at) < COOLDOWN_MS) { const e = new Error('استنى شوية قبل ما تطلب كود جديد (٣٠ ثانية).'); e.status = 429; throw e; }
  const code = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(12).toString('hex');
  const to = emailOf(user);
  const CH = channels();
  const ch = CH ? CH.active() : null;
  let sent = false, channel = 'none', why = 'channel_not_configured';
  const target = Object.assign({}, user, { email: to });
  if (ch) {
    channel = ch.id || 'email';
    try { sent = !!(await ch.send(target, code, Math.round(TTL_MS / 60000))); } catch (e) { sent = false; why = String((e && e.message) || e).slice(0, 120); }
    if (!sent && ch.available) { try { why = ch.why ? ch.why(target) : why; } catch (e) {} }
  }
  if (!sent) { const e = new Error('تعذر إرسال كود الموافقة: ' + why); e.status = 503; throw e; }
  const ins = D.db.prepare('INSERT INTO agreement_codes(ref,user_id,hash,salt,expires,attempts,channel,to_addr,created_at,ip) VALUES(?,?,?,?,?,0,?,?,?,?)')
    .run(r, user.id, hashOf(user, r, code, salt), salt, Date.now() + TTL_MS, channel, to, nowISO(), String(ip || ''));
  try { D.audit(user.username, 'agreement_code_sent', 'agreements', r, { channel, to: maskTo(to) }); } catch (e) {}
  return { ok: true, sent: true, channel, to: maskTo(to), expires_in_minutes: Math.round(TTL_MS / 60000), code_id: Number(ins.lastInsertRowid) };
}

// التحقق: بيستهلك الكود مرة واحدة، وبيسجل الموافقة (مش توقيع).
function verify({ ref, user, code, ip }) {
  const r = String(ref || '').trim();
  if (!REF_RE.test(r)) { const e = new Error('مرجع الاتفاق غير صالح'); e.status = 400; throw e; }
  if (!user || !user.id) { const e = new Error('يجب تسجيل الدخول'); e.status = 401; throw e; }
  const c = String(code || '').replace(/\D/g, '');
  const row = (() => { try { return D.db.prepare('SELECT * FROM agreement_codes WHERE ref=? AND user_id=? AND used_at IS NULL ORDER BY id DESC LIMIT 1').get(r, user.id); } catch (e) { return null; } })();
  if (!row) { const e = new Error('مفيش كود موافقة شغال للاتفاق ده. اطلب كود جديد.'); e.status = 400; throw e; }
  if (Date.now() > Number(row.expires)) { const e = new Error('الكود انتهت صلاحيته. اطلب كود جديد.'); e.status = 400; throw e; }
  if (Number(row.attempts) >= MAX_TRIES) { const e = new Error('محاولات كتير على الكود ده. اطلب كود جديد.'); e.status = 429; throw e; }
  const a = Buffer.from(hashOf(user, r, c, row.salt)), b = Buffer.from(row.hash);
  const okc = c.length === 6 && a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!okc) {
    D.db.prepare('UPDATE agreement_codes SET attempts=attempts+1 WHERE id=?').run(row.id);
    try { D.audit(user.username, 'agreement_code_wrong', 'agreements', r, { attempts: Number(row.attempts) + 1 }); } catch (e) {}
    const e = new Error('كود الموافقة غير صحيح'); e.status = 400; throw e;
  }
  const at = nowISO();
  D.tx(() => {
    D.db.prepare('UPDATE agreement_codes SET used_at=? WHERE id=?').run(at, row.id);
    D.db.prepare('INSERT INTO agreement_approvals(ref,user_id,username,approved_at,ip,channel,code_id) VALUES(?,?,?,?,?,?,?)')
      .run(r, user.id, String(user.username || ''), at, String(ip || ''), row.channel || 'email', row.id);
    try { D.audit(user.username, 'agreement_approved', 'agreements', r, { channel: row.channel || 'email', signed: false }); } catch (e) {}
  });
  return { ok: true, ref: r, approved_at: at, signed: false, note: 'الموافقة اتأكدت بالكود. توقيع الاتفاق نفسه بيتم في مساره المخصص.' };
}

// SEC-AGREEMENT-STATUS-SCOPE (١ يناير ٢٠٢٧): الحالة كانت بترجع لكل زائر بمجرد ما يعرف الـref
// (مين وافق وامتى وعلى أي قناة). القاعدة الجديدة: لازم جلسة، والتفاصيل لصاحب الموافقة أو للستاف بس؛
// أي حد تاني على اتفاق متوافق عليه ⇒ ٤٠٣. اتفاق لسه مش متوافق عليه ⇒ approved:false من غير أي بيانات.
const DASH_ROLES = ['admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr', 'operations', 'ops_mgr', 'sales', 'sales_mgr', 'data', 'reviewer', 'fleet_mgr', 'privacy_officer'];
function status(ref, user) {
  const r = String(ref || '').trim();
  if (!REF_RE.test(r)) return { ref: r, approved: false, invalid_ref: true };
  const a = (() => { try { return D.db.prepare('SELECT ref,user_id,username,approved_at,channel FROM agreement_approvals WHERE ref=? ORDER BY id DESC LIMIT 1').get(r); } catch (e) { return null; } })();
  if (!a) return { ref: r, approved: false, approval: null };
  const mine = !!user && Number(user.id) === Number(a.user_id);
  const staff = !!user && DASH_ROLES.includes(String(user.role || ''));
  if (mine || staff) return { ref: r, approved: true, approval: a };
  if (!user) { const e = new Error('سجّل الدخول'); e.status = 401; throw e; }
  const e = new Error('الاتفاق مش بتاعك'); e.status = 403; throw e;
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf, ip }) {
  if (p[0] !== 'agreements') return false;
  if (method === 'POST' && p[1] === 'code') { const b = await readBody(req); send(res, 200, await issue({ ref: b.ref, user: u, ip })); return true; }
  if (method === 'POST' && p[1] === 'verify') { const b = await readBody(req); send(res, 200, verify({ ref: b.ref, user: u, code: b.code, ip })); return true; }
  if (method === 'GET' && p[1] === 'status') {
    if (!u) throw Object.assign(new Error('سجّل الدخول'), { status: 401 });   // SEC-AGREEMENT-STATUS-SCOPE: مفيش حالة اتفاق لمجهول
    send(res, 200, status(p[2] || (req && req.__q && req.__q.ref) || '', u));
    return true;
  }
  throw nf();
}

module.exports = { TTL_MS, MAX_TRIES, COOLDOWN_MS, issue, verify, status, route, maskTo };
