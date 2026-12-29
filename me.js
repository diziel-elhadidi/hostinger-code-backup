'use strict';
// ME-PROFILE (٢٩ ديسمبر ٢٠٢٦، قرار محمد عبر main): استكمال/تعديل بيانات الحساب من جوه الحساب.
//   POST /api/me/profile  { name?, phone?, email? }
//   - الاسم والموبايل إجباريين قبل أول طلب نقل، ومش شرط للتسجيل ولا للتصفح.
//   - تغيير الإيميل بيسجّل الإيميل ويعلّمه غير موثّق (email_verified=0) — التوثيق بكود اختياري، مش مانع.
const D = require('./db');
const OB = require('./onboard');

class HttpErrLike extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf, ip } = ctx;
  // ACCOUNT-EMAIL (٢٩ ديسمبر ٢٠٢٦): توثيق/تغيير الإيميل من جوه الحساب — التوثيق اختياري ومش مانع.
  if (p[0] === 'account' && p[1] === 'email' && (p[2] === 'start' || p[2] === 'verify')) {
    if (!u) throw forbid('سجّل الدخول الأول');
    const EA = require('./emailauth'); const OTP = require('./otp');
    if (p[2] === 'start') {
      if (method !== 'POST') throw nf();
      const b = await readBody(req);
      const email = clip(b.email, 120).toLowerCase();
      if (!email || !require('./mail').EMAIL_RE.test(email)) throw bad('اكتب إيميل صحيح، مثال: name@gmail.com');
      const clash = D.db.prepare('SELECT id FROM users WHERE lower(email)=? AND id<>?').get(email, u.id);
      if (clash) throw bad('هذا الإيميل مستخدم على حساب آخر.');
      D.db.prepare('UPDATE users SET email=?, email_verified=0 WHERE id=?').run(email, u.id);
      const row = D.db.prepare('SELECT * FROM users WHERE id=?').get(u.id);
      const rr = await EA.issueAndDeliver(row, 'كود توثيق الإيميل — ديزل', OTP.bindOf(req).did);
      if (rr.via === 'failed') throw new HttpErrLike(503, 'تعذر إرسال الكود. حاول بعد شوية.');
      // الكود مربوط بـnonce في كوكي dzo — لازم يرجع للمتصفح وإلا التحقق يفشل دايمًا.
      return send(res, 200, { ok: true, need_email_otp: true, email, cooldown: rr.via === 'cooldown' }, rr.cookie ? { 'Set-Cookie': rr.cookie } : undefined), true;
    }
    if (method !== 'POST') throw nf();
    const b = await readBody(req);
    const row = D.db.prepare('SELECT * FROM users WHERE id=?').get(u.id);
    if (!row || !row.email) throw bad('مفيش إيميل على الحساب. ابدأ بتسجيل الإيميل.');
    if (!OTP.verify(row, String(b.code || '').replace(/[^0-9]/g, ''), OTP.bindOf(req)))   // EMAIL-VERIFY-BIND (٢٩ ديسمبر): كان بيبعت .did (نص) بدل كائن الربط → التحقق يفشل دايمًا return send(res, 401, { error: 'الكود غلط أو منتهي. اطلب كود جديد.', need_email_otp: true }), true;
    D.db.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(u.id);
    try { D.audit(u.username, 'email_verified', 'users', u.username, {}); } catch (e) { }
    return send(res, 200, { ok: true, email_verified: true }), true;
  }
  if (!(p[0] === 'me' && p[1] === 'profile')) return false;
  if (!u) throw forbid('سجّل الدخول الأول');
  if (method === 'GET') {
    const row = D.db.prepare('SELECT name, phone, email, email_verified FROM users WHERE id=?').get(u.id) || {};
    return send(res, 200, {
      name: row.name || '', phone: row.phone || '', email: row.email || '',
      email_verified: !!row.email_verified,
      complete: !!(clip(row.name, 120).length >= 3 && String(row.phone || '').replace(/[^\d]/g, '').length >= 10),
    }), true;
  }
  if (method !== 'POST') throw nf();
  const b = await readBody(req);
  const sets = [], vals = [];
  if (b.name != null) {
    const name = clip(b.name, 120);
    if (name.length < 3) throw bad('اكتب الاسم كاملاً (٣ حروف على الأقل).');
    sets.push('name=?'); vals.push(name);
  }
  if (b.phone != null && String(b.phone).trim() !== '') {
    const phone = OB.phoneNorm(b.phone);
    if (!phone) throw bad('رقم الموبايل غير صحيح. اكتبه 11 رقم، مثال: 01XXXXXXXXX');
    const clash = D.db.prepare('SELECT id FROM users WHERE (username=? OR phone=?) AND id<>?').get(phone, phone, u.id);
    if (clash) throw bad('هذا الرقم له حساب بالفعل. سجّل الدخول بالرقم ده أو استخدم رقماً آخر.');
    sets.push('phone=?'); vals.push(phone);
    // رقم الموبايل هو اسم الدخول لحسابات الأطراف — نحدّثه معاه لو الحساب لسه من غير اسم دخول مقصود
    try { D.db.prepare('UPDATE users SET username=? WHERE id=? AND (username LIKE ? OR username IS NULL)').run(phone, u.id, 'em%'); } catch (e) { }
  }
  if (b.email != null) {
    const email = clip(b.email, 120).toLowerCase();
    if (email) {
      if (!require('./mail').EMAIL_RE.test(email)) throw bad('اكتب إيميل صحيح، مثال: name@gmail.com — أو سيبه فاضي.');
      const clash = D.db.prepare('SELECT id FROM users WHERE lower(email)=? AND id<>?').get(email, u.id);
      if (clash) throw bad('هذا الإيميل مستخدم على حساب آخر.');
      const cur = D.db.prepare('SELECT email FROM users WHERE id=?').get(u.id) || {};
      sets.push('email=?'); vals.push(email);
      sets.push('email_verified=?'); vals.push(String(cur.email || '').toLowerCase() === email ? 1 : 0);
    }
  }
  if (!sets.length) throw bad('مفيش حاجة تتعدّل.');
  vals.push(u.id);
  D.db.prepare('UPDATE users SET ' + sets.join(', ') + ' WHERE id=?').run(...vals);
  try { D.audit(u.username, 'me_profile_update', 'users', u.username, { fields: sets.map((s) => s.split('=')[0]) }); } catch (e) { }
  D.bump();
  const row = D.db.prepare('SELECT name, phone, email, email_verified FROM users WHERE id=?').get(u.id) || {};
  return send(res, 200, {
    ok: true, name: row.name || '', phone: row.phone || '', email: row.email || '', email_verified: !!row.email_verified,
    complete: !!(clip(row.name, 120).length >= 3 && String(row.phone || '').replace(/[^\d]/g, '').length >= 10),
  }), true;
}

module.exports = { route };
