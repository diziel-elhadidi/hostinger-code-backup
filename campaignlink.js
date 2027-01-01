'use strict';
// ============================================================================
// campaignlink.js — UJ-VID-4 (2026-12-20): ربط المحتوى بحملة.
// المشكلة: growth.js بيسجل المحتوى وبيسجل الحملات، وبيربطهم بحقل campaign — بس مفيش
//   مكان واحد يقول: الحملة دي فيها إيه، وأرقامها إيه، وإيه المحتوى اللي لسه مش مربوط.
// الحل: تقرير ربط فوق نفس الجداول (content_items · campaigns) — مفيش جدول جديد:
//   ربط/فك ربط بتحقق من وجود الحملة، وتقرير لكل حملة (محتوى + منشور + مشاهدات/كليكات/ليدز)
//   ومحتوى غير مربوط. الأرقام بتتحسب على المحتوى بتاع الحملة بس (عزل).
//   GET  /api/growth/campaign-links?campaign=&from=&to=
//   POST /api/growth/content/:id/campaign   { campaign }   (فاضي = فك الربط)
// ============================================================================
const D = require('./db');

const STAFF = ['admin', 'executive', 'marketing', 'sales', 'sales_mgr', 'reviewer', 'reports'];
const WRITE = ['admin', 'executive', 'marketing', 'sales', 'sales_mgr'];
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 120);

function campaignOf(code) { try { return D.db.prepare('SELECT * FROM campaigns WHERE 1=1' + D.noTest('campaigns') + ' AND  code=?').get(String(code || '')) || null; } catch (e) { return null; } }
function contentOf(id) { try { return D.db.prepare('SELECT * FROM content_items WHERE 1=1' + D.noTest('content_items') + ' AND  id=?').get(+id) || null; } catch (e) { return null; } }

function link(id, campaign, u) {
  const c = contentOf(id); if (!c) throw nf('المحتوى رقم ' + id + ' غير موجود');
  const code = clip(campaign, 20).toUpperCase();
  if (code) { const cp = campaignOf(code); if (!cp) throw err('كود الحملة ' + code + ' غير موجود'); }
  if (String(c.status) === 'published' || String(c.status) === 'cancelled') {
    if (code !== String(c.campaign || '')) throw err('المحتوى المنشور أو الملغي: الربط مايتغيرش بعد النشر');
  }
  D.db.prepare('UPDATE content_items SET campaign=? WHERE id=?').run(code || null, c.id);
  try { D.audit((u && u.username) || 'system', 'content_campaign_link', 'growth', String(c.id), { from: c.campaign || null, to: code || null }); } catch (e) { }
  const after = contentOf(c.id);
  return { id: after.id, title: after.title, campaign: after.campaign || null };
}

function report(q) {
  const o = q || {};
  const from = clip(o.from, 10), to = clip(o.to, 10);
  const inRange = (r) => { const d = String(r.published_at || r.scheduled_at || r.created_at || '').slice(0, 10); return (!from || d >= from) && (!to || d <= to); };
  const items = D.db.prepare('SELECT * FROM content_items WHERE 1=1' + D.noTest('content_items') + '').all().filter(inRange);
  const camps = D.db.prepare('SELECT * FROM campaigns WHERE 1=1' + D.noTest('campaigns') + ' ORDER BY id DESC').all();
  const by = {};
  for (const cp of camps) by[cp.code] = { campaign: cp.code, name: cp.name || '', active: !!cp.active, start_date: cp.start_date || null, end_date: cp.end_date || null, content: 0, published: 0, scheduled: 0, draft: 0, views: 0, clicks: 0, leads: 0, channels: {} };
  const orphan = [];
  for (const it of items) {
    const code = String(it.campaign || '');
    if (!code) { orphan.push({ id: it.id, title: it.title, status: it.status, channel: it.channel || '', created_at: it.created_at }); continue; }
    const b = by[code] || (by[code] = { campaign: code, name: '(حملة مش موجودة في الجدول)', active: false, content: 0, published: 0, scheduled: 0, draft: 0, views: 0, clicks: 0, leads: 0, channels: {} });
    b.content++;
    if (it.status === 'published') b.published++; else if (it.status === 'scheduled') b.scheduled++; else if (it.status === 'idea' || it.status === 'draft') b.draft++;
    b.views += Number(it.views) || 0; b.clicks += Number(it.clicks) || 0; b.leads += Number(it.leads) || 0;
    const ch = it.channel || 'غير محدد'; b.channels[ch] = (b.channels[ch] || 0) + 1;
  }
  let rows = Object.values(by);
  if (o.campaign) rows = rows.filter((r) => r.campaign === String(o.campaign).toUpperCase());
  rows = rows.map((r) => Object.assign(r, {
    ctr_pct: r.views ? Math.round((r.clicks / r.views) * 1000) / 10 : null,
    lead_pct: r.clicks ? Math.round((r.leads / r.clicks) * 1000) / 10 : null,
    channels: Object.keys(r.channels).map((k) => ({ channel: k, n: r.channels[k] })).sort((a, b) => b.n - a.n),
  })).sort((a, b) => b.content - a.content);
  return { from: from || null, to: to || null, campaigns: rows, unattributed: orphan, unattributed_count: orphan.length, total_content: items.length };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'growth') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (!STAFF.includes(u.role)) throw forbid('ربط المحتوى بالحملات للتسويق والإدارة');
  if (method === 'GET' && p[1] === 'campaign-links') { send(ctx.res, 200, report(Object.fromEntries((ctx.url && ctx.url.searchParams) || []))); return true; }
  if (method === 'POST' && p[1] === 'content' && p[2] && p[3] === 'campaign') {
    if (!WRITE.includes(u.role)) throw forbid('الربط للتسويق');
    const b = await readBody(ctx.req);
    send(ctx.res, 200, link(+decodeURIComponent(p[2]), b && b.campaign, u)); return true;
  }
  return false;
}

module.exports = { link, report, route, campaignOf, contentOf };
