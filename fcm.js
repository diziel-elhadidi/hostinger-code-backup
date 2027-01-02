'use strict';
// إشعارات التطبيقات (Firebase Cloud Messaging — HTTP v1) من غير أي مكتبة خارجية.
//
// التفعيل بمتغيرين على السيرفر:
//   FCM_PROJECT = project id الخاص بـFirebase
//   FCM_SA_FILE  = مسار ملف service account JSON (يتحفظ بره public_html، صلاحية 600)
// إن نقص أي واحد منها، يصمت الموديول تمامًا ويبقى السيرفر عاملًا بالـWeb Push كما هو.
//
// التدفق: التطبيق بعد الدخول بيبعت التوكن على POST /api/notify/token، وبنخزنه في
// push_tokens. كل نداء notify() يرسل أيضًا على FCM لكل الأجهزة المسجلة لهؤلاء المستخدمين.
const crypto = require('node:crypto');
const fs = require('node:fs');
const D = require('./db');

const PROJECT = String(process.env.FCM_PROJECT || '').trim();
const SA_FILE = String(process.env.FCM_SA_FILE || '').trim();

let sa = null;
try {
  if (SA_FILE) sa = JSON.parse(fs.readFileSync(SA_FILE, 'utf8'));
} catch (e) {
  console.error('fcm: مفتاح الخدمة غير مقروء:', e.message);
  sa = null;
}
const enabled = !!(PROJECT && sa && sa.client_email && sa.private_key);
// FCM-OFF-REASON (٢ يناير ٢٠٢٧): التعطيل الصامت خلّى «صفر إشعارات على الموبايل» يفضل بلا سبب مكتوب.
//   السبب بيتطبع مرة واحدة عند الإقلاع، ومعاه المفتاح الناقص بالاسم — من غير أي قيمة سرية.
const offReason = enabled ? null
  : !PROJECT ? 'FCM_PROJECT مش مضبوط'
  : !SA_FILE ? 'FCM_SA_FILE مش مضبوط'
  : 'مفتاح الخدمة غير مقروء أو ناقص client_email/private_key';
if (!enabled) { try { console.warn('fcm: بث التطبيقات متوقف — ' + offReason); } catch (e) { } }

try {
  D.db.exec(`CREATE TABLE IF NOT EXISTS push_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, token TEXT UNIQUE NOT NULL, platform TEXT, ua TEXT, created_at TEXT, last_ok TEXT, last_err TEXT, fails INTEGER DEFAULT 0)`);
} catch (e) { console.error('fcm: إنشاء الجدول فشل:', e.message); }

// ---- توكن OAuth2 من مفتاح الخدمة (JWT RS256 → access token)، بنخزنه ساعة ----
let cache = { token: '', exp: 0 };
const b64u = (b) => Buffer.from(b).toString('base64url');

async function accessToken() {
  if (cache.token && Date.now() < cache.exp) return cache.token;
  const now = Math.floor(Date.now() / 1000);
  const aud = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64u(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud,
    iat: now,
    exp: now + 3600,
  }));
  const sig = crypto.createSign('RSA-SHA256').update(`${head}.${claims}`).sign(sa.private_key);
  const body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${b64u(sig)}` });
  const r = await fetch(aud, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('fcm oauth: ' + (j.error_description || j.error || r.status));
  cache = { token: j.access_token, exp: Date.now() + Math.max(60, (j.expires_in || 3600) - 120) * 1000 };
  return cache.token;
}

// ---- إرسال جهاز واحد ----
async function sendOne(token, msg) {
  const at = await accessToken();
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(PROJECT)}/messages:send`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + at, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: String(msg.title || '').slice(0, 90), body: String(msg.body || '').slice(0, 220) },
        data: { url: String(msg.url || '/').slice(0, 200), tag: String(msg.tag || '').slice(0, 60) },
        android: { priority: 'high', notification: { channel_id: 'diziel_push' } },
      },
    }),
    signal: AbortSignal.timeout(10000),
  });
  let j = null; try { j = await r.json(); } catch {}
  return { ok: r.ok, status: r.status, err: j && j.error };
}

// ---- واجهة الموديول ----
function valid(token) {
  const t = String(token || '').trim();
  return t.length >= 20 && t.length <= 4096 && !/\s/.test(t);
}

function save(userId, token, platform, ua) {
  if (!valid(token)) return false;
  D.db.prepare('INSERT INTO push_tokens(user_id,token,platform,ua,created_at,fails) VALUES(?,?,?,?,?,0) ON CONFLICT(token) DO UPDATE SET user_id=excluded.user_id, platform=excluded.platform, ua=excluded.ua, fails=0')
    .run(Number(userId), String(token).trim(), String(platform || '').slice(0, 20), String(ua || '').slice(0, 160), D.now());
  return true;
}

function remove(userId, token) {
  if (token) D.db.prepare('DELETE FROM push_tokens WHERE token=? AND user_id=?').run(String(token).trim(), Number(userId));
  else D.db.prepare('DELETE FROM push_tokens WHERE user_id=?').run(Number(userId));
  return true;
}

function count(userId) {
  try { return D.db.prepare('SELECT COUNT(*) c FROM push_tokens WHERE user_id=?').get(Number(userId)).c; } catch { return 0; }
}

// يرسل في الخلفية، وأي عطل لا يؤثر على العملية التي طلبت الإشعار.
function push(userIds, msg) {
  if (!enabled) return 0;
  const ids = [...new Set((userIds || []).map(Number).filter(Boolean))];
  if (!ids.length) return 0;
  let rows = [];
  try { rows = D.db.prepare(`SELECT id, token FROM push_tokens WHERE user_id IN (${ids.map(() => '?').join(',')})`).all(...ids); } catch { return 0; }
  if (!rows.length) return 0;
  setImmediate(async () => {
    for (const row of rows) {
      try {
        const r = await sendOne(row.token, msg);
        // FCM-DELIVERY-LOG: كل محاولة تتسجل في push_delivery (نفس جدول Web Push) — نجاح أو فشل بسبب.
        const _nid = (msg && msg.nid_map && msg.nid_map[row.user_id]) || (msg && msg.nid) || null;
        const _rec = (ok, err) => { try { D.db.prepare('INSERT INTO push_delivery(nid,sub_id,ok,err,at) VALUES(?,?,?,?,?)').run(_nid, null, ok ? 1 : 0, err ? String(err).slice(0, 80) : null, D.now()); } catch (e) { } };
        if (r.ok) { D.db.prepare('UPDATE push_tokens SET last_ok=?, fails=0 WHERE id=?').run(D.now(), row.id); _rec(true, null); continue; }
        const code = r.err && r.err.status;
        const dead = r.status === 404 || (r.status === 400 && code === 'INVALID_ARGUMENT' && /token/i.test(JSON.stringify(r.err || {})));
        if (dead) { D.db.prepare('DELETE FROM push_tokens WHERE id=?').run(row.id); _rec(false, 'dead-token'); continue; }
        D.db.prepare('UPDATE push_tokens SET fails=fails+1, last_err=? WHERE id=?').run(String(code || r.status).slice(0, 60), row.id);
        _rec(false, String(code || r.status).slice(0, 40));
        D.db.prepare('DELETE FROM push_tokens WHERE id=? AND fails>=25').run(row.id);
      } catch (e) {
        try { D.db.prepare('UPDATE push_tokens SET fails=fails+1, last_err=? WHERE id=?').run(String(e && e.message || e).slice(0, 60), row.id); } catch {}
      }
    }
  });
  return rows.length;
}

module.exports = { enabled, project: PROJECT, offReason, valid, save, remove, count, push };
