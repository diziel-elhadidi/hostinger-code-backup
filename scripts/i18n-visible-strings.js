'use strict';
/**
 * بوابة النص الظاهر (i18n) — كل نص بيظهر للمستخدم لازم له زوج عربي/إنجليزي في القاموس المرجعي.
 *
 *   node scripts/i18n-visible-strings.js            # فحص — يفشل لو فيه نص ظاهر جديد من غير زوج
 *   node scripts/i18n-visible-strings.js --json     # نفس الفحص بمخرجات JSON
 *   node scripts/i18n-visible-strings.js --write-baseline  # يجمّد الحالة الحالية (للنقص الموروث فقط)
 *
 * القاعدة (قرار محمد، ٢٢ ديسمبر ٢٠٢٦): الترجمة تغيّر النص الظاهر بس — قيمة كود/مخزّنة/enum
 * عمرها ما تتغيّر. القيم المنطقية محمية ببوابة تانية (scripts/i18n-logic-values.js) ومستثناة هنا.
 *
 * الأسطح المفحوصة:
 *   1) HTML في public/ و private/ — عقد النص + خصائص العرض (placeholder/title/alt/aria-label).
 *   2) JS في public/ و private/ و ops/ — نصوص بتروح لمخارج العرض (toast/alert/h()/title/label/...).
 *   3) السيرفر — رسالة كل HttpErr/err/bad لازم يكون لها مقابل إنجليزي في errtext.js.
 *
 * الخط الأساسي (i18n/visible-strings-baseline.json): النقص الموروث المتجمّد. البوابة بتفشل على
 * أي نص جديد مش مغطى، وبتفشل كمان لو خط أساس فيه نص اتغطّى خلاص (لازم يتشال) — خط أساس بيقصر بس.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CAT = path.join(ROOT, 'i18n', 'catalog.json');
const BASELINE = path.join(ROOT, 'i18n', 'visible-strings-baseline.json');
const LOGIC_BASELINE = path.join(ROOT, 'i18n', 'logic-values-baseline.json');

const AR = /[\u0600-\u06FF]/;
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

function readJson(p, dflt) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return dflt; }
}

// ---------- القاموس ----------
const catalog = readJson(CAT, { entries: {} });
const arKeys = new Set();
const enKeys = new Set();
for (const k of Object.keys(catalog.entries || {})) {
  const e = catalog.entries[k] || {};
  if (e.ar) arKeys.add(norm(e.ar));
  if (e.en) enKeys.add(norm(e.en));
}

// قيم منطقية محمية ببوابة تانية — مش نص ظاهر، وممنوع تترجم
const logic = new Set();
(function walkLogic(x) {
  if (typeof x === 'string') { if (AR.test(x)) logic.add(norm(x)); return; }
  if (Array.isArray(x)) return x.forEach(walkLogic);
  if (x && typeof x === 'object') return Object.values(x).forEach(walkLogic);
})(readJson(LOGIC_BASELINE, {}));

// ---------- المرشّح ----------
const SKIP_DIRS = new Set(['node_modules', '.git', 'site-preview', 'site-preview-v1', 'prerender', 'vendor', 'test', 'scripts', 'i18n', 'backups', 'backup', 'data', 'docs', 'node_modules']);
const SKIP_FILES = /(?:\.min\.js|i18n-en\.js|lists-en\.js)$/;

function collectFiles() {
  const out = { html: [], js: [] };
  const walk = (dir) => {
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const ent of ents) {
      const p = path.join(dir, ent.name);
      const rel = path.relative(ROOT, p);
      if (ent.isDirectory()) {
        if (SKIP_DIRS.has(ent.name) || ent.name.startsWith('.')) continue;
        walk(p);
      } else if (!SKIP_FILES.test(ent.name)) {
        if (ent.name.endsWith('.html')) out.html.push(p);
        else if (/\.(js|mjs|cjs)$/.test(ent.name)) out.js.push(p);
      }
    }
  };
  walk(path.join(ROOT, 'public'));
  walk(path.join(ROOT, 'private'));
  walk(path.join(ROOT, 'ops'));
  // وحدات السيرفر في الجذر (رسائل الأخطاء)
  for (const ent of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (ent.isFile() && ent.name.endsWith('.js') && !SKIP_FILES.test(ent.name)) out.js.push(path.join(ROOT, ent.name));
  }
  return out;
}

// ---------- استخراج النص الظاهر ----------
function fromHtml(src) {
  const hits = [];
  const body = src
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  for (const m of body.matchAll(/>([^<>]+)</g)) {
    const v = norm(m[1]);
    if (v.length > 1 && AR.test(v)) hits.push(v);
  }
  for (const m of body.matchAll(/(?:placeholder|title|alt|aria-label)="([^"]*)"/gi)) {
    const v = norm(m[1]);
    if (v.length > 1 && AR.test(v)) hits.push(v);
  }
  return hits;
}

// يقرأ نداء دالة مع أقواس متوازنة ويرجّع النصوص اللي جواه
function argsOfCall(src, openIdx) {
  let depth = 0, i = openIdx;
  const start = i;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '(') depth++;
    else if (c === ')') { depth--; if (depth === 0) break; }
  }
  return src.slice(start + 1, i);
}

const DISPLAY_CALLS = /\b(?:toast|alert|confirm|prompt|notify|showMsg|flash|warn|errBox|bad|err)\s*\(/g;
const UI_CALLS = /\bh\s*\(/g;                 // h('tag', {..}, 'نص') — مولّد عناصر الواجهة
const HTTP_ERR = /\bnew\s+HttpErr\s*\(/g;
const UI_KEYS = /(?:^|[,{])\s*(?:title|label|placeholder|message|msg|hint|text|desc|description|subtitle|error|empty|help|note)\s*:\s*(['"`])((?:[^\\]|\\.)*?)\1/g;
const DOM_WRITES = /\.(?:textContent|innerText|innerHTML)\s*=\s*(['"`])((?:[^\\]|\\.)*?)\1/g;

// تقسيم تعبير على فاصل من غير ما ندخل جوه نص أو قوس
function topSplit(src, sep) {
  const out = [];
  let depth = 0, cur = '', q = null;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      cur += c;
      if (c === '\\') { cur += src[++i] || ''; continue; }
      if (c === q) q = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { q = c; cur += c; continue; }
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    if (c === sep && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  out.push(cur);
  return out;
}

function fromJs(src, file) {
  const out = [];               // {text, kind}
  const push = (t, kind) => {
    const v = norm(t);
    if (v.length > 1 && AR.test(v)) out.push({ text: v, kind });
  };
  // 2026-12-27: النص المقطوع مش نص ظاهر — «'حجم الملف أكبر من ' + x + ' ميجا'» لازم
  // يتقرا جملة واحدة فيها {} مكان المتغير، مش قطعتين («حجم الملف أكبر من» و«ميجا»).
  for (const re of [DISPLAY_CALLS, UI_CALLS, HTTP_ERR]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(src))) {
      const openIdx = m.index + m[0].length - 1;
      const body = argsOfCall(src, openIdx);
      for (const arg of topSplit(body, ',')) {
        const parts = topSplit(arg, '+');
        if (parts.length > 1) {
          const sk = parts.map((p) => {
            const one = p.trim().match(/^(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")$/);
            return one ? (one[1] ?? one[2]) : '{}';
          }).join('');
          push(sk, 'js-call');
        } else {
          for (const s of arg.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
            push(s[1] ?? s[2] ?? s[3], 'js-call');
          }
        }
      }
    }
  }
  for (const m of src.matchAll(UI_KEYS)) push(m[2], 'js-key');
  for (const m of src.matchAll(DOM_WRITES)) push(m[2], 'js-dom');
  return out;
}

// ---------- التصنيف ----------
function classify(text) {
  if (arKeys.has(text)) return 'covered';
  if (logic.has(text)) return 'logic';
  // قوالب فيها {} — النص الثابت جزء من القاموس؟
  if (text.includes('{}')) {
    const parts = text.split('{}').map(norm).filter((x) => x.length > 1);
    if (parts.length && parts.every((p) => arKeys.has(p))) return 'covered';
  }
  return 'missing';
}

function scan() {
  const files = collectFiles();
  const found = new Map(); // text -> {files:Set, kinds:Set}
  const add = (text, file, kind) => {
    if (!found.has(text)) found.set(text, { files: new Set(), kinds: new Set() });
    const f = found.get(text);
    f.files.add(path.relative(ROOT, file));
    f.kinds.add(kind);
  };
  for (const f of files.html) {
    const src = fs.readFileSync(f, 'utf8');
    for (const t of fromHtml(src)) add(t, f, 'html');
  }
  for (const f of files.js) {
    const src = fs.readFileSync(f, 'utf8');
    for (const h of fromJs(src, f)) add(h.text, f, h.kind);
  }
  const result = { covered: [], logic: [], missing: [], total: found.size };
  for (const [text, info] of found) {
    const c = classify(text);
    const row = { text, files: [...info.files], kinds: [...info.kinds] };
    if (c === 'covered') result.covered.push(row);
    else if (c === 'logic') result.logic.push(row);
    else result.missing.push(row);
  }
  return result;
}

// ---------- التنفيذ ----------
const args = process.argv.slice(2);

// فحص ذاتي: يتأكد إن المصنّف بيمسك نص من غير ترجمة فعلًا (التيست بيشغّله)
if (args.includes('--self-test')) {
  const fake = 'نص تجريبي مش في القاموس ٩٩٩';
  const c1 = classify(fake);
  const c2 = classify('الرحلة غير موجودة');
  const ok = c1 === 'missing' && c2 === 'covered';
  console.log(ok ? 'self-test ok' : 'self-test FAIL: ' + c1 + '/' + c2);
  process.exit(ok ? 0 : 1);
}

const res = scan();
const baseline = readJson(BASELINE, { note: '', entries: {} });
const baseList = Array.isArray(baseline.entries) ? baseline.entries : Object.keys(baseline.entries || {});
const baseSet = new Set(baseList);
const missingTexts = new Set(res.missing.map((m) => m.text));

const newMissing = res.missing.filter((m) => !baseSet.has(m.text));
const wouldAdd = newMissing;
const stale = baseList.filter((t) => !missingTexts.has(t));

if (args.includes('--write-baseline')) {
  // خط الأساس بيقصر بس: ممنوع إضافة نص جديد ليه. الإضافة الوحيدة المسموحة هي شيل اللي اتغطّى.
  // (--force للحالات الاستثنائية اللي بيعتمدها main كتابةً.)
  if (wouldAdd.length && !args.includes('--force')) {
    console.error('✗ خط الأساس بيقصر بس — فيه ' + wouldAdd.length + ' نص جديد هيضاف. اترفض.');
    for (const m of wouldAdd.slice(0, 20)) console.error('  + ' + m.text.slice(0, 90) + '  @ ' + m.files[0]);
    console.error('  غطّيهم بترجمة، أو استخدم --force بقرار موثّق من main.');
    process.exit(1);
  }
  const entries = res.missing.map((m) => m.text).sort((a, b) => a.localeCompare(b));
  if (args.includes('--dry-run')) {
    console.log('dry-run: ' + entries.length + ' entries (شيل ' + stale.length + '، إضافة ' + wouldAdd.length + ')');
    process.exit(0);
  }
  fs.writeFileSync(BASELINE, JSON.stringify({
    note: 'نص ظاهر من غير زوج عربي/إنجليزي — خط أساس متجمّد (٢٢ ديسمبر ٢٠٢٦). بيقصر بس: أي نص اتغطّى لازم يتشال، وأي نص جديد بيفشل البناء.',
    generated_at: new Date().toISOString(),
    entries,
  }, null, 1) + '\n');
  console.log('baseline written: ' + entries.length + ' entries → ' + path.relative(ROOT, BASELINE));
  process.exit(0);
}

const summary = {
  visible_distinct: res.total,
  covered: res.covered.length,
  logic_exempt: res.logic.length,
  missing: res.missing.length,
  missing_new: newMissing.length,
  baseline_entries: baseList.length,
  baseline_stale: stale.length,
};

if (args.includes('--summary')) {
  console.log(JSON.stringify({ summary, new_missing: newMissing.map((m) => m.text), stale }, null, 1));
} else if (args.includes('--json')) {
  console.log(JSON.stringify({ summary, new_missing: newMissing, stale, missing: res.missing }, null, 1));
} else {
  console.log('نص ظاهر مميّز: ' + summary.visible_distinct);
  console.log('مغطّى بزوج عربي/إنجليزي: ' + summary.covered);
  console.log('قيم منطقية مستثناة: ' + summary.logic_exempt);
  console.log('ناقص: ' + summary.missing + ' (خط الأساس: ' + summary.baseline_entries + ')');
  if (newMissing.length) {
    console.log('\n✗ نص ظاهر جديد من غير ترجمة (' + newMissing.length + '):');
    for (const m of newMissing.slice(0, 40)) console.log('  - ' + m.text.slice(0, 90) + '  @ ' + m.files[0]);
    if (newMissing.length > 40) console.log('  ... و' + (newMissing.length - 40) + ' غيرهم');
  }
  if (stale.length) {
    console.log('\n✗ خط الأساس فيه نص اتغطّى خلاص — شيله (' + stale.length + '):');
    for (const t of stale.slice(0, 20)) console.log('  - ' + t.slice(0, 90));
  }
}

process.exit(newMissing.length || stale.length ? 1 : 0);
