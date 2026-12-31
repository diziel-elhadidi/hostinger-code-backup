'use strict';
// ============================================================================
// PUBLIC-FACTS-GUARD (2026-12-31)
//
// بيفحص المخرج النهائي مش ملفات المصدر بس.
// السبب: الرقم عدّى من كل التيستات القديمة لأنها بتقرا public/ و templates/،
// والقيمة بتيجي من الإعدادات وقت الرندر. المصدر نضيف، والصفحة الحية لأ.
//
//   node test/public-facts.test.js                 # المصدر + الموقع الحي
//   node test/public-facts.test.js --source        # المصدر بس (من غير سيرفر)
//   PF_BASE=http://127.0.0.1:3000 node test/public-facts.test.js
//
// كل القيم من config/site-facts.json. مفيش قيمة مكتوبة هنا.
// ============================================================================

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const F = require(path.join(ROOT, 'config', 'site-facts.json'));
const BASE = process.env.PF_BASE || 'http://127.0.0.1:3000';
const SOURCE_ONLY = process.argv.includes('--source');

// ---------- القيم الرسمية ----------
const PHONE_E164 = F.contact.phone;                 // +201000192313
const WA = F.contact.whatsapp;                      // 201000192313
const PHONE_DIGITS = PHONE_E164.replace(/\D/g, ''); // 201000192313
const PHONE_LOCAL = '0' + PHONE_DIGITS.slice(2);    // 01000192313
const EMAILS = [F.contact.email_primary, F.contact.email_secondary].filter(Boolean);
const OTHER_NUMBERS = (F.contact.other_numbers_not_public || [])
  .map((n) => n.replace(/\D/g, '')).filter((n) => n.length >= 8);
const BANNED = F.claims.banned_phrases || [];
const OLD_ADDR = F.address.banned_old_address || [];
const OLD_ADDR_RE = new RegExp(OLD_ADDR.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i');

// ---------- تجميع النتائج ----------
const checks = { n: 0 };
const groups = new Map(); // key -> {label, hits:[], count}
function hit(key, label, where, value) {
  let g = groups.get(key);
  if (!g) { g = { label, hits: [], count: 0 }; groups.set(key, g); }
  g.count++;
  const line = where + (value ? ' → ' + String(value).slice(0, 80) : '');
  if (g.hits.length < 3 && !g.hits.includes(line)) g.hits.push(line);
}
function ok(cond, label, detail) {
  checks.n++;
  if (!cond) hit('meta:' + label, label, 'build', detail);
}

// ---------- ١) المصدر ----------
const SCAN_DIRS = ['public', 'templates', 'scripts'];
const SKIP = new Set(['node_modules', '.git', 'docs', 'test', 'backups', 'data', 'uploads', 'config']);
const TEXT = /\.(html|js|cjs|mjs|json|css|txt|xml)$/i;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p, out); }
    else if (TEXT.test(e.name)) out.push(p);
  }
  return out;
}

function scanSource() {
  let files = 0;
  for (const dir of SCAN_DIRS) {
    for (const file of walk(path.join(ROOT, dir))) {
      let t = ''; try { t = fs.readFileSync(file, 'utf8'); } catch (e) { continue; }
      files++;
      const rel = path.relative(ROOT, file);
      const digits = t.replace(/\D/g, '');
      for (const n of OTHER_NUMBERS) if (digits.includes(n)) hit('src:other-phone', 'رقم مش رسمي في المصدر', rel, n);
      for (const phrase of BANNED) {
        if (t.toLowerCase().includes(phrase.toLowerCase())) hit('src:phrase:' + phrase, 'وصف ممنوع «' + phrase + '» في المصدر', rel);
      }
      if (/\.html$/i.test(rel) && OLD_ADDR_RE.test(t)) hit('src:old-addr', 'العنوان القديم في صفحة', rel, (t.match(OLD_ADDR_RE) || [])[0]);
    }
  }
  const hasRepo = SCAN_DIRS.some((d) => fs.existsSync(path.join(ROOT, d)));
  if (hasRepo) ok(files > 0, 'فحص المصدر لقى ملفات', files);
}

// ---------- ٢) المخرج الحي ----------
async function get(u) {
  const r = await fetch(u, { redirect: 'follow', headers: { 'user-agent': 'diziel-public-facts-guard' } });
  return { status: r.status, text: await r.text() };
}
const plain = (h) => h.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ');

function checkPage(rel, html) {
  const t = plain(html);

  for (const m of html.matchAll(/wa\.me\/(\d+)/g)) {
    if (m[1] !== WA) hit('r:wa', 'لينك واتساب برقم تاني', rel, m[1]);
  }

  for (const m of html.matchAll(/href="tel:([^"]*)"/g)) {
    const v = m[1].trim();
    if (v.includes('@')) { hit('r:tel-email', 'خانة tel: فيها إيميل', rel, v); continue; }
    const d = v.replace(/\D/g, '');
    if (d && d !== PHONE_DIGITS && d !== PHONE_LOCAL) hit('r:tel-other', 'tel: برقم تاني', rel, v);
  }

  for (const m of html.matchAll(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g)) {
    if (!EMAILS.includes(m[0])) hit('r:email', 'إيميل مش في الملف', rel, m[0]);
  }

  // أي رقم موبايل/أرضي مصري ظاهر في النص ومش الرسمي
  for (const m of t.matchAll(/(?:\+?20|0)\s?1[0125][\s\-]?\d{2,4}[\s\-]?\d{4}|\b0?2[\s\-]?2\d{7}\b/g)) {
    const d = m[0].replace(/\D/g, '');
    if (d.length < 9) continue;
    const tail = d.slice(-10);
    if (d === PHONE_DIGITS || d === PHONE_LOCAL || tail === PHONE_DIGITS) continue;
    if (OTHER_NUMBERS.some((n) => d.endsWith(n) || n.endsWith(d))) hit('r:phone-text', 'رقم مش رسمي في نص الصفحة', rel, m[0]);
  }

  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let d; try { d = JSON.parse(m[1]); } catch (e) { hit('r:ld-json', 'JSON-LD مش JSON صالح', rel); continue; }
    (function w(o) {
      if (Array.isArray(o)) return o.forEach(w);
      if (!o || typeof o !== 'object') return;
      if (typeof o.telephone === 'string' && o.telephone.trim()) {
        const dd = o.telephone.replace(/\D/g, '');
        if (dd !== PHONE_DIGITS) hit('r:ld-phone', 'JSON-LD telephone برقم تاني', rel, o.telephone);
      }
      if (typeof o.streetAddress === 'string' && OLD_ADDR_RE.test(o.streetAddress)) {
        hit('r:ld-addr', 'JSON-LD فيه العنوان القديم', rel, o.streetAddress);
      }
      for (const k of Object.keys(o)) w(o[k]);
    })(d);
  }

  for (const phrase of BANNED) {
    if (t.toLowerCase().includes(phrase.toLowerCase())) hit('r:phrase:' + phrase, '«' + phrase + '» ظاهر', rel);
  }
  if (OLD_ADDR_RE.test(t)) hit('r:old-addr', 'العنوان القديم ظاهر', rel, (t.match(OLD_ADDR_RE) || [])[0]);
}

async function scanRendered() {
  let urls = [];
  try {
    const sm = await get(BASE + '/sitemap.xml');
    urls = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  } catch (e) {
    hit('meta:no-server', 'مش قادر أوصل للسيرفر — الحارس لازم يشتغل على المخرج الحي', BASE, e.message);
    return;
  }
  ok(urls.length > 50, 'الـsitemap رجّع صفحات', urls.length);

  for (const u of urls) {
    const rel = u.replace(/^https?:\/\/[^/]+/, '');
    try {
      const p = await get(u);
      if (p.status !== 200) { hit('r:status', 'صفحة مش 200', rel, p.status); continue; }
      checkPage(rel, p.text);
    } catch (e) { hit('r:fetch', 'فشل تحميل صفحة', rel, e.message); }
  }

  try { checkPage('/llms.txt', (await get(BASE + '/llms.txt')).text); } catch (e) { /* اختياري */ }
  try {
    const s = await get(BASE + '/.well-known/security.txt');
    if (s.status === 200) for (const m of s.text.matchAll(/mailto:([^\s]+)/g)) {
      if (!EMAILS.includes(m[1])) hit('r:sec-email', 'security.txt بإيميل مش في الملف', 'security.txt', m[1]);
    }
  } catch (e) { /* اختياري */ }

  for (const p of ['/ar/apps/', '/en/apps/']) {
    try {
      const a = await get(BASE + p);
      for (const id of [F.apps.client, F.apps.partner, F.apps.staff]) {
        if (!a.text.includes(id)) hit('r:store:' + id, 'لينك متجر ناقص (' + id + ')', p);
      }
    } catch (e) { /* اختياري */ }
  }
}

// ---------- التقرير ----------
(async () => {
  scanSource();
  if (!SOURCE_ONLY) await scanRendered();

  const list = [...groups.values()].sort((a, b) => b.count - a.count);
  const total = list.reduce((s, g) => s + g.count, 0);

  console.log('\n════ حارس الحقائق الجمهورية ════');
  console.log('المصدر: ' + (SOURCE_ONLY ? 'الملفات بس' : BASE));
  console.log('القيم الرسمية: ' + PHONE_E164 + ' · ' + F.contact.email_primary + ' · ' + (F.legal_entity.name_en || '—'));
  console.log('');

  if (!total) { console.log('✓ كله مطابق (' + checks.n + ' فحص أساسي)\n'); return; }

  console.log('✗ ' + total + ' مخالفة في ' + list.length + ' قاعدة:\n');
  for (const g of list) {
    console.log('  • ' + g.label + '  [' + g.count + ']');
    for (const h of g.hits) console.log('      ' + h);
    if (g.count > g.hits.length) console.log('      … و' + (g.count - g.hits.length) + ' كمان');
  }
  console.log('');
  process.exit(1);
})();
