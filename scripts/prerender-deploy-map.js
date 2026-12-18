'use strict';
// ============================================================================
// scripts/prerender-deploy-map.js — خريطة نشر صفحات الـprerender + الفرق عن المنشور
//
// بيجاوب على سؤالين بس:
//   ١) كل ملف في public/site-preview/prerender/ بيروح لأنهي مسار على الموقع؟
//   ٢) إيه الفرق بينه وبين الملف المنشور دلوقتي (نفسه / مختلف / مش موجود)؟
//
// التشغيل:
//   node scripts/prerender-deploy-map.js --live /path/to/public_html
//   node scripts/prerender-deploy-map.js --live ... --json > map.json
//
// ⚠️ قراءة فقط: مفيش أي كتابة على الموقع المنشور. الملف ده مش بينشر حاجة.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const P = path.join(ROOT, 'public', 'site-preview', 'prerender');
const argv = process.argv.slice(2);
const LIVE = (() => { const i = argv.indexOf('--live'); return i >= 0 ? argv[i + 1] : ''; })();
const JSONOUT = argv.includes('--json');

// المسار على الموقع من مسار الملف: ar.html → /ar/index.html · ar/x.html → /ar/x/index.html · faq.html → /faq/index.html
function targetOf(rel) {
  const p = rel.split(path.sep).join('/');
  if (p === 'ar.html') return '/ar/index.html';
  if (p === 'en.html') return '/en/index.html';
  const m = /^(ar|en)\/(.+)\.html$/.exec(p);
  if (m) return '/' + m[1] + '/' + m[2] + '/index.html';
  return '/' + p.replace(/\.html$/, '') + '/index.html';
}

const walk = (d, out = []) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const q = path.join(d, e.name); if (e.isDirectory()) walk(q, out); else if (/\.html$/i.test(e.name)) out.push(q); } return out; };

const rows = [];
for (const abs of walk(P).sort()) {
  const rel = path.relative(P, abs);
  const target = targetOf(rel);
  const local = fs.statSync(abs).size;
  const lh = crypto.createHash('md5').update(fs.readFileSync(abs)).digest('hex');
  let state = 'no-live-dir', liveSize = null, liveHash = null;
  if (LIVE) {
    const lp = path.join(LIVE, target.replace(/^\//, ''));
    if (fs.existsSync(lp)) { liveSize = fs.statSync(lp).size; liveHash = crypto.createHash('md5').update(fs.readFileSync(lp)).digest('hex'); state = liveHash === lh ? 'same' : 'differs'; }
    else state = fs.existsSync(path.dirname(lp)) ? 'missing-file' : 'missing-dir';
  }
  rows.push({ rel: rel.split(path.sep).join('/'), target, bytes: local, state, live_bytes: liveSize });
}

const count = (s) => rows.filter((r) => r.state === s).length;
const summary = {
  total: rows.length,
  same: count('same'), differs: count('differs'),
  missing_file: count('missing-file'), missing_dir: count('missing-dir'),
  live_dir: LIVE || null,
};

if (JSONOUT) { console.log(JSON.stringify({ summary, rows }, null, 1)); process.exit(0); }

console.log(`صفحات prerender: ${summary.total}`);
if (LIVE) console.log(`مقارنة مع: ${LIVE}\nنفسه=${summary.same} · مختلف=${summary.differs} · الملف مش موجود=${summary.missing_file} · المجلد مش موجود=${summary.missing_dir}`);
console.log('\n' + 'الملف'.padEnd(44) + 'المسار'.padEnd(40) + 'الحالة');
for (const r of rows) console.log(r.rel.padEnd(44) + r.target.padEnd(40) + r.state);
