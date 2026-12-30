#!/usr/bin/env node
// tools/sheet-guard/classify.mjs — تصنيف أدلة الصفوف اللي الحارس رفضها بسبب «الدليل بلا تيست».
//
// الحارس بيقول: الدليل مش تيست. الأداة دي بتكمّل السؤال اللي بعده — إيه نوع الدليل؟
//   file_wired  : بيسمّي ملف موجود في الشجرة **ومربوط** (require/import أو إشارة بين علامتي تنصيص).
//                 دليل جزئي حقيقي — مش إثبات تشغيل، بس مش كلام.
//   file_unwired: بيسمّي ملف موجود بس محدش بيستخدمه (كود ميت / ملف مالوش مسار).
//   file_absent : بيسمّي ملف **مش موجود في الشجرة** (غالبًا شغل على فرع لسه مااتدمجش).
//   prose_only  : مفيش أي إشارة لملف — كلام بس («الصفحة بتفتح»). ده الدليل الوهمي.
//
// التشغيل:
//   node tools/sheet-guard/classify.mjs --report sheet-guard-report.json --repo .
//   node tools/sheet-guard/classify.mjs --report r.json --repo . --out classify.json --md classify.md --csv classify.csv
'use strict';

import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) o[k] = true;
    else { o[k] = next; i++; }
  }
  return o;
}
const AR = parseArgs(process.argv.slice(2));

const REPORT = AR.report || 'sheet-guard-report.json';
const REPO = path.resolve(AR.repo || process.cwd());
const TEXT_EXT = new Set(['.js', '.cjs', '.mjs', '.html', '.css', '.json', '.sql', '.sh', '.ts']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'ops-data', 'uploads', 'backups']);

function walk(dir, out = []) {
  let ents;
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    if (SKIP_DIRS.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (e.isFile()) out.push(path.relative(REPO, full).split(path.sep).join('/'));
  }
  return out;
}

const allFiles = walk(REPO);
const fileSet = new Set(allFiles);

// مسارات بتبدأ بنقطة (.github/...) لازم تتقرا
const REF_RE = /([A-Za-z0-9_.][A-Za-z0-9_.\/-]*\.(?:js|cjs|mjs|html|css|sql|sh|json|ts|yml|yaml|md))(?::(\d+)(?:-\d+)?)?/g;

function resolveRef(raw) {
  const p = raw.replace(/^\.\//, '');
  if (fileSet.has(p)) return p;
  const hits = allFiles.filter((f) => f === p || f.endsWith('/' + p));
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) {
    const pref = hits.find((f) => f.startsWith('public/')) || hits.find((f) => f.startsWith('test/')) || hits[0];
    return pref;
  }
  return null;
}

const scanTargets = allFiles.filter((f) => TEXT_EXT.has(path.extname(f)));
const contents = new Map();
function content(rel) {
  if (contents.has(rel)) return contents.get(rel);
  let txt = '';
  try {
    const st = fs.statSync(path.join(REPO, rel));
    if (st.size <= 400 * 1024) txt = fs.readFileSync(path.join(REPO, rel), 'utf8');
  } catch { /* لا شيء */ }
  contents.set(rel, txt);
  return txt;
}

const ENTRY = new Set(['server.js', 'app.js', 'index.js']);
function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function isWired(rel) {
  if (ENTRY.has(rel)) return { wired: true, by: 'نقطة تشغيل' };
  const base = path.basename(rel);
  const noExt = base.replace(/\.[^.]+$/, '');
  const REQ = noExt.length >= 3
    ? new RegExp('(?:require|import|from)\\s*\\(?\\s*[\'"][^\'"]*' + esc(noExt) + '[\'"]')
    : null;
  const QTD = new RegExp('[\'"][^\'"]*' + esc(base) + '[\'"]');
  for (const other of scanTargets) {
    if (other === rel) continue;
    const txt = content(other);
    if (!txt) continue;
    if (!txt.includes(base) && !(REQ && txt.includes(noExt))) continue;
    if ((REQ && REQ.test(txt)) || QTD.test(txt)) return { wired: true, by: other };
  }
  return { wired: false, by: '' };
}

const rep = JSON.parse(fs.readFileSync(REPORT, 'utf8'));
const rows = (rep.failures || []).filter((f) => (f.reasons || []).some((r) => r.code === 'no_test_ref'));

const wiredCache = new Map();
const out = [];
for (const f of rows) {
  const ev = String(f.evidence || '');
  REF_RE.lastIndex = 0;
  const refs = [];
  let m;
  while ((m = REF_RE.exec(ev)) !== null) {
    refs.push({ raw: m[1], line: m[2] ? Number(m[2]) : null, resolved: resolveRef(m[1]) });
  }
  const existing = refs.filter((r) => r.resolved);
  const absent = [...new Set(refs.filter((r) => !r.resolved).map((r) => r.raw))];
  let bucket = 'prose_only', wiredBy = '';
  if (!refs.length) bucket = 'prose_only';
  else if (!existing.length) bucket = 'file_absent';
  else {
    let wired = false;
    for (const r of existing) {
      if (!wiredCache.has(r.resolved)) wiredCache.set(r.resolved, isWired(r.resolved));
      const w = wiredCache.get(r.resolved);
      if (w.wired) { wired = true; wiredBy = w.by; break; }
    }
    bucket = wired ? 'file_wired' : 'file_unwired';
  }
  out.push({
    sheetRow: f.sheetRow, id: f.id, name: f.name, status: f.status,
    bucket,
    hasLine: refs.some((r) => r.line !== null),
    files: [...new Set(existing.map((r) => r.resolved))],
    absent, wiredBy, evidence: ev.slice(0, 300)
  });
}

const counts = out.reduce((a, r) => { a[r.bucket] = (a[r.bucket] || 0) + 1; return a; }, {});
const LBL = {
  file_wired: 'دليل جزئي حقيقي: بيسمّي ملف موجود ومربوط',
  file_unwired: 'بيسمّي ملف موجود بس مش مربوط (كود ميت)',
  file_absent: 'بيسمّي ملف مش موجود في الشجرة (غالبًا فرع مااتدمجش)',
  prose_only: 'دليل كلام: مفيش أي إشارة لملف'
};

const result = {
  generated_at: new Date().toISOString(),
  repo: REPO,
  source_report: REPORT,
  total: out.length,
  withLine: out.filter((r) => r.hasLine).length,
  counts,
  rows: out
};
if (AR.out) fs.writeFileSync(String(AR.out), JSON.stringify(result, null, 1));

if (AR.csv) {
  const lines = ['sheet_row,id,status,bucket,has_line,evidence_head'];
  for (const r of out.slice().sort((a, b) => a.sheetRow - b.sheetRow)) {
    const ev = String(r.evidence || '').replace(/"/g, '""').replace(/\n/g, ' ');
    lines.push([r.sheetRow, r.id, r.status, r.bucket, r.hasLine ? 'yes' : 'no', '"' + ev + '"'].join(','));
  }
  fs.writeFileSync(String(AR.csv), '\uFEFF' + lines.join('\n'));
}

if (AR.md) {
  const L = [];
  L.push('# تصنيف أدلة الصفوف اللي دليلها «كود مش تيست»\n');
  L.push(`الإجمالي ${out.length} صف · منهم ${out.filter((r) => r.hasLine).length} بيسمّوا \`ملف:سطر\`.\n`);
  L.push('| التصنيف | عدد |');
  L.push('| --- | --- |');
  for (const k of ['file_wired', 'file_unwired', 'file_absent', 'prose_only']) L.push(`| ${LBL[k]} (\`${k}\`) | ${counts[k] || 0} |`);
  L.push('');
  for (const k of ['prose_only', 'file_absent', 'file_unwired', 'file_wired']) {
    const items = out.filter((r) => r.bucket === k).slice().sort((a, b) => a.sheetRow - b.sheetRow);
    if (!items.length) continue;
    L.push(`## ${LBL[k]} — ${items.length} صف\n`);
    L.push('| صف | المعرّف | الحالة | الملفات / الغائب | الدليل (مقتطف) |');
    L.push('| --- | --- | --- | --- | --- |');
    for (const r of items) {
      const refs = (r.files.length ? r.files : r.absent).join(', ').replace(/\|/g, '/') || '—';
      L.push(`| ${r.sheetRow} | ${r.id} | ${r.status} | ${refs} | ${String(r.evidence || '').replace(/\|/g, '/').replace(/\n/g, ' ').slice(0, 90)} |`);
    }
    L.push('');
  }
  fs.writeFileSync(String(AR.md), L.join('\n'));
}

console.log('تصنيف الأدلة — ' + out.length + ' صف:');
for (const k of ['file_wired', 'file_unwired', 'file_absent', 'prose_only']) console.log('  ' + LBL[k] + ': ' + (counts[k] || 0));
