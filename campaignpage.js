'use strict';
// ============================================================================
// campaignpage.js — UJ-MKT-8: صفحة هبوط لكل حملة
//
// اللي كان موجود: كيان `campaigns` (كود CMP-xxx · اسم · جمهور · قناة · تواريخ · إحصاءات)
// و`content_items` مربوطة بالحملة. اللي كان ناقص: **صفحة** يقف عليها الإعلان نفسه.
//
// الموديول:
//   - بيولّد صفحة عامة `/c/<CODE>` من بيانات الحملة نفسها (مفيش محتوى مكتوب في الكود).
//   - الـCTA بيروح لصفحة عرض السعر الموجودة `/quote` ومعاه UTM الحملة، فالتسجيل بيتنسب
//     للحملة في نفس المسار اللي شغال أصلًا (`signups.utm` / `campaign`).
//   - كل فتح بيتسجل في `campaign_views` — عشان `campaignStats` تبقى عندها أرقام حقيقية.
//   - حملة موقوفة أو خارج تواريخها مابتفتحش (404) — الصفحة مالهاش معنى برّه الحملة.
// ============================================================================
const D = require('./db');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let _ok = false;

function ensure() {
  if (_ok) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS campaign_views (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, at TEXT NOT NULL, ref TEXT, ua TEXT)`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS campaign_views_code ON campaign_views(code)'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'campaignpage.js:23' }); } catch (x) {} }
  _ok = true;
}

function byCode(code) {
  ensure();
  const c = String(code || '').trim().toUpperCase();
  if (!/^CMP-[A-Z0-9]{1,10}$/.test(c)) return null;
  let row = null;
  try { row = D.db.prepare('SELECT * FROM campaigns WHERE code=?').get(c); } catch (e) { try { require('./procsafe').note('silent_empty_read', e, { where: 'campaignpage.js:32' }); } catch (x) {} return null;}
  if (!row) return null;
  const today = new Date().toISOString().slice(0, 10);
  const live = !!row.active && (!row.start_date || String(row.start_date).slice(0, 10) <= today) && (!row.end_date || String(row.end_date).slice(0, 10) >= today);
  return { code: row.code, name: row.name || row.code, audience: row.audience || '', channel: row.channel || '', notes: row.notes || '', start_date: row.start_date || null, end_date: row.end_date || null, active: !!row.active, live };
}

function hit(code, req) {
  ensure();
  try { D.db.prepare('INSERT INTO campaign_views(code,at,ref,ua) VALUES(?,?,?,?)').run(String(code), D.now(), String((req && req.headers && req.headers.referer) || '').slice(0, 200) || null, String((req && req.headers && req.headers['user-agent']) || '').slice(0, 200) || null); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'campaignpage.js:41' }); } catch (x) {} }
  try { return D.db.prepare('SELECT COUNT(*) n FROM campaign_views WHERE code=?').get(String(code)).n; } catch (e) { return 0; }
}

function views(code) { ensure(); try { return D.db.prepare('SELECT COUNT(*) n FROM campaign_views WHERE code=?').get(String(code)).n; } catch (e) { return 0; } }

// CTA: نفس مسار عرض السعر الموجود + UTM الحملة
function ctaUrl(base, c) {
  const q = new URLSearchParams({ utm_campaign: c.code, utm_source: c.channel || 'campaign', utm_medium: 'landing' });
  return base + '/quote?' + q.toString();
}

function page(base, c, brand) {
  const b = brand || { name: 'ديزل', phone: '' };
  const title = c.name;
  const sub = c.notes || 'احسب سعر نقلتك واطلب عرض سعر في دقيقة — بدون التزام.';
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)} — ${esc(b.name)}</title>
<style>
 *{box-sizing:border-box}body{margin:0;font-family:"Cairo","Segoe UI",Tahoma,sans-serif;background:#0f1a20;color:#eef3f6}
 .wrap{max-width:760px;margin:0 auto;padding:48px 20px 64px;text-align:center}
 .tag{display:inline-block;font-size:12px;letter-spacing:.5px;background:#1B2A31;color:#9fc4d4;border-radius:999px;padding:6px 12px;margin-bottom:18px}
 h1{font-size:30px;margin:0 0 12px;line-height:1.35}
 p.lead{font-size:16px;color:#c2d3dc;margin:0 0 26px;line-height:1.9}
 a.cta{display:inline-block;background:#2a9d8f;color:#fff;text-decoration:none;font-weight:700;font-size:17px;padding:14px 30px;border-radius:12px}
 a.alt{display:inline-block;margin-top:14px;color:#9fc4d4;text-decoration:none;font-size:14px}
 .box{margin-top:34px;background:#16242b;border-radius:14px;padding:16px;font-size:13px;color:#a9bcc6;line-height:1.9}
</style></head><body><div class="wrap">
<div class="tag">${esc(c.channel || b.name)}</div>
<h1>${esc(title)}</h1>
<p class="lead">${esc(sub)}</p>
<a class="cta" href="${esc(ctaUrl(base, c))}">اطلب عرض سعر</a>
<a class="alt" href="${esc(base)}/">تعرّف على ${esc(b.name)}</a>
${c.end_date ? `<div class="box">العرض ساري لحد ${esc(String(c.end_date).slice(0, 10).split('-').reverse().join('/'))}.</div>` : ''}
</div></body></html>`;
}

function handle(base, code, req, brand) {
  const c = byCode(code);
  if (!c || !c.live) return null;
  hit(c.code, req);
  return page(base, c, brand);
}

module.exports = { ensure, byCode, hit, views, ctaUrl, page, handle };
