'use strict';
/**
 * scripts/i18n-guard.js — الحارس الآلي: ممنوع نص عربي في الكود من غير مدخل قاموس.
 *
 * بيقرا الكود (js/html) وبيستخرج كل نص عربي مكتوب مباشرة، وبيدوّر كل نص في
 * i18n/catalog.json. أي نص مش موجود = مخالفة.
 *
 *   node scripts/i18n-guard.js                 فحص + تقرير (كود خروج ١ لو فيه مخالفة جديدة)
 *   node scripts/i18n-guard.js --update-baseline   يثبّت الحالة الحالية كخط أساس (مرة واحدة)
 *   node scripts/i18n-guard.js --list          يعرض كل المخالفات بالتفصيل
 *
 * خط الأساس (i18n/guard-baseline.json) = النصوص القديمة اللي لسه ما اتنقلتش للقاموس.
 * كل ما نص يتنقل، بيتشال من خط الأساس. أي نص جديد من غير قاموس بيفشل من أول مرة.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CAT_PATH = path.join(ROOT, 'i18n', 'catalog.json');
const BASE_PATH = path.join(ROOT, 'i18n', 'guard-baseline.json');

const AR = /[\u0600-\u06FF]/;
const SKIP_DIR = /(^|\/)(node_modules|\.git|\.cachefs|\.cagefs|backups?|private-backups-diziel|ops-data|old-leads-snapshot|dist|build|test|tests|coverage|\.well-known)(\/|$)/;
const SKIP_FILE = new Set(['public/i18n-en.js', 'i18n/catalog.json', 'i18n/guard-baseline.json', 'i18n/templates.js']);

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    const rel = path.relative(ROOT, p).split(path.sep).join('/');
    if (SKIP_DIR.test(rel + '/')) continue;
    if (e.isDirectory()) { walk(p, out); continue; }
    if (!/\.(js|cjs|mjs|html)$/.test(e.name)) continue;
    if (SKIP_FILE.has(rel)) continue;
    out.push(rel);
  }
  return out;
}

function stripJsComments(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  let q = null;
  while (i < n) {
    const c = src[i];
    const two = src.substr(i, 2);
    if (q) {
      out += c;
      if (c === '\\') { out += src[i + 1] || ''; i += 2; continue; }
      if (c === q) q = null;
      i++;
      continue;
    }
    if (two === '//') { while (i < n && src[i] !== '\n') i++; continue; }
    if (two === '/*') { i += 2; while (i < n && src.substr(i, 2) !== '*/') i++; i += 2; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; out += c; i++; continue; }
    out += c;
    i++;
  }
  return out;
}

const STR_RE = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;

function jsStrings(src) {
  const out = [];
  const clean = stripJsComments(src);
  let m;
  while ((m = STR_RE.exec(clean))) {
    const s = m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : m[3]);
    if (s && AR.test(s)) out.push(s);
  }
  return out;
}

function htmlStrings(src) {
  const out = [];
  // نشيل السكربتات والكومنتات: النصوص اللي جواها بتتحسب من ملفات الـjs نفسها
  const noScript = src.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  // نص ظاهر بين وسوم
  const text = noScript.replace(/<[^>]+>/g, '\u0000');
  for (const chunk of text.split('\u0000')) {
    const s = chunk.replace(/\s+/g, ' ').trim();
    if (s && AR.test(s)) out.push(s);
  }
  // سمات ظاهرة (placeholder / title / aria-label / alt / value)
  const attr = /\b(?:placeholder|title|aria-label|alt|value|content)="([^"]*)"/gi;
  let m;
  while ((m = attr.exec(noScript))) {
    const s = m[1].trim();
    if (s && AR.test(s)) out.push(s);
  }
  return out;
}

function main() {
  const argv = process.argv.slice(2);
  const update = argv.includes('--update-baseline');
  const list = argv.includes('--list');
  const listAll = argv.includes('--list-all');   // يطبع كل الناقص بصيغة يقراها برنامج

  const catalog = JSON.parse(fs.readFileSync(CAT_PATH, 'utf8'));
  const known = new Set();
  for (const e of Object.values(catalog.entries || {})) {
    if (e && e.ar && e.src !== 'enum') known.add(e.ar);
  }

  const files = walk(ROOT, []);
  const offenders = {};   // file -> [ar]
  let totalStrings = 0;
  let knownHits = 0;

  for (const rel of files) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const found = rel.endsWith('.html') ? htmlStrings(src) : jsStrings(src);
    if (!found.length) continue;
    for (const s of found) {
      totalStrings++;
      if (known.has(s.trim())) { knownHits++; continue; }
      (offenders[rel] = offenders[rel] || []).push(s.trim());
    }
  }

  let baseline = { note: 'خط الأساس — نصوص عربية قديمة لسه ما اتنقلتش للقاموس. أي نص جديد من غير قاموس بيفشل.', files: {} };
  try { baseline = JSON.parse(fs.readFileSync(BASE_PATH, 'utf8')); } catch (e) {}

  if (update) {
    const files2 = {};
    for (const [f, arr] of Object.entries(offenders)) files2[f] = Array.from(new Set(arr)).sort();
    fs.writeFileSync(BASE_PATH, JSON.stringify({ note: baseline.note, updated_at: new Date().toISOString(), files: files2 }, null, 1) + '\n');
    console.log('خط الأساس اتحدّث: ' + Object.keys(files2).length + ' ملف · ' + Object.values(files2).reduce((a, b) => a + b.length, 0) + ' نص');
    return;
  }

  const baseFiles = baseline.files || {};
  const fresh = {};   // مخالفات جديدة مش في خط الأساس
  let baseCount = 0;
  let migrated = 0;
  for (const [f, arr] of Object.entries(offenders)) {
    const base = new Set(baseFiles[f] || []);
    for (const s of new Set(arr)) {
      if (base.has(s)) { baseCount++; continue; }
      (fresh[f] = fresh[f] || []).push(s);
    }
  }
  for (const [f, arr] of Object.entries(baseFiles)) {
    const now = new Set(offenders[f] || []);
    for (const s of arr) if (!now.has(s)) migrated++;
  }

  const freshCount = Object.values(fresh).reduce((a, b) => a + b.length, 0);
  const report = {
    files_scanned: files.length,
    arabic_strings_in_code: totalStrings,
    in_catalog: knownHits,
    legacy_in_baseline: baseCount,
    new_without_catalog: freshCount,
    catalog_entries: Object.keys(catalog.entries || {}).length,
    baseline_entries: Object.values(baseFiles).reduce((a, b) => a + b.length, 0),
    migrated_since_baseline: migrated
  };
  console.log(JSON.stringify(report, null, 1));

  if (listAll) {   // كل الناقص، سطر لكل نص: file:line<TAB>النص (أو JSON مع --json)
    const rows = [];
    for (const [f, arr] of Object.entries(fresh)) {
      const srcLines = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n');
      for (const s2 of arr) {
        const probe = s2.slice(0, 40);
        let ln = srcLines.findIndex((l) => l.includes(probe));
        rows.push({ file: f, line: ln >= 0 ? ln + 1 : 0, text: s2 });
      }
    }
    if (argv.includes('--json')) console.log(JSON.stringify(rows, null, 1));
    else for (const r of rows) console.log(r.file + ':' + r.line + '\t' + r.text);
    return;
  }

  if (list || freshCount) {
    const top = Object.entries(fresh).sort((a, b) => b[1].length - a[1].length).slice(0, list ? 50 : 10);
    for (const [f, arr] of top) {
      console.log('-- ' + f + ' (' + arr.length + ')');
      for (const s of arr.slice(0, list ? 40 : 5)) console.log('   ' + s.slice(0, 90));
    }
  }
  if (freshCount) {
    console.error('\nفشل: ' + freshCount + ' نص عربي في الكود من غير مدخل في i18n/catalog.json.');
    process.exit(1);
  }
  console.log('\nتمام: كل نص عربي في الكود ليه مدخل قاموس أو في خط الأساس.');
}

main();
