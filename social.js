/* social.js - توثيق صفحات التواصل الاجتماعي لكل مستخدم (تيست بس)
   نفس عقد aihq/requests: route(ctx) يرجّع false لو المسار مش /social.
   API (كلها بدخول):
     GET    /api/social/mine                      -> { items, platforms }
     PUT    /api/social/mine/:platform {url}      -> upsert (تغيير الرابط يرجّع الحالة unverified وكود جديد)
     DELETE /api/social/mine/:platform
     POST   /api/social/mine/:platform/verify     -> يفحص الكود؛ الفشل يسيب الحالة unverified مع سبب
     GET    /api/social/admin?status=             -> موظف بس
     POST   /api/social/admin/:id/verify|unverify -> موظف بس: توثيق يدوي (بيتسجل مين)
   publicLinks(userKey) يرجّع الموثّق بس (بدون الكود). */
'use strict';
const dns = require('node:dns').promises;
const net = require('node:net');
const crypto = require('node:crypto');
const D = require('./db');

function userKey(u) { return u && u.id != null ? String(u.id) : ''; }
/* الخارجي: portal/driver/applicant/agent (نفس تعريف requests.js). الباقي موظف. */
function isStaff(u) { return !!(u && ['portal', 'driver', 'applicant', 'agent'].indexOf(String(u.role)) < 0); }
function actorOf(u) { return String((u && (u.name || u.full_name || u.username)) || ''); }

const PLATFORMS = {
  facebook:  { label: 'فيسبوك',        hosts: ['facebook.com', 'fb.com', 'fb.me'], auto: true },
  instagram: { label: 'إنستجرام',      hosts: ['instagram.com'], auto: true },
  tiktok:    { label: 'تيك توك',       hosts: ['tiktok.com'], auto: true },
  linkedin:  { label: 'لينكدإن',       hosts: ['linkedin.com'], auto: true },
  whatsapp:  { label: 'واتساب',        hosts: ['wa.me', 'whatsapp.com'], auto: false },
  website:   { label: 'الموقع',        hosts: null, auto: true }
};

function ensure() {
  D.db.exec(`
    CREATE TABLE IF NOT EXISTS dz_social_links(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_key TEXT NOT NULL,
      platform TEXT NOT NULL CHECK(platform IN ('facebook','instagram','tiktok','linkedin','whatsapp','website')),
      url TEXT NOT NULL,
      code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'unverified' CHECK(status IN ('unverified','verified')),
      method TEXT NOT NULL DEFAULT '',
      fail_reason TEXT NOT NULL DEFAULT '',
      verified_at TEXT,
      verified_by TEXT NOT NULL DEFAULT '',
      last_check_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_key, platform)
    );
    CREATE INDEX IF NOT EXISTS idx_dz_social_user ON dz_social_links(user_key, status);
  `);
}
ensure();

function newCode() { return 'dz-verify-' + crypto.randomBytes(5).toString('hex'); }
function hostOk(host, list) { host = host.toLowerCase(); return list.some(h => host === h || host.endsWith('.' + h)); }
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const s = ip.toLowerCase();
  return s === '::1' || s === '::' || s.startsWith('fc') || s.startsWith('fd') || s.startsWith('fe80') || s.startsWith('::ffff:');
}
/* واتساب: نقبل رقم لوحده أو أي لينك واتساب (wa.me / api.whatsapp.com / chat.whatsapp.com / whatsapp://). */
function normWhatsApp(raw, bad) {
  let s = String(raw || '').trim();
  if (!s) return s;
  const scheme = s.match(/^(whatsapp|wa):\/\/(.*)$/i);
  if (scheme) {
    const m = scheme[2].match(/phone=([+\d]+)/i);
    if (m) return 'https://wa.me/' + m[1].replace(/\D/g, '');
    s = 'https://' + scheme[2];
  }
  if (/^[+\d][\d\s\-().]*$/.test(s)) {
    const d = s.replace(/\D/g, '');
    if (d.length < 8 || d.length > 15) throw bad('الرقم غير صحيح');
    if (d.charAt(0) === '0') throw bad('اكتب الرقم بكود الدولة، مثال 201xxxxxxxxx');
    return 'https://wa.me/' + d;
  }
  return s;
}

function cleanUrl(platform, raw, bad) {
  const cfg = PLATFORMS[platform];
  if (!cfg) throw bad('منصة غير معروفة');
  let s = String(raw || '').trim();
  if (platform === 'whatsapp') s = normWhatsApp(s, bad);
  if (!s) throw bad('الرابط مطلوب');
  if (s.length > 300) throw bad('الرابط طويل');
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try { u = new URL(s); } catch (e) { throw bad('الرابط غير صحيح'); }
  if (u.protocol !== 'https:') throw bad('يجب أن يكون الرابط https');
  if (u.username || u.password) throw bad('الرابط غير صحيح');
  if (cfg.hosts && !hostOk(u.hostname, cfg.hosts)) throw bad('يجب أن يكون الرابط من ' + cfg.label);
  if (!u.hostname.includes('.') || net.isIP(u.hostname)) throw bad('الرابط غير صحيح');
  u.hash = '';
  return u.toString();
}

/* جلب آمن: https بس، رفض العناوين الداخلية، مهلة، سقف حجم، تحويلات يدوية (٣ بحد أقصى). */
async function safeGet(startUrl) {
  let url = startUrl;
  for (let hop = 0; hop < 4; hop++) {
    const u = new URL(url);
    if (u.protocol !== 'https:') return { err: 'redirect_not_https' };
    let addrs;
    try { addrs = await dns.lookup(u.hostname, { all: true }); } catch (e) { return { err: 'dns_failed' }; }
    if (!addrs.length || addrs.some(a => privateIp(a.address))) return { err: 'blocked_address' };
    let r;
    try {
      r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(8000),
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; DizielVerify/1.0)', 'accept': 'text/html,text/plain' } });
    } catch (e) { return { err: 'fetch_failed' }; }
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      try { url = new URL(r.headers.get('location'), u).toString(); } catch (e) { return { err: 'bad_redirect' }; }
      if (/login|signin|checkpoint|authwall/i.test(url)) return { err: 'login_wall' };
      continue;
    }
    if (r.status === 403 || r.status === 429 || r.status === 999 || r.status === 401) return { err: 'blocked_by_site', status: r.status };
    if (r.status < 200 || r.status >= 300) return { err: 'http_' + r.status };
    const reader = r.body.getReader(); const chunks = []; let n = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length; chunks.push(value);
      if (n > 600000) { try { await reader.cancel(); } catch (e) {} break; }
    }
    return { text: Buffer.concat(chunks).toString('utf8'), finalUrl: url };
  }
  return { err: 'too_many_redirects' };
}

const REASONS = {
  dns_failed: 'الدومين لا يُحل', fetch_failed: 'تعذر فتح الصفحة', blocked_address: 'عنوان غير مسموح',
  login_wall: 'المنصة طلبت تسجيل دخول للصفحة، اطلب توثيق يدوي من الموظف',
  blocked_by_site: 'المنصة منعت الفحص الآلي، اطلب توثيق يدوي من الموظف',
  code_not_found: 'الكود غير موجود في الصفحة. اكتبه في البيو أو الوصف وجرّب مرة أخرى',
  redirect_not_https: 'تحويل لرابط غير آمن', bad_redirect: 'تحويل غير صحيح', too_many_redirects: 'تحويلات كتير',
  manual_only: 'واتساب بيتوثّق يدويًا من الموظف'
};
function reasonText(k) { return REASONS[k] || ('تعذر الفحص (' + k + ')'); }

/* المنصات بترجّع 200 بصفحة دخول: لو الكود مش موجود والصفحة شكلها دخول، السبب login_wall مش code_not_found. */
function looksLikeLoginWall(t) {
  return /log\s?in to (continue|see)|you must log in|sign in to (continue|see)|sign in to|join (now|linkedin) to see|authwall|name="password"|type="password"|تسجيل الدخول|سجّل الدخول/i.test(t.slice(0, 400000));
}

async function autoVerify(row) {
  const cfg = PLATFORMS[row.platform];
  if (!cfg.auto) return { ok: false, reason: 'manual_only' };
  const page = await safeGet(row.url);
  if (page.err) {
    if (!(row.platform === 'website' && page.err.startsWith('http_'))) return { ok: false, reason: page.err };
  }
  let sawWall = false;
  if (page.text) {
    if (row.platform === 'website') {
      const metas = page.text.match(/<meta\b[^>]*>/gi) || [];
      for (const m of metas) {
        if (/name\s*=\s*["']diziel-site-verification["']/i.test(m) && m.indexOf(row.code) >= 0) return { ok: true, method: 'meta' };
      }
    } else if (page.text.indexOf(row.code) >= 0) {
      return { ok: true, method: 'bio_code' };
    } else if (looksLikeLoginWall(page.text)) sawWall = true;
  }
  if (row.platform === 'website') {
    const o = new URL(row.url);
    const f = await safeGet(o.origin + '/.well-known/diziel-verify.txt');
    if (f.text && f.text.trim().split(/\s+/).indexOf(row.code) >= 0) return { ok: true, method: 'well_known' };
  }
  return { ok: false, reason: sawWall ? 'login_wall' : 'code_not_found' };
}

function view(r, includeCode) {
  const o = { id: r.id, platform: r.platform, label: PLATFORMS[r.platform].label, url: r.url, status: r.status,
    verified_at: r.verified_at, method: r.method, last_check_at: r.last_check_at,
    fail_reason: r.fail_reason ? reasonText(r.fail_reason) : '', auto: PLATFORMS[r.platform].auto };
  if (includeCode) o.code = r.code;
  return o;
}

function publicLinks(key) {
  if (!key) return [];
  return D.db.prepare("SELECT platform, url, verified_at FROM dz_social_links WHERE user_key = ? AND status = 'verified' ORDER BY id").all(String(key))
    .map(r => ({ platform: r.platform, label: PLATFORMS[r.platform].label, url: r.url, verified: true, verified_at: r.verified_at }));
}

async function route({ req, res, url, p, method, send, readBody, bad, forbid, nf, u }) {
  if (p[0] !== 'social') return false;
  if (!u) throw forbid('يجب تسجيل الدخول');
  const key = userKey(u);
  if (!key) throw forbid('حساب غير صالح');

  if (p[1] === 'mine') {
    if (p.length === 2 && method === 'GET') {
      const rows = D.db.prepare('SELECT * FROM dz_social_links WHERE user_key = ? ORDER BY id').all(key);
      send(res, 200, { items: rows.map(r => view(r, true)), platforms: Object.keys(PLATFORMS).map(k => ({ platform: k, label: PLATFORMS[k].label, auto: PLATFORMS[k].auto })) });
      return true;
    }
    const platform = p[2];
    if (!PLATFORMS[platform]) throw nf('منصة غير معروفة');
    if (p.length === 3 && method === 'PUT') {
      const b = (await readBody(req)) || {};
      const link = cleanUrl(platform, b.url, bad);
      const now = D.now();
      const ex = D.db.prepare('SELECT * FROM dz_social_links WHERE user_key = ? AND platform = ?').get(key, platform);
      if (ex && ex.url === link) { send(res, 200, { item: view(ex, true) }); return true; }
      if (ex) D.db.prepare("UPDATE dz_social_links SET url=?, code=?, status='unverified', method='', fail_reason='', verified_at=NULL, verified_by='', updated_at=? WHERE id=?").run(link, newCode(), now, ex.id);
      else D.db.prepare('INSERT INTO dz_social_links(user_key, platform, url, code, created_at, updated_at) VALUES (?,?,?,?,?,?)').run(key, platform, link, newCode(), now, now);
      D.bump();
      send(res, 200, { item: view(D.db.prepare('SELECT * FROM dz_social_links WHERE user_key = ? AND platform = ?').get(key, platform), true) });
      return true;
    }
    if (p.length === 3 && method === 'DELETE') {
      D.db.prepare('DELETE FROM dz_social_links WHERE user_key = ? AND platform = ?').run(key, platform);
      D.bump();
      send(res, 200, { ok: true });
      return true;
    }
    if (p.length === 4 && p[3] === 'verify' && method === 'POST') {
      const row = D.db.prepare('SELECT * FROM dz_social_links WHERE user_key = ? AND platform = ?').get(key, platform);
      if (!row) throw nf('ضيف الرابط الأول');
      if (row.last_check_at && Date.now() - Date.parse(row.last_check_at.replace(' ', 'T') + 'Z') < 15000) throw bad('انتظر ثوانٍ وحاول مرة أخرى');
      let r;
      try { r = await autoVerify(row); } catch (e) { r = { ok: false, reason: 'fetch_failed' }; }
      const now = D.now();
      if (r.ok) D.db.prepare("UPDATE dz_social_links SET status='verified', method=?, fail_reason='', verified_at=?, verified_by='auto', last_check_at=?, updated_at=? WHERE id=?").run(r.method, now, now, now, row.id);
      else D.db.prepare("UPDATE dz_social_links SET status='unverified', fail_reason=?, last_check_at=?, updated_at=? WHERE id=?").run(r.reason, now, now, row.id);
      D.bump();
      send(res, 200, { item: view(D.db.prepare('SELECT * FROM dz_social_links WHERE id = ?').get(row.id), true) });
      return true;
    }
    throw nf('مسار غير موجود');
  }

  if (p[1] === 'admin') {
    if (!isStaff(u)) throw forbid('للموظفين فقط');
    if (p.length === 2 && method === 'GET') {
      const st = (url.searchParams.get('status') || '').trim();
      const rows = st ? D.db.prepare('SELECT * FROM dz_social_links WHERE status = ? ORDER BY updated_at DESC LIMIT 500').all(st)
                      : D.db.prepare('SELECT * FROM dz_social_links ORDER BY updated_at DESC LIMIT 500').all();
      send(res, 200, { items: rows.map(r => Object.assign({ user_key: r.user_key, verified_by: r.verified_by }, view(r, true))) });
      return true;
    }
    const id = parseInt(p[2] || '', 10);
    if (!id || String(id) !== String(p[2])) throw nf('غير موجود');
    const row = D.db.prepare('SELECT * FROM dz_social_links WHERE id = ?').get(id);
    if (!row) throw nf('غير موجود');
    const now = D.now();
    if (p[3] === 'verify' && method === 'POST') {
      D.db.prepare("UPDATE dz_social_links SET status='verified', method='manual', fail_reason='', verified_at=?, verified_by=?, updated_at=? WHERE id=?").run(now, 'staff:' + actorOf(u), now, id);
    } else if (p[3] === 'unverify' && method === 'POST') {
      D.db.prepare("UPDATE dz_social_links SET status='unverified', method='', verified_at=NULL, verified_by='', updated_at=? WHERE id=?").run(now, id);
    } else throw nf('مسار غير موجود');
    D.bump();
    send(res, 200, { item: view(D.db.prepare('SELECT * FROM dz_social_links WHERE id = ?').get(id), true) });
    return true;
  }
  throw nf('مسار غير موجود');
}

module.exports = { route, ensure, publicLinks, PLATFORMS };
