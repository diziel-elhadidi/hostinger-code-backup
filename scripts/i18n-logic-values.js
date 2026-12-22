'use strict';
/**
 * scripts/i18n-logic-values.js — بوابة قيم المنطق.
 *
 * الفكرة: النص العربي في المشروع نوعين:
 *   ١) نص عرض (رسالة للمستخدم) — يجوز تغييره لأي صياغة أفضل.
 *   ٢) قيمة منطقية (بتتخزن في القاعدة، أو بتتقارن، أو بتيجي من الواجهة كـvalue) — تغييرها يكسر الشغل.
 * البوابة دي بتستخرج النوع التاني بس، وبتقارن بالخط الأساسي. أي قيمة اختفت أو اتغيّرت = فشل.
 *
 * التشغيل:
 *   node scripts/i18n-logic-values.js                 # يقارن بالخط الأساسي (exit 1 لو فيه تغيير)
 *   node scripts/i18n-logic-values.js --write-baseline # يكتب/يحدّث i18n/logic-values-baseline.json
 *   node scripts/i18n-logic-values.js --diff A..B     # يقارن نسختين من الجيت ويطبع القيم المنطقية اللي اتغيرت
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, 'i18n', 'logic-values-baseline.json');
const AR = /[\u0600-\u06FF]/;
// أسماء المستندات بتتخزن نصًّا في signup_docs وبتتقارن بالاسم (licgate.js) — فأي عربي في سطر
// فيه ثابت مستندات (DEFAULT_DOCS / INDIV_DOCS / SERVICE_PROVIDER_DOCS / DOC) يعتبر قيمة منطقية.
const DOCS_LINE = /\b(?:[A-Z][A-Z0-9_]*DOCS?|DOC_KINDS)\s*=/;

// سياقات القيمة: أي حاجة هنا معناها إن العربي مخزّن/بيتقارن/بيتبعت كـvalue
const CONTEXTS = [
  /===\s*'([^']*)'/g,
  /!==\s*'([^']*)'/g,
  /'([^']*)'\s*===[^=]/g,
  /'([^']*)'\s*!==[^=]/g,
  /includes\(\s*'([^']*)'/g,
  /indexOf\(\s*'([^']*)'/g,
  /case\s*'([^']*)'/g,
  /WHERE[^'\n]*'([^']*)'/g,
  [/\.(run|get|all)\([^'\n]*'([^']*)'/g, 'skip-msg'],
  /DEFAULT\s+'([^']*)'/g,
  /value="([^"]*)"/g,
  /\b(?:doc_status|status|state|kind|role|type|stage|decision|result)\s*[:=]\s*'([^']*)'/g,
  // خرائط عرض مفتاحها نص عربي مخزّن: كل مفتاح مربوط بلون {'ساري': G.ok, 'مش صادرة': G.bad, ...}
  /'([^']*)'\s*:\s*G\.[a-zA-Z]+/g,
  /'([^']*)'\s*:\s*'#[0-9A-Fa-f]{3,8}'/g,
  // ثوابت بأسماء كبيرة بقيمة عربية — زي OPENER_ROLE
  // فروع ternary بنص عربي: return open ? 'لسه' : 'اتحاسب'
  /\?\s*'([^']*)'\s*:\s*'([^']*)'/g,
  /\bconst\s+[A-Z][A-Z0-9_]*\s*=\s*'([^']*)'/g,
];

function filesIn(dir, acc, depth) {
  depth = depth || 0;
  if (depth > 3) return acc;
  let list = [];
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return acc; }
  for (const d of list) {
    if (d.name === 'node_modules' || d.name === '.git' || d.name === 'backups') continue;
    const p = path.join(dir, d.name);
    if (d.isDirectory()) { filesIn(p, acc, depth + 1); continue; }
    if (!/\.(js|cjs)$/.test(d.name)) continue;
    if (p.includes(path.sep + 'test' + path.sep)) continue;
    acc.push(p);
  }
  return acc;
}

// نص الرسالة مش قيمة منطقية: أي سلسلة جاية بعد bad(/forbid(/err(/nf(/send(/msg(/notify(/el(/throw
const MSG_CALL = /\b(?:bad|forbid|nf|err|HttpErr|send|msg|notify|el|alert|throw|new\s+\w*Err\w*)\s*\(\s*$/;
// ٢٢ ديسمبر: رسائل الأدوات (console.*) مش نصوص منتج — بتتسجل في المسح لكن مش بتدخل خط الأساس
const TOOL_CALL = /console\.(?:log|warn|error|info|debug)\s*\([^)]*$/;

function scanText(text, file) {
  const out = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!AR.test(line)) continue;
    for (const ctx of CONTEXTS) {
      const re = Array.isArray(ctx) ? ctx[0] : ctx;
      const skipMsg = Array.isArray(ctx) && ctx[1] === "skip-msg";
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(line)) !== null) {
        for (let gi = 1; gi < m.length; gi++) {
          const g = m[gi];
          if (!g || !AR.test(g)) continue;
          if (skipMsg) {
            const at = m.index + m[0].lastIndexOf(g);
            const before = line.slice(Math.max(0, at - 40), at);
            if (MSG_CALL.test(before)) continue;
          }
          const _at = m.index + m[0].lastIndexOf(g);
          const _tool = TOOL_CALL.test(line.slice(Math.max(0, _at - 60), _at)) || String(file).split(/[\\/]/)[0] === 'ops';
          out.push({ value: g, file: file, line: i + 1, tool: _tool });
        }
      }
    }
    // أسماء المستندات: أي نص عربي بين علامات تنصيص في سطر فيه ثابت مستندات
    if (DOCS_LINE.test(line) && /[\[{]/.test(line)) {
      const lit = /['"]([^'"]*)['"]/g;
      let lm;
      while ((lm = lit.exec(line)) !== null) {
        const g = lm[1];
        if (g && AR.test(g)) out.push({ value: g, file: file, line: i + 1 });
      }
    }
  }
  return out;
}

function scanRepo(root) {
  const files = filesIn(root, []);
  const all = [];
  for (const f of files) {
    let t = '';
    try { t = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
    for (const hit of scanText(t, path.relative(root, f))) all.push(hit);
  }
  return all;
}

function uniq(list) {
  const m = new Map();
  for (const h of list) if (!m.has(h.value)) m.set(h.value, h);
  return [...m.values()].sort((a, b) => a.value.localeCompare(b.value));
}

function catalogValues() {
  const out = new Set();
  try {
    const raw = fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8');
    const j = JSON.parse(raw);
    const walk = (x) => {
      if (typeof x === 'string') { if (AR.test(x)) out.add(x); return; }
      if (Array.isArray(x)) { for (const y of x) walk(y); return; }
      if (x && typeof x === 'object') { for (const k of Object.keys(x)) walk(x[k]); }
    };
    walk(j);
  } catch (e) { }
  return out;
}

function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--diff') {
    const range = args[1];
    const d = execFileSync('git', ['-C', ROOT, 'diff', range], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).split('\n');
    const minus = uniq(d.filter((l) => l.startsWith('-') && !l.startsWith('---')).flatMap((l) => scanText(l.slice(1), '(old)')));
    const plus = uniq(d.filter((l) => l.startsWith('+') && !l.startsWith('+++')).flatMap((l) => scanText(l.slice(1), '(new)')));
    const plusVals = new Set(plus.map((x) => x.value));
    const minusVals = new Set(minus.map((x) => x.value));
    const removed = minus.filter((x) => !plusVals.has(x.value));
    const added = plus.filter((x) => !minusVals.has(x.value));
    console.log('قيم منطقية قديمة: ' + minusVals.size + ' · جديدة: ' + plusVals.size);
    if (removed.length) {
      console.log('\n✗ قيم منطقية اختفت/اتغيّرت (' + removed.length + '):');
      for (const r of removed) console.log('  - ' + r.value + '   [' + r.file + ':' + r.line + ']');
    }
    if (added.length) {
      console.log('\n+ قيم منطقية جديدة (' + added.length + '):');
      for (const a of added) console.log('  + ' + a.value + '   [' + a.file + ':' + a.line + ']');
    }
    if (!removed.length) console.log('\n✓ مفيش قيمة منطقية اتغيّرت');
    process.exit(removed.length ? 1 : 0);
  }

  const rawFound = scanRepo(ROOT);   // كل المواضع (مش منزوع التكرار) — أساس العدّ لكل ملف
  const found = uniq(rawFound);
  if (args[0] === '--write-baseline') {
    fs.mkdirSync(path.dirname(BASE), { recursive: true });
    const byFile = {};
    for (const h of rawFound) { if (h.tool) continue; (byFile[h.file] = byFile[h.file] || {}); byFile[h.file][h.value] = (byFile[h.file][h.value] || 0) + 1; }
    fs.writeFileSync(BASE, JSON.stringify({ note: 'قيم منطقية (عربي مخزّن/بيتقارن) — البوابة تفشل لو أي واحدة اختفت أو اتغيّرت. حدّثها بأمر مقصود بس.', values: found.map((x) => x.value), files: byFile }, null, 1) + '\n');
    console.log('كتبت الخط الأساسي: ' + found.length + ' قيمة → ' + path.relative(ROOT, BASE));
    process.exit(0);
  }

  let base = { values: [] };
  try { base = JSON.parse(fs.readFileSync(BASE, 'utf8')); } catch (e) {
    console.log('✗ مفيش خط أساس: ' + path.relative(ROOT, BASE) + ' — شغّل --write-baseline مرة واحدة');
    process.exit(1);
  }
  const now = new Set(found.map((x) => x.value));
  // ٢٢ ديسمبر: بعد هجرة النص العربي للكتالوج، القيمة بتتحوّل من literal في الكود لمدخل في
  // i18n/catalog.json — فوجودها في الكتالوج يعني إنها موجودة، مش إنها اختفت.
  const catVals = catalogValues();
  // ٢٢ ديسمبر (تحقيق وكيل الدمج — «المورد اعتذر عن عرضك»): القيمة اللي لسه في الكود بس خرجت من
  // سياق الاستخراج (بقت title: '...' في إشعار مثلًا) مش «اختفت». الفحص القديم كان بيدوّر في
  // القيم المستخرجة بس، فكان بيقول اختفت وهي موجودة حرفيًا. دلوقتي بندوّر في نص المستودع كله.
  const repoText = (() => {
    let s = '';
    for (const f of filesIn(ROOT, [])) {
      // ملفات i18n نفسها (الخط الأساسي والكتالوج) مستثناة: وجود القيمة في الخط الأساسي مش دليل
      // إنها لسه في الكود — وإلا الفحص ما بيفشلش أبدًا. الكتالوج ليه فحصه المستقل (catVals).
      if (path.dirname(f) === path.join(ROOT, 'i18n')) continue;
      if (path.resolve(f) === path.resolve(__filename)) continue;   // السكريبت نفسه (تعليقاته فيها القيم)
      try { s += fs.readFileSync(f, 'utf8') + '\n'; } catch (e) { }
    }
    return s;
  })();
  const inRepo = (v) => repoText.includes(v);
  const missing = (base.values || []).filter((v) => !now.has(v) && !catVals.has(v) && !inRepo(v));
  // موجودة في الكود لكن برّه سياق القيمة المنطقية — نقل، مش تراجع (بيتعرض للمراجعة، مش فشل)
  const movedOut = (base.values || []).filter((v) => !now.has(v) && !catVals.has(v) && inRepo(v));
  const added = found.filter((x) => !(base.values || []).includes(x.value));
  console.log('قيم منطقية في الخط الأساسي: ' + (base.values || []).length + ' · في الشجرة دلوقتي: ' + now.size);
  if (missing.length) {
    console.log('\n✗ قيم منطقية اختفت أو اتغيّرت (' + missing.length + '):');
    for (const m of missing) {
      const where = found.filter((x) => x.value === m).slice(0, 1)[0];
      console.log('  - ' + m + (where ? '   [' + where.file + ':' + where.line + ']' : ''));
    }
  }
  if (added.length) {
    console.log('\n+ قيم منطقية جديدة (' + added.length + ') — مش فشل، بس راجعها:');
    for (const a of added.slice(0, 20)) console.log('  + ' + a.value + '   [' + a.file + ':' + a.line + ']');
  }
  // 2026-12-19 (أمر محمد): التراجع الحقيقي = قيمة اختفت من المستودع كله، مش من ملف واحد.
  // نقل قاعدة من ملف لملف مش تراجع. وأي قيمة تختفي فعلًا لازم تتسجل في قايمة الاستثناءات بسبب مكتوب، وإلا تفشل.
  const EXC = path.join(__dirname, 'i18n-logic-values.exceptions.json');
  let exc = {};
  try { exc = JSON.parse(fs.readFileSync(EXC, 'utf8')) || {}; } catch (e) { exc = {}; }
  const unexcused = missing.filter((v) => !(exc[v] && String(exc[v]).trim()));
  // 2026-12-21 (أمر main): الاستثناء تسجيل، مش إصلاح. السقف إشارة مراجعة: أرقام فوقه معناها
  // البوابة وقفت تحمي — بتفشل برسالة لحد ما حد يراجع ويرفع الرقم ده بنفسه (الرفع بيبان في الـdiff).
  // الرقم 5 بعد مراجعة 21 ديسمبر: 4 نصوص عرض + قيمة من ملف تيست برّه test/.
  const MAX_EXC = 5;
  const usedExc = missing.filter((v) => exc[v] && String(exc[v]).trim());
  const stale = Object.keys(exc).filter((v) => !missing.includes(v));
  if (movedOut.length) console.log('\nملاحظة (مش فشل): ' + movedOut.length + ' قيمة لسه في الكود بس خرجت من سياق القيمة المنطقية (بقت نص عرض مثلًا) — راجعها: ' + movedOut.slice(0, 5).join('، '));
  if (missing.length) {
    console.log('\n✗ سبب الفشل — قيم اختفت من المستودع كله (' + missing.length + ') [القايمة اللي فوق «جديدة» مش سبب فشل]:');
    for (const m of missing) console.log('  - ' + m + (exc[m] ? '   [مستثناة: ' + exc[m] + ']' : '   [مش مستثناة — هتفشل]'));
  }
  if (stale.length) console.log('\nملاحظة: استثناءات مش مستخدمة (' + stale.length + '): ' + stale.slice(0, 10).join('، '));
  const nowByFile = {};
  for (const h of rawFound) { (nowByFile[h.file] = nowByFile[h.file] || {}); nowByFile[h.file][h.value] = (nowByFile[h.file][h.value] || 0) + 1; }
  let moved = 0;
  for (const f of Object.keys(base.files || {})) {
    const cur = nowByFile[f];
    if (!cur) continue;
    const b = base.files[f];
    const entries = Array.isArray(b) ? b.map((v) => [v, 1]) : Object.entries(b);
    for (const [v, n] of entries) if ((cur[v] || 0) < n) moved++;
  }
  if (moved) console.log('\nملاحظة (مش فشل): ' + moved + ' قيمة قلّت في ملف — القيمة موجودة في المستودع، فده نقل مش تراجع.');
  if (usedExc.length) console.log('\nاستثناءات مستخدمة: ' + usedExc.length + ' من سقف ' + MAX_EXC);
  const overCap = usedExc.length > MAX_EXC;
  if (overCap) console.log('\n✗ البوابة وقفت تحمي: ' + usedExc.length + ' استثناء > السقف ' + MAX_EXC + '. راجع القيم المختفية — واحدة منهم على الأقل قيمة منطق حقيقية اتغيّرت.');
  if (!unexcused.length && !overCap) console.log('\n✓ مفيش قيمة منطقية اختفت من المستودع');
  process.exit((unexcused.length || overCap) ? 1 : 0);
}

main();
