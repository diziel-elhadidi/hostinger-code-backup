// webauthn.js — دخول بالبصمة (passkey) لحساب المالك على التيست.
// 2026-12-12 (أمر main): تسجيل مرة واحدة وإنت داخل، بعدها دخول بالبصمة، وكلمة المرور تفضل البديل.
// لا سر هنا: المفتاح العام فقط يُخزَّن، والـcredential_id مفتاح أساسي.
const crypto = require('crypto');
// 2026-12-22: الحزمة اختيارية — غيابها مايقفلش مسار المستخدمين. غيابها = 503 «البصمة مش مفعّلة».
const _SW = require('./optionaldep').tryRequire('@simplewebauthn/server');
const {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse
} = _SW || {};
const available = () => !!_SW;
const UNAVAILABLE_MSG = 'التحقق بالبصمة مش مفعّل على السيرفر ده. استخدم كلمة المرور.';

const RP_NAME = 'Diziel';
const ORIGIN = process.env.WEBAUTHN_ORIGIN || 'https://test.diziel.app';
const RP_ID = process.env.WEBAUTHN_RP_ID || 'test.diziel.app';
const CHALLENGE_TTL = 5 * 60 * 1000;
// 2026-12-12 (بعد بلاغ محمد: البصمة لا تتفعل): نفس بوابة الجهاز الخاصة بدخول كلمة المرور + تسجيل أخطاء العميل.
const DV = require('./devices');
const COOKIE_SECURE = process.env.COOKIE_SECURE !== '0';
function parseCookies(h) { const o = {}; (h || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }); return o; }
const ipOf = (ctx) => String((ctx && ctx.ip) || '').slice(0, 40);

function ensure(D) {
  D.db.exec(`CREATE TABLE IF NOT EXISTS webauthn_creds (
    credential_id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    public_key BLOB NOT NULL,
    sign_count INTEGER NOT NULL DEFAULT 0,
    transports TEXT,
    device_label TEXT,
    created_at TEXT NOT NULL,
    last_used TEXT
  )`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS webauthn_chal (
    key TEXT PRIMARY KEY,
    user_id INTEGER,
    challenge TEXT NOT NULL,
    expires INTEGER NOT NULL,
    kind TEXT NOT NULL
  )`);
}

function b64u(b) { return Buffer.from(b).toString('base64url'); }
function unb64u(s) { return Buffer.from(String(s), 'base64url'); }

function putChallenge(D, key, userId, challenge, kind) {
  D.db.prepare('INSERT INTO webauthn_chal(key,user_id,challenge,expires,kind) VALUES(?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET user_id=excluded.user_id, challenge=excluded.challenge, expires=excluded.expires, kind=excluded.kind')
    .run(key, userId || null, challenge, Date.now() + CHALLENGE_TTL, kind);
}
// 2026-12-22 (أمر main): كشف استنساخ البصمة — العدّاد لازم يزيد مع كل دخول.
// صفر = الجهاز مش بيدعم العدّاد (مسموح، وبيتسجل مرة واحدة). القديم والجديد مش صفر والجديد <= القديم = بصمة مستنسخة.
const counterClone = (oldC, newC) => Number(oldC) > 0 && Number(newC) > 0 && Number(newC) <= Number(oldC);
const counterUnsupported = (newC) => Number(newC) === 0;

function takeChallenge(D, key, kind) {
  const r = D.db.prepare('SELECT user_id, challenge, expires, kind FROM webauthn_chal WHERE key=?').get(key);
  if (!r || r.kind !== kind || Date.now() > r.expires) return null;
  D.db.prepare('DELETE FROM webauthn_chal WHERE key=?').run(key);
  return r;
}

async function registerBegin(ctx, D) {
  const { req, send, HttpErr } = ctx;
  const u = ctx.user && ctx.user();
  if (!u) throw new HttpErr(401, 'سجّل دخول الأول، وبعدها فعّل البصمة من إعدادات حسابك.');
  ensure(D);
  const have = D.db.prepare('SELECT credential_id FROM webauthn_creds WHERE user_id=?').all(u.id).map(r => ({ id: r.credential_id, type: 'public-key' }));
  try { D.audit(u.username, 'webauthn_register_begin', 'users', u.username, { existing: have.length, ip: ipOf(ctx) }); } catch (e) {}
  const opts = await generateRegistrationOptions({
    rpName: RP_NAME, rpID: RP_ID,
    userID: Buffer.from(String(u.id)),
    userName: String(u.username || ('user' + u.id)),
    userDisplayName: String(u.name || u.username || ''),
    attestationType: 'none',
    excludeCredentials: have,
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' }
  });
  putChallenge(D, 'reg:' + u.id, u.id, opts.challenge, 'reg');
  return send(ctx.res, 200, { ok: true, options: opts });
}

async function registerFinish(ctx, D) {
  const { send, readBody, HttpErr, req, ip } = ctx;
  const u = ctx.user && ctx.user();
  if (!u) throw new HttpErr(401, 'انتهت الجلسة. سجّل الدخول بكلمة المرور وحاول مرة أخرى.');
  ensure(D);
  const b = await readBody(req, 20000);
  const st = takeChallenge(D, 'reg:' + u.id, 'reg');
  if (!st) throw new HttpErr(400, 'انتهت صلاحية الطلب. اضغط «فعّل البصمة» مرة أخرى.');
  let v;
  try {
    v = await verifyRegistrationResponse({
      response: b.credential || b, expectedChallenge: st.challenge,
      expectedOrigin: ORIGIN, expectedRPID: RP_ID, requireUserVerification: false
    });
  } catch (e) { throw new HttpErr(400, 'تعذر التحقق من البصمة: ' + String(e.message || e).slice(0, 120)); }
  if (!v.verified || !v.registrationInfo) throw new HttpErr(400, 'البصمة ما اتأكدتش. جرّب تاني.');
  const ci = v.registrationInfo.credential || {};
  const id = ci.id || v.registrationInfo.credentialID;
  const pub = ci.publicKey || v.registrationInfo.credentialPublicKey;
  const cnt = ci.counter != null ? ci.counter : (v.registrationInfo.counter || 0);
  D.db.prepare('INSERT INTO webauthn_creds(credential_id,user_id,public_key,sign_count,transports,device_label,created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(credential_id) DO UPDATE SET public_key=excluded.public_key, sign_count=excluded.sign_count')
    .run(String(id), u.id, Buffer.from(pub), cnt, JSON.stringify(ci.transports || []), String(b.label || '').slice(0, 60), new Date().toISOString());
  try { D.audit(u.username, 'webauthn_register', 'users', u.username, { credential: String(id).slice(0, 12), ip: String(ip || '').slice(0, 40) }); } catch (e) {}
  return send(ctx.res, 200, { ok: true, credential: String(id).slice(0, 12) });
}

async function loginBegin(ctx, D) {
  const { send, readBody, req, HttpErr } = ctx;
  ensure(D);
  const b = await readBody(req, 8000).catch(() => ({}));
  let allow = [];
  let uid = null;
  if (b && b.username) {
    const u = D.db.prepare('SELECT id, username, active FROM users WHERE username=?').get(String(b.username));
    if (u && u.active) {
      uid = u.id;
      allow = D.db.prepare('SELECT credential_id, transports FROM webauthn_creds WHERE user_id=?').all(u.id)
        .map(r => ({ id: r.credential_id, transports: JSON.parse(r.transports || '[]') }));
    }
  }
  try { D.audit(uid ? String(b.username) : '-', 'webauthn_login_begin', 'users', String((b && b.username) || '-'), { creds: allow.length, ip: ipOf(ctx) }); } catch (e) {}
  if (uid && !allow.length) {
    try { D.audit(String(b.username), 'webauthn_login_begin_nocred', 'users', String(b.username), { ip: ipOf(ctx) }); } catch (e) {}
    throw new HttpErr(400, 'لا توجد بصمة مسجّلة على هذا الحساب. سجّل دخول بكلمة المرور مرة واحدة، وبعدها «فعّل البصمة» من قائمة حسابك.');
  }
  const opts = await generateAuthenticationOptions({
    rpID: RP_ID, userVerification: 'preferred', allowCredentials: allow
  });
  putChallenge(D, 'log:' + (uid || 'anon:' + crypto.randomBytes(6).toString('hex')), uid, opts.challenge, 'log');
  return send(ctx.res, 200, { ok: true, options: opts, key: uid ? 'user' : 'anon' });
}

async function loginFinish(ctx, D, newSession, SECURE) {
  const { send, readBody, req, HttpErr, ip } = ctx;
  ensure(D);
  const b = await readBody(req, 20000);
  const credId = String((b.credential && b.credential.id) || b.credentialId || '');
  const row = D.db.prepare('SELECT * FROM webauthn_creds WHERE credential_id=?').get(credId);
  if (!row) throw new HttpErr(401, 'هذه البصمة غير مسجّلة.');
  const u = D.db.prepare('SELECT id, username, name, role, active FROM users WHERE id=?').get(row.user_id);
  if (!u || !u.active) throw new HttpErr(403, 'الحساب معطّل.');
  const ck = parseCookies(req.headers.cookie);
  const didOld = ck.did, did = DV.validDid(didOld) ? didOld : DV.newDid();
  // بند ٤٧٦ (٢٠٢٦-١٢-١٨): دخول البصمة ماكانش بيتحقق من «تطبيق غلط» زي مسار الباسورد بالظبط (server.js) — نفس الفحص هنا قبل الحارس العام
  { const wa = require('./server').wrongApp(req, u);
    if (wa) { try { D.audit(u.username, 'login_wrong_app', 'users', u.username, { area: String(req.headers['x-app-area'] || '').toLowerCase().slice(0, 20), via: 'passkey' }); } catch (e) {} return send(ctx.res, 403, wa); } }
  // بند 477: دخول البصمة يمرّ بنفس حارس الباسورد (حظر الجهاز · ownerGate · الإغلاق الطارئ · قفل الحساب الواحد · وقف الشريك).
  { const G = require('./guards').loginGuard(u, { did, ua: req.headers['user-agent'], ip, req, agent: String(req.headers['x-actor'] || '').toLowerCase() === 'agent' });
    if (G && G.status) { try { D.audit(u.username, G.action, 'users', u.username, { via: 'passkey' }); } catch (e) {} throw new HttpErr(G.status, G.msg); }
    if (G && G.action) { try { D.audit(u.username, G.action, 'users', u.username, { via: 'passkey' }); } catch (e) {} } }
  // 2026-12-22: الفرع القديم `takeChallenge('log:anon:')` كان ميت — المفتاح المجهول بيتولد 'anon:<random>'
  // عند البدء، فمستحيل يتطابق هنا. الدخول بالبصمة بيبدأ باسم المستخدم، فالتحدي مربوط بالحساب دايمًا.
  const st = takeChallenge(D, 'log:' + u.id, 'log');
  const stAny = st || null;
  if (!stAny) throw new HttpErr(400, 'انتهت صلاحية الطلب. اضغط «دخول بالبصمة» مرة أخرى.');
  let v;
  try {
    v = await verifyAuthenticationResponse({
      response: b.credential || b, expectedChallenge: stAny.challenge,
      expectedOrigin: ORIGIN, expectedRPID: RP_ID,
      credential: { id: row.credential_id, publicKey: new Uint8Array(row.public_key), counter: row.sign_count },
      requireUserVerification: false
    });
  } catch (e) { throw new HttpErr(401, 'البصمة ما اتطابقتش: ' + String(e.message || e).slice(0, 120)); }
  if (!v.verified) throw new HttpErr(401, 'البصمة ما اتطابقتش.');
  // 2026-12-22 (أمر main): بصمة مستنسخة = العدّاد رجع لورا → الدخول مرفوض + تدقيق + تنبيه لصاحب الحساب
  const _newCnt = Number((v.authenticationInfo && v.authenticationInfo.newCounter) || 0);
  if (counterClone(row.sign_count, _newCnt)) {
    try { D.audit(u.username, 'webauthn_clone_suspected', 'users', u.username, { credential: String(credId).slice(0, 12), old: row.sign_count, new: _newCnt, ip: String(ip || '').slice(0, 40) }); } catch (e) {}
    try { const NT = require('./notify'); NT.safe(() => NT.notify([u.id], { title: 'محاولة دخول بالبصمة اترفضت', body: 'عدّاد البصمة رجع لورا — ممكن تكون نسخة مستنسخة من مفتاحك. سجّل دخول بكلمة السر، وراجع أجهزتك، واربط بصمة جديدة لو محتاج.', url: '/staff/', tag: 'waclon-' + String(credId).slice(0, 12), type: 'auth' })); } catch (e) {}
    throw new HttpErr(401, 'البصمة دي مش مقبولة: عدّاد الأمان رجع لورا (بصمة مستنسخة محتملة). سجّل دخول بكلمة السر واربط بصمة جديدة.');
  }
  if (counterUnsupported(_newCnt)) {   // جهاز مش بيدعم العدّاد: مسموح، وبيتسجل مرة واحدة بس
    try { const seen = D.db.prepare("SELECT 1 FROM audit WHERE action='webauthn_counter_zero' AND code=?").get(String(credId).slice(0, 12)); if (!seen) D.audit(u.username, 'webauthn_counter_zero', 'users', u.username, { credential: String(credId).slice(0, 12), note: 'authenticator بيرجّع صفر — العدّاد مش مدعوم' }); } catch (e) {}
  }
  D.db.prepare('UPDATE webauthn_creds SET sign_count=?, last_used=? WHERE credential_id=?')
    .run(_newCnt > 0 ? _newCnt : row.sign_count, new Date().toISOString(), row.credential_id);
  try { D.audit(u.username, 'webauthn_login', 'users', u.username, { credential: String(credId).slice(0, 12), ip: String(ip || '').slice(0, 40) }); } catch (e) {}
  const ckName = typeof ctx.ckNameFor === 'function' ? ctx.ckNameFor(u.id) : 'sid';
  const days = DV.validDid(didOld) ? (ctx.SESSION_DAYS_KNOWN || 90) : (ctx.SESSION_DAYS || 14);
  const sck = newSession(u.id, ckName, days);
  try { DV.tag(sck.slice(sck.indexOf('=') + 1, sck.indexOf(';')), did, req.headers['user-agent'], ip); } catch (e) {}
  const out = [sck];
  if (!DV.validDid(didOld)) out.push('did=' + did + '; HttpOnly; Path=/; SameSite=Strict; Max-Age=' + (2 * 365 * 86400) + (COOKIE_SECURE ? '; Secure' : ''));
  return send(ctx.res, 200, { ok: true, user: { username: u.username, name: u.name, role: u.role } }, { 'Set-Cookie': out });
}

module.exports = { ensure, registerBegin, registerFinish, loginBegin, loginFinish, counterClone, counterUnsupported, RP_ID, ORIGIN, available, UNAVAILABLE_MSG };

// ---- wrappers للراوتر ----
async function clientError(ctx, D) {   // 2026-12-12: خطأ المتصفح يصل للسيرفر بدليل — لا تخمين
  const { send, readBody, req } = ctx;
  let b = {}; try { b = await readBody(req, 4000); } catch (e) { b = {}; }
  const stage = String((b && b.stage) || '').slice(0, 40), nm = String((b && b.name) || '').slice(0, 60);
  const msg = String((b && b.message) || '').slice(0, 200), ua = String(req.headers['user-agent'] || '').slice(0, 120);
  try { D.audit(String((b && b.username) || '-').slice(0, 40), 'webauthn_client_error', 'users', stage || '-', { stage, name: nm, msg, ua, ip: ipOf(ctx) }); } catch (e) {}
  return send(ctx.res, 200, { ok: true });
}

// UI-144: مسار تسجيل البصمة بيوصل من server.js من غير HttpErr في الـctx، فأي فشل تحقق كان بيرمي
// TypeError (HttpErr is not a constructor) ⇒ ٥٠٠ بدل ٤٠٠. بنحط بديل محلي بنفس الشكل لو مش موجود.
class DzHttpErr extends Error { constructor(status, message) { super(message); this.status = status; this.code = 'HTTP_' + status; } }
function withHttpErr(ctx) { if (typeof ctx.HttpErr !== 'function') ctx.HttpErr = DzHttpErr; return ctx; }
async function route(ctx) {
  withHttpErr(ctx);
  const { p, method, u } = ctx;
  if (p[0] !== 'webauthn' || method !== 'POST') return false;
  if (!available()) { ctx.send(ctx.res, 503, { error: UNAVAILABLE_MSG, error_en: 'Passkey verification is not enabled on this server.', code: 'WEBAUTHN_UNAVAILABLE' }); return true; }
  const act = String(p[1] || '');
  const D = require('./db');
  if (act === 'register-begin') { await registerBegin({ ...ctx, user: () => u }, D); return true; }
  if (act === 'register-finish') { await registerFinish({ ...ctx, user: () => u }, D); return true; }
  return false;
}

async function publicRoute(ctx) {
  withHttpErr(ctx);
  const { p, method, newSession } = ctx;
  if (p[0] !== 'webauthn' || method !== 'POST') return false;
  const act = String(p[1] || '');
  if (!available() && act !== 'client-error') { ctx.send(ctx.res, 503, { error: UNAVAILABLE_MSG, error_en: 'Passkey verification is not enabled on this server.', code: 'WEBAUTHN_UNAVAILABLE' }); return true; }
  const D = require('./db');
  if (act === 'client-error') { await clientError(ctx, D); return true; }
  if (act === 'login-begin') { await loginBegin(ctx, D); return true; }
  if (act === 'login-finish') { await loginFinish(ctx, D, newSession, process.env.COOKIE_SECURE !== '0'); return true; }
  return false;
}

module.exports.route = route;
module.exports.publicRoute = publicRoute;
