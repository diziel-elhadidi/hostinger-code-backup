'use strict';
// tools/tenant-audit.js — حصر علامة الشركة داخل الكود (قراءة فقط، مفيش أي تعديل)
//
// الغرض: قائمة الشغل الحقيقية لفصل العلامة. كل ملف فيه اسم الشركة/دومينها/إيميلها
// هو ملف لازم يتعدّي على tenant.js. البوابة: العدد ده لازم يوصل صفر قبل ما نقول
// «العلامة اتفصلت».
//
//   node tools/tenant-audit.js            # ملخص + أكبر ٢٥ ملف
//   node tools/tenant-audit.js --json     # كل الملفات بالعدد
//   node tools/tenant-audit.js --gate     # يفشل (exit 1) لو لسه فيه إشارات
//
// مستثنى: node_modules · .git · النسخ المبنية (public/app · public/download ·
// site-preview · partner-preview · staff-preview) · مجلدات التيست المؤقتة.

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SKIP_DIR = new Set(['node_modules', '.git', 'app-private', 'pylibs', 'download', 'app', 'site-preview', 'site-preview-v1', 'partner-preview', 'staff-preview', 'tenants']);
const SKIP_FILE = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|eot|mp4|zip|gz|db|sqlite|pdf)$/i;
const TOKENS = [/diziel/gi, /ديزل/g];
const EXT = new Set(['.js', '.cjs', '.mjs', '.json', '.css', '.html', '.md', '.py', '.gs']);

const files = [];
(function walk(dir) {
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIR.has(e.name)) walk(p); continue; }
    if (!e.isFile() || SKIP_FILE.test(e.name)) continue;
    if (!EXT.has(path.extname(e.name).toLowerCase())) continue;
    files.push(p);
  }
})(ROOT);

let total = 0;
const rows = [];
for (const f of files) {
  let txt = '';
  try { txt = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
  let n = 0;
  for (const re of TOKENS) { const m = txt.match(re); if (m) n += m.length; }
  if (n) { rows.push({ file: path.relative(ROOT, f), hits: n }); total += n; }
}
rows.sort((a, b) => b.hits - a.hits);

const byArea = {};
for (const r of rows) {
  const area = r.file.includes('/') ? r.file.split('/')[0] : (r.file.startsWith('test') ? 'test' : 'root');
  byArea[area] = (byArea[area] || 0) + r.hits;
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ total, files: rows.length, by_area: byArea, rows }, null, 2));
} else {
  console.log('إشارات علامة الشركة: ' + total + ' في ' + rows.length + ' ملف');
  console.log('بالتوزيع: ' + Object.entries(byArea).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + '=' + v).join(' · '));
  console.log('\nأكبر ٢٥ ملف:');
  for (const r of rows.slice(0, 25)) console.log('  ' + String(r.hits).padStart(5) + '  ' + r.file);
}

if (process.argv.includes('--gate') && total > 0) {
  console.error('\n✗ البوابة: لسه فيه ' + total + ' إشارة — العلامة مش مفصولة');
  process.exit(1);
}
