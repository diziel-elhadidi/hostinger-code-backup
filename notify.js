'use strict';
// الإشعارات: مركز إشعارات داخل كل تطبيق (موظفين / عميل / مورد) + إشعارات الموبايل (Web Push) من غير أي مكتبات خارجية.
//   كل إشعار يُسجل في جدول notifications للمستخدم، ويُرسَل أيضًا لكل جهاز فعّل عليه إشعارات الموبايل (push_subs).
//   التشفير حسب المعيار (RFC 8291 aes128gcm) والتوقيع VAPID (RFC 8292). المفاتيح بتتولد مرة واحدة وتتخزن في push_keys ولا تخرج من السيرفر.
//   GET  /api/notify            آخر الإشعارات + عدد غير المقروء + المفتاح العام للاشتراك
//   GET  /api/notify/count      عدد غير المقروء
//   POST /api/notify/read       { all:true } أو { id }
//   POST /api/notify/subscribe  { endpoint, keys:{ p256dh, auth } }     POST /api/notify/unsubscribe { endpoint }
//   POST /api/notify/test       إشعار تجربة لنفس المستخدم
const crypto = require('node:crypto'); const D = require('./db');
const FCM = require('./fcm');
// تفضيلات الإشعارات لكل نوع حدث (تليجرام 67758968): المستخدم يقدر يقفل نوع كامل؛ الافتراضي مفعّل.
const EVENTS = [
  { key: 'offers', label: 'عروض الأسعار والتفاوض', note: 'عرض جديد، تأكيد المورد، اعتذار المورد، انتهاء ميعاد التأكيد' },
  { key: 'trip', label: 'تحديثات الرحلات والعطلات', note: 'تغيير حالة الرحلة والعطلات التي تحتاج موافقتك' },
  { key: 'billing', label: 'الفواتير والمستحقات', note: 'فاتورة إيجار جديدة أو مستند تحصيل' },
  { key: 'account', label: 'أمان الحساب', note: 'تنبيهات الدخول وكلمة السر' },
  // UJ-NOTIF-11.5 (٢٨ ديسمبر ٢٠٢٦ — أمر main): نوع مستقل — تفضيلاته لوحده، ما يتقفلش مع الرحلات
  { key: 'weather', label: 'تحذيرات الطقس', note: 'رياح شديدة أو أمطار أو حرارة/برودة تعدّي العتبات على نقلة لك' }
];
function prefTable() { D.db.prepare('CREATE TABLE IF NOT EXISTS notif_prefs (user_id INTEGER NOT NULL, type TEXT NOT NULL, on_ INTEGER NOT NULL DEFAULT 1, updated_at TEXT, PRIMARY KEY(user_id,type))').run(); }
function prefsOf(uid) { try { prefTable(); const m = {}; for (const r of D.db.prepare('SELECT type,on_ FROM notif_prefs WHERE user_id=?').all(uid)) m[r.type] = !!r.on_; return m; } catch (e) { return {}; } }
function setPref(uid, type, on) { prefTable(); D.db.prepare('INSERT INTO notif_prefs(user_id,type,on_,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id,type) DO UPDATE SET on_=excluded.on_, updated_at=excluded.updated_at').run(uid, String(type).slice(0,20), on ? 1 : 0, D.now()); }
function allowed(uid, type) { if (!type) return true; try { const r = D.db.prepare('SELECT on_ FROM notif_prefs WHERE user_id=? AND type=?').get(uid, type); return r ? !!r.on_ : true; } catch (e) { return true; } }   // لا تفضيل = مفعّل
   //    إشعارات التطبيقات؛ يصمت إن لم توجد إعدادات
// قرار Main 01:12 (65789480): أعمدة نوع الإشعار والمرجع + فهرس على غير المقروء (إضافة آمنة، لا ترحيل)
try { D.db.exec('CREATE INDEX IF NOT EXISTS notifications_u_read ON notifications(user_id, read_at)'); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { } }
for (const _c of ['kind', 'ref_type', 'ref_code']) { try { const _has = D.db.prepare("SELECT 1 FROM pragma_table_info('notifications') WHERE name=?").get(_c); if (!_has) D.db.exec('ALTER TABLE notifications ADD COLUMN ' + _c + ' TEXT'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'notify.js:26' }); } catch (x) { } } }   // INFRA-MIGRATE-NOTIF (2026-12-22): فحص PRAGMA قبل ALTER — مفيش «duplicate column name» في اللوج
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|web\.push\.apple\.com|push\.apple\.com|notify\.windows\.com)$/i;   // السيرفر لا يبعت إلا لخدمات الإشعارات المعروفة
const TEST_HOST = process.env.PUSH_ALLOW_HOST || '';             // للاختبار المحلي فقط
const CONTACT = process.env.PUSH_CONTACT || 'https://diziel.app';
const b64u = (b) => Buffer.from(b).toString('base64url'); const unb = (s) => Buffer.from(String(s || ''), 'base64url');
const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();

function keys() {
  let r = D.db.prepare('SELECT * FROM push_keys WHERE id=1').get();
  if (!r) { const kp = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }); const jwk = kp.privateKey.export({ format: 'jwk' }); D.db.prepare('INSERT INTO push_keys(id,public,private,created_at) VALUES(1,?,?,?)').run(b64u(Buffer.concat([Buffer.from([4]), unb(jwk.x), unb(jwk.y)])), JSON.stringify(jwk), D.now()); r = D.db.prepare('SELECT * FROM push_keys WHERE id=1').get(); }
  return { public: r.public, jwk: JSON.parse(r.private) };
}
function vapid(aud) { const k = keys(); const input = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: CONTACT }));
  const sig = crypto.sign('sha256', Buffer.from(input), { key: crypto.createPrivateKey({ key: k.jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }); return `vapid t=${input}.${b64u(sig)}, k=${k.public}`; }
// RFC 8291: المحتوى بيتشفّر بمفتاح مشتق من مفتاح الجهاز (p256dh) وسرّه (auth)، فخدمة الإشعارات نفسها ما تقدرش تقراه
function encrypt(payload, p256dh, auth) {
  const ua = unb(p256dh), secret = unb(auth); const ecdh = crypto.createECDH('prime256v1'); const as = ecdh.generateKeys(); const shared = ecdh.computeSecret(ua);
  const ikm = hmac(hmac(secret, shared), Buffer.concat([Buffer.from('WebPush: info\0'), ua, as, Buffer.from([1])])); const salt = crypto.randomBytes(16); const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'latin1')).subarray(0, 16), nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'latin1')).subarray(0, 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce); const ct = Buffer.concat([c.update(Buffer.concat([payload, Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21); salt.copy(head, 0); head.writeUInt32BE(4096, 16); head[20] = as.length; return Buffer.concat([head, as, ct]);
}
// ================= NT-03 / NT-04 / NT-07: سياسة الإشعار =================
// كل الأرقام والمواعيد من الإعدادات — مفيش ساعة أو مدة مكتوبة في الكود.
//   settings.notif_priority = { "<نوع الإشعار>": "urgent" | "normal" | "low" }   (نوع = n.type أو n.kind)
//   settings.notif_quiet    = { from: "HH:MM", to: "HH:MM", tz: "Africa/Cairo" }  (فاضي = مفيش مواعيد صمت)
//   settings.notif_whatsapp = { enabled: true, provider: "...", endpoint: "...", token: "...", sender: "..." }
const PRIORITIES = ['urgent', 'normal', 'low'];
function notifPolicy() {
  let st = {}; try { st = D.getSettings() || {}; } catch (e) { st = {}; }
  const pr = st.notif_priority && typeof st.notif_priority === 'object' ? st.notif_priority : {};
  const q = st.notif_quiet && typeof st.notif_quiet === 'object' ? st.notif_quiet : {};
  const wa = st.notif_whatsapp && typeof st.notif_whatsapp === 'object' ? st.notif_whatsapp : {};
  const hhmm = (v) => { const m = String(v == null ? '' : v).match(/^(\d{1,2}):(\d{2})$/); if (!m) return null; const h = +m[1], mi = +m[2]; return (h >= 0 && h < 24 && mi >= 0 && mi < 60) ? h * 60 + mi : null; };
  return {
    priorities: pr,
    quiet: { from: hhmm(q.from), to: hhmm(q.to), tz: String(q.tz || 'Africa/Cairo') },
    whatsapp: { enabled: wa.enabled === true, provider: wa.provider || null, endpoint: wa.endpoint || null, sender: wa.sender || null },
  };
}
// بادئة الـtag: أطول مفتاح مضبوط في الإعدادات يطابق أول الـtag ويكون بعده فاصل (- _ : | / أو مسافة).
// أطول مفتاح بيكسب، عشان «doc_expiry» ما تتاكلش بـ«doc».
function tagKey(tag, P) {
  const t = String(tag || '').trim();
  if (!t) return null;
  let best = null;
  for (const k of Object.keys(P || {})) {
    const kk = String(k || '').trim();
    if (!kk || kk.length > t.length) continue;
    if (t.slice(0, kk.length) !== kk) continue;
    const next = t.charAt(kk.length);
    if (next && !/[-_:|/\s]/.test(next)) continue;
    if (!best || kk.length > best.length) best = kk;
  }
  return best;
}
// UJ-NT-03-F1: مفتاح احتياطي من مسار الرابط — كل إشعار له مفتاح حتى لو النوع مش مضبوط في الإعدادات
//   '/staff/#/tasks' → tasks · '/driver/' → driver · '/client/#/shipment/OP-1' → shipment
function urlPathKey(u) {
  const s = String(u || '');
  const m = s.match(/#\/([a-zA-Z0-9_-]+)/) || s.match(/^\/([a-zA-Z0-9_-]+)/);
  return m ? m[1].toLowerCase() : null;
}
// سلسلة الأولوية (UJ-NT-03) — بتقف عند أول مفتاح موجود، ومابتجمعش:
//   n.priority → settings.notif_priority[type] → [kind] → بادئة tag → [ref_type] → النوع المستنتج من url → «عادي»
// كل المفاتيح من الإعدادات؛ مفيش نوع ولا أولوية مكتوبة في الكود.
function resolvePriority(n, pol) {
  // UJ-NOTIF-SOS (قرار 2026-12-22): الاستغاثة أعلى أولوية دايمًا — مفيش إعداد يخفّضها
  //   ومفيش مواعيد صمت تحبسها. إشعار استغاثة محبوس لآخر الليل = عديم الفايدة.
  const _sk = String((n && (n.kind || n.type)) || '').toLowerCase();
  if (_sk === 'sos') return { priority: 'urgent', key: 'sos', via: 'type' };
  const P = (pol || notifPolicy()).priorities || {};
  const val = (k) => { const v = String(P[String(k == null ? '' : k)] || '').toLowerCase(); return PRIORITIES.includes(v) ? v : null; };
  const asked = String((n && n.priority) || '').toLowerCase();
  if (PRIORITIES.includes(asked)) return { priority: asked, key: 'priority', via: 'explicit' };
  const t = val(n && n.type); if (t) return { priority: t, key: String(n.type), via: 'type' };
  const k = val(n && n.kind); if (k) return { priority: k, key: String(n.kind), via: 'kind' };
  const tk = tagKey(n && n.tag, P);
  if (tk) return { priority: val(tk), key: tk, via: 'tag' };
  const rt = val(n && n.ref_type); if (rt) return { priority: rt, key: String(n.ref_type), via: 'ref_type' };
  let ut = null; try { ut = typeFromUrl(n && n.url); } catch (e) { ut = null; }
  const uv = val(ut); if (uv) return { priority: uv, key: String(ut), via: 'url' };
  const pk = urlPathKey(n && n.url); if (pk) return { priority: val(pk) || 'normal', key: pk, via: 'url_path' };   // UJ-NT-03-F1: مفيش إشعار بلا مفتاح
  return { priority: 'normal', key: 'other', via: 'default' };
}
function priorityOf(n, pol) { return resolvePriority(n, pol).priority; }
// نقطة القراءة: المفاتيح اللي ظهرت فعلًا في آخر إشعارات — عشان محمد يحدد الأولوية لأنواع حقيقية.
// بترجّع لكل مفتاح: عدده، ومن أنهي خطوة اتقرا، وهل ليه أولوية مضبوطة ولا لسه.
function recentKeys(limit) {
  ensurePolicyCols();
  const pol = notifPolicy();
  const P = pol.priorities || {};
  const rows = D.db.prepare('SELECT id,title,tag,kind,ref_type,url,priority FROM notifications ORDER BY id DESC LIMIT ?').all(+limit > 0 ? +limit : 300);
  const map = new Map();
  let withKey = 0, unkeyed = 0;
  for (const r of rows) {
    const res = resolvePriority(Object.assign({}, r, { priority: null }), pol);   // المفتاح من الإشارات نفسها مش من الأولوية المخزّنة
    if (res.key == null) { unkeyed++; continue; }
    withKey++;
    const k = res.key + '|' + res.via;
    if (!map.has(k)) map.set(k, { key: res.key, via: res.via, count: 0, priority: res.priority, configured: true, sample_tag: r.tag || null, sample_title: String(r.title || '').slice(0, 60) });
    const g = map.get(k);
    g.count++;
    const _cfg = !!(P && Object.prototype.hasOwnProperty.call(P, String(res.key)));   // المفتاح مضبوط في settings.notif_priority؟
    if (!_cfg) g.configured = false;   // url_path/default = مفتاح ظاهر لكنه محتاج ضبط في الإعدادات
  }
  const keys = [...map.values()].sort((a, b) => b.count - a.count);
  return { scanned: rows.length, resolved: withKey, unkeyed, keys,
    without_priority: keys.filter((x) => !x.configured).map((x) => ({ key: x.key, via: x.via, count: x.count, sample_title: x.sample_title })),
    note: 'المفاتيح دي من إشعارات فعلية اتبعتت. ضيف أي مفتاح منها في settings.notif_priority عشان ياخد أولوية (urgent / normal / low).' };
}
// UJ-NT-01 / UJ-NT-03 / UJ-NT-04 / UJ-NT-07: تنضيف والتحقق من تعديل سياسة الإشعارات الجاي من PUT /api/settings.
//   بترجّع { ok, patch, error } — patch فيه المفاتيح اللي اتحققت بس (مفيش أي كتابة هنا).
//   القاعدة: كل مفتاح إما يتحفظ كامل صح أو العملية كلها تترفض برسالة — مفيش حفظ نصّي.
function validatePolicyPatch(b) {
  const src = b || {};
  const patch = {};
  const err = (m) => ({ ok: false, patch: {}, error: m });
  if ('notif_priority' in src) {
    const raw = src.notif_priority;
    if (raw != null && (typeof raw !== 'object' || Array.isArray(raw))) return err('أولويات الإشعار: {نوع الإشعار: urgent|normal|low} — مفيش أي حاجة اتغيرت.');
    const next = {};
    for (const k of Object.keys(raw || {})) {
      const kk = String(k == null ? '' : k).trim().slice(0, 40); if (!kk) continue;
      const vv = String(raw[k] == null ? '' : raw[k]).trim().toLowerCase();
      if (!PRIORITIES.includes(vv)) return err('أولوية غير معروفة للمفتاح «' + kk + '»: ' + vv + ' — المسموح urgent أو normal أو low. مفيش أي حاجة اتغيرت.');
      next[kk] = vv;
    }
    patch.notif_priority = next;
  }
  if ('notif_quiet' in src) {
    const raw = src.notif_quiet;
    if (raw != null && (typeof raw !== 'object' || Array.isArray(raw))) return err('مواعيد الصمت: {from:"HH:MM", to:"HH:MM", tz:"Africa/Cairo"} — مفيش أي حاجة اتغيرت.');
    const r = raw || {};
    const hhmm = (v) => { const t = String(v == null ? '' : v).trim(); if (!t) return ''; const m = t.match(/^(\d{1,2}):(\d{2})$/); if (!m) return null; const h = +m[1], mi = +m[2]; return (h >= 0 && h < 24 && mi >= 0 && mi < 60) ? (String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0')) : null; };
    const from = hhmm(r.from), to = hhmm(r.to);
    if (from === null || to === null) return err('مواعيد الصمت: الساعة بصيغة 24 ساعة HH:MM (مثال 23:00). مفيش أي حاجة اتغيرت.');
    if ((from === '') !== (to === '')) return err('مواعيد الصمت: لازم «من» و«إلى» الاتنين، أو الاتنين فاضيين عشان تقفل الميزة.');
    if (from && from === to) return err('مواعيد الصمت: «من» و«إلى» مش ممكن يكونوا نفس الوقت.');
    const tz = String(r.tz == null ? ((D.getSettings() || {}).notif_quiet || {}).tz || 'Africa/Cairo' : r.tz).trim().slice(0, 60) || 'Africa/Cairo';
    let tzOk = true; try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }).format(new Date()); } catch (e) { tzOk = false; }
    if (!tzOk) return err('التوقيت «' + tz + '» غير معروف — اكتبه زي Africa/Cairo. مفيش أي حاجة اتغيرت.');
    patch.notif_quiet = from ? { from, to, tz } : {};
  }
  if ('notif_whatsapp' in src) {
    const raw = src.notif_whatsapp;
    if (raw != null && (typeof raw !== 'object' || Array.isArray(raw))) return err('إشعارات واتساب: {enabled, provider, endpoint, sender} — مفيش أي حاجة اتغيرت.');
    const r = raw || {};
    const on = r.enabled === true || r.enabled === 1 || ['1', 'true', 'on', 'yes'].includes(String(r.enabled == null ? '' : r.enabled).trim().toLowerCase());
    const endpoint = String(r.endpoint == null ? '' : r.endpoint).trim().slice(0, 300);
    if (on && !endpoint) return err('إشعارات واتساب: endpoint مطلوب قبل التفعيل — مفيش أي حاجة اتغيرت.');
    if (endpoint && !/^https:\/\/[^\s]+$/i.test(endpoint)) return err('إشعارات واتساب: endpoint لازم يكون https.');
    const provider = String(r.provider == null ? '' : r.provider).trim().toLowerCase().slice(0, 30) || null;
    if (provider && !['meta', 'generic'].includes(provider)) return err('إشعارات واتساب: provider المسموح meta أو generic.');
    const sender = String(r.sender == null ? '' : r.sender).replace(/[^\d+]/g, '').slice(0, 20) || null;
    const cur = (D.getSettings() || {}).notif_whatsapp || {};
    patch.notif_whatsapp = { enabled: on, provider: provider || cur.provider || null, endpoint: endpoint || null, sender: sender || cur.sender || null };
    if ('token' in r) { const tk = String(r.token == null ? '' : r.token).trim(); if (tk) patch.wa_token = tk; }
  }
  return { ok: true, patch };
}
// دقايق اليوم في التوقيت المطلوب (بدون أي مكتبة خارجية)
function minutesInTz(tz, at) {
  try {
    const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(at || new Date());
    const m = f.match(/^(\d{1,2}):(\d{2})$/); return m ? (+m[1]) * 60 + (+m[2]) : null;
  } catch (e) { return null; }
}
// جوه مواعيد الصمت؟ (يدعم النافذة اللي بتعدي نص الليل)
function inQuiet(quiet, at) {
  if (!quiet || quiet.from == null || quiet.to == null || quiet.from === quiet.to) return false;
  const now = minutesInTz(quiet.tz, at); if (now == null) return false;
  return quiet.from < quiet.to ? (now >= quiet.from && now < quiet.to) : (now >= quiet.from || now < quiet.to);
}
// آخر لحظة في نافذة الصمت (ISO) — الإشعار بيتحبس لحد ما تنتهي
function quietEndsAt(quiet, at) {
  const base = at || new Date(); const now = minutesInTz(quiet.tz, base); if (now == null) return null;
  const mins = quiet.from < quiet.to ? (quiet.to - now) : (now >= quiet.from ? (1440 - now + quiet.to) : (quiet.to - now));
  return new Date(base.getTime() + Math.max(0, mins) * 60000).toISOString();
}
function ensurePolicyCols() {
  try {
    const cols = D.db.prepare('PRAGMA table_info(notifications)').all().map((r) => r.name);
    if (cols.indexOf('priority') < 0) D.db.exec('ALTER TABLE notifications ADD COLUMN priority TEXT');
    if (cols.indexOf('hold_until') < 0) D.db.exec('ALTER TABLE notifications ADD COLUMN hold_until TEXT');
  } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }
  try { D.db.exec('CREATE TABLE IF NOT EXISTS notif_wa_outbox(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, phone TEXT, title TEXT, body TEXT, url TEXT, tag TEXT, priority TEXT, status TEXT NOT NULL DEFAULT \'pending\', tries INTEGER NOT NULL DEFAULT 0, last_err TEXT, at TEXT, sent_at TEXT)'); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }
  try { D.db.exec('CREATE INDEX IF NOT EXISTS notif_wa_status ON notif_wa_outbox(status)'); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }
  // UJ-PUSH-01/02: طابور إعادة محاولة للـpush + سجل تسليم — الإشعار اللي بيتبعت ومبيوصلش
  //   أسوأ من اللي مبيتبعتش، لأن محدش بيدوّر عليه. كل محاولة بتتسجل، والفاشلة بتتعاد بتباعد.
  try { D.db.exec('CREATE TABLE IF NOT EXISTS push_retry(id INTEGER PRIMARY KEY AUTOINCREMENT, sub_id INTEGER NOT NULL, payload TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, next_at TEXT NOT NULL, last_err TEXT, created_at TEXT)'); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { } }
  try { D.db.exec('CREATE TABLE IF NOT EXISTS push_delivery(id INTEGER PRIMARY KEY AUTOINCREMENT, nid INTEGER, sub_id INTEGER, ok INTEGER NOT NULL, err TEXT, at TEXT)'); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { } }
  try { const oc = D.db.prepare('PRAGMA table_info(notif_wa_outbox)').all().map((r) => r.name); if (oc.indexOf('party_code') < 0) D.db.exec('ALTER TABLE notif_wa_outbox ADD COLUMN party_code TEXT'); } catch (e) { console.error('policy outbox col:', e && e.message); }   // PRICE-11: رسالة لطرف مش مستخدم
}
// NT-07: طابور واتساب. الإرسال الفعلي بس لما مزوّد مضبوط في الإعدادات — مفيش توكن ولا رقم مكتوب في الكود.
function waEnqueue(id, payload, pol) {
  const W = (pol || notifPolicy()).whatsapp;
  if (!W.enabled) return 0;
  try {
    const u = D.db.prepare('SELECT id, phone, username FROM users WHERE id=?').get(+id);
    const phone = String((u && (u.phone || (/^\+?\d{8,15}$/.test(String(u.username || '')) ? u.username : ''))) || '').replace(/[^\d+]/g, '');
    if (!phone) return 0;
    D.db.prepare('INSERT INTO notif_wa_outbox(user_id,phone,title,body,url,tag,priority,status,at) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(+id, phone, String(payload.title || '').slice(0, 90), String(payload.body || '').slice(0, 220), payload.url || '/', payload.tag || null, payload.priority || 'normal', W.provider && W.endpoint ? 'pending' : 'no_provider', D.now());
    return 1;
  } catch (e) { return 0; }
}
// PRICE-11: رسالة لرقم مش تابع لمستخدم (وكيل/مالك) — نفس الطابور، صف من غير user_id.
// الإرسال الفعلي برضه من waFlush: طابور واحد بس في النظام.
function waEnqueuePhone(phone, payload, pol, partyCode) {
  ensurePolicyCols();
  const W = (pol || notifPolicy()).whatsapp;
  const num = String(phone || '').replace(/[^\d+]/g, '');
  if (!num) return 0;
  try {
    const ins = D.db.prepare('INSERT INTO notif_wa_outbox(user_id,phone,title,body,url,tag,priority,status,at,party_code) VALUES(NULL,?,?,?,?,?,?,?,?,?)')
      .run(num, String(payload.title || '').slice(0, 90), String(payload.body || '').slice(0, 220), payload.url || '/', payload.tag || null, payload.priority || 'normal', W.enabled && W.provider && W.endpoint ? 'pending' : 'no_provider', D.now(), partyCode || null);
    return Number(ins.lastInsertRowid);
  } catch (e) { console.error('policy wa phone:', e && e.message); return 0; }
}

// إرسال الطابور: مزوّد HTTP عام (Meta Cloud API أو أي مزوّد بنفس الشكل) — الشكل من الإعدادات
async function waFlush(limit) {
  ensurePolicyCols();
  const pol = notifPolicy(); const W = pol.whatsapp;
  if (!W.enabled) return { sent: 0, skipped: 'disabled' };
  if (!W.provider || !W.endpoint) return { sent: 0, skipped: 'no_provider' };
  const rows = D.db.prepare("SELECT * FROM notif_wa_outbox WHERE status IN ('pending','retry') ORDER BY id LIMIT ?").all(+limit > 0 ? +limit : 25);
  let sent = 0;
  for (const r of rows) {
    try {
      const body = W.provider === 'meta'
        ? { messaging_product: 'whatsapp', to: r.phone, type: 'text', text: { body: (r.title ? r.title + '\n' : '') + r.body } }
        : { to: r.phone, sender: W.sender || null, title: r.title, body: r.body, url: r.url, tag: r.tag };
      let _tok = W.token || null;
      try { _tok = require('./secrets').get('NOTIF_WA_TOKEN', { actor: 'notify', why: 'wa_flush' }) || _tok; } catch (e) { _tok = W.token || null; }   // UJ-NT-07: التوكن من الخزنة المشفّرة، مش من الإعدادات
      const res2 = await fetch(W.endpoint, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, _tok ? { Authorization: 'Bearer ' + _tok } : {}), body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
      if (res2.status >= 200 && res2.status < 300) { D.db.prepare("UPDATE notif_wa_outbox SET status='sent', sent_at=?, tries=tries+1, last_err=NULL WHERE id=?").run(D.now(), r.id); sent++; }
      else { D.db.prepare("UPDATE notif_wa_outbox SET status='retry', tries=tries+1, last_err=? WHERE id=?").run(String(res2.status), r.id); }
    } catch (e) { try { D.db.prepare("UPDATE notif_wa_outbox SET status='retry', tries=tries+1, last_err=? WHERE id=?").run(String((e && e.message) || e).slice(0, 120), r.id); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }
  }
  return { sent, pending: rows.length - sent };
}
// إطلاق الإشعارات المحبوسة في مواعيد الصمت
function releaseHeld(limit) {
  ensurePolicyCols();
  const now = D.now();
  let rows = [];
  try { rows = D.db.prepare('SELECT * FROM notifications WHERE hold_until IS NOT NULL AND hold_until<=? ORDER BY id LIMIT ?').all(now, +limit > 0 ? +limit : 100); } catch (e) { return { released: 0 }; }
  if (!rows.length) return { released: 0 };
  const pol = notifPolicy();
  let n = 0;
  for (const r of rows) {
    try {
      D.db.prepare('UPDATE notifications SET hold_until=NULL WHERE id=?').run(r.id);
      const payload = { title: r.title, body: r.body, title_en: r.title_en || null, body_en: r.body_en || null, url: r.url || '/', tag: r.tag, type: r.ref_type || null, code: r.ref_code || null, kind: r.kind || null, at: r.at, priority: r.priority || 'normal' };
      const subs = D.db.prepare('SELECT * FROM push_subs WHERE user_id=?').all(r.user_id);
      for (const sb of subs) push(sb, payload).catch(() => { });
      try { FCM.push([r.user_id], payload); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }
      waEnqueue(r.user_id, payload, pol);
      n++;
    } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }
  }
  return { released: n };
}

// مؤقّت السياسة: كل شوية بيفتح الإشعارات اللي انتهت نافذة صمتها، وبيحاول يبعت طابور واتساب لو مزوّد مضبوط.
// (المدة تشغيلية مش قاعدة عمل — وقاعدة NT-04 نفسها كلها من الإعدادات.)
let _policyTimer = null;
function startPolicyTimer() {
  if (_policyTimer) return _policyTimer;
  const run = () => {
    try { releaseHeld(); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }
    try { retryPush().catch(() => { }); } catch (e) { }
    try { const P = notifPolicy(); if (P.whatsapp.enabled && P.whatsapp.endpoint) waFlush().catch(() => { }); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }
  };
  _policyTimer = setInterval(run, 5 * 60 * 1000);
  if (_policyTimer.unref) _policyTimer.unref();
  return _policyTimer;
}
try { startPolicyTimer(); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }

// UJ-PUSH-02: سجل تسليم لكل محاولة — بنعرف إن الإشعار وصل ولا لأ، وامتى، وبأي خطأ.
function delivery(sub, data, ok, err) {
  try { ensurePolicyCols(); D.db.prepare('INSERT INTO push_delivery(nid,sub_id,ok,err,at) VALUES(?,?,?,?,?)').run((data && data.nid) || null, sub && sub.id || null, ok ? 1 : 0, err ? String(err).slice(0, 80) : null, D.now()); } catch (e) { }
}
// UJ-PUSH-01: إعادة المحاولة — الفشل المؤقت (شبكة/٥٠٠/٤٢٩) بيتعاد بتباعد لحد ٥ محاولات،
//   والاشتراك اللي اتلغى (404/410) بيتشال من غير إعادة.
const PUSH_TRIES = 5;
function enqueueRetry(sub, data, err) {
  try {
    ensurePolicyCols();
    const dup = D.db.prepare('SELECT id FROM push_retry WHERE sub_id=? AND payload=? LIMIT 1').get(sub.id, JSON.stringify(data));
    if (dup) return false;
    const backoff = [60, 300, 900, 3600, 21600];   // دقيقة · ٥ د · ربع ساعة · ساعة · ٦ ساعات
    const next = new Date(Date.now() + backoff[0] * 1000).toISOString();
    D.db.prepare('INSERT INTO push_retry(sub_id,payload,tries,next_at,last_err,created_at) VALUES(?,?,?,?,?,?)').run(sub.id, JSON.stringify(data), 1, next, String(err || '').slice(0, 80), D.now());
    return true;
  } catch (e) { return false; }
}
async function retryPush(limit) {
  ensurePolicyCols();
  const now = new Date().toISOString();
  const rows = D.db.prepare('SELECT * FROM push_retry WHERE next_at<=? ORDER BY id LIMIT ?').all(now, +limit > 0 ? +limit : 20);
  let sent = 0, dropped = 0;
  for (const r of rows) {
    const sub = D.db.prepare('SELECT * FROM push_subs WHERE id=?').get(r.sub_id);
    if (!sub) { D.db.prepare('DELETE FROM push_retry WHERE id=?').run(r.id); dropped++; continue; }
    let data = null; try { data = JSON.parse(r.payload); } catch (e) { data = null; }
    if (!data) { D.db.prepare('DELETE FROM push_retry WHERE id=?').run(r.id); dropped++; continue; }
    const ok = await push(sub, data);
    if (ok) { D.db.prepare('DELETE FROM push_retry WHERE id=?').run(r.id); sent++; continue; }
    if (+r.tries >= PUSH_TRIES) { D.db.prepare('DELETE FROM push_retry WHERE id=?').run(r.id); dropped++; continue; }
    const backoff = [60, 300, 900, 3600, 21600];
    const next = new Date(Date.now() + (backoff[Math.min(+r.tries, backoff.length - 1)] || 300) * 1000).toISOString();
    D.db.prepare('UPDATE push_retry SET tries=tries+1, next_at=?, last_err=? WHERE id=?').run(next, String(sub.last_err || '').slice(0, 80), r.id);
  }
  return { ok: true, due: rows.length, sent, dropped };
}
function pushDeliveryStats(userId) {
  ensurePolicyCols();
  const r = D.db.prepare('SELECT SUM(CASE WHEN ok=1 THEN 1 ELSE 0 END) ok, SUM(CASE WHEN ok=0 THEN 1 ELSE 0 END) fail FROM push_delivery WHERE sub_id IN (SELECT id FROM push_subs WHERE user_id=?)').get(userId);
  const q = D.db.prepare('SELECT COUNT(*) n FROM push_retry WHERE sub_id IN (SELECT id FROM push_subs WHERE user_id=?)').get(userId);
  return { ok: (r && r.ok) || 0, fail: (r && r.fail) || 0, queued: q ? q.n : 0 };
}
function endpointOk(ep) { let u; try { u = new URL(ep); } catch { return null; } if (TEST_HOST && u.hostname === TEST_HOST) return u; if (u.protocol !== 'https:' || !PUSH_HOSTS.test(u.hostname)) return null; return u; }
async function push(sub, data) {
  const u = endpointOk(sub.endpoint); if (!u) { D.db.prepare('DELETE FROM push_subs WHERE id=?').run(sub.id); return false; }
  try { const body = encrypt(Buffer.from(JSON.stringify(data)), sub.p256dh, sub.auth);
    const r = await fetch(sub.endpoint, { method: 'POST', headers: { TTL: '86400', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: vapid(u.origin) }, body, signal: AbortSignal.timeout(10000) });
    if (r.status === 404 || r.status === 410) { D.db.prepare('DELETE FROM push_subs WHERE id=?').run(sub.id); delivery(sub, data, false, 'gone'); return false; }                 // الجهاز لغى الاشتراك
    if (r.status >= 200 && r.status < 300) { D.db.prepare('UPDATE push_subs SET last_ok=?, fails=0 WHERE id=?').run(D.now(), sub.id); delivery(sub, data, true, null); return true; }
    D.db.prepare('UPDATE push_subs SET fails=fails+1, last_err=? WHERE id=?').run(String(r.status), sub.id);
    delivery(sub, data, false, String(r.status)); enqueueRetry(sub, data, String(r.status));
  } catch (e) { try { D.db.prepare('UPDATE push_subs SET fails=fails+1, last_err=? WHERE id=?').run(String(e && e.message || e).slice(0, 120), sub.id); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { } } delivery(sub, data, false, String(e && e.message || e).slice(0, 80)); enqueueRetry(sub, data, String(e && e.message || e).slice(0, 80)); }
  try { D.db.prepare('DELETE FROM push_subs WHERE id=? AND fails>=25').run(sub.id); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { } }
  return false;
}

// 2026-12-15 (قرار محمد): كل إشعار يجب أن يكون معه نوع الكيان وكوده حتى يفتح الضغط عليه الشاشة الصحيحة.
const REF_TYPES = [[/\/operations?|\/trips?|\/tracking|\/opsboard/, 'trip'], [/\/requests?|\/offers|\/approvals/, 'order'], [/chat|messages|conversation/, 'chat'], [/contracts?/, 'contract'], [/documents?|\/docs|library|bol/, 'doc']];
function typeFromUrl(u) { const t = String(u || '').toLowerCase(); for (const [re, ty] of REF_TYPES) if (re.test(t)) return ty; return null; }
function codeFromTag(t) { const m = String(t || '').match(/(ORD|OP|OC|OCR|BOL|DZL)-[0-9]{4}-[0-9]{3,6}/i); return m ? m[0].toUpperCase() : null; }
function codeFromUrl(u) { const m = String(u || '').match(/(ORD|OP|OC|OCR|BOL|DZL)-[0-9]{4}-[0-9]{3,6}/i); return m ? m[0].toUpperCase() : null; }

// UJ-NOTIF-DEEP: هدف مفتوح لكل إشعار — الضغط على الإشعار لازم يفتح حاجة، مش يقف على '/'.
//   لو الإشعار له رابط حقيقي، هو الهدف. لو لأ، بنختار شاشة من نوع الكيان، وبنحط الكود لو الشاشة بتاخده.
//   آخر حل: مركز الإشعارات نفسه — أبدًا مفيش ضغطة على إشعار بتوصل لصفحة فاضية.
const OPEN_BY_TYPE = { trip: '/staff/#/operations', operations: '/staff/#/operations', order: '/staff/#/requests', requests: '/staff/#/requests', offers: '/staff/#/requests', approvals: '/staff/#/approvals', chat: '/chat.html', contract: '/staff/#/contracts', contracts: '/staff/#/contracts', doc: '/staff/#/documents', documents: '/staff/#/documents', account: '/staff/#/notifications', tasks: '/staff/#/tasks', incidents: '/staff/#/incidents', ledger: '/staff/#/ledger' };
const OPEN_TAKES_CODE = /\/#\/(operations|requests|shipment|incidents|contracts|documents|tasks)(\/|$)/;
function openTarget(n) {
  const url = String((n && n.url) || '').trim();
  const type = String((n && (n.ref_type || n.type)) || '').trim().toLowerCase();
  const code = String((n && (n.ref_code || n.code)) || '').trim();
  const deep = !!url && url !== '/' && url !== '#';
  let target = deep ? url : (OPEN_BY_TYPE[type] || '/#/notifications');
  if (code && !target.includes(code) && OPEN_TAKES_CODE.test(target)) target = target.replace(/\/$/, '') + '/' + encodeURIComponent(code);
  return { url: target, type: type || null, code: code || null, deep };
}
// يسجّل الإشعار لكل مستخدم ويبعته لأجهزته. الإرسال للأجهزة في الخلفية: أي عطل فيه ما يأثرش على العملية نفسها.
function _notify(userIds, n) {
  let ids = [...new Set((userIds || []).map(Number).filter(Boolean))];
  if (n && n.type) { const tp = String(n.type).slice(0, 20); ids = ids.filter(id => allowed(id, tp)); }   // تفضيلات الإشعارات: نوع مقفول = لا تسجيل ولا push
  // 2026-12-22 (قاعدة محمد): الطرف مش محدد = مفيش إرسال، وبنسجّل إنه اتخطى. الإشعار لطرف غلط
  //   مشكلة أكبر من الإشعار اللي مبيوصلش.
  if (!ids.length) { try { D.audit('system', 'notify_skipped_no_recipients', 'notifications', String((n && (n.tag || n.kind || n.type)) || '').slice(0, 60), { title: String((n && n.title) || '').slice(0, 80), kind: (n && n.kind) || null, type: (n && n.type) || null, url: String((n && n.url) || '').slice(0, 120) }); } catch (e) { } return 0; }
  const now = D.now();
  // 2026-12-15 (قرار محمد): كل إشعار عربي + إنجليزي. لو الطلب جاي بـAccept-Language: en بنبعت الإنجليزي في title/body.
  let title = String(n.title || '').slice(0, 90), body = String(n.body || '').slice(0, 220);
  // 2026-12-15 (عيب من شاشة الإشعارات): التنضيف مركزي — مفتاح داخلي يتحوّل نص مفهوم، كود عربية يتحوّل پليت،
  // والباقي يُزال. كل نص فيه مشكلة يُسجل في ops-data/notify-lint.log حتى نعرف من لا يزال يبني نصًا بكود.
  try {
    const T = require('./notifytext');
    const plateOf = (code) => { try { const t = D.db.prepare('SELECT head_plate FROM trucks WHERE code=?').get(String(code)); return (t && t.head_plate) || ''; } catch (e) { return ''; } };
    const _rawT = String(title), _rawB = String(body);
    title = T.sanitize(title, { plateOf }); body = T.sanitize(body, { plateOf });
    const pr = [...new Set(T.problems(_rawT).concat(T.problems(_rawB)))];
    if (pr.length) { try { require('fs').appendFileSync(require('path').join(D.DATA_DIR, 'notify-lint.log'), JSON.stringify({ at: now, problems: pr, kind: n.kind || null, url: String((n && n.url) || ''), users: ids.length, title: _rawT.slice(0, 120), body: _rawB.slice(0, 200) }) + '\n', { mode: 0o600 }); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } } }
  } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }

  ensurePolicyCols();
  const POL = notifPolicy();
  const priority = priorityOf(n, POL);
  const url = String(n.url || '/').slice(0, 200), tag = n.tag ? String(n.tag).slice(0, 60) : null;
  let titleEn = n.title_en ? String(n.title_en).slice(0, 90) : null, bodyEn = n.body_en ? String(n.body_en).slice(0, 220) : null;
  try { const T = require('./notifytext'); if (!titleEn) titleEn = T.en(title); if (!bodyEn) bodyEn = T.en(body); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }
  let _lang = 'ar'; try { _lang = (require('./db').reqCtx.getStore() || {}).lang || 'ar'; } catch (e) { _lang = 'ar'; }
  // 2026-12-21 (عيب على برود): كان بيحوّل النص للإنجليزي لو المُرسل واجهته إنجليزي، فيتخزن إنجليزي
  //   في حقل title ويستلمه عميل عربي. التخزين دايمًا عربي في title/body، والإنجليزي في *_en،
  //   والعميل يختار بلغته هو (_lang بتتبعت في الـpayload).
  const kind = n.kind ? String(n.kind).slice(0, 30) : null, rt = n.ref_type ? String(n.ref_type).slice(0, 30) : null, rc = n.ref_code ? String(n.ref_code).slice(0, 40) : null;
  try { const _c = D.db.prepare('PRAGMA table_info(notifications)').all().map((r) => r.name);
    if (_c.indexOf('title_en') < 0) D.db.exec("ALTER TABLE notifications ADD COLUMN title_en TEXT NOT NULL DEFAULT ''");
    if (_c.indexOf('body_en') < 0) D.db.exec("ALTER TABLE notifications ADD COLUMN body_en TEXT NOT NULL DEFAULT ''"); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }
  // NT-04: مواعيد الصمت — الإشعار بيتسجل فورًا (مايضيعش) وبس الإزعاج بيتأجل. المستعجل بيعدي.
  const held = priority !== 'urgent' && inQuiet(POL.quiet);
  const silent = !!(n && n.silent);   // 2026-12-21 (قرار محمد): تنبيهات المراقبة تتسجل في النظام بس — مفيش push ولا FCM ولا واتساب
  const holdUntil = held ? quietEndsAt(POL.quiet) : null;
  // 2026-12-21 (قرار main): منع تكرار مركزي — نفس tag لنفس المستخدم خلال ساعة = يتجاهل.
  //   مكانه هنا مش عند المُرسل: أي مسار بيبعت بـtag بياخد الحماية تلقائيًا.
  let _ids = ids;
  const _isSos = String(kind || n.type || '').toLowerCase() === 'sos';   // UJ-NOTIF-SOS: الاستغاثة ما بتتجمعش ولا بتتكتم
  if (tag && !_isSos) {
    const _cut = new Date(Date.now() - 3600 * 1000).toISOString();
    try {
      const _dup = D.db.prepare('SELECT 1 FROM notifications WHERE user_id=? AND tag=? AND at>? LIMIT 1');
      _ids = ids.filter((id) => !_dup.get(id, tag, _cut));
    } catch (e) { _ids = ids; }
    if (!_ids.length) {
      try { D.audit('system', 'notif_dup_suppressed', 'notifications', '', { tag, recipients: ids.length, title: title.slice(0, 80) }); } catch (e) {}
      return 0;
    }
  }
  const ins = D.db.prepare('INSERT INTO notifications(user_id,title,body,title_en,body_en,url,tag,at,kind,ref_type,ref_code,priority,hold_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const nidOf = {};   // UJ-NOTIF-DEEP: id الإشعار لكل مستخدم — الضغط عليه بيرجّعه للشاشة الصح
  for (const id of _ids) { const _r = ins.run(id, title, body, titleEn || '', bodyEn || '', url, tag, now, kind, rt, rc, priority, holdUntil); try { nidOf[id] = Number(_r.lastInsertRowid) || null; } catch (e) { nidOf[id] = null; } }
  const dtype = rt || typeFromUrl(url) || (kind || null);   // نوع الكيان: order/trip/chat/contract/doc
  const dcode = rc || codeFromTag(tag) || codeFromUrl(url) || null;   // كود الكيان: ORD-… / OP-… / OC-…
  //   التاريخ ISO في حقل مستقل — العميل هو من ينسّقه
  const open = openTarget({ url, ref_type: dtype, ref_code: dcode, kind });
  const payload = { title, body, title_en: titleEn || null, body_en: bodyEn || null, lang: _lang, url: open.url, tag, type: dtype, code: dcode, kind, at: now, priority, open };
  // المحبوس في مواعيد الصمت مايتدفعش على الأجهزة، ومايتبعتش واتساب، لحد ما النافذة تخلص (releaseHeld).
  const subs = (held || silent) ? [] : D.db.prepare(`SELECT * FROM push_subs WHERE user_id IN (${_ids.map(() => '?').join(',')})`).all(..._ids);
  if (subs.length) setImmediate(() => { for (const s of subs) push(s, Object.assign({}, payload, { nid: nidOf[s.user_id] || null })).catch(() => {}); });
  if (!held && !silent) { try { FCM.push(_ids, payload); } catch (e) { console.error('fcm push:', e && e.message); } }
  // NT-07: واتساب — طابور دائم؛ الإرسال الفعلي لما مزوّد يضبط في الإعدادات (مفيش توكن في الكود)
  try { if (POL.whatsapp.enabled && !held && !silent) for (const id of ids) waEnqueue(id, payload, POL); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }
  if (Math.random() < 0.05) try { D.db.prepare("DELETE FROM notifications WHERE at < ?").run(new Date(Date.now() - 90 * 864e5).toISOString()); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { } }   // الإشعارات الأقدم من 90 يوم
  return ids.length;
}
// المستلمون
const staffExact = (roles) => roles.length ? D.db.prepare(`SELECT id FROM users WHERE active=1 AND COALESCE(review_account,0)=0 AND role IN (${roles.map(() => '?').join(',')})`).all(...roles).map(r => r.id) : [];   // قرار Main (نقطة ٥): حسابات المراجعة ما تستقبلش إشعارات داخلية
const staff = (roles) => staffExact(require('./scope').rolesWithLeads(roles));   // دور القسم بيشمل مدير القسم
function party(code, perm) { if (!code) return []; const PT = require('./portal'); return D.db.prepare("SELECT * FROM users WHERE role='portal' AND active=1 AND party=?").all(code).filter(r => !perm || PT.permsOf(r)[perm]).map(r => r.id); }
// 2026-12-21 (أمر main): كل إشعار بيقع بيتسجل في notifyfail (وحدة/مرجع/عدد مستلمين/سبب) — مفيش سكوت.
// الإشعار لسه مايوقّعش العملية اللي طلبته، بس الفشل بقى له أثر مقروء بدل ما يضيع في catch فاضي.
// 2026-12-21 (قرار محمد — أمر main): إشعارات الصفوف التجريبية ممنوعة توصل لجهاز حد.
//   العلامة الصريحة على السجل: notes = MARK بتاع demo.js (بيتكتب على كل صف الزرع).
//   فلاج is_test مش موثوق لوحده، فمش بنعتمد عليه هنا.
const DEMO_MARK = 'تجريبي — بيانات عرض ديزل';
const DEMO_TABLES = ['operations', 'offers', 'parties', 'trucks', 'trailers', 'drivers', 'ledger'];
function isDemoNotification(n) {
  if (!n) return false;
  if (n.demo === true || require('./db').isTestVal(n.is_test)) return true;
  const codes = new Set();
  const add = (v) => { const t = String(v || '').toUpperCase(); const m = t.match(/(ORD|OP|OC|OCR|BOL|DZL|TR|TL|DR|PT)-[0-9A-Z-]{3,}/g); if (m) m.forEach((x) => codes.add(x)); };
  add(n.tag); add(n.url); add(n.ref_code); add(n.ref);
  if (!codes.size) return false;
  for (const c of codes) for (const t of DEMO_TABLES) {
    try { if (D.db.prepare('SELECT 1 FROM "' + t + '" WHERE code=? AND notes=? LIMIT 1').get(c, DEMO_MARK)) return true; } catch (e) { }
  }
  return false;
}
function notify(userIds, n) {
  if (isDemoNotification(n)) {
    try { D.audit('system', 'notif_demo_suppressed', 'notifications', '', { tag: (n && n.tag) || null, url: (n && n.url) || null, title: (n && n.title) || null, recipients: Array.isArray(userIds) ? userIds.length : 0 }); } catch (e) { }
    return 0;
  }
  try { return _notify(userIds, n); }
  catch (e) {
    try { require('./notifyfail').record({ module: 'notify', ref: (n && n.tag) || (n && n.url) || '', recipients: Array.isArray(userIds) ? userIds.length : 0 }, e); } catch (x) { }
    throw e;
  }
}
const safe = (fn, meta) => {
  try { return fn(); }
  catch (e) {
    console.error('notify:', e && e.message);
    // 2026-12-22 (أمر main): الفشل يتسجل بالقسم والمرجع والمستلمين — مش صف مجهول. القسم الافتراضي «الأمن والـIT».
    const _m = Object.assign({ module: 'notify.safe', dept: 'الأمن والـIT', ref: (e && e.ref) || null }, meta || {});
    try { require('./notifyfail').record(_m, e); } catch (x) { }
    return 0;
  }
};   // الإشعار لا يوقّع العملية التي طلبته

const unread = (u) => D.db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND read_at IS NULL').get(u.id).c;
async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, nf, forbid } = ctx;   // 2026-12-21: راوت مفاتيح الإشعارات بينادي forbid وكانت undefined
  // دردشة الرحلة (قرار محمد 2026-12-08): بتتوجّه من هنا لأن notify هي وحدة الرسائل العامة وبتتنادى قبل بوابات الأدوار
  if (u && p && p[0] === 'chat') { if (await require('./chat').route(ctx)) return true; } if (p[0] !== 'notify' && p[0] !== 'notifications') return false;   // /api/notifications alias لنفس الهاندلر (قرار Main)
  if (method === 'GET') { if (p[1] === 'count') return send(res, 200, { unread: unread(u) }), true;
    // المرحلة ١: قايمة صفحة الإشعارات — فلتر غير المقروء + ترقيم بسيط بـ before (id)
    if (p[1] === 'list') { const q = new URL(req.url, 'http://x').searchParams;
      // 2026-12-21 (قرار محمد): مسح تلقائي للأقدم من ٣٠ يوم — قبل القراءة، للمستخدم نفسه بس.
      try { D.db.prepare('DELETE FROM notifications WHERE user_id=? AND at < ?').run(u.id, new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString()); } catch (e) {} const lim = Math.min(200, Math.max(1, parseInt(q.get('limit'), 10) || 100)); const before = parseInt(q.get('before'), 10) || 0; const un = q.get('unread') === '1';
      const _rows = D.db.prepare(`SELECT id,title,body,title_en,body_en,url,at,read_at,kind,ref_type,ref_code,priority,hold_until FROM notifications WHERE user_id=?${un ? ' AND read_at IS NULL' : ''}${before ? ' AND id<?' : ''} ORDER BY id DESC LIMIT ${lim + 1}`).all(...[u.id].concat(before ? [before] : []));
      //       2026-12-15 (قرار محمد): النص يُرسَل {ar,en} — الترجمة ليست على العميل
      const rows = _rows.map((r) => Object.assign({}, r, { title_i18n: { ar: r.title, en: r.title_en || r.title }, body_i18n: { ar: r.body, en: r.body_en || r.body } }));
      const more = rows.length > lim; if (more) rows.pop(); return send(res, 200, { unread: unread(u), items: rows, more }), true; }
    if (p[1] === 'failures') {   // 2026-12-21: سبب فشل الإشعارات — الإدارة بس
      if (!['admin', 'executive', 'it'].includes(u.role)) throw Object.assign(new Error('سجل فشل الإشعارات للإدارة'), { status: 403 });
      const NF = require('./notifyfail');
      const q = new URL(req.url, 'http://x').searchParams;
      const rows = NF.list({ limit: q.get('limit'), module: q.get('module') || undefined });
      return send(res, 200, { rows, count: rows.length }), true;
    }
    if (p[1] === 'open') {   // UJ-NOTIF-DEEP: الضغط على الإشعار بيسأل هنا — بيرجع الشاشة والكود
      const _id = parseInt(new URL(req.url, 'http://x').searchParams.get('id'), 10);
      if (!_id) throw bad('مفيش إشعار محدد');
      const row = D.db.prepare('SELECT id,title,body,url,kind,ref_type,ref_code,tag,at FROM notifications WHERE id=? AND user_id=?').get(_id, u.id);
      if (!row) throw nf();
      return send(res, 200, Object.assign({ nid: row.id, title: row.title, at: row.at }, openTarget(row))), true;
    }
    if (p[1] === 'policy') {   // UJ-NT-01/03/04/07: السياسة الحالية للشاشة (من غير أي سر)
      let tokSet = false; try { tokSet = !!require('./secrets').get('NOTIF_WA_TOKEN'); } catch (e) { tokSet = false; }
      const P0 = notifPolicy();
      return send(res, 200, { priorities: P0.priorities, priority_values: PRIORITIES, quiet: P0.quiet, whatsapp: { enabled: P0.whatsapp.enabled, provider: P0.whatsapp.provider, endpoint: P0.whatsapp.endpoint, sender: P0.whatsapp.sender, token_set: tokSet }, channels: { in_app: true, push: true, fcm: FCM.enabled, whatsapp: P0.whatsapp.enabled } }), true;
    }
    if (p[1] === 'keys') {   // NT-03: المفاتيح اللي ظهرت فعلًا + اللي لسه من غير أولوية
      const okRoles = (() => { try { const M = require('./meta'); if (M.MANAGERS.includes(String(u.role))) return true; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); } try { return require('./itperms').isOwner(u) === true; } catch (e) { return false; } })();
      if (!okRoles) throw forbid('مفاتيح أولويات الإشعارات للإدارة والمالك');
      const q = new URL(req.url, 'http://x').searchParams;
      return send(res, 200, recentKeys(q.get('limit'))), true;
    }
    if (p[1]) throw nf();
    // UJ-NOTIF-CENTER: مركز واحد — فلترة بالنوع، عدّاد لكل نوع، وحالة التسليم لكل إشعار
    //   (وصل للموبايل / فشل / في الطابور / محبوس في مواعيد الصمت). كله من نفس الجداول، مفيش مسار تاني.
    const _q = new URL(req.url, 'http://x').searchParams;
    const _type = String(_q.get('type') || '').trim().slice(0, 30);
    const _lim = Math.min(200, Math.max(1, +_q.get('limit') || 40));
    ensurePolicyCols();
    const _rows = D.db.prepare('SELECT id,title,body,title_en,body_en,url,at,read_at,kind,ref_type,ref_code,priority,hold_until FROM notifications WHERE user_id=?' + (_type ? ' AND (ref_type=? OR kind=?)' : '') + ' ORDER BY id DESC LIMIT ?').all(...(_type ? [u.id, _type, _type, _lim] : [u.id, _lim]));
    const _ids = _rows.map((r) => r.id);
    const _del = new Map();
    if (_ids.length) { try { for (const d of D.db.prepare('SELECT nid, ok, err, at FROM push_delivery WHERE nid IN (' + _ids.map(() => '?').join(',') + ') ORDER BY id').all(..._ids)) _del.set(d.nid, d); } catch (e) { } }
    const _queued = new Set();
    try { for (const q2 of D.db.prepare('SELECT payload FROM push_retry').all()) { try { const p2 = JSON.parse(q2.payload); if (p2 && p2.nid) _queued.add(p2.nid); } catch (e) { } } } catch (e) { }
    const stateOf = (r) => { if (r.hold_until) return 'held'; const d = _del.get(r.id); if (d && d.ok === 1) return 'delivered'; if (d && d.ok === 0) return _queued.has(r.id) ? 'queued' : 'failed'; return 'in_app'; };
    const _last = _rows.map((r) => Object.assign({}, r, { delivery: stateOf(r), title_i18n: { ar: r.title, en: r.title_en || r.title }, body_i18n: { ar: r.body, en: r.body_en || r.body } }));
    let _counts = [];
    try { _counts = D.db.prepare("SELECT COALESCE(NULLIF(ref_type,''), NULLIF(kind,''), 'other') AS t, COUNT(*) n, SUM(CASE WHEN read_at IS NULL THEN 1 ELSE 0 END) unread FROM notifications WHERE user_id=? GROUP BY 1 ORDER BY n DESC").all(u.id); } catch (e) { _counts = []; }
    return send(res, 200, { unread: unread(u), type: _type || null, counts: _counts, items: _last, push_key: keys().public, devices: D.db.prepare('SELECT COUNT(*) c FROM push_subs WHERE user_id=?').get(u.id).c, fcm: FCM.enabled, fcm_devices: FCM.count(u.id) }), true; }
  if (method !== 'POST') throw nf(); const b = await readBody(req);
  // 2026-12-21 (قرار محمد): حذف الإشعارات — فردي أو الكل. حذف صف فعلي (مش علم)، لأن الإشعارات مش سجل تدقيق.
  if (p[1] === 'delete') {
    if (b.all) { const r = D.db.prepare('DELETE FROM notifications WHERE user_id=?').run(u.id); return send(res, 200, { ok: true, deleted: r.changes }), true; }
    const _id = parseInt(b.id, 10); if (!_id) throw bad('مفيش إشعار محدد');
    const r = D.db.prepare('DELETE FROM notifications WHERE id=? AND user_id=?').run(_id, u.id);
    return send(res, 200, { ok: true, deleted: r.changes }), true;
  }
  if (p[1] === 'read') { const now = D.now(); if (b.all) D.db.prepare('UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL').run(now, u.id); else D.db.prepare('UPDATE notifications SET read_at=? WHERE user_id=? AND id=? AND read_at IS NULL').run(now, u.id, +b.id || 0); return send(res, 200, { ok: true, unread: unread(u) }), true; }
  if (p[1] === 'subscribe') { const ep = String(b.endpoint || ''); const k = b.keys || {}; if (ep.length > 1000 || !endpointOk(ep)) throw bad('عنوان الإشعارات غير مدعوم'); if (unb(k.p256dh).length !== 65 || unb(k.auth).length < 16 || unb(k.auth).length > 32) throw bad('بيانات الاشتراك غير صحيحة');
    D.db.prepare('INSERT INTO push_subs(user_id,endpoint,p256dh,auth,ua,created_at,fails) VALUES(?,?,?,?,?,?,0) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, p256dh=excluded.p256dh, auth=excluded.auth, ua=excluded.ua, fails=0').run(u.id, ep, String(k.p256dh), String(k.auth), String(req.headers['user-agent'] || '').slice(0, 160), D.now());
    if (D.db.prepare('SELECT COUNT(*) c FROM push_subs WHERE user_id=?').get(u.id).c > 12) D.db.prepare('DELETE FROM push_subs WHERE id IN (SELECT id FROM push_subs WHERE user_id=? ORDER BY id LIMIT 1)').run(u.id);
    return send(res, 200, { ok: true }), true; }
  if (p[1] === 'unsubscribe') { D.db.prepare('DELETE FROM push_subs WHERE endpoint=? AND user_id=?').run(String(b.endpoint || ''), u.id); return send(res, 200, { ok: true }), true; }
  if (p[1] === 'token') { const t = String(b.token || '').trim(); if (b.remove) { FCM.remove(u.id, t); return send(res, 200, { ok: true, fcm_devices: FCM.count(u.id) }), true; } if (!FCM.valid(t)) throw bad('توكن الإشعارات غير صالح'); FCM.save(u.id, t, b.platform, req.headers['user-agent']); return send(res, 200, { ok: true, fcm: FCM.enabled, fcm_devices: FCM.count(u.id) }), true; }
  if (p[1] === 'test') { notify([u.id], { title: 'إشعار تجربة', body: 'الإشعارات تعمل على هذا الجهاز.', title_en: 'Test notification', body_en: 'Notifications work on this device.', url: String(b.url || '/').slice(0, 100), tag: 'test', type: 'account', kind: 'test' }); return send(res, 200, { ok: true }), true; }
  throw nf();
}
// PH-03-F09 / PH-04-F02 / PH-12-F01: مراحل الرحلة للعميل والمورد والإدارة، ومستخدم جديد، وشاحنة مضافة
const STAGE_MSG = { 'جاري التنفيذ': ['الرحلة بدأت التنفيذ', 'النقلة دخلت التنفيذ'], 'تم التحميل': ['بدأت الرحلة', 'اتحمّلت الشاحنة وبدأت الرحلة'], 'في الطريق': ['الرحلة في الطريق', 'الشاحنة اتحركت وهي في الطريق'], 'تم التسليم': ['انتهت الرحلة', 'اتسلّمت الشحنة'], 'ملغاة': ['الرحلة اتلغت', 'النقلة اتلغت'], 'مقفلة مالياً': ['الرحلة اتقفلت مالياً', 'خلصت حسابات الرحلة'] };
const STAGE_MSG_EN = { 'جاري التنفيذ': ['Trip execution started', 'the trip is now in progress'], 'تم التحميل': ['The trip started', 'the truck was loaded and the trip started'], 'في الطريق': ['The trip is on the way', 'the truck moved and is on the way'], 'تم التسليم': ['The trip ended', 'the shipment was delivered'], 'ملغاة': ['The trip was cancelled', 'the trip was cancelled'], 'مقفلة مالياً': ['The trip was closed financially', 'the trip accounts are closed'] };   // NOTIFY-EN-026: العنوان والجسم بالإنجليزي (من غير أي بيانات عربية)
const STAGE_STAFF_ONLY = ['مقفلة مالياً'];   // نص الإقفال المالي شأن داخلي — ما يتبعتش للطرف بنصه الداخلي
// UJ-CLOSE-08: العميل بيتبلغ إن رحلته اتقفلت، بنص مخصص للعميل (مفيش أي أرقام أو تفاصيل مالية).
const CLOSE_PARTY = {
  title: 'رحلتك اتقفلت', title_en: 'Your trip is closed',
  body: (code, from, to) => `الرحلة ${code}${from ? ' (' + from + (to ? ' ← ' + to : '') + ')' : ''}: تم إقفال الرحلة وخلصت. تقدر تراجع تفاصيلها من حسابك.`,
  body_en: (code, from, to) => `Trip ${code}${from ? ' (' + from + (to ? ' → ' + to : '') + ')' : ''}: the trip is closed and completed. You can review it from your account.`
};
function tripStage(code, to, actor) { return safe(() => { const m = STAGE_MSG[to]; if (!m) return 0; const K = require('./compute'); const o = K.computeAll().maps.ops.get(code); if (!o) return 0;
  const closed = to === 'مقفلة مالياً';
  const ids = new Set(staffExact(['ops_mgr', 'admin']));
  if (!STAGE_STAFF_ONLY.includes(to)) { for (const id of party(o.client)) ids.add(id); for (const id of party(o.supplier)) ids.add(id); }   // المرحلة ١: كل حالات الشحنة، والطرف المعني بس
  if (actor && actor.id) ids.delete(actor.id);
  let sent = 0;
  if (ids.size) sent += notify([...ids], { title: m[0], body: `الرحلة ${code} (${o.from_place || ''} ← ${o.to_place || ''}): ${m[1]}.`, title_en: (STAGE_MSG_EN[to] || [])[0] || null, body_en: (STAGE_MSG_EN[to] || [])[1] ? `Trip ${code}: ${STAGE_MSG_EN[to][1]}.` : null, url: '/', tag: 'stage-' + code + '-' + to, type: 'trip', kind: 'stage', ref_type: 'operations', ref_code: code });   // UJ-NT-05: النوع مكتوب عشان تفضيل «تحديثات الرحلات» يقفل مراحل الرحلة
  // UJ-CLOSE-08: الإقفال بيوصل للعميل — بنص العميل مش بالنص المالي الداخلي
  if (closed) {
    let cids = party(o.client); if (actor && actor.id) cids = cids.filter((id) => id !== actor.id);
    if (cids.length) sent += notify(cids, { title: CLOSE_PARTY.title, title_en: CLOSE_PARTY.title_en, body: CLOSE_PARTY.body(code, o.from_place || '', o.to_place || ''), body_en: CLOSE_PARTY.body_en(code, o.from_place || '', o.to_place || ''), url: '/client/#/shipment/' + encodeURIComponent(code), tag: 'close-' + code, type: 'trip', kind: 'stage_close', ref_type: 'operations', ref_code: code });
  }
  return sent; }); }
// إشعار السواق لما النقلة تتسند له أو تتغيّر لسائق تاني (قرار Main 2026-12-10).
// المستلمون: حساب/حسابات السائق — إما users.role='driver' وparty=كود السائق، أو drivers.user_id المربوط بالحساب.
function driverUsers(code) {
  const ids = new Set(); const c = String(code || '').trim(); if (!c) return [];
  try { for (const r of D.db.prepare("SELECT id FROM users WHERE active=1 AND role='driver' AND party=?").all(c)) ids.add(r.id); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }
  try { const d = D.db.prepare('SELECT user_id FROM drivers WHERE code=?').get(c); if (d && d.user_id) { const u2 = D.db.prepare('SELECT id FROM users WHERE id=? AND active=1').get(d.user_id); if (u2) ids.add(u2.id); } } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  return [...ids];
}
function driverAssigned(code, o, actor) { return safe(() => {
  const drv = String((o && o.driver) || '').trim(); if (!drv || !code) return 0;
  let ids = driverUsers(drv);
  if (actor && actor.id) ids = ids.filter(id => id !== actor.id);
  if (!ids.length) return 0;
  const from = String((o && o.from_place) || ''), to = String((o && o.to_place) || '');
  const day = String((o && (o.start_date || o.date)) || '').slice(0, 10);
  return notify(ids, { title: 'نقلة جديدة عليك', body: `النقلة ${code}${from ? ' من ' + from : ''}${to ? ' إلى ' + to : ''}${day ? ' — ' + day : ''}. افتح التطبيق للتفاصيل.`, title_en: 'A new trip is assigned to you', body_en: `Trip ${code}${day ? ' — ' + day : ''}. Open the app for details.`, url: '/driver/', tag: 'drv-assign-' + code, type: 'trip', kind: 'trip', ref_type: 'operations', ref_code: code });
}); }
// إشعار الشريك (العميل والمورد) بنقلة جديدة أو إسناد سائق — نفس نمط driverAssigned.
// المستلمون: حسابات البوابة النشطة للطرفين، من غير من قام بالحركة نفسه.
function tripParty(code, o, actor) { return safe(() => {
  if (!o || !code) return 0;
  const from = String(o.from_place || ''), to = String(o.to_place || '');
  const day = String(o.start_date || o.date || '').slice(0, 10);
  const body = `النقلة ${code}${from ? ' من ' + from : ''}${to ? ' إلى ' + to : ''}${day ? ' — ' + day : ''}.`;
  const bodyEn = `Trip ${code}${from ? ' from ' + from : ''}${to ? ' to ' + to : ''}${day ? ' — ' + day : ''}.`;
  let sent = 0;
  const targets = [[o.client, '/client/#/operations'], [o.supplier, '/supplier/#/operations']];
  for (const t of targets) {
    const partyCode = String(t[0] || '').trim();
    if (!partyCode) continue;
    let ids = party(partyCode);
    if (actor && actor.id) ids = ids.filter(id => id !== actor.id);
    if (!ids.length) continue;
    sent += notify(ids, { title: 'نقلة جديدة', title_en: 'New trip', body, body_en: bodyEn, url: t[1], tag: 'party-trip-' + code, type: 'trip', kind: 'trip', ref_type: 'operations', ref_code: code });
  }
  return sent;
}); }
const PAY_TYPES = ['تحصيل من عميل', 'سداد لمورد'];
function payment(code, row, actor) { return safe(() => {
  if (!row || !PAY_TYPES.includes(String(row.type || ''))) return 0;
  if (String(row.review || '') === 'بانتظار الاعتماد') return 0;   // المعلّق يُرسَل للمالية فقط، والطرف يُرسَل له بعد الاعتماد
  if (row.void === 'نعم') return 0;
  const isIn = String(row.type) === 'تحصيل من عميل';
  const ids = new Set(staffExact(['acc_mgr', 'admin']));
  for (const id of party(row.party, 'accounts')) ids.add(id);
  if (actor && actor.id) ids.delete(actor.id); if (!ids.size) return 0;
  return notify([...ids], { title: isIn ? 'اتسجلت دفعة على حسابك' : 'اتسجل سداد لموردك', body: `دفعة ${isIn ? 'تحصيل' : 'سداد'} جديدة على القيد ${code}. افتح كشف حسابك للتفاصيل.`, title_en: isIn ? 'A payment was recorded on your account' : 'A payment to your supplier was recorded', body_en: `A new ${isIn ? 'collection' : 'payment'} on entry ${code}. Open your statement for details.`, url: isIn ? '/client/#/account' : '/supplier/#/account', tag: 'pay-' + code , type: 'account'}); }); }
// قرار محمد (10:16): إشعار واحد مجمّع في اليوم بدل صف لكل مهمة لكل أدمن — للمالك ومدير التشغيل بس
function noLoginTasks() {   // المهام المفتوحة المسندة لكود موظف ليس له حساب دخول (نفس الذي يعرضه الفلتر)
  try {
    return D.db.prepare(`SELECT t.code, t.title, t.status, t.assignee FROM tasks t
      WHERE COALESCE(t.assignee, '') <> '' AND t.status NOT IN ('مكتملة', 'ملغاة')
        AND NOT EXISTS (SELECT 1 FROM users x WHERE x.employee = t.assignee AND x.active = 1)
      ORDER BY t.code`).all();
  } catch (e) { return []; }
}
function noLoginDaily(ids, justCode) {
  const list = noLoginTasks(); if (!list.length) return 0;
  const day = String(D.now() || new Date().toISOString()).slice(0, 10);
  const tag = 'task-no-login-' + day;   // مفتاح التجميع: مستخدم + يوم
  const n = list.length, codes = list.map((x) => x.code);
  const plural = (n >= 3 && n <= 10);   // ٣-١٠: مهام، وغير ذلك: مهمة
  const title = n + (plural ? ' مهام مسندة' : ' مهمة مسندة') + ' لأكواد موظفين من غير حساب دخول';
  const body = codes.slice(0, 8).join('، ') + (codes.length > 8 ? '…' : '') + (justCode ? ' — آخرها ' + justCode + '.' : '.') + ' اضغط تشوف القايمة كلها وتتصرف.';
  const url = '/staff/#/tasks?nologin=1';
  let sent = 0;
  for (const id of ids) {
    const ex = D.db.prepare('SELECT id FROM notifications WHERE user_id=? AND tag=? ORDER BY id DESC LIMIT 1').get(id, tag);
    if (ex) { D.db.prepare('UPDATE notifications SET title=?, body=?, url=?, at=?, read_at=NULL, kind=?, ref_type=?, ref_code=? WHERE id=?').run(title, body.slice(0, 220), url, D.now(), 'task_no_login', 'tasks', 'no-login', ex.id); sent++; }
    else sent += notify([id], { title, body, url, tag, kind: 'task_no_login', ref_type: 'tasks', ref_code: 'no-login' });
  }
  return sent;
}
// المرحلة ١: تعيين مهمة لمستخدم — يُرسَل للمكلَّف فقط (لا للمكلِّف، ولا لكل الإدارة)
function taskAssigned(code, row, actor) { return safe(() => {
  if (!row || !row.assignee) return 0;
  const ids = D.db.prepare('SELECT id FROM users WHERE employee=? AND active=1').all(row.assignee).map(r => r.id).filter(id => !actor || id !== actor.id);
  const t = String(row.title || '').slice(0, 80);
  if (ids.length) return notify(ids, { title: 'اتكلّفت بمهمة جديدة', body: `${t} — مهمة ${code}. افتح المهام وشوف التفاصيل والموعد.`, title_en: 'You were assigned a new task', body_en: `Task ${code}. Open Tasks for the details and due date.`, url: '/staff/#/tasks/' + encodeURIComponent(code), tag: 'task-' + code , type: 'tasks'});
  // موافقة محمد (71568714): المكلّف مالوش حساب دخول؟ الإشعار يروح للمدير/المالك بدل ما يضيع
  const emp = D.db.prepare('SELECT name FROM employees WHERE code=?').get(row.assignee);
  const own = D.db.prepare("SELECT id FROM users WHERE active=1 AND COALESCE(review_account,0)=0 AND (role='owner' OR username='elhadidi')").all().map((r) => r.id);   // المالك بس + مدير التشغيل (قرار محمد 10:16)
  const mgr = [...new Set(staffExact(['ops_mgr']).concat(own))].filter(id => !actor || id !== actor.id);
  if (!mgr.length) return 0;
  void emp;
  return noLoginDaily(mgr, code); }); }
function newUser(row, actor) { return safe(() => { const ids = staffExact(['admin']).filter(id => !actor || id !== actor.id); return notify(ids, { title: 'مستخدم جديد', body: `اتضاف مستخدم (${row.username}) بدور ${row.role}.`, title_en: 'New user', body_en: `User (${row.username}) was added with role ${row.role}.`, url: '/staff/#/users', tag: 'newuser-' + row.username , type: 'account'}); }); }
function newTruck(code, plate, actor) { return safe(() => { const ids = staffExact(['admin', 'executive', 'fleet_mgr']).filter(id => !actor || id !== actor.id); return notify(ids, { title: 'شاحنة جديدة', body: `اتضافت الشاحنة ${code}${plate ? ' (' + plate + ')' : ''}.`, title_en: 'New truck', body_en: `Truck ${code}${plate ? ' (' + plate + ')' : ''} was added.`, url: '/staff/#/trucks/' + encodeURIComponent(code), tag: 'newtruck-' + code, type: 'trucks', kind: 'new_truck' }); }); }
function opDual(row, ev, actor, note) { return safe(() => {
  const code = row.code, left = String(note || row.approval_note || '').startsWith('DUAL|') ? ['exec', 'admin'].filter(x => !String(note || row.approval_note).slice(5).split(',').includes(x)) : [];
  const creator = D.db.prepare('SELECT id FROM users WHERE username=?').get(row.created_by);
  if (ev === 'created') { const ids = staffExact(['admin', 'executive']); return notify(ids, { title: 'نقلة جديدة بانتظار اعتمادك', body: `مدير الأوبريشن أنشأ النقلة ${code}. محتاجة اعتماد المدير التنفيذي والأدمن.`, title_en: 'A new trip is awaiting your approval', body_en: `The operations manager created trip ${code}. It needs executive and admin approval.`, url: '/staff/#/approvals', tag: 'opdual-' + code , type: 'approvals'}); }
  if (ev === 'partial') { const ids = staffExact(left.map(x => x === 'admin' ? 'admin' : 'executive')); return notify(ids, { title: 'نقلة بانتظار اعتمادك', body: `${code}: اتعتمدت من ${actor.name || actor.username}. فاضل اعتمادك.`, title_en: 'A trip is awaiting your approval', body_en: `${code}: approved by ${actor.username || 'a manager'}. Your approval is still pending.`, url: '/staff/#/approvals', tag: 'opdual-' + code , type: 'approvals'}); }
  if (creator) return notify([creator.id], { title: ev === 'done' ? 'النقلة اتعتمدت' : 'النقلة اترفضت', body: `${code}: ${ev === 'done' ? 'اكتمل اعتماد المدير التنفيذي والأدمن.' : 'رفضها ' + (actor.name || actor.username) + '.'}`, title_en: ev === 'done' ? 'The trip was approved' : 'The trip was rejected', body_en: `${code}: ${ev === 'done' ? 'executive and admin approval is complete.' : 'rejected by ' + (actor.username || 'a manager') + '.'}`, url: '/staff/#/operations', tag: 'opdual-' + code , type: 'trip'});
}); }
// ---- توسعة الأحداث المعتمدة (موافقة محمد): مساعدات ----
const byUsername = (name) => { if (!name) return null; const r = D.db.prepare('SELECT id FROM users WHERE username=?').get(name); return r ? r.id : null; };   // created_by / requested_by بيتخزنوا username
const byEmployee = (code) => code ? D.db.prepare('SELECT id FROM users WHERE employee=? AND active=1').all(code).map(r => r.id) : [];
const drop = (ids, actor) => { const set = new Set(ids.filter(Boolean)); if (actor && actor.id) set.delete(actor.id); return [...set]; };
// إلغاء قيد: لمنشئ القيد + المالية
function paymentVoid(code, row, actor) { return safe(() => {
  const ids = drop([byUsername(row && row.created_by), ...staffExact(['acc_mgr', 'admin'])], actor); if (!ids.length) return 0;
  return notify(ids, { title: 'قيد اتلغى', body: `القيد ${code}${row && row.type ? ' (' + row.type + ')' : ''} اتلغى. راجع سجل الحسابات.`, title_en: 'An entry was voided', body_en: `Entry ${code} was voided. Review the accounts log.`, url: '/staff/#/ledger', tag: 'ledvoid-' + code , type: 'billing'}); }); }
// تسوية المورد اتقفلت: للمورد + المالية
function settled(code, o, actor) { return safe(() => {
  const ids = drop([...party(o && o.supplier), ...staffExact(['acc_mgr', 'admin'])], actor); if (!ids.length) return 0;
  return notify(ids, { title: 'تسوية نقلة اتقفلت', body: `النقلة ${code}: اتقفلت تسويتها. راجع كشف حسابك للتفاصيل.`, title_en: 'A trip settlement was closed', body_en: `Trip ${code}: the settlement is closed. Open your statement for details.`, url: '/supplier/#/account', tag: 'settle-' + code , type: 'account'}); }); }
// بلاغ عجز جديد: لأصحاب القرار (المالية + الإدارة)
function shortAsk(code, row, actor) { return safe(() => {
  const ids = drop(staffExact(['acc_mgr', 'admin', 'executive']), actor); if (!ids.length) return 0;
  return notify(ids, { title: 'بلاغ عجز جديد محتاج قرار', body: `بلاغ عجز ${code} على النقلة ${row && row.operation || ''}. راجعه وخذ قرارك.`, title_en: 'A new shortage report needs a decision', body_en: `Shortage report ${code}${row && row.operation ? ' on trip ' + row.operation : ''}. Review it and decide.`, url: '/staff/#/shortages/' + encodeURIComponent(code), tag: 'short-' + code , type: 'trip'}); }); }
// قرار العجز: اعتماد/رفض/إلغاء — للمسجّل، والطرف الذي عليه الخصم (بدون مبلغ)
function shortFlow(code, row, ev, actor) { return safe(() => {
  if (!row) return 0; const K = require('./compute'); const o = K.computeAll().maps.ops.get(row.operation);
  const ids = [byUsername(row.requested_by || row.created_by)];
  const parties = [];
  if (o && ev !== 'rejected') { if (Number(row.c_amount) > 0) parties.push(...party(o.client)); if (Number(row.s_amount) > 0) parties.push(...party(o.supplier)); }
  const all = drop(ids.concat(ev === 'rejected' ? [] : parties), actor); if (!all.length) return 0;
  const t = ev === 'approved' ? 'اتخذ قرار عجز على نقلة' : ev === 'void' ? 'قرار العجز اتلغى' : 'بلاغ العجز اترفض';
  const b = ev === 'approved' ? `النقلة ${row.operation || ''}: اتسجّل خصم عجز على الحساب. راجع كشف الحساب للتفاصيل.` : `بلاغ العجز ${code} على النقلة ${row.operation || ''}: ${ev === 'void' ? 'اتلغى القرار واتشال الخصم.' : 'اترفض.'}`;
  const tEn = ev === 'approved' ? 'A shortage decision was made on a trip' : ev === 'void' ? 'The shortage decision was voided' : 'The shortage report was rejected';
  const bEn = ev === 'approved' ? `Trip ${row.operation || ''}: a shortage deduction was recorded on the account. Open the statement for details.` : `Shortage report ${code}${row.operation ? ' on trip ' + row.operation : ''}: ${ev === 'void' ? 'the decision was voided and the deduction removed.' : 'rejected.'}`;
  return notify(all, { title: t, body: b, title_en: tEn, body_en: bEn, url: o ? '/staff/#/shortages/' + encodeURIComponent(code) : '/staff/#/shortages', tag: 'short-' + code + '-' + ev , type: 'trip'}); }); }
// بلاغ/حادث جديد من موظف: للإدارة + التشغيل + مسؤول المتابعة. الجسيم عنوانه عاجل، والمالي يضيف الحسابات
function incident(code, row, actor) { return safe(() => {
  if (!row) return 0; const grim = String(row.severity || '') === 'جسيم';
  const roles = ['admin', 'executive', 'ops_mgr', 'owner']; if (grim && String(row.type || '') === 'نزاع مالي') roles.push('acc_mgr');   // 2026-12-13 (#126): المالك لازم يوصله البلاغ
  const ids = drop([...staffExact(roles), ...byEmployee(row.owner)], actor); if (!ids.length) return 0;
  return notify(ids, { title: grim ? 'بلاغ جسيم محتاج تدخل فوري' : 'بلاغ جديد: ' + String(row.type || 'واقعة'), body: `${code}${row.title ? ': ' + String(row.title).slice(0, 90) : ''}${row.operation ? ' • النقلة ' + row.operation : ''}.`, title_en: grim ? 'A serious report needs immediate action' : 'New report', body_en: `Report ${code}${row.operation ? ' • trip ' + row.operation : ''}.`, url: '/staff/#/incidents/' + encodeURIComponent(code), tag: 'inc-' + code , type: 'incident'}); }); }
// بلاغ اتقفل: للمسجّل + مسؤول المتابعة
function incidentClosed(code, row, actor) { return safe(() => {
  if (!row) return 0; const ids = drop([byUsername(row.reported_by || row.created_by), ...byEmployee(row.owner)], actor); if (!ids.length) return 0;
  return notify(ids, { title: 'أُغلق البلاغ', body: `البلاغ ${code}${row.title ? ' (' + String(row.title).slice(0, 60) + ')' : ''}: ${String(row.status || '')}.`, title_en: 'The report was closed', body_en: `Report ${code} was closed.`, url: '/staff/#/incidents/' + encodeURIComponent(code), tag: 'incclose-' + code , type: 'incident'}); }); }
// سائق جديد اتسجل: للإدارة + مدير الأسطول
function newDriver(code, row, actor) { return safe(() => {
  const ids = drop(staffExact(['admin', 'executive', 'fleet_mgr']), actor); if (!ids.length) return 0;
  return notify(ids, { title: 'سائق جديد', body: `اتسجل السائق ${row && row.name || code}.`, title_en: 'New driver', body_en: `Driver ${code} was registered.`, url: '/staff/#/drivers/' + encodeURIComponent(code), tag: 'newdrv-' + code , type: 'drivers'}); }); }
// حركة مهمة: بدء / بانتظار اعتماد / اعتماد / رفض / إلغاء
function taskFlow(code, row, ev, actor) { return safe(() => {
  if (!row) return 0; let ids = [];
  if (ev === 'started') ids = [byUsername(row.created_by || row.requested_by)];
  else if (ev === 'review') ids = [byUsername(row.created_by || row.requested_by), ...staffExact(['admin', 'executive'])];
  else ids = byEmployee(row.assignee);   // approved / rejected / canceled للمكلّف
  ids = drop(ids, actor); if (!ids.length) return 0;
  const T = { started: ['المهمة بدأت التنفيذ', `${code}: المكلّف بدأ التنفيذ.`], review: ['مهمة بانتظار اعتمادك', `${code}: ${String(row.title || '').slice(0, 60)} — المكلّف خلّصها وبانتظار الاعتماد.`], approved: ['مهمتك اتعتمدت', `${code}: ${String(row.title || '').slice(0, 60)} — اتعتمدت.`], rejected: ['مهمتك اترجعت', `${code}: ${String(row.title || '').slice(0, 60)} — اترفضت ورجعت للتنفيذ.`], canceled: ['مهمة اتلغت', `${code}: ${String(row.title || '').slice(0, 60)} — اتلغت.`] }[ev]; if (!T) return 0;
  return notify(ids, { title: T[0], body: T[1], url: '/staff/#/tasks/' + encodeURIComponent(code), tag: 'task-' + code + '-' + ev , type: 'tasks'}); }); }
// مصروف جديد بانتظار اعتماد: للمالية
function expenseAsk(code, row, actor) { return safe(() => {
  const ids = drop(staffExact(['acc_mgr', 'admin']), actor); if (!ids.length) return 0;
  return notify(ids, { title: 'طلب مصروف جديد', body: `مصروف ${code}${row && row.category ? ' (' + row.category + ')' : ''} بانتظار الاعتماد.`, title_en: 'New expense request', body_en: `Expense ${code} is awaiting approval.`, url: '/staff/#/expenses/' + encodeURIComponent(code), tag: 'exp-' + code , type: 'billing'}); }); }
// قرار مصروف: للطالب
function expenseFlow(code, row, ev, actor) { return safe(() => {
  const ids = drop([byUsername(row && (row.requested_by || row.created_by))], actor); if (!ids.length) return 0;
  const t = ev === 'approved' ? 'مصروفك اتعتمد' : ev === 'void' ? 'مصروف اتلغى' : 'مصروفك اترفض';
  return notify(ids, { title: t, body: `المصروف ${code}: ${ev === 'approved' ? 'اتعتمد.' : ev === 'void' ? 'اتلغى.' : 'اترفض. راجع الملاحظة.'}`, title_en: ev === 'approved' ? 'Your expense was approved' : ev === 'void' ? 'The expense was voided' : 'Your expense was rejected', body_en: `Expense ${code}: ${ev === 'approved' ? 'approved.' : ev === 'void' ? 'voided.' : 'rejected. Review the note.'}`, url: '/staff/#/expenses/' + encodeURIComponent(code), tag: 'exp-' + code + '-' + ev , type: 'billing'}); }); }
// قرار عهدة: للمسجّل
function custodyFlow(code, row, ev, actor) { return safe(() => {
  const ids = drop([byUsername(row && row.created_by)], actor); if (!ids.length) return 0;
  const t = ev === 'approved' ? 'العهدة اتعتمدت' : ev === 'void' ? 'العهدة اتلغت' : 'العهدة اترفضت';
  return notify(ids, { title: t, body: `العهدة ${code} على النقلة ${row && row.operation || ''}: ${t}.`, title_en: ev === 'approved' ? 'The custody was approved' : ev === 'void' ? 'The custody was voided' : 'The custody was rejected', body_en: `Custody ${code}${row && row.operation ? ' on trip ' + row.operation : ''}: ${ev === 'approved' ? 'approved.' : ev === 'void' ? 'voided.' : 'rejected.'}`, url: '/staff/#/custody/' + encodeURIComponent(code), tag: 'cust-' + code + '-' + ev , type: 'billing'}); }); }
// قرار فاتورة إيجار: للمسجّل
function rentFlow(code, row, ev, actor) { return safe(() => {
  const ids = drop([byUsername(row && row.created_by)], actor); if (!ids.length) return 0;
  const t = ev === 'approved' ? 'فاتورة الإيجار اتعتمدت' : 'فاتورة الإيجار اترفضت';
  return notify(ids, { title: t, body: `فاتورة الإيجار ${code} على النقلة ${row && row.operation || ''}: ${t}.`, title_en: ev === 'approved' ? 'The rent invoice was approved' : 'The rent invoice was rejected', body_en: `Rent invoice ${code}${row && row.operation ? ' on trip ' + row.operation : ''}: ${ev === 'approved' ? 'approved.' : 'rejected.'}`, url: '/staff/#/rent_bills/' + encodeURIComponent(code), tag: 'rent-' + code + '-' + ev , type: 'billing'}); }); }
// ===== مهام من الشغل الحقيقي (موافقة محمد 71568714) =====
// طلب جديد ← مهمة لمسؤول العمليات، وعرض سعر مبعوت ← مهمة متابعة. كل مهمة مربوطة برقم الطلب/العرض في عمود related.
const OPS_ROLE = 'أوبريشن';
function opsEmployee() {
  // الأولوية لصاحب حساب دخول بدور مدير العمليات (البشري)، وبعده أي حساب عمليات، وبعدهم أول موظف أوبريشن
  const byRole = (roles) => { try { const ph = roles.map(() => '?').join(','); const r = D.db.prepare(`SELECT employee FROM users WHERE active=1 AND employee IS NOT NULL AND COALESCE(employee,'')<>'' AND COALESCE(review_account,0)=0 AND role IN (${ph}) ORDER BY id LIMIT 1`).get(...roles); return r ? r.employee : null; } catch (e) { return null; } };
  const u1 = byRole(['ops_mgr']); if (u1) return u1;
  const u2 = byRole(['operations']); if (u2) return u2;
  const r = D.db.prepare("SELECT code FROM employees WHERE role=? AND COALESCE(status,'') IN ('','نشط','فعال') ORDER BY code LIMIT 1").get(OPS_ROLE);
  if (r) return r.code;
  const r2 = D.db.prepare("SELECT code FROM employees WHERE role=? ORDER BY code LIMIT 1").get(OPS_ROLE);
  return r2 ? r2.code : null;
}
function offerTask(ev, code, row, actor) { return safe(() => {
  if (!code || !row) return 0;
  const mark = ev === 'sent' ? 'متابعة عرض سعر' : 'طلب جديد';
  const dup = D.db.prepare('SELECT code FROM tasks WHERE related=? AND title LIKE ? LIMIT 1').get(code, mark + '%');
  if (dup) return 0;                                   //   لا تكرار لنفس الطلب/العرض
  const cli = String(row.client || row.lead || '');
  const trip = [row.from_place, row.to_place].filter(Boolean).join(' ← ');
  let assignee = null, title = '', priority = 'متوسطة', details = '';
  if (ev === 'sent') {
    const u2 = row.created_by ? D.db.prepare('SELECT employee FROM users WHERE username=? AND active=1').get(row.created_by) : null;
    assignee = (u2 && u2.employee) || opsEmployee(); priority = 'عالية';
    title = `${mark} ${code}${cli ? ' — ' + cli : ''}`;
    details = `عرض السعر ${code} اتبعت للعميل${row.date ? ' بتاريخ ' + row.date : ''}${trip ? ' (' + trip + ')' : ''}. المطلوب: متابعة العميل لحد الرد (اتفاق أو رفض) وتحديث حالة العرض.`;
  } else {
    assignee = opsEmployee();
    title = `${mark} ${code}${cli ? ' — ' + cli : ''}${trip ? ': ' + trip : ''}`;
    details = `طلب جديد اتسجل في النظام${row.date ? ' بتاريخ ' + row.date : ''}${cli ? ' للعميل ' + cli : ''}${trip ? ' من ' + row.from_place + ' إلى ' + row.to_place : ''}. المطلوب: مراجعة الطلب وتجهيز التنفيذ/التسعير.`;
  }
  if (!assignee) return 0;
  const tk = D.insert('tasks', { title: title.slice(0, 200), assignee, status: 'جديدة', priority, kind: 'مخرج', scope: 'شغل', related: code, party: cli || null, link_state: 'مرتبط تلقائي', details: details.slice(0, 600), requested_by: (actor && actor.username) || 'system', needs_approval: 'لا' }, 'system');
  taskAssigned(tk, { title: title.slice(0, 200), assignee }, null);
  return tk; }); }
module.exports = { driverUsers, driverAssigned, tripParty, noLoginTasks, noLoginDaily, offerTask, opsEmployee, EVENTS, prefsOf, setPref, allowed, opDual, tripStage, payment, taskAssigned, paymentVoid, settled, shortAsk, shortFlow, incident, incidentClosed, newDriver, taskFlow, expenseAsk, expenseFlow, custodyFlow, rentFlow, newUser, newTruck, staffExact, route, notify, staff, party, safe, unread, keys, fcm: FCM,
  notifPolicy, validatePolicyPatch, openTarget, retryPush, pushDeliveryStats, enqueueRetry, priorityOf, resolvePriority, tagKey, recentKeys, inQuiet, quietEndsAt, waEnqueue, waEnqueuePhone, waFlush, releaseHeld, ensurePolicyCols, startPolicyTimer, PRIORITIES
};
