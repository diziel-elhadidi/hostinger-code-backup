'use strict';
/**
 * I18N-SPLIT-STRINGS-1143 — حارس النصوص الملزوقة.
 *
 * المشكلة: tr() لو مالقاش النص كامل في القاموس بينده compound() اللي بيقسّم
 * النص على الفواصل ويترجم جزء ويسيب جزء — فالسطر يطلع بلغتين على الشاشة.
 * النص اللي بيتجمّع باللزق (`'…' + x`) أو بالقالب (`` `…${x}…` ``) عمره ما يبقى
 * مفتاح كامل، فهو معرّض للتقسيم ده دايمًا.
 *
 * الحارس: بيدوّر في كود الواجهة على كل نص عربي مبني باللزق أو القالب، ويقارن
 * بقايمة أساس (baseline) فيها الموجود حاليًا. أي نص جديد = فشل.
 *   node scripts/i18n-split-strings.js                 # فحص (يفشل على الجديد)
 *   node scripts/i18n-split-strings.js --list          # كل الموجود حاليًا
 *   node scripts/i18n-split-strings.js --update-baseline
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const BASE_PATH = path.join(ROOT, 'i18n', 'split-strings-baseline.json');
const SKIP = new Set(['i18n-en.js', 'i18n.js']);
const AR = /[\u0600-\u06FF]{3}/;

function files() {
  const out = [];
  for (const dir of ['public', 'templates']) {
    const p = path.join(ROOT, dir);
    if (!fs.existsSync(p)) continue;
    for (const f of fs.readdirSync(p)) {
      if (!f.endsWith('.js')) continue;
      if (SKIP.has(f)) continue;
      if (/^(app|sw|main)\.min\./.test(f)) continue;
      out.push(path.join(dir, f));
    }
  }
  return out;
}

// كل نص عربي مبني باللزق أو القالب: {file, line, kind, text}
function scan() {
  const hits = [];
  for (const rel of files()) {
    const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\n');
    lines.forEach((L, i) => {
      // ١) قالب فيه ${…}
      for (const m of L.matchAll(/`([^`]*[\u0600-\u06FF][^`]*)`/g)) {
        if (m[1].includes('${') && AR.test(m[1])) hits.push({ file: rel, line: i + 1, kind: 'template', text: m[1] });
      }
      // ٢) لزق: نص عربي + متغيّر (أي اتجاه)
      for (const m of L.matchAll(/'([^'\n]*[\u0600-\u06FF]{3}[^'\n]*)'\s*\+|\+\s*'([^'\n]*[\u0600-\u06FF]{3}[^'\n]*)'|"([^"\n]*[\u0600-\u06FF]{3}[^"\n]*)"\s*\+|\+\s*"([^"\n]*[\u0600-\u06FF]{3}[^"\n]*)"/g)) {
        hits.push({ file: rel, line: i + 1, kind: 'concat', text: m[0] });
      }
    });
  }
  return hits;
}

const keyOf = (h) => h.file + '|' + h.kind + '|' + h.text.replace(/\s+/g, ' ').trim();

const REPORT_ONLY = process.env.I18N_SPLIT_GUARD === 'report';

function main() {
  const args = process.argv.slice(2);
  const hits = scan();
  const seen = new Map();
  for (const h of hits) { const k = keyOf(h); if (!seen.has(k)) seen.set(k, h); }

  if (args.includes('--list')) {
    for (const h of seen.values()) console.log(h.file + ':' + h.line + '\t' + h.kind + '\t' + h.text.replace(/\s+/g, ' ').slice(0, 140));
    console.log('الإجمالي: ' + seen.size);
    return;
  }
  if (args.includes('--update-baseline')) {
    fs.writeFileSync(BASE_PATH, JSON.stringify({ note: 'قايمة أساس للنصوص الملزوقة — بتصغر مع كل دفعة تحويل، وممنوع تكبر.', items: [...seen.keys()].sort() }, null, 1) + '\n');
    console.log('كتبت القايمة: ' + seen.size);
    return;
  }
  let base = [];
  try { base = JSON.parse(fs.readFileSync(BASE_PATH, 'utf8')).items || []; } catch (e) { base = []; }
  const known = new Set(base);
  const fresh = [...seen.entries()].filter(([k]) => !known.has(k));
  const gone = base.filter((k) => !seen.has(k)).length;
  if (fresh.length && REPORT_ONLY) {
    console.log(JSON.stringify({ ok: true, mode: 'report', total: seen.size, baselined: base.length, fresh: fresh.length }));
    return;
  }
  if (fresh.length) {
    console.error('نصوص عربية ملزوقة/قوالب جديدة (لازم تتحوّل لقالب واحد بـtrf): ' + fresh.length);
    for (const [, h] of fresh.slice(0, 20)) console.error('  ' + h.file + ':' + h.line + '  ' + h.text.replace(/\s+/g, ' ').slice(0, 120));
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, total: seen.size, baselined: base.length, fresh: 0, cleared_since_baseline: gone }));
}

if (require.main === module) main();

// فحص صامت لـ--check: بيرجّع {ok, fresh[], total}
function check() {
  const seen = new Map();
  for (const h of scan()) { const k = keyOf(h); if (!seen.has(k)) seen.set(k, h); }
  let base = [];
  try { base = JSON.parse(fs.readFileSync(BASE_PATH, 'utf8')).items || []; } catch (e) { base = []; }
  const known = new Set(base);
  const fresh = [...seen.entries()].filter(([k]) => !known.has(k)).map(([, h]) => h);
  return { ok: fresh.length === 0 || REPORT_ONLY, fresh, total: seen.size, report_only: REPORT_ONLY };
}

module.exports = { scan, keyOf, main, check };
