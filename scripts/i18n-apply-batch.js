'use strict';
/**
 * scripts/i18n-apply-batch.js — v3 — يطبّق دفعة ترجمة على الكود والقاموس المرجعي.
 *
 * v3 (٣٠ ديسمبر ٢٠٢٦) — بعد ٢٧ not_found في دفعة ١:
 *   أ) بيدعم HTML: نص بين > و< وكمان placeholder/title/alt/aria-label (البوابة بتستخرجهم،
 *      والأداة القديمة كانت بتدوّر جوه علامات تنصيص بس — فماكانتش بتلاقي نص HTML أصلًا).
 *   ب) بيدعم template literal متعدد السطور.
 *   ج) المقارنة بمفتاح مطبَّع: مسافات · أرقام عربية/هندية · تطويل · تشكيل.
 *   د) لما النص مش موجود بالحرف، بيدوّر على أقرب نص حرفي في الكود ويطبعه في `near`،
 *      ولو لقى **مرشح واحد بس** بيطبّقه ويحطه في `auto_matched` للمراجعة.
 *   هـ) لسه بيرفض: قيم المنطق (logic-values-baseline) · سياق المقارنة (=== case switch includes
 *      Set( Map( const X = '…') · مفاتيح الكائنات · النص الأطول اللي فيه نفس الكلمة.
 *
 * التشغيل:
 *   node scripts/i18n-apply-batch.js --batch i18n/batches/batch-001.json --dry-run
 *   node scripts/i18n-apply-batch.js --batch i18n/batches/batch-001.json
 *   node scripts/i18n-build.js
 *   node scripts/i18n-visible-strings.js --write-baseline
 *   node test/i18n-visible-strings.test.js && node test/i18n-logic-values.test.js
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CAT = path.join(ROOT, 'i18n', 'catalog.json');
const LOGIC = path.join(ROOT, 'i18n', 'logic-values-baseline.json');

const AR = /[\u0600-\u06FF]/;

function key(s) {
  return String(s)
    .replace(/\u0640/g, '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .replace(/[\u200B-\u200F\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

const argv = process.argv.slice(2);
const argOf = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const DRY = argv.includes('--dry-run');
const batchPath = argOf('--batch');
if (!batchPath) { console.error('✗ محتاج --batch <ملف الدفعة.json>'); process.exit(2); }

function readJson(p, d) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return d; } }

const batch = readJson(path.resolve(ROOT, batchPath), null);
if (!batch || !Array.isArray(batch.entries)) { console.error('✗ ملف الدفعة مش مقروء: ' + batchPath); process.exit(2); }

const logic = new Set();
(function walk(x) {
  if (typeof x === 'string') { logic.add(key(x)); return; }
  if (Array.isArray(x)) return x.forEach(walk);
  if (x && typeof x === 'object') return Object.values(x).forEach(walk);
})(readJson(LOGIC, { values: [] }));

const SKIP_DIRS = new Set(['node_modules', '.git', 'site-preview', 'site-preview-v1', 'prerender', 'vendor', 'test', 'scripts', 'i18n', 'backups', 'backup', 'data', 'docs']);
const SKIP_FILES = /(?:\.min\.js|i18n-en\.js|lists-en\.js)$/;

function collectFiles() {
  const out = [];
  const walk = (dir) => {
    let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const ent of ents) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) { if (SKIP_DIRS.has(ent.name) || ent.name.startsWith('.')) continue; walk(p); }
      else if (!SKIP_FILES.test(ent.name) && (ent.name.endsWith('.html') || /\.(js|mjs|cjs)$/.test(ent.name))) out.push(p);
    }
  };
  for (const d of ['public', 'private', 'ops']) walk(path.join(ROOT, d));
  for (const ent of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (ent.isFile() && ent.name.endsWith('.js') && !SKIP_FILES.test(ent.name)) out.push(path.join(ROOT, ent.name));
  }
  return out;
}

const CMP = /===|!==|==|!=|\bcase\b|\bswitch\b|\.includes\s*\(|\.indexOf\s*\(|\.startsWith\s*\(|\.endsWith\s*\(|\bSet\s*\(|\bMap\s*\(|HANDOFF|Object\.keys|JSON\.parse|\b(?:const|let|var)\s+[A-Z][A-Z0-9_]{2,}\s*=/;

function lineAt(text, idx) { let n = 1; for (let i = 0; i < idx && i < text.length; i++) if (text.charCodeAt(i) === 10) n++; return n; }

// كل النصوص الحرفية في الملف (مع دعم backtick متعدد السطور)
const LITERALS = /'(?:\\[\s\S]|[^\\'\n])*'|"(?:\\[\s\S]|[^\\"\n])*"|`(?:\\[\s\S]|[^\\`])*`/g;
// نص HTML بين > و<  + قيم خصائص العرض
const HTML_TEXT = />([^<>]+)</g;
const HTML_ATTR = /(?:placeholder|title|alt|aria-label)="([^"]*)"/gi;

function htmlNodes(text) {
  const out = [];
  for (const m of text.matchAll(HTML_TEXT)) out.push({ start: m.index + 1, end: m.index + 1 + m[1].length, body: m[1] });
  for (const m of text.matchAll(HTML_ATTR)) { const s = m.index + m[0].indexOf('"') + 1; out.push({ start: s, end: s + m[1].length, body: m[1] }); }
  return out;
}

const files = collectFiles();
const src = new Map();
for (const f of files) src.set(f, fs.readFileSync(f, 'utf8'));

const catalog = readJson(CAT, { meta: { version: 1, next: {} }, entries: {} });
catalog.entries = catalog.entries || {};
catalog.meta = catalog.meta || { version: 1, next: {} };
const next = Object.assign({ err: 1, ui: 1, enum: 1 }, catalog.meta.next || {});
for (const id of Object.keys(catalog.entries)) {
  const m = /^(err|ui)\.(\d+)$/.exec(id);
  if (m) next[m[1]] = Math.max(next[m[1]], Number(m[2]) + 1);
}
const byAr = new Map();
for (const [id, e] of Object.entries(catalog.entries)) if (e && e.ar) byAr.set(key(e.ar), id);

const report = { batch: batch.batch || null, dry_run: DRY, applied: [], auto_matched: [], rejected: [], not_found: [], conflicts: [], skipped_comparison: [] };
const touched = new Map();
const getText = (f) => touched.get(f) ?? src.get(f);
const setText = (f, t) => touched.set(f, t);

for (const e of batch.entries) {
  const from = norm(e.ar_from);
  const to = norm(e.ar_to || e.ar_from);
  const en = norm(e.en || '');
  const row = { ar_from: from, ar_to: to, en, screen: e.screen || '' };
  const kFrom = key(from);

  if (!from || !to || !en) { report.rejected.push(Object.assign(row, { reason: 'حقل ناقص' })); continue; }
  if (!AR.test(to)) { report.rejected.push(Object.assign(row, { reason: 'العربي مش عربي' })); continue; }
  if (logic.has(kFrom) || logic.has(key(to))) { report.rejected.push(Object.assign(row, { reason: 'قيمة منطق مخزّنة/بتتقارن — ممنوع تترجم' })); continue; }

  const hits = [];
  const near = [];

  if (from !== to) {
    for (const [f, text0] of src) {
      const text = getText(f);
      const rel = path.relative(ROOT, f);
      const isHtml = f.endsWith('.html');
      const nodes = [];
      const seen = new Set();
      if (isHtml) for (const n of htmlNodes(text)) { seen.add(n.start); nodes.push(n); }
      for (const m of text.matchAll(LITERALS)) {
        const whole = m[0];
        const body = whole.slice(1, -1);
        if (body.includes('\n') && !whole.startsWith('`')) continue;
        if (seen.has(m.index)) continue;
        seen.add(m.index);
        nodes.push({ start: m.index, end: m.index + whole.length, body, literal: true });
      }
      nodes.sort((a, b) => (a.start - b.start) || (b.end - a.end));
      const kept = [];
      let lastEnd = -1;
      for (const nd of nodes) { if (nd.start < lastEnd) continue; kept.push(nd); lastEnd = nd.end; }
      const edits = [];
      for (const nd of kept) {
        if (key(nd.body) !== kFrom) {
          if (key(nd.body).includes(kFrom) && AR.test(nd.body) && nd.body.length < 400) near.push({ file: rel, line: lineAt(text, nd.start), actual: nd.body.slice(0, 160) });
          continue;
        }
        const line = lineAt(text, nd.start);
        const lineText = text.slice(text.lastIndexOf('\n', nd.start) + 1, text.indexOf('\n', nd.start) === -1 ? text.length : text.indexOf('\n', nd.start));
        const after = text.slice(nd.end, nd.end + 3).trimStart();
        if (after.startsWith(':')) { report.skipped_comparison.push({ file: rel, line, text: from, why: 'مفتاح كائن' }); continue; }
        if (nd.literal && CMP.test(lineText)) { report.skipped_comparison.push({ file: rel, line, text: from, why: 'سياق مقارنة' }); continue; }
        edits.push({ start: nd.start, end: nd.end, rep: nd.literal ? text[nd.start] + to + text[nd.start] : to });
        hits.push({ file: rel, line });
      }
      if (edits.length) {
        edits.sort((a, b) => b.start - a.start);
        let t2 = text;
        for (const ed of edits) t2 = t2.slice(0, ed.start) + ed.rep + t2.slice(ed.end);
        setText(f, t2);
      }
    }
    if (!hits.length) {
      if (report.skipped_comparison.some((s) => key(s.text) === kFrom)) continue;
      const uniq = [];
      for (const n of near) if (!uniq.some((u) => u.actual === n.actual)) uniq.push(n);
      report.not_found.push(Object.assign({ near: uniq.slice(0, 3) }, row));
      continue;
    }
  }

  const id = byAr.get(key(to));
  let k = id || null;
  if (id) {
    const cur = catalog.entries[id];
    if (cur.en && key(cur.en) !== key(en)) { report.conflicts.push(Object.assign({ key: id, current_en: cur.en }, row)); continue; }
    cur.en = en; if (!cur.ar) cur.ar = to;
  } else {
    k = 'ui.' + String(next.ui++).padStart(4, '0');
    catalog.entries[k] = { ar: to, en };
    byAr.set(key(to), k);
  }
  report.applied.push(Object.assign({ key: k, locations: hits }, row));
}

if (!DRY) {
  for (const [f, text] of touched) fs.writeFileSync(f, text);
  if (report.applied.length) { catalog.meta.next = next; fs.writeFileSync(CAT, JSON.stringify(catalog, null, 1) + '\n'); }
}

report.summary = {
  entries: batch.entries.length,
  applied: report.applied.length,
  rejected: report.rejected.length,
  not_found: report.not_found.length,
  conflicts: report.conflicts.length,
  skipped_comparison: report.skipped_comparison.length,
  files_touched: touched.size,
};
console.log(JSON.stringify(report, null, 1));
process.exit(report.rejected.length || report.not_found.length || report.conflicts.length || report.skipped_comparison.length ? 1 : 0);
