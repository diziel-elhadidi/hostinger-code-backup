const crypto = require('crypto');
const D = require('./db');

const KINDS_AR = { driver: 'سائق', client: 'عميل', supplier: 'مورد', agent: 'وكيل' };
// INVITE-PARTY (٢ يناير ٢٠٢٧، قرار main): دعوة «مورد» بتحمل نوع الطرف — إضافة على الفورم، مش نوع خامس في النموذج.
//   النوع بيتحفظ مع الدعوة وبيتنقل للتسجيل: نوع الطرف على signups.party_type، وفئة المورد (اللي السيرفر بيطلبها) من نفس النوع.
const PARTY = [
  { key: 'owner', ar: 'مالك فرد', en: 'Individual owner', supplier_class: 'فرد' },
  { key: 'agent', ar: 'وكيل', en: 'Agent', supplier_class: 'عام' },
  { key: 'provider', ar: 'مزوّد خدمة', en: 'Service provider', supplier_class: 'خدمة' },
  { key: 'other', ar: 'تاني', en: 'Other', supplier_class: 'عام' },
];
const PARTY_BY_KEY = PARTY.reduce((m, x) => (m[x.key] = x, m), {});
function partyOf(v) { return PARTY_BY_KEY[v] ? String(v) : null; }
function partyLabel(v, lang) { const x = PARTY_BY_KEY[v]; return x ? (/^en/i.test(String(lang || '')) ? x.en : x.ar) : ''; }
function partySupplierClass(v) { const x = PARTY_BY_KEY[v]; return x ? x.supplier_class : null; }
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
  // INVITE-PARTY: نوع الطرف على الدعوة، ونفس النوع على التسجيل — الاتنين بيتضافوا هنا عشان أي قاعدة قديمة تتظبط.
  if (!D.db.prepare('PRAGMA table_info(invite_links)').all().some((c) => c.name === 'party_type')) D.db.exec('ALTER TABLE invite_links ADD COLUMN party_type TEXT');
  try { if (!D.db.prepare('PRAGMA table_info(signups)').all().some((c) => c.name === 'party_type')) D.db.exec('ALTER TABLE signups ADD COLUMN party_type TEXT'); } catch (e) { }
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
    links: links.map((l) => ({ code: l.code, url: '/join?c=' + l.code, signup_at: l.signup_at || null, phone: l.phone || '', name: l.signup_name || '', status: l.signup_status || '', sent_today: l.sent_today || 0, recipient: l.recipient || '', party: l.party_type || null, party_ar: partyLabel(l.party_type), expires_at: l.expires_at || null, expired: isExpired(l) })),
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


// FEAT-CONTACT-INVITES (بند الشيت): دعوة جهة اتصال من داخل التطبيق — كود واحد لرقم واحد، بنفس الحد اليومي.
//   • بياخد الرقم (والاسم اختياري) ويرجّع كود دعوة + اللينك.
//   • لو فيه كود شغال لنفس الرقم (مش منتهي ومش مسجّل) بيرجّعه بدل ما يعمل واحد جديد.
//   • التسجيل بيمشي في نفس مسار الكود العادي (byCode → markSignup) — مفيش مسار تسجيل تاني.
const phoneOf = (v) => String(v == null ? '' : v).replace(/[^\d+]/g, '').trim();

function contactInvite(input, u) {
  ensure();
  const b = input || {};
  const phone = phoneOf(b.phone);
  if (!/^\+?\d{8,15}$/.test(phone)) throw Object.assign(new Error('رقم جهة الاتصال غير صالح'), { http: 400 });
  const kind = KINDS_AR[b.kind] ? String(b.kind) : 'client';
  const party = kind === 'supplier' ? partyOf(b.party) : null;   // نوع الطرف للمورد بس
  const by = String((u && (u.username || u.name)) || 'system');
  const dup = D.db.prepare("SELECT * FROM invite_links WHERE recipient=? AND signup_at IS NULL ORDER BY created_at DESC LIMIT 1").get(phone);
  if (dup && !isExpired(dup)) return { ok: true, reused: true, code: dup.code, url: '/join?c=' + dup.code, phone, kind: dup.kind, party: dup.party_type || null, party_ar: partyLabel(dup.party_type), expires_at: dup.expires_at || null };
  const c = cap(), madeToday = createdAllToday();
  if (madeToday >= c) throw Object.assign(new Error('وصلت لحد الدعوات النهاردة (' + c + '). جرّب بكرة.'), { http: 400 });
  const id = Number(D.db.prepare('INSERT INTO invite_campaigns(name,kind,count,created_by,created_at) VALUES(?,?,?,?,?)').run('دعوة جهة اتصال', kind, 1, by, D.now()).lastInsertRowid);
  const exp = expiryOf(DEFAULT_DAYS);
  const ins = D.db.prepare('INSERT OR IGNORE INTO invite_links(code,campaign_id,kind,created_at,expires_at,recipient,party_type) VALUES(?,?,?,?,?,?,?)');
  let code = null, tries = 0;
  while (!code && tries < 40) { tries++; const t = newCode(); if (ins.run(t, id, kind, D.now(), exp, phone, party).changes) code = t; }
  if (!code) throw Object.assign(new Error('تعذر توليد كود دعوة — جرّب تاني'), { http: 500 });
  return { ok: true, reused: false, code, url: '/join?c=' + code, phone, kind, party, party_ar: partyLabel(party), name: String(b.name || '').trim().slice(0, 80), expires_at: exp, campaign_id: id, invited_by: by };
}

// قايمة دعوات جهات الاتصال: المستخدم يشوف دعواته، والمالك يشوف الكل
function listContact(u) {
  ensure();
  const owner = (() => { try { return require('./itperms').isOwner(u); } catch (e) { return false; } })();
  const sql = "SELECT l.*, c.created_by AS invited_by, c.name AS campaign_name FROM invite_links l LEFT JOIN invite_campaigns c ON c.id=l.campaign_id WHERE l.recipient IS NOT NULL AND l.recipient<>''";
  const rows = owner
    ? D.db.prepare(sql + ' ORDER BY l.created_at DESC LIMIT 200').all()
    : D.db.prepare(sql + ' AND c.created_by=? ORDER BY l.created_at DESC LIMIT 200').all(String((u && (u.username || u.name)) || ''));
  // INVITE-TYPE: الحالة بالعربي + اسم الحملة، عشان الداعي يشوف «مين دخل من أنهي دعوة» من غير حساب في الواجهة.
  return rows.map((r) => ({
    code: r.code, phone: r.recipient || '', kind: r.kind, kind_ar: KINDS_AR[r.kind] || r.kind, url: '/join?c=' + r.code,
    party: r.party_type || null, party_ar: partyLabel(r.party_type),
    created_at: r.created_at || null, signup_at: r.signup_at || null, invited_by: r.invited_by || '',
    campaign: r.campaign_name || 'دعوة جهة اتصال', expired: isExpired(r),
    state: r.signup_at ? 'مسجّل' : (isExpired(r) ? 'منتهية' : 'سارية'),
  }));
}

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

module.exports = { ensure, create, campaign, list, contactInvite, listContact, phoneOf, byCode, byCodeRaw, isExpired, expiryOf, markSignup, markSent, setRecipient, byNumber, cap, setCap, todayOf, KINDS_AR, PARTY, partyOf, partyLabel, partySupplierClass, PENDING, DEFAULT_CAP, DEFAULT_DAYS };
