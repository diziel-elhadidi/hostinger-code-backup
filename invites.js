const crypto = require('crypto');
const D = require('./db');

const KINDS_AR = { driver: 'سائق', client: 'عميل', supplier: 'مورد', agent: 'وكيل' };
const PENDING = 'بانتظار المراجعة';
const DEFAULT_CAP = 30;

function ensure() {
  D.db.exec("CREATE TABLE IF NOT EXISTS invite_campaigns (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, kind TEXT, count INTEGER, created_by TEXT, created_at TEXT)");
  D.db.exec("CREATE TABLE IF NOT EXISTS invite_links (code TEXT PRIMARY KEY, campaign_id INTEGER, kind TEXT, created_at TEXT, signup_id INTEGER, user_id INTEGER, phone TEXT, signup_at TEXT)");
  D.db.exec("CREATE TABLE IF NOT EXISTS invite_sends (id INTEGER PRIMARY KEY AUTOINCREMENT, link_code TEXT, campaign_id INTEGER, day TEXT, marked_by TEXT, marked_at TEXT)");
  if (!D.db.prepare('PRAGMA table_info(invite_links)').all().some((c) => c.name === 'recipient')) D.db.exec('ALTER TABLE invite_links ADD COLUMN recipient TEXT');   // 2026-12-08: الرقم الذي سيُرسل إليه الرابط (اختياري)
  // UJ-VR-02 (٢٥ ديسمبر ٢٠٢٦): صلاحية زمنية للكود — الكود اللي عدّت مدة صلاحيته مايتقبلش في /join ولا في التسجيل.
  // الأكواد القديمة (قبل الهجرة) expires_at بتاعها فاضي = من غير صلاحية، فمفيش كود شغال بيتقفل بالغلط.
  if (!D.db.prepare('PRAGMA table_info(invite_links)').all().some((c) => c.name === 'expires_at')) D.db.exec('ALTER TABLE invite_links ADD COLUMN expires_at TEXT');
}

const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';
function newCode() { const b = crypto.randomBytes(8); let c = ''; for (let i = 0; i < 8; i++) c += ALPHA[b[i] % ALPHA.length]; return c; }

const day = () => require('./dzday').today();

function cap() {
  try { const r = D.db.prepare("SELECT v FROM settings WHERE k='invite_daily_cap'").get(); const n = r ? Math.trunc(+(JSON.parse(r.v) || 0)) : 0; return n > 0 ? n : DEFAULT_CAP; } catch (e) { return DEFAULT_CAP; }
}
function setCap(n) { D.db.prepare("INSERT INTO settings(k,v) VALUES('invite_daily_cap',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify(n)); }

function sentToday(cid) { ensure(); return D.db.prepare('SELECT COUNT(*) c FROM invite_sends WHERE campaign_id=? AND day=?').get(cid, day()).c || 0; }
function createdToday(cid) { ensure(); return D.db.prepare("SELECT COUNT(*) c FROM invite_links WHERE campaign_id=? AND substr(created_at,1,10)=?").get(cid, day()).c || 0; }

function byNumber(cid) {   // عدّاد لكل رقم مستلم داخل الحملة
  ensure();
  return D.db.prepare("SELECT l.recipient AS number, COUNT(*) AS sent FROM invite_sends x JOIN invite_links l ON l.code=x.link_code WHERE x.campaign_id=? AND x.day=? AND l.recipient IS NOT NULL AND l.recipient<>'' GROUP BY l.recipient ORDER BY sent DESC").all(cid, day());
}
function setRecipient(code, number) {
  ensure();
  const v = String(number || '').trim().slice(0, 20);
  D.db.prepare('UPDATE invite_links SET recipient=? WHERE code=?').run(v || null, String(code || '').trim().toLowerCase());
  return byCode(code);
}

function todayOf(cid) {
  const c = cap(), s = sentToday(cid), g = createdToday(cid);
  return { cap: c, sent: s, created: g, left: Math.max(0, c - s), pct: c ? Math.round(s / c * 100) : 0, full: s >= c || g >= c, numbers: byNumber(cid || 0) };
}

function createdAllToday() { ensure(); return D.db.prepare("SELECT COUNT(*) c FROM invite_links WHERE substr(created_at,1,10)=?").get(day()).c || 0; }

const DEFAULT_DAYS = 30;   // UJ-VR-02: الصلاحية الافتراضية للكود ٣٠ يوم
const expiryOf = (days) => new Date(Date.now() + Math.max(1, Math.trunc(+days || DEFAULT_DAYS)) * 86400000).toISOString();
function isExpired(row) {
  if (!row || !row.expires_at) return false;   // فاضي = من غير صلاحية (أكواد قديمة)
  const t = Date.parse(String(row.expires_at).replace(' ', 'T'));
  return Number.isFinite(t) ? t <= Date.now() : false;
}
function create(name, kind, count, by, days) {
  ensure();
  const c = cap(), madeToday = createdAllToday();
  if (madeToday >= c) throw Object.assign(new Error('وصلت لحد اللينكات النهاردة (' + c + '). جرّب بكرة.'), { http: 400 });
  if (count > c - madeToday) count = Math.max(0, c - madeToday);
  if (!count) throw Object.assign(new Error('لا مساحة لروابط جديدة اليوم — الحد ' + c + ' في اليوم.'), { http: 400 });
  const id = Number(D.db.prepare('INSERT INTO invite_campaigns(name,kind,count,created_by,created_at) VALUES(?,?,?,?,?)').run(name, kind, count, by, D.now()).lastInsertRowid);
  const ins = D.db.prepare('INSERT OR IGNORE INTO invite_links(code,campaign_id,kind,created_at,expires_at) VALUES(?,?,?,?,?)');
  const exp = expiryOf(days);
  let made = 0, tries = 0;
  while (made < count && tries < count * 40) { tries++; if (ins.run(newCode(), id, kind, D.now(), exp).changes) made++; }
  return campaign(id);
}

function campaign(id) {
  ensure();
  const c = D.db.prepare('SELECT * FROM invite_campaigns WHERE id=?').get(id);
  if (!c) return null;
  const links = D.db.prepare("SELECT l.*, s.status AS signup_status, s.name AS signup_name, (SELECT COUNT(*) FROM invite_sends x WHERE x.link_code=l.code AND x.day=?) AS sent_today FROM invite_links l LEFT JOIN signups s ON s.id=l.signup_id WHERE l.campaign_id=? ORDER BY l.created_at, l.code").all(day(), id);
  const signups = links.filter((l) => l.signup_at).length;
  const completed = links.filter((l) => l.signup_at && l.signup_status && l.signup_status !== PENDING).length;
  return {
    id: c.id, name: c.name, kind: c.kind, kind_ar: KINDS_AR[c.kind] || c.kind, count: c.count, created_at: c.created_at, created_by: c.created_by,
    today: todayOf(c.id),
    links: links.map((l) => ({ code: l.code, url: '/join?c=' + l.code, signup_at: l.signup_at || null, phone: l.phone || '', name: l.signup_name || '', status: l.signup_status || '', sent_today: l.sent_today || 0, recipient: l.recipient || '', expires_at: l.expires_at || null, expired: isExpired(l) })),
    stats: { links: links.length, signups, completed, pct: links.length ? Math.round(signups / links.length * 100) : 0 },
  };
}

function list() {
  ensure();
  return D.db.prepare('SELECT * FROM invite_campaigns ORDER BY id DESC').all().map((c) => {
    const l = D.db.prepare('SELECT COUNT(*) n, SUM(CASE WHEN signup_at IS NOT NULL THEN 1 ELSE 0 END) s FROM invite_links WHERE campaign_id=?').get(c.id);
    const t = todayOf(c.id);
    return { id: c.id, name: c.name, kind: c.kind, kind_ar: KINDS_AR[c.kind] || c.kind, count: c.count, created_at: c.created_at, links: l.n || 0, signups: l.s || 0, today: t };
  });
}

const byCodeRaw = (code) => { ensure(); return D.db.prepare('SELECT * FROM invite_links WHERE code=?').get(String(code || '').trim().toLowerCase()); };
// UJ-VR-02: byCode بترفض الكود المنتهي (بترجّع null) — وbyCodeRaw بتقرا الصف لأي رسالة أو تدقيق.
const byCode = (code) => { const r = byCodeRaw(code); return isExpired(r) ? null : r; };

function markSignup(code, { sid, uid, phone }) {
  ensure();
  D.db.prepare('UPDATE invite_links SET signup_id=?, user_id=?, phone=?, signup_at=? WHERE code=? AND signup_at IS NULL').run(sid || 0, uid || 0, phone || null, D.now(), String(code || '').trim().toLowerCase());
}

function markSent(code, by, on) {
  ensure();
  const L = byCode(code); if (!L) return null;
  if (on) {
    const t = todayOf(L.campaign_id);
    if (t.sent >= t.cap) throw Object.assign(new Error('وصلت لحد ' + t.cap + ' رابط في اليوم لهذه الحملة. جرّب غدًا.'), { http: 400 });
    D.db.prepare('INSERT INTO invite_sends(link_code,campaign_id,day,marked_by,marked_at) VALUES(?,?,?,?,?)').run(L.code, L.campaign_id, day(), by || '-', D.now());
  } else {
    D.db.prepare('DELETE FROM invite_sends WHERE link_code=? AND day=?').run(L.code, day());
  }
  return todayOf(L.campaign_id);
}

module.exports = { ensure, create, campaign, list, byCode, byCodeRaw, isExpired, expiryOf, markSignup, markSent, setRecipient, byNumber, cap, setCap, todayOf, KINDS_AR, PENDING, DEFAULT_CAP, DEFAULT_DAYS };
