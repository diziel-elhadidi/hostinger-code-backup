'use strict';
// ============================================================================
// tendersfeed.js — ربط المناقصات الحكومية تلقائي (بند «ربط مناقصات حكومية تلقائي»)
//
// اللي كان موجود بالاسم التاني: شاشة المناقصات نفسها (tenders.js + كيان tenders في meta.js)
// كاملة — تسجيل، تسعير، تقديم، نتيجة، تحويل لعقد. الناقص كان **دخول** المناقصة: التسجيل يدوي
// بالكامل، ومفيش لا مصدر ولا مطابقة مسارات ولا تنبيه.
//
// اللي بيعمله الموديول:
//   - يستقبل إعلانات من مصدر (دفعة JSON: ref_no/title/issuer/deadline/scope/url) ويخزّنها في tender_feed.
//   - يمنع التكرار: بصمة (المصدر + رقم الإعلان)، وكمان مطابقة رقم المناقصة مع اللي مسجل في tenders
//     — فمستحيل يتعمل سجل تاني لمناقصة مسجلة بإيد حد.
//   - يطابق المسارات: الإعلان بيتقارن بخطوطنا (من/إلى) اللي في الطلبات، واللي يطابق بيفتح
//     مناقصة حقيقية في الكيان الموجود (D.insert('tenders')) بحالة «جديدة» — مش نسخة موازية.
//   - اللي مايطابقش بيفضل في الطابور للمراجعة اليدوية (مفيش إنشاء تلقائي على العمياني).
//   - السحب من مصدر خارجي مقفول افتراضيًا: مفيش رابط في الإعدادات = مفيش سحب.
//
//   GET  /api/tenders-feed?status=        طابور الإعلانات
//   GET  /api/tenders-feed/summary        عدّاد لكل حالة + آخر المطابقات
//   POST /api/tenders-feed/ingest         دفعة إعلانات { source, items:[…] }
//   POST /api/tenders-feed/pull           سحب من المصدر المضبوط (مقفول لو مفيش رابط)
//   POST /api/tenders-feed/:id/register   تسجيل إعلان اتأجل (بعد استكمال الناقص)
//   POST /api/tenders-feed/:id/reject     رفض إعلان بسبب
// ============================================================================
const crypto = require('node:crypto');
const D = require('./db');
const NT = require('./notify');

const WRITE = ['admin', 'executive', 'sales'];
const READ = WRITE.concat(['operations', 'reviewer']);
const MIN_SCORE_DEFAULT = 10;             // مطابقة خط واحد = ١٠
const STATUS = ['وارد', 'مطابق', 'غير مطابق', 'مسجل', 'ناقص', 'مرفوض'];

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const need = (u, roles, msg) => { if (!u || !roles.includes(u.role)) throw forbid(msg); };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 300);
const today = () => new Date().toISOString().slice(0, 10);
function setting(k) { try { const s = D.getSettings() || {}; return s[k]; } catch (e) { return null; } }

D.db.exec(`CREATE TABLE IF NOT EXISTS tender_feed (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  ref_no TEXT,
  title TEXT,
  issuer TEXT,
  announced_at TEXT,
  deadline TEXT,
  scope_text TEXT,
  url TEXT,
  fingerprint TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'وارد',
  score INTEGER NOT NULL DEFAULT 0,
  matches TEXT,
  tender TEXT,
  note TEXT,
  ingested_at TEXT,
  ingested_by TEXT,
  decided_at TEXT,
  decided_by TEXT,
  created_at TEXT
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS tender_feed_status ON tender_feed(status)');

// ---------- تطبيع النص العربي والمطابقة (منطق نقي — بيختبر لوحده) ----------
function norm(s) {
  return String(s == null ? '' : s)
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[^\u0621-\u064A0-9a-zA-Z]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim().toLowerCase();
}

// scope: نص كراسة الشروط. lanes: [{from,to}] خطوطنا.
// بترجّع { score, hits:[{from,to}] } — كل خط مطابق = ١٠.
function matchScope(scope, lanes) {
  const t = norm(scope);
  const hits = [];
  if (!t) return { score: 0, hits };
  const seen = new Set();
  for (const ln of (lanes || [])) {
    const a = norm(ln && ln.from), b = norm(ln && ln.to);
    if (!a || !b || a.length < 3 || b.length < 3) continue;
    if (t.includes(a) && t.includes(b)) {
      const key = a + '|' + b;
      if (seen.has(key)) continue;
      seen.add(key);
      hits.push({ from: String(ln.from), to: String(ln.to) });
    }
  }
  return { score: hits.length * 10, hits };
}

// الخطوط اللي بنشحن عليها فعلاً: آخر ٣٠٠ طلب مسجّل
function lanes() {
  try {
    const rows = D.db.prepare("SELECT from_place, to_place FROM offers WHERE COALESCE(from_place,'')<>'' AND COALESCE(to_place,'')<>''" + D.noTest('offers') + " ORDER BY id DESC LIMIT 300").all();
    return rows.map((r) => ({ from: r.from_place, to: r.to_place }));
  } catch (e) { return []; }
}

function fingerprint(source, ref, item) {
  const s = String(source || '') + '|' + (String(ref || '').trim() || (String(item && item.title || '') + '|' + String(item && item.issuer || '') + '|' + String(item && item.deadline || '')));
  return crypto.createHash('sha1').update(s).digest('hex');
}

function existingTender(refNo, issuer) {
  const r = clip(refNo, 150);
  if (!r) return null;
  try { return D.db.prepare('SELECT code FROM tenders WHERE ref_no=? LIMIT 1').get(r) || null; } catch (e) { return null; }
}

function notifyTeam(title, titleEn, body, bodyEn, tag) {
  try {
    const ids = NT.staff(['admin', 'executive', 'sales']);
    if (ids && ids.length) NT.safe(() => NT.notify(ids, { title, title_en: titleEn, body, body_en: bodyEn, url: '/staff/#/tenders', type: 'tenders', tag }));
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'tendersfeed.js:notifyTeam' }); } catch (x) { } }
}

// ---------- استقبال دفعة ----------
function ingest(b, u) {
  need(u, WRITE, 'استقبال المناقصات للمبيعات والإدارة');
  const source = clip(b && b.source, 80);
  if (!source) throw err('اكتب اسم المصدر');
  const items = Array.isArray(b && b.items) ? b.items : null;
  if (!items || !items.length) throw err('مفيش إعلانات في الدفعة');
  if (items.length > 500) throw err('الدفعة كبيرة: ٥٠٠ إعلان أقصى في المرة');
  const minScore = Number(setting('tender_feed_min_score')) > 0 ? Number(setting('tender_feed_min_score')) : MIN_SCORE_DEFAULT;
  const LN = lanes();
  const out = { source, received: items.length, created: [], matched: [], duplicate: 0, unmatched: 0, incomplete: 0, existing: 0 };
  for (const it of items) {
    const ref = clip(it && (it.ref_no || it.ref), 150) || null;
    const fp = fingerprint(source, ref, it);
    if (D.db.prepare('SELECT 1 x FROM tender_feed WHERE fingerprint=?').get(fp)) { out.duplicate++; continue; }
    const title = clip(it && it.title, 260), issuer = clip(it && (it.issuer || it.entity), 200);
    const deadline = clip(it && it.deadline, 10), scope = clip(it && (it.scope || it.scope_text || it.details), 4000);
    const url = clip(it && (it.url || it.link), 500) || null;
    const m = matchScope(scope || title, LN);
    const base = { source, ref_no: ref, title: title || null, issuer: issuer || null, announced_at: clip(it && it.announced_at, 10) || null, deadline: deadline || null, scope_text: scope || null, url, fingerprint: fp, score: m.score, matches: JSON.stringify(m.hits), ingested_at: D.now(), ingested_by: (u && u.username) || null, created_at: D.now() };
    let status = 'وارد', tender = null, note = null;
    const ex = existingTender(ref, issuer);
    if (ex) { status = 'مسجل'; tender = ex.code; note = 'مسجلة بالفعل في المناقصات — مفيش تكرار'; out.existing++; }
    else if (!title || !issuer || !deadline) { status = 'ناقص'; note = 'ناقص: ' + [!title && 'الموضوع', !issuer && 'الجهة', !deadline && 'آخر ميعاد'].filter(Boolean).join('، '); out.incomplete++; }
    else if (m.score >= minScore) {
      try {
        tender = D.insert('tenders', {
          ref_no: ref || undefined, title, issuer, deadline,
          channel: 'إعلان حكومي', source_ref: url || undefined,
          scope_desc: scope || undefined, status: 'جديدة',
          notes: 'وارد آلي من ' + source + (m.hits.length ? ' — مطابقة ' + m.hits.length + ' خط' : ''),
        }, (u && u.username) || 'system');
        status = 'مطابق'; out.matched.push(tender);
      } catch (e) { status = 'غير مطابق'; note = 'فشل إنشاء المناقصة: ' + (e && e.message); }
    } else { status = 'غير مطابق'; note = 'مفيش خط مطابق — للمراجعة'; out.unmatched++; }
    D.db.prepare(`INSERT INTO tender_feed(source,ref_no,title,issuer,announced_at,deadline,scope_text,url,fingerprint,status,score,matches,tender,note,ingested_at,ingested_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(base.source, base.ref_no, base.title, base.issuer, base.announced_at, base.deadline, base.scope_text, base.url, base.fingerprint, status, base.score, base.matches, tender, note, base.ingested_at, base.ingested_by, base.created_at);
    out.created.push({ ref_no: ref, title, status, tender, score: m.score });
  }
  if (out.matched.length) {
    notifyTeam('مناقصات مطابقة للمسارات: ' + out.matched.length, out.matched.length + ' matching tenders', out.matched.slice(0, 3).join('، ') + ' — راجعها في شاشة المناقصات.', out.matched.slice(0, 3).join(', '), 'tf-' + Date.now());
  }
  try { D.audit((u && u.username) || 'system', 'tender_feed_ingest', 'tenders', source, { received: out.received, matched: out.matched.length, unmatched: out.unmatched }); } catch (e) { }
  return out;
}

// ---------- سحب من مصدر خارجي (مقفول افتراضيًا) ----------
async function pull(b, u) {
  const url = clip((b && b.url) || setting('tender_feed_source_url'), 500);
  if (!url) throw err('مفيش مصدر مضبوط (tender_feed_source_url) — الاستقبال شغال عبر /ingest بس');
  if (!/^https:\/\//i.test(url)) throw err('المصدر لازم يكون https');
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 15000);
  let items;
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { accept: 'application/json' } });
    if (!r.ok) throw err('المصدر رد ' + r.status);
    const j = await r.json();
    items = Array.isArray(j) ? j : (Array.isArray(j && j.items) ? j.items : null);
  } catch (e) { throw err('السحب فشل: ' + (e && e.message)); } finally { clearTimeout(to); }
  if (!items) throw err('رد المصدر مش قايمة إعلانات');
  return ingest({ source: clip(b && b.source, 80) || 'مصدر خارجي', items }, u);
}

function rows(q) {
  const o = q || {};
  let list = D.db.prepare('SELECT * FROM tender_feed ORDER BY id DESC LIMIT 300').all();
  if (o.status) list = list.filter((r) => r.status === o.status);
  return list.map((r) => { let m = []; try { m = JSON.parse(r.matches || '[]'); } catch (e) { } return Object.assign({}, r, { matches: m }); });
}
function summary() {
  const all = D.db.prepare('SELECT status, COUNT(*) c FROM tender_feed GROUP BY status').all();
  const by = {}; for (const r of all) by[r.status] = r.c;
  return { total: all.reduce((a, r) => a + r.c, 0), by_status: by, recent_matched: D.db.prepare("SELECT id, ref_no, title, issuer, deadline, tender, score FROM tender_feed WHERE status='مطابق' ORDER BY id DESC LIMIT 10").all(), source_url: clip(setting('tender_feed_source_url'), 500) || null };
}
function row(id) { return D.db.prepare('SELECT * FROM tender_feed WHERE id=?').get(Number(id)) || null; }

function register(id, b, u) {
  need(u, WRITE, 'تسجيل مناقصة للمبيعات والإدارة');
  const r = row(id); if (!r) throw nf('الإعلان غير موجود');
  if (r.tender) throw err('الإعلان متسجل خلاص في المناقصة ' + r.tender);
  const title = clip((b && b.title) || r.title, 260), issuer = clip((b && b.issuer) || r.issuer, 200), deadline = clip((b && b.deadline) || r.deadline, 10);
  if (!title || !issuer || !deadline) throw err('الموضوع والجهة وآخر ميعاد مطلوبين عشان يتسجل');
  const code = D.insert('tenders', { ref_no: clip((b && b.ref_no) || r.ref_no, 150) || undefined, title, issuer, deadline, channel: 'إعلان حكومي', source_ref: r.url || undefined, scope_desc: r.scope_text || undefined, status: 'جديدة', notes: 'تسجيل يدوي من طابور ' + r.source }, (u && u.username) || 'system');
  D.db.prepare("UPDATE tender_feed SET status='مطابق', tender=?, note=?, decided_at=?, decided_by=? WHERE id=?").run(code, 'اتسجلت يدويًا', D.now(), (u && u.username) || null, r.id);
  try { D.audit((u && u.username) || 'system', 'tender_feed_register', 'tenders', code, { feed: r.id }); } catch (e) { }
  return Object.assign(row(id), { tender: code });
}
function reject(id, b, u) {
  need(u, WRITE, 'رفض إعلان للمبيعات والإدارة');
  const r = row(id); if (!r) throw nf('الإعلان غير موجود');
  const why = clip(b && b.reason, 300); if (!why) throw err('اكتب سبب الرفض');
  D.db.prepare("UPDATE tender_feed SET status='مرفوض', note=?, decided_at=?, decided_by=? WHERE id=?").run(why, D.now(), (u && u.username) || null, r.id);
  return row(id);
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'tenders-feed') return false;
  if (!u) throw forbid('محتاج تسجيل دخول');
  if (!READ.includes(u.role)) throw forbid('طابور المناقصات للمبيعات والإدارة والتشغيل');
  if (method === 'GET' && p[1] === 'summary') { send(ctx.res, 200, summary()); return true; }
  if (method === 'GET' && !p[1]) { const q = ctx.url && ctx.url.searchParams; send(ctx.res, 200, { rows: rows({ status: q && q.get('status') }) }); return true; }
  if (method === 'POST' && p[1] === 'ingest') { if (!WRITE.includes(u.role)) throw forbid('استقبال المناقصات للمبيعات والإدارة'); send(ctx.res, 200, ingest(await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[1] === 'pull') { if (!WRITE.includes(u.role)) throw forbid('سحب المناقصات للمبيعات والإدارة'); send(ctx.res, 200, await pull(await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[1] && p[2] === 'register') { if (!WRITE.includes(u.role)) throw forbid('تسجيل مناقصة للمبيعات والإدارة'); send(ctx.res, 200, register(decodeURIComponent(p[1]), await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[1] && p[2] === 'reject') { if (!WRITE.includes(u.role)) throw forbid('رفض إعلان للمبيعات والإدارة'); send(ctx.res, 200, reject(decodeURIComponent(p[1]), await readBody(ctx.req), u)); return true; }
  return false;
}

module.exports = { route, ingest, pull, matchScope, norm, lanes, rows, summary, register, reject, fingerprint, STATUS, WRITE, READ };
