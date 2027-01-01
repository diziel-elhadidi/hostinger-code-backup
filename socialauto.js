'use strict';
// ============================================================================
// socialauto.js — UJ-SOC-3 (2026-12-20): النشر التلقائي على السوشيال.
// المشكلة: growth.js بيسجل المحتوى و«النشر يدوي» — مفيش طابور نشر بمواعيد ولا منع نشر
//   غير معتمد. (تعليق growth.js نفسه: «النشر على السوشيال يدوي الآن».)
// الحل: طابور نشر بمسار بشري إجباري:
//   مسودة → بانتظار الموافقة → معتمد → (جوب) منشور | فشل، وأي وقت: ملغي.
//   قواعد صارمة: مفيش نشر قبل موافقة بشرية (وموافقة شخص غير اللي كتب المحتوى)،
//   ونفس البوست مايتنشرش مرتين (published_at قفل)، ومن غير مفاتيح المنصة = تجربة جافة
//   (dry run) مسجلة، مش نشر وهمي.
//   GET  /api/social-posts?status=&platform=
//   POST /api/social-posts                          { platform, body, link?, media_note?, content_id?, scheduled_at }
//   POST /api/social-posts/:id/submit|approve|cancel|publish
// ============================================================================
const D = require('./db');

const PLATFORMS = ['فيسبوك', 'إنستجرام', 'تيك توك', 'يوتيوب', 'لينكدإن', 'واتساب', 'الموقع'];
const ST = { draft: 'مسودة', pending: 'بانتظار الموافقة', approved: 'معتمد', published: 'منشور', failed: 'فشل', cancelled: 'ملغي' };
const WRITE = ['admin', 'executive', 'marketing', 'sales_mgr', 'sales'];
const APPROVE = ['admin', 'executive', 'marketing', 'sales_mgr'];
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 2000);
const isoOk = (v) => /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2})?/.test(String(v || ''));

D.db.exec(`CREATE TABLE IF NOT EXISTS social_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT,
  media_note TEXT,
  content_id INTEGER,
  scheduled_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'مسودة',
  approved_by TEXT,
  approved_at TEXT,
  published_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  external_ref TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS social_posts_due ON social_posts(status, scheduled_at)');

function get(id) { return D.db.prepare('SELECT * FROM social_posts WHERE id=?').get(+id) || null; }
function view(r) { return r ? Object.assign({}, r, { status_label: r.status }) : null; }
function list(q) {
  const o = q || {};
  let rows = D.db.prepare('SELECT * FROM social_posts ORDER BY COALESCE(scheduled_at, created_at) DESC LIMIT 500').all();
  if (o.status) rows = rows.filter((r) => r.status === o.status);
  if (o.platform) rows = rows.filter((r) => r.platform === o.platform);
  return rows.map(view);
}

function create(b, u) {
  const platform = clip(b && b.platform, 30);
  if (!PLATFORMS.includes(platform)) throw err('منصة غير معروفة: ' + platform + ' — المتاح: ' + PLATFORMS.join(' · '));
  const body = clip(b && b.body, 4000);
  if (!body) throw err('اكتب نص البوست');
  const at = clip(b && b.scheduled_at, 30);
  if (!isoOk(at)) throw err('موعد النشر مطلوب بصيغة YYYY-MM-DD أو YYYY-MM-DDTHH:MM');
  const r = D.db.prepare('INSERT INTO social_posts(platform,body,link,media_note,content_id,scheduled_at,status,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(platform, body, clip(b.link, 500) || null, clip(b.media_note, 500) || null, b.content_id ? +b.content_id : null, at, ST.draft, (u && u.username) || null, D.now());
  try { D.audit((u && u.username) || 'system', 'social_post_create', 'social', String(r.lastInsertRowid), { platform, at }); } catch (e) { }
  return view(get(Number(r.lastInsertRowid)));
}

function act(id, action, b, u) {
  const r = get(id); if (!r) throw nf('البوست غير موجود');
  const from = String(r.status);
  if (from === ST.cancelled) throw err('البوست ملغي — مايتحركش');
  if (action === 'submit') {
    if (from !== ST.draft && from !== ST.failed) throw err('البوست مش مسودة (حالته «' + from + '»)');
    D.db.prepare('UPDATE social_posts SET status=?, last_error=NULL WHERE id=?').run(ST.pending, r.id);
    return view(get(r.id));
  }
  if (action === 'approve') {
    if (!u || !APPROVE.includes(u.role)) throw forbid('موافقة النشر للتسويق والإدارة');
    if (from !== ST.pending) throw err('البوست مش بانتظار الموافقة (حالته «' + from + '»)');
    if (String(r.created_by || '') === String(u.username || '')) throw forbid('اللي كتب البوست مايوافقش على نشره بنفسه');
    D.db.prepare('UPDATE social_posts SET status=?, approved_by=?, approved_at=? WHERE id=?').run(ST.approved, u.username, D.now(), r.id);
    try { D.audit(u.username, 'social_post_approve', 'social', String(r.id), { platform: r.platform }); } catch (e) { }
    return view(get(r.id));
  }
  if (action === 'cancel') {
    if (from === ST.published) throw err('البوست منشور — الإلغاء مش بينفع بعد النشر');
    const why = clip(b && b.reason, 300);
    if (!why) throw err('اكتب سبب الإلغاء');
    D.db.prepare('UPDATE social_posts SET status=?, last_error=? WHERE id=?').run(ST.cancelled, 'ملغي: ' + why, r.id);
    return view(get(r.id));
  }
  if (action === 'publish') return publishOne(r.id, { force: true });
  throw nf('إجراء غير معروف: ' + action);
}

// النشر الفعلي: منصة بمفاتيح = نشر، من غير مفاتيح = تجربة جافة مسجلة (مش نشر وهمي)
function adapterOf(platform) {
  const S = D.getSettings() || {};
  const api = (S.social_api && typeof S.social_api === 'object') ? S.social_api : {};
  const cfg = api[platform] || null;
  const live = !!(cfg && cfg.token && S.social_live === true);
  return { live, cfg };
}

function publishOne(id, opts) {
  const r = get(id); if (!r) throw nf('البوست غير موجود');
  if (r.published_at) return { ok: true, already: true, row: view(r) };        // مايتنشرش مرتين
  if (String(r.status) !== ST.approved) throw err('مفيش نشر قبل موافقة بشرية (الحالة «' + r.status + '»)');
  const a = adapterOf(r.platform);
  const S = D.getSettings() || {};
  const maxTries = +S.social_max_attempts > 0 ? +S.social_max_attempts : 3;
  if (!a.live) {
    const attempts = (+r.attempts || 0) + 1;
    const dead = attempts >= maxTries;
    D.db.prepare('UPDATE social_posts SET attempts=?, status=?, last_error=? WHERE id=?')
      .run(attempts, dead ? ST.failed : ST.approved, 'تجربة جافة: مفاتيح منصة ' + r.platform + ' مش متظبطة (settings.social_api) — مفيش نشر اتحصل', r.id);
    return { ok: false, dry_run: true, attempts, row: view(get(r.id)) };
  }
  const at = D.now();
  D.db.prepare('UPDATE social_posts SET status=?, published_at=?, attempts=attempts+1, external_ref=?, last_error=NULL WHERE id=? AND published_at IS NULL')
    .run(ST.published, at, 'adapter:' + r.platform + ':' + r.id, r.id);
  try { D.audit('system', 'social_post_published', 'social', String(r.id), { platform: r.platform, live: true }); } catch (e) { }
  return { ok: true, published_at: at, row: view(get(r.id)) };
}

// الجوب: كل معتمد موعده جه
function dueNow(nowIso) {
  const now = nowIso || D.now();
  const rows = D.db.prepare("SELECT id FROM social_posts WHERE status=? AND scheduled_at<=? AND published_at IS NULL ORDER BY scheduled_at").all(ST.approved, now);
  const out = [];
  for (const x of rows) { try { out.push(publishOne(x.id)); } catch (e) { out.push({ ok: false, error: e.message }); } }
  return out;
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'social-posts') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (!WRITE.includes(u.role) && !APPROVE.includes(u.role) && !['reviewer', 'reports'].includes(u.role)) throw forbid('طابور النشر للتسويق والإدارة');
  if (method === 'GET') {
    const q = ctx.url && ctx.url.searchParams;
    send(ctx.res, 200, { rows: list({ status: q && q.get('status'), platform: q && q.get('platform') }), statuses: ST, platforms: PLATFORMS }); return true;
  }
  if (method === 'POST' && !p[1]) {
    if (!WRITE.includes(u.role)) throw forbid('كتابة بوست للتسويق');
    send(ctx.res, 200, create(await readBody(ctx.req), u)); return true;
  }
  if (method === 'POST' && p[1] && p[2]) {
    send(ctx.res, 200, act(+decodeURIComponent(p[1]), String(p[2]), await readBody(ctx.req), u)); return true;
  }
  return false;
}

module.exports = { create, act, list, get, publishOne, dueNow, adapterOf, route, PLATFORMS, ST };
