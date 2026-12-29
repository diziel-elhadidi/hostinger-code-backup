'use strict';
// tendersfeed.js — UJ-NEW-10 ربط مناقصات حكومية (بريف ١٦ · ٣٠ ديسمبر ٢٠٢٦)
// القاعدة الأولى (قرار محمد): لو المصدر اتكسر، النظام يفضل شغال من غيره.
// أي فشل — شبكة، تغيّر شكل، 404 — بيتسجل ومش بيرمي استثناء، وكل مصدر في try/catch لوحده.
// المناقصات اليدوية مش بتتأثر. المصدر المعطّل بيتخطى. السطر اللي ملهوش ref بيتخطى (مفيش مطابقة بالعنوان).

const DEFAULTS = {
  fail_limit: 3,          // ٣ فشل ورا بعض ⇒ المصدر يتعطّل
  timeout_ms: 8000,       // مهلة السحب
  max_attempts: 2,        // محاولات محدودة — لو رفض نتوقف مش نلف عليه
  interval_h: 6,
  status_new: 'جديدة'
};

const r2 = (n) => Math.round(Number(n) * 100) / 100;
const str = (v) => String(v == null ? '' : v).trim();
const numOrNull = (v) => { const n = Number(String(v == null ? '' : v).replace(/[^\d.\-]/g, '')); return Number.isFinite(n) ? r2(n) : null; };
const dayOrNull = (v) => { const s = str(v).slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };

const ensureSql = [
  "CREATE TABLE IF NOT EXISTS tender_sources (code TEXT PRIMARY KEY, name TEXT, url TEXT, kind TEXT, active INTEGER DEFAULT 1, last_ok_at TEXT, last_err TEXT, fail_streak INTEGER DEFAULT 0, disabled_at TEXT)",
  "CREATE TABLE IF NOT EXISTS tender_feed_log (id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT, at TEXT, ok INTEGER, fetched INTEGER, inserted INTEGER, updated INTEGER, skipped INTEGER, error TEXT, note TEXT)"
];

function dbOf(d) {
  const db = d && d.db ? d.db : (() => { try { return require('./db').db; } catch (e) { return null; } })();
  if (!db) throw Object.assign(new Error('قاعدة البيانات مش متاحة'), { status: 500 });
  return db;
}
function ensure(db) { for (const q of ensureSql) db.exec(q); }

// ---- التطبيع: سطر ناقص = null (بيتسجل ويتخطى، مش بيكسر الدفعة) ----
function normalize(raw, source) {
  const x = raw || {};
  const src = source || {};
  const ref = str(x.ref || x.ref_no || x.tender_ref || x.code || x.id);
  const title = str(x.title || x.name || x.subject);
  if (!ref || !title) return null;
  return {
    ref,
    title,
    buyer: str(x.buyer || x.issuer || x.entity || x.organization) || null,
    deadline: dayOrNull(x.deadline || x.close_at || x.closing_date),
    value: numOrNull(x.value != null ? x.value : (x.estimated_value != null ? x.estimated_value : x.budget)),
    url: str(x.url || x.link) || str(src.url) || null
  };
}

// ---- المطابقة: source + ref. موجود ⇒ تحديث الموعد والقيمة · جديد ⇒ إنشاء بحالة «جديدة» ----
function upsert(items, d) {
  const db = dbOf(d); ensure(db);
  const now = (d && d.now) || new Date().toISOString();
  const who = str(d && d.user) || 'tendersfeed';
  const stNew = (d && d.settings && d.settings.status_new) || DEFAULTS.status_new;
  let inserted = 0, updated = 0, skipped = 0;
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || !it.ref || !it.title) { skipped++; continue; }
    const key = str(it.source) + '|' + str(it.ref);
    const row = db.prepare('SELECT code FROM tenders WHERE source_ref=?').get(key);
    if (row) {
      db.prepare('UPDATE tenders SET deadline=COALESCE(?,deadline), estimated_value=COALESCE(?,estimated_value), updated_at=?, updated_by=? WHERE source_ref=?')
        .run(it.deadline || null, it.value == null ? null : it.value, now, who, key);
      updated++;
    } else {
      const code = 'TN-FEED-' + str(it.source).toUpperCase() + '-' + String(it.ref).replace(/[^A-Za-z0-9]/g, '').slice(0, 24);
      db.prepare('INSERT INTO tenders(code,ref_no,title,issuer,deadline,estimated_value,status,source_ref,notes,created_at,updated_at,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(code, str(it.ref), str(it.title), it.buyer || null, it.deadline || null, it.value == null ? null : it.value, stNew, key, it.url ? ('المصدر: ' + it.url) : null, now, now, who, who);
      inserted++;
    }
  }
  return { inserted, updated, skipped };
}

async function fetchJson(url, d) {
  const cfg = Object.assign({}, DEFAULTS, (d && d.cfg) || {});
  const F = (d && d.fetch) || (typeof fetch === 'function' ? fetch : null);
  if (!F) throw new Error('fetch مش متاح');
  let lastErr = null;
  for (let i = 0; i < cfg.max_attempts; i++) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, cfg.timeout_ms) : null;
    if (timer && timer.unref) timer.unref();
    try {
      const res = await F(url, ctrl ? { signal: ctrl.signal } : {});
      if (!res || !res.ok) throw new Error('HTTP ' + (res && res.status));
      const body = await res.json();
      return body;
    } catch (e) { lastErr = e; }
    finally { if (timer) clearTimeout(timer); }
  }
  throw lastErr || new Error('سحب فاشل');
}

// ---- تشغيل مصدر واحد: مفيش استثناء بيطلع من هنا ----
async function run(sourceCode, d) {
  const db = dbOf(d); ensure(db);
  const now = (d && d.now) || new Date().toISOString();
  const src = db.prepare('SELECT * FROM tender_sources WHERE code=?').get(str(sourceCode));
  if (!src) return { ok: false, skipped: true, reason: 'unknown_source' };
  if (src.disabled_at) return { ok: false, skipped: true, reason: 'disabled' };   // المصدر المعطّل بيتخطى
  const cfg = Object.assign({}, DEFAULTS, (d && d.cfg) || {});
  const log = (o) => { try { db.prepare('INSERT INTO tender_feed_log(source,at,ok,fetched,inserted,updated,skipped,error,note) VALUES(?,?,?,?,?,?,?,?,?)').run(str(sourceCode), now, o.ok ? 1 : 0, o.fetched || 0, o.inserted || 0, o.updated || 0, o.skipped || 0, o.error || null, o.note || null); } catch (e) {} };
  try {
    const body = await fetchJson(src.url, d);
    const rows = Array.isArray(body) ? body : (Array.isArray(body && body.items) ? body.items : (Array.isArray(body && body.data) ? body.data : null));
    if (!rows) throw new Error('شكل الرد مش معروف');
    const items = []; let skipped = 0;
    for (const raw of rows) {
      const n = normalize(raw, src);
      if (!n) { skipped++; continue; }
      n.source = str(sourceCode);
      items.push(n);
    }
    const r = upsert(items, d);
    db.prepare('UPDATE tender_sources SET last_ok_at=?, last_err=NULL, fail_streak=0 WHERE code=?').run(now, str(sourceCode));
    log({ ok: true, fetched: rows.length, inserted: r.inserted, updated: r.updated, skipped: skipped + r.skipped });
    return { ok: true, fetched: rows.length, inserted: r.inserted, updated: r.updated, skipped: skipped + r.skipped };
  } catch (e) {
    const msg = String((e && e.message) || e).slice(0, 200);
    const streak = Number(src.fail_streak || 0) + 1;
    const limit = Number((d && d.cfg && d.cfg.fail_limit) || DEFAULTS.fail_limit);
    const disable = streak >= limit;
    db.prepare('UPDATE tender_sources SET last_err=?, fail_streak=?, disabled_at=COALESCE(disabled_at,?) WHERE code=?').run(msg, streak, disable ? now : null, str(sourceCode));
    log({ ok: false, error: msg, note: disable ? ('اتعطّل بعد ' + streak + ' فشل') : ('فشل ' + streak) });
    if (disable && d && typeof d.notify === 'function') { try { d.notify({ source: str(sourceCode), streak, error: msg }); } catch (e2) {} }   // إشعار مرة واحدة
    return { ok: false, error: msg, streak, disabled: disable };
  }
}

async function runAll(d) {
  const db = dbOf(d); ensure(db);
  const rows = db.prepare('SELECT code FROM tender_sources WHERE active=1 AND disabled_at IS NULL').all();
  const out = [];
  for (const r of rows) {   // كل مصدر لوحده — فشل واحد مش بيوقف الباقي
    try { out.push(Object.assign({ source: r.code }, await run(r.code, d))); }
    catch (e) { out.push({ source: r.code, ok: false, error: String((e && e.message) || e) }); }
  }
  return out;
}

function status(d) {
  const db = dbOf(d); ensure(db);
  return db.prepare('SELECT code,name,url,kind,active,last_ok_at,last_err,fail_streak,disabled_at FROM tender_sources ORDER BY code').all()
    .map((r) => ({ code: r.code, name: r.name, url: r.url, kind: r.kind, active: !!r.active, state: r.disabled_at ? 'disabled' : (r.fail_streak ? 'failing' : (r.last_ok_at ? 'ok' : 'new')), last_ok_at: r.last_ok_at, last_err: r.last_err, fail_streak: Number(r.fail_streak || 0), disabled_at: r.disabled_at }));
}

// راوت للشاشة: GET /api/tenders-feed/status · POST /api/tenders-feed/run (أوبس وأدمن)
async function route({ res, p, method, u, send, forbid, nf }) {
  if (!p || p[0] !== 'tenders-feed') return false;
  const can = ['admin', 'executive', 'operations'].includes(String(u && u.role));
  if (!can) throw forbid('حالة ربط المناقصات لموظفي التشغيل والإدارة');
  if (method === 'GET' && p[1] === 'status' && !p[2]) return send(res, 200, { sources: status() }), true;
  if (method === 'POST' && p[1] === 'run' && !p[2]) { const r = await runAll(); return send(res, 200, { runs: r }), true; }
  throw nf();
}

let _timer = null;
// ٣٠ ديسمبر ٢٠٢٦ (قرار محمد): وقّف السحب من أي بوابة حكومية — البند اتأطّر من جديد.
// التايمر مش بيشتغل غير لما settings.tendersfeed_enabled = true صريح. الباقي مؤجل لتغيير النطاق.
function enabled(d) {
  try {
    const S = (d && d.settings) || (require('./db').getSettings ? require('./db').getSettings() : {}) || {};
    const v = S.tendersfeed_enabled;
    return v === true || v === 1 || String(v).toLowerCase() === 'true' || String(v) === '1';
  } catch (e) { return false; }
}
function startTimer(d) {
  if (!enabled(d)) return null;   // مقفول افتراضيًا
  if (_timer) return _timer;
  _timer = setInterval(() => { runAll(d).catch(() => {}); }, DEFAULTS.interval_h * 3600 * 1000);
  if (_timer.unref) _timer.unref();
  return _timer;
}

module.exports = { DEFAULTS, enabled, ensure, normalize, upsert, run, runAll, status, route, startTimer, fetchJson };
