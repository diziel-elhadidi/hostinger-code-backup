'use strict';
// resetpw.js — ٢٠٢٦-١٢-٣١ (بند 2808 TEMP-PW-IN-NOTIFICATION): **مفيش باسورد في أي رسالة**.
//   العيب القديم: adminpw.js كان بيولّد باسورد مؤقت ويبعته **جوه إشعار وجوه بريد** — الباسورد بيفضل
//   محفوظ في الإشعارات والبريد للأبد، وأي حد يشوف الإشعار يدخل الحساب.
//   الحل: توكن تغيير لمرة واحدة:
//     • المالك بيعيد التعيين ⇒ الباسورد بيبقى عشوائي **محدش يعرفه** (الحساب مقفول عمليًا) + توكن صالح ٣٠ دقيقة.
//     • التوكن بيتخزن **hash** (sha256) في users.reset_token_hash + users.reset_expires — مش نص صريح.
//     • لينك /reset?t=<token> — المستخدم بيكتب باسورده بنفسه، والتوكن بيتلغي أول استخدام.
//     • أول دخول أو أي إعادة تعيين تانية بتلغي أي توكن قديم.
const crypto = require('node:crypto');
const D = require('./db');

const TTL_MS = 30 * 60 * 1000;   // ٣٠ دقيقة

function ensureCols() {
  try {
    const cols = new Set(D.db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
    if (!cols.has('reset_token_hash')) D.db.exec('ALTER TABLE users ADD COLUMN reset_token_hash TEXT');
    if (!cols.has('reset_expires')) D.db.exec('ALTER TABLE users ADD COLUMN reset_expires INTEGER');
  } catch (e) { /* الجدول موجود دايمًا في الإنتاج */ }
}
const hashToken = (t) => crypto.createHash('sha256').update(String(t || '')).digest('hex');

// بيولّد توكن جديد لليوزر وبيخزنه hash — بيرجّع التوكن الصريح مرة واحدة بس (للبعت في اللينك)
function issue(userId) {
  ensureCols();
  const token = crypto.randomBytes(32).toString('hex');
  const exp = Date.now() + TTL_MS;
  D.db.prepare('UPDATE users SET reset_token_hash=?, reset_expires=? WHERE id=?').run(hashToken(token), exp, Number(userId));
  try { D.audit('النظام', 'password_reset_token_issued', 'users', String(userId), { expires_min: 30 }); } catch (e) {}
  return { token, expires_at: exp };
}
function clear(userId) {
  try { D.db.prepare('UPDATE users SET reset_token_hash=NULL, reset_expires=NULL WHERE id=?').run(Number(userId)); } catch (e) {}
}
// بيتحقق من التوكن ويرجّع صف المستخدم — صالح مرة واحدة بس (expiry + hash)
function check(token) {
  ensureCols();
  const h = hashToken(token);
  let row = null;
  try { row = D.db.prepare('SELECT id,username,name,reset_expires FROM users WHERE reset_token_hash=?').get(h); } catch (e) { return { ok: false, code: 'NO_SCHEMA' }; }
  if (!row) return { ok: false, code: 'BAD_TOKEN' };
  if (!(Number(row.reset_expires) > Date.now())) { clear(row.id); return { ok: false, code: 'EXPIRED' }; }
  return { ok: true, user: row };
}
// بيحط الباسورد الجديد ويستهلك التوكن — أول استخدام يلغيه
function consume(token, newPassword) {
  const v = check(token);
  if (!v.ok) return v;
  const pw = String(newPassword || '');
  if (pw.length < 8) return { ok: false, code: 'WEAK' };
  const h = D.hashPw(pw);
  D.db.prepare('UPDATE users SET salt=?, hash=?, must_change=0, reset_token_hash=NULL, reset_expires=NULL WHERE id=?').run(h.salt, h.hash, v.user.id);
  try { D.audit(v.user.username, 'password_reset_self', 'users', v.user.username, { via: 'reset-link' }); } catch (e) {}
  try { require('./sessionkill').killAll(D, v.user.id, 'password_reset_self'); } catch (e) { try { require('./authtok').endSessions(v.user.id); } catch (e2) {} }
  try { D.bump(); } catch (e) {}
  return { ok: true, username: v.user.username };
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function page(title, body) {
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(title) + ' — ديزل</title><style>body{font-family:system-ui,Arial;background:#f4f6fa;margin:0;padding:24px}.box{max-width:460px;margin:6vh auto;background:#fff;border-radius:14px;padding:22px;box-shadow:0 6px 24px rgba(0,0,0,.08)}h1{font-size:19px;margin:0 0 12px}label{display:block;margin:10px 0 4px;font-size:13px}input{width:100%;padding:10px;border:1px solid #cfd8e3;border-radius:9px;font-size:15px}button{margin-top:14px;width:100%;padding:11px;border:0;border-radius:9px;background:#1f6feb;color:#fff;font-size:15px}.err{background:#fdecec;color:#a11;padding:10px;border-radius:9px;font-size:13px}.ok{background:#e8f7ee;color:#17663a;padding:10px;border-radius:9px;font-size:13px}</style></head><body><div class="box">' + body + '</div></body></html>';
}
async function readForm(req) {
  let raw = '';
  try { for await (const ch of req) { raw += ch; if (raw.length > 8192) break; } } catch (e) {}
  const o = {};
  for (const part of String(raw || '').split('&')) { if (!part) continue; const i = part.indexOf('='); const k = decodeURIComponent((i < 0 ? part : part.slice(0, i)).replace(/\+/g, ' ')); const v = i < 0 ? '' : decodeURIComponent(part.slice(i + 1).replace(/\+/g, ' ')); o[k] = v; }
  return o;
}

async function route({ req, res, url }) {
  if (!/^\/reset\/?$/.test(url.pathname)) return false;
  const H = (code, html) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(html); };
  const t = String(url.searchParams.get('t') || '');
  if (req.method === 'GET') {
    const v = check(t);
    if (!v.ok) { H(400, page('لينك غير صالح', '<h1>اللينك غير صالح أو انتهت مدته</h1><div class="err">' + (v.code === 'EXPIRED' ? 'اللينك صالح ٣٠ دقيقة بس. اطلب من الإدارة إعادة تعيين جديدة.' : 'اللينك مش صحيح أو اتستخدم قبل كده.') + '</div>')); return true; }
    H(200, page('تعيين كلمة سر', '<h1>تعيين كلمة سر جديدة</h1><div style="font-size:13px;color:#556">الحساب: <b>' + esc(v.user.username) + '</b></div><form method="post" action="/reset?t=' + esc(t) + '"><label>كلمة السر الجديدة (٨ حروف على الأقل)</label><input type="password" name="pw" autocomplete="new-password" required><label>تأكيد كلمة السر</label><input type="password" name="pw2" autocomplete="new-password" required><button type="submit">حفظ كلمة السر</button></form>'));
    return true;
  }
  if (req.method === 'POST') {
    const b = await readForm(req);
    if (String(b.pw || '') !== String(b.pw2 || '')) { H(400, page('مش متطابقين', '<h1>كلمتين السر مش متطابقين</h1><div class="err">اكتبهم تاني.</div>')); return true; }
    const r = consume(t, b.pw);
    if (!r.ok) { H(400, page('مرفوض', '<h1>مش هينفع</h1><div class="err">' + (r.code === 'WEAK' ? 'كلمة السر لازم ٨ حروف على الأقل.' : r.code === 'EXPIRED' ? 'اللينك انتهت مدته — اطلب إعادة تعيين جديدة.' : 'اللينك مستخدم أو غير صالح.') + '</div>')); return true; }
    H(200, page('تم', '<h1>كلمة السر اتغيرت</h1><div class="ok">تقدر تدخل بحسابك <b>' + esc(r.username) + '</b> وكلمة السر اللي كتبتها. اللينك ده مابقاش صالح.</div><p><a href="/">دخول</a></p>'));
    return true;
  }
  H(405, page('غير مسموح', '<div class="err">هذه الطريقة غير مدعومة.</div>'));
  return true;
}

module.exports = { route, issue, check, consume, clear, hashToken, TTL_MS };
