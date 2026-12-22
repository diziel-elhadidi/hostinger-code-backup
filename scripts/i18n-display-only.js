'use strict';
/**
 * بوابة «الترجمة على مسار عرض بس» (i18n).
 *
 * القاعدة (قرار محمد، ٢٢ ديسمبر ٢٠٢٦): الترجمة بتغيّر النص اللي بيتعرض. عمرها ما تدخل في:
 *   - مقارنة أو شرط (=== / !== / if / switch / case) — القيمة المنطقية عربي ثابت.
 *   - استعلام أو كتابة قاعدة بيانات (INSERT/UPDATE/DELETE/WHERE/VALUES/SELECT).
 *   - مفتاح كائن أو معامل بيتبعت للسيرفر كقيمة.
 *
 * البوابة بتدور على نداءات الترجمة (tr / trq / t / L10N.t / __t) في السياقات دي.
 * الملفات: public/, private/, ops/, ووحدات السيرفر — نفس أسطح بوابة النص الظاهر.
 *
 *   node scripts/i18n-display-only.js            # فحص
 *   node scripts/i18n-display-only.js --json
 *   node scripts/i18n-display-only.js --write-baseline
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const BASELINE = path.join(ROOT, 'i18n', 'display-only-baseline.json');

const TR = String.raw`(?<![\w.$])(?:trq|tr|L10N\.t|__t)`;
const CHECKS = [
  { id: 'compare', re: new RegExp(String.raw`(?:===|!==|==|!=)\s*${TR}\s*\(`, 'g'), why: 'ترجمة في مقارنة' },
  { id: 'compare-rev', re: new RegExp(String.raw`${TR}\s*\([^()]*\)\s*(?:===|!==|==|!=)`, 'g'), why: 'ترجمة في مقارنة (معكوسة)' },
  { id: 'condition', re: new RegExp(String.raw`\bif\s*\(\s*!?\s*${TR}\s*\(`, 'g'), why: 'ترجمة في شرط if' },
  { id: 'while', re: new RegExp(String.raw`\bwhile\s*\(\s*!?\s*${TR}\s*\(`, 'g'), why: 'ترجمة في حلقة while' },
  { id: 'switch', re: new RegExp(String.raw`\bswitch\s*\(\s*${TR}\s*\(`, 'g'), why: 'ترجمة في switch' },
  { id: 'case', re: new RegExp(String.raw`\bcase\s+${TR}\s*\(`, 'g'), why: 'ترجمة في case' },
  { id: 'sql', re: new RegExp(String.raw`(?:INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|WHERE|VALUES|SELECT)[^;'"\n]{0,120}${TR}\s*\(`, 'gi'), why: 'ترجمة جوه استعلام SQL' },
  // إصلاح أداة — مش تعديل تيست (قاعدة ١٨٢ مش منطبقة: مفيش قرار ومفيش كود اتغيّر).
  // السند: `2ea6345` هو اللي أدخل القاعدة الغلط `\[\s*tr\(`؛ العيب كان في الأداة نفسها (بتلقط مصفوفة
  // تسميات للعرض كمفتاح كائن). الإصلاح في `67954ba`، والتيست ما اتليّنش.
  // UJ-I18N-DISPLAY (2026-12-22): القاعدة القديمة كانت بتلقط `[tr('x'), tr('y')].map(..)` — دي مصفوفة
  // تسميات للعرض مش مفتاح كائن. المفتاح الحقيقي هو `obj[tr('x')]` أو `{ [tr('x')]: v }` — يعني القوس
  // بيتفتح بعد اسم/قوس/علامة اقتباس أو بعد `{`، مش بعد فاصلة أو بداية تعبير.
  { id: 'key', re: new RegExp(String.raw`(?:[\w\)\]'"\}]|\{)\s*\[\s*${TR}\s*\(`, 'g'), why: 'ترجمة كمفتاح كائن' },
];

const SKIP_DIRS = new Set(['node_modules', '.git', 'site-preview', 'site-preview-v1', 'prerender', 'vendor', 'test', 'scripts', 'i18n', 'backups', 'backup', 'data', 'docs']);
const SKIP_FILES = /(?:\.min\.js|i18n-en\.js|lists-en\.js)$/;

function files() {
  const out = [];
  const walk = (dir) => {
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const ent of ents) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (SKIP_DIRS.has(ent.name) || ent.name.startsWith('.')) continue;
        walk(p);
      } else if (/\.(js|mjs|cjs)$/.test(ent.name) && !SKIP_FILES.test(ent.name)) out.push(p);
    }
  };
  for (const d of ['public', 'private', 'ops']) walk(path.join(ROOT, d));
  for (const ent of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (ent.isFile() && ent.name.endsWith('.js') && !SKIP_FILES.test(ent.name)) out.push(path.join(ROOT, ent.name));
  }
  return out;
}

function lineOf(src, idx) {
  return src.slice(0, idx).split('\n').length;
}

function scan() {
  const hits = [];
  for (const f of files()) {
    const src = fs.readFileSync(f, 'utf8');
    const rel = path.relative(ROOT, f);
    for (const c of CHECKS) {
      c.re.lastIndex = 0;
      let m;
      while ((m = c.re.exec(src))) {
        const line = lineOf(src, m.index);
        const snippet = src.split('\n')[line - 1].trim().slice(0, 160);
        hits.push({ file: rel, line, check: c.id, why: c.why, snippet });
      }
    }
  }
  // إزالة التكرار (نفس السطر ممكن يتلقط بأكتر من تعبير)
  const seen = new Set();
  return hits.filter((h) => {
    const k = h.file + ':' + h.line + ':' + h.check;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const hits = scan();
const args = process.argv.slice(2);

// فحص ذاتي: نمط مخالف مصطنع لازم يتلقط (التيست بيشغّله)
if (args.includes('--self-test')) {
  const src = "if (tr('نشط') === 'نشط') {}\nconst q = db.prepare('SELECT * FROM t WHERE s=' + tr('x'));";
  let caught = 0;
  for (const c of CHECKS) {
    c.re.lastIndex = 0;
    if (c.re.test(src)) caught++;
  }
  const ok = caught >= 2;
  console.log(ok ? 'self-test ok (' + caught + ' patterns)' : 'self-test FAIL: caught ' + caught);
  process.exit(ok ? 0 : 1);
}
const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return d; } };

if (args.includes('--write-baseline')) {
  const entries = {};
  for (const h of hits) entries[h.file + ':' + h.line + ':' + h.check] = { why: h.why, snippet: h.snippet };
  fs.writeFileSync(BASELINE, JSON.stringify({
    note: 'نداءات ترجمة على مسار منطق (موروثة) — خط أساس متجمّد ٢٢ ديسمبر ٢٠٢٦. بيقصر بس.',
    generated_at: new Date().toISOString(),
    entries,
  }, null, 1) + '\n');
  console.log('baseline written: ' + Object.keys(entries).length + ' → ' + path.relative(ROOT, BASELINE));
  process.exit(0);
}

const base = readJson(BASELINE, { entries: {} }).entries || {};
const isBase = (h) => !!base[h.file + ':' + h.line + ':' + h.check];
const fresh = hits.filter((h) => !isBase(h));
const hitKeys = new Set(hits.map((h) => h.file + ':' + h.line + ':' + h.check));
const stale = Object.keys(base).filter((k) => !hitKeys.has(k));

if (args.includes('--json')) {
  console.log(JSON.stringify({ total: hits.length, fresh: fresh.length, stale: stale.length, fresh_hits: fresh, stale }, null, 1));
} else {
  console.log('نداءات ترجمة على مسار منطق: ' + hits.length + ' (خط الأساس: ' + Object.keys(base).length + ')');
  if (fresh.length) {
    console.log('\n✗ ترجمة على مسار منطق (' + fresh.length + '):');
    for (const h of fresh.slice(0, 30)) console.log('  - ' + h.file + ':' + h.line + '  [' + h.why + ']  ' + h.snippet);
  }
  if (stale.length) {
    console.log('\n✗ خط الأساس فيه مدخلات اتصلحت — شيلها (' + stale.length + ')');
    for (const k of stale.slice(0, 10)) console.log('  - ' + k);
  }
}
process.exit(fresh.length || stale.length ? 1 : 0);
