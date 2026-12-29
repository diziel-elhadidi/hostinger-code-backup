'use strict';
/**
 * scripts/i18n-apply-batch.js — يطبّق دفعة ترجمة على الكود والقاموس المرجعي.
 *
 * شكل الدفعة (JSON):
 *   {
 *     "batch": 1,
 *     "entries": [
 *       { "ar_from": "<النص العربي الحالي في الكود بالحرف>",
 *         "ar_to":   "<النص الفصحى بعد الترجمة، نفسه لو النص فصحى أصلًا>",
 *         "en":      "<الترجمة الإنجليزية>",
 *         "screen":  "<الشاشة اللي بيتعرض فيها — للتوثيق>" }
 *     ]
 *   }
 *
 * اللي بيعمله، بالترتيب:
 *   ١) بيرفض أي نص موجود في i18n/logic-values-baseline.json
 *      (قيمة مخزّنة أو بتتقارن أو enum) — دي الخط الأحمر: ممنوع تترجم.
 *   ٢) بيستبدل ar_from بـar_to في ملفات الواجهة بس
 *      (public/ · private/ · ops/ · وحدات الجذر .js) — نفس نطاق بوابة النص الظاهر.
 *   ٣) بيضيف أو يحدّث الزوج في i18n/catalog.json:
 *      مفتاح موجود بنفس العربي → يتحدّث الـen؛ مش موجود → مفتاح ui.NNNN جديد.
 *   ٤) بيطبع تقرير JSON: كل نص، حالته، عدد المواضع، الملفات، والمفتاح.
 *
 * التشغيل:
 *   node scripts/i18n-apply-batch.js --batch i18n/batches/batch-001.json --dry-run
 *   node scripts/i18n-apply-batch.js --batch i18n/batches/batch-001.json
 *   node scripts/i18n-build.js
 *   node scripts/i18n-visible-strings.js --write-baseline   # بيقصّر خط الأساس باللي اتغطّى
 *   node test/i18n-visible-strings.test.js && node test/i18n-logic-values.test.js
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CAT = path.join(ROOT, 'i18n', 'catalog.json');
const BASELINE = path.join(ROOT, 'i18n', 'visible-strings-baseline.json');
const LOGIC = path.join(ROOT, 'i18n', 'logic-values-baseline.json');

const AR = /[\u0600-\u06FF]/;
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

const argv = process.argv.slice(2);
const argOf = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : null;
};
const DRY = argv.includes('--dry-run');

const batchPath = argOf('--batch');
if (!batchPath) {
  console.error('✗ محتاج --batch <ملف الدفعة.json>');
  process.exit(2);
}

function readJson(p, dflt) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return dflt; }
}

const batch = readJson(path.resolve(ROOT, batchPath), null);
if (!batch || !Array.isArray(batch.entries)) {
  console.error('✗ ملف الدفعة مش مقروء أو مفيهوش entries: ' + batchPath);
  process.exit(2);
}

// ---------- حارس قيم المنطق ----------
const logic = new Set();
(function walk(x) {
  if (typeof x === 'string') { logic.add(norm(x)); return; }
  if (Array.isArray(x)) return x.forEach(walk);
  if (x && typeof x === 'object') return Object.values(x).forEach(walk);
})(readJson(LOGIC, { values: [] }));

// ---------- ملفات الواجهة (نفس نطاق البوابة) ----------
const SKIP_DIRS = new Set(['node_modules', '.git', 'site-preview', 'site-preview-v1', 'prerender', 'vendor', 'test', 'scripts', 'i18n', 'backups', 'backup', 'data', 'docs']);
const SKIP_FILES = /(?:\.min\.js|i18n-en\.js|lists-en\.js)$/;

function collectFiles() {
  const out = [];
  const walk = (dir) => {
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const ent of ents) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (SKIP_DIRS.has(ent.name) || ent.name.startsWith('.')) continue;
        walk(p);
      } else if (!SKIP_FILES.test(ent.name) && (ent.name.endsWith('.html') || /\.(js|mjs|cjs)$/.test(ent.name))) {
        out.push(p);
      }
    }
  };
  for (const d of ['public', 'private', 'ops']) walk(path.join(ROOT, d));
  for (const ent of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (ent.isFile() && ent.name.endsWith('.js') && !SKIP_FILES.test(ent.name)) out.push(path.join(ROOT, ent.name));
  }
  return out;
}

const files = collectFiles();
const src = new Map();
for (const f of files) src.set(f, fs.readFileSync(f, 'utf8'));

// ---------- القاموس ----------
const catalog = readJson(CAT, { meta: { version: 1, next: {} }, entries: {} });
catalog.entries = catalog.entries || {};
catalog.meta = catalog.meta || { version: 1, next: {} };
const next = Object.assign({ err: 1, ui: 1, enum: 1 }, catalog.meta.next || {});
for (const id of Object.keys(catalog.entries)) {
  const m = /^(err|ui)\.(\d+)$/.exec(id);
  if (m) next[m[1]] = Math.max(next[m[1]], Number(m[2]) + 1);
}
const byAr = new Map();
for (const [id, e] of Object.entries(catalog.entries)) {
  if (e && e.ar) byAr.set(norm(e.ar), id);
}

// ---------- التطبيق ----------
const report = { batch: batch.batch || null, dry_run: DRY, applied: [], rejected: [], not_found: [], conflicts: [] };
const baseline = readJson(BASELINE, { entries: [] });
const baseSet = new Set((Array.isArray(baseline.entries) ? baseline.entries : Object.keys(baseline.entries || {})).map(norm));

const touched = new Map(); // file -> new content

for (const e of batch.entries) {
  const from = norm(e.ar_from);
  const to = norm(e.ar_to || e.ar_from);
  const en = norm(e.en || '');
  const row = { ar_from: from, ar_to: to, en, screen: e.screen || '' };

  if (!from || !to || !en) { report.rejected.push(Object.assign(row, { reason: 'حقل ناقص' })); continue; }
  if (!AR.test(to)) { report.rejected.push(Object.assign(row, { reason: 'العربي مش عربي' })); continue; }
  if (/[A-Za-z]/.test(to) && /[\u0600-\u06FF]/.test(en)) { report.rejected.push(Object.assign(row, { reason: 'لغة مقلوبة' })); continue; }
  if (logic.has(from) || logic.has(to)) { report.rejected.push(Object.assign(row, { reason: 'قيمة منطق مخزّنة/بتتقارن — ممنوع تترجم' })); continue; }

  // ١) الاستبدال في الكود
  const hits = [];
  if (from !== to) {
    for (const [f, text] of src) {
      if (!text.includes(from)) continue;
      const nextText = (touched.get(f) ?? text).split(from).join(to);
      const before = (touched.get(f) ?? text).split(from).length - 1;
      touched.set(f, nextText);
      const lines = [];
      const cur = src.get(f).split('\n');
      for (let i = 0; i < cur.length; i++) if (cur[i].includes(from)) lines.push(i + 1);
      hits.push({ file: path.relative(ROOT, f), count: before, lines: lines.slice(0, 8) });
    }
    if (!hits.length) { report.not_found.push(row); continue; }
  }

  // ٢) الزوج في القاموس
  const id = byAr.get(to);
  let key = id || null;
  if (id) {
    const cur = catalog.entries[id];
    if (cur.en && norm(cur.en) !== en) {
      report.conflicts.push(Object.assign({ key: id, current_en: cur.en }, row));
      continue;
    }
    cur.en = en;
    if (!cur.ar) cur.ar = to;
  } else {
    key = 'ui.' + String(next.ui++).padStart(4, '0');
    catalog.entries[key] = { ar: to, en };
    byAr.set(to, key);
  }

  report.applied.push(Object.assign({ key, was_in_baseline: baseSet.has(from), locations: hits }, row));
}

if (!DRY) {
  for (const [f, text] of touched) fs.writeFileSync(f, text);
  if (report.applied.length) {
    catalog.meta.next = next;
    fs.writeFileSync(CAT, JSON.stringify(catalog, null, 1) + '\n');
  }
}

report.summary = {
  entries: batch.entries.length,
  applied: report.applied.length,
  rejected: report.rejected.length,
  not_found: report.not_found.length,
  conflicts: report.conflicts.length,
  files_touched: touched.size,
  pairs_added: report.applied.filter((a) => a.locations.length === 0 || true).length,
};
console.log(JSON.stringify(report, null, 1));
process.exit(report.rejected.length || report.not_found.length || report.conflicts.length ? 1 : 0);
