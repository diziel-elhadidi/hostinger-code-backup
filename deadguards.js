'use strict';
// ============================================================================
// deadguards.js — DEAD-GUARDS (٣١ ديسمبر ٢٠٢٦)
//
//   البند: «فاحص آلي للحراس المبنيين وغير الموصولين + خط أساس».
//   المشكلة اللي بيحلها: حارس (بوابة) بيتكتب ويتصدّر ومحدش بينادي عليه — يبان للناس إن
//   الحماية شغالة وهي مش موجودة في أي مسار. حصل مع licgate (٣ دوال) وpriceguard.tripBlocked.
//
//   ليه مش regex على نص الملف: البحث النصي بيلاقي الاسم جوه تعليق أو نص أو تعريف تاني،
//   فبيغلط في الاتجاهين (بيفوّت ميت وبيعلّم موصول). هنا في مُحلّل بسيط بيشيل التعليقات
//   والنصوص (', ", `) والـregex قبل العدّ، فالمدخل للعدّ كود فعلي.
//
//   الاستخدام:
//     node deadguards.js                  # يقرا deadguards-baseline.json ويقارن (خروج ١ لو فيه ميت جديد)
//     node deadguards.js --write-baseline # يكتب/يحدّث خط الأساس من الوضع الحالي
//     node deadguards.js --json           # المخرجات JSON
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const A = require('./astscan.js');   // محلّل AST حقيقي (acorn) — بديل الـregex بعد إعادة البناء

const SKIP_DIRS = new Set(['node_modules', '.git', 'app-private', 'patches', 'data', 'backups', 'uploads', 'stored']);
const SKIP_FILES = /(^|\/)(public\/app\.js|public\/app\/.*|public\/_inline\/.*|.*\.min\.js)$/;

// ---------- ١) تنظيف المصدر: شيل التعليقات والنصوص والـregex ----------
function strip(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  let prevSignificant = '';
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
    if (c === "'" || c === '"' || c === '`') {
      const q = c; i++;
      while (i < n) { if (src[i] === '\\') { i += 2; continue; } if (src[i] === q) { i++; break; } i++; }
      out += '""'; prevSignificant = '"'; continue;
    }
    if (c === '/') {
      // regex لو اللي قبلها مش قيمة (تقدير بسيط ومقصود: تقليل الغلط في العدّ)
      const p = prevSignificant;
      if (!p || '=(,:[!&|?{};+-*%<>~^'.includes(p)) {
        i++; let inClass = false;
        while (i < n) { const ch = src[i]; if (ch === '\\') { i += 2; continue; } if (ch === '[') inClass = true; else if (ch === ']') inClass = false; else if (ch === '/' && !inClass) { i++; break; } else if (ch === '\n') break; i++; }
        while (i < n && /[gimsuy]/.test(src[i])) i++;
        out += '""'; prevSignificant = '"'; continue;
      }
    }
    if (!/\s/.test(c)) prevSignificant = c;
    out += c; i++;
  }
  return out;
}

// ---------- ٢) جمع التصديرات ----------
function exportNames(code) {
  const names = new Set();
  const re = /module\.exports\s*=\s*\{([\s\S]*?)\}\s*;?\s*$/m;
  const m = code.match(re);
  if (m) {
    for (const part of m[1].split(',')) {
      const t = part.trim();
      if (!t) continue;
      const key = t.split(':')[0].trim();
      if (/^[A-Za-z_$][\w$]*$/.test(key)) names.add(key);
    }
  }
  const re2 = /module\.exports\.([A-Za-z_$][\w$]*)\s*=/g;
  let m2; while ((m2 = re2.exec(code))) names.add(m2[1]);
  return names;
}

// ---------- ٣) العدّ ----------
function callCount(allCode, name, skipFile) {
  const re = new RegExp('\\b' + name.replace(/\$/g, '\\$') + '\\s*\\(', 'g');
  let n = 0;
  for (const [f, code] of allCode) { if (f === skipFile) continue; const m = code.match(re); if (m) n += m.length; }
  return n;
}

// الحارس لازم يكون **دالة**: التصدير الثابت (COLS، LIST) مش بوابة ومش داخل الحساب
function isFunctionExport(code, name) {
  const n = name.replace(/\$/g, '\\$');
  const pats = [
    new RegExp('(^|[^\\w$.])function\\s+' + n + '\\s*\\('),
    new RegExp('(^|[^\\w$.])(?:const|let|var)\\s+' + n + '\\s*=\\s*(?:async\\s*)?(?:function|\\()'),
    new RegExp('(^|[^\\w$.])' + n + '\\s*:\\s*(?:async\\s*)?function'),
    new RegExp('(^|[^\\w$.])' + n + '\\s*\\([^)]*\\)\\s*\\{', 'm')
  ];
  return pats.some((r) => r.test(code));
}

// WALK-REL-ROOT (٣١ ديسمبر ٢٠٢٦): `rel` كان بيتحسب نسبةً لمستوى التكرار الحالي مش لجذر الريبو
// ⇒ كل الملفات بتطلع بأسماء من غير مسارها، والمفاتيح بتتصادم في Map (٣٦٣١ ملف ⇒ ٦٩٦ مفتاح)،
// و`test/` مكانش بيتستثنى ولا بيتقرا صح. الفاحص بقى بيمشي على المسار الكامل من الجذر.
function walk(root, acc, base) {
  const top = base || root;
  let ents = [];
  try { ents = fs.readdirSync(root, { withFileTypes: true }); } catch (e) { return acc; }
  for (const it of ents) {
    const p = path.join(root, it.name);
    if (it.isDirectory()) { if (!SKIP_DIRS.has(it.name)) walk(p, acc, top); continue; }
    if (!/\.(js|cjs)$/.test(it.name)) continue;
    const rel = path.relative(top, p).split(path.sep).join('/');
    if (SKIP_FILES.test(rel)) continue;
    acc.push(rel);
  }
  return acc;
}

// الحارس = تصدير اسمه بيوحي ببوابة، أو ملف اسمه فيه gate/guard
const GUARD_FILE = /(gate|guard)/i;

function scan(root, opts) {
  const o = opts || {};
  const files = walk(root, []);
  // مروة واحدة لكل ملف: بنحسب التصديرات ونداءات الأسماء **ونرمي الشجرة** فورًا.
  // (الإصدار اللي كان بيحتفظ بكل الـASTs كان بيموت Out of memory على ٣٥٤٠ ملف.)
  const all = new Map();      // rel -> { exports: [{name,fn}], calls: Map|null, code: string|null }
  for (const rel of files) {
    try {
      const src = fs.readFileSync(path.join(root, rel), 'utf8');
      const p = A.parse(src);
      if (p.ok) {
        all.set(rel, { exports: A.exports(p.ast), calls: A.calleeCounts(p.ast), code: null });
      } else {
        const code = strip(src);
        all.set(rel, { exports: [...exportNames(code)].map((n) => ({ name: n, fn: isFunctionExport(code, n) })), calls: null, code: code });
      }
    } catch (e) { }
  }
  // CALLS-ANYWHERE (٣١ ديسمبر ٢٠٢٦): العدّ بقى شامل **ملف التعريف نفسه** كمان.
  //   قبل كده كنا بنستثني الملف المعرِّف، فتصدير مستخدم جوه موديوله (زي paygate.moneyBreakdown)
  //   كان بيتعلّم «ميت» — ٦٢٥ من ٧١٤ كانوا من النوع ده. الميت الحقيقي = صفر نداء في أي مكان.
  const callsOf = (name) => {
    let n = 0;
    for (const [, v] of all) {
      if (v.calls) { n += v.calls.get(name) || 0; continue; }
      n += (v.code.match(new RegExp('\\b' + name.replace(/\$/g, '\\$') + '\\s*\\(', 'g')) || []).length;
    }
    return n;
  };
  const dead = [];
  for (const [rel, v] of all) {
    if (rel.startsWith('test/')) continue;          // الاختبارات بتعدّ نداءات بس، مش بتعرّف حراس
    const isGuardFile = GUARD_FILE.test(path.basename(rel));
    for (const ex of v.exports) {
      if (!ex.fn) continue;                          // الثوابت مش حراس
      if (callsOf(ex.name) === 0) dead.push({ file: rel, name: ex.name, guardFile: isGuardFile, calls: 0 });
    }
  }
  dead.sort((a, b) => (a.file + a.name).localeCompare(b.file + b.name));
  return { scanned: all.size, dead: dead };
}

function loadBaseline(file) {
  try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); return new Set((j.dead || []).map((x) => x.file + '#' + x.name)); }
  catch (e) { return new Set(); }
}
function saveBaseline(file, res) {
  const body = { generated_at: new Date().toISOString(), note: 'خط أساس الحراس الميتين — أي ميت جديد يفشل الفحص. قلّل القايمة بالتوصل أو الشيل، متزوّدهاش.', dead: res.dead };
  fs.writeFileSync(file, JSON.stringify(body, null, 2) + '\n');
  return file;
}
function compare(res, baseline) {
  const now = new Set(res.dead.map((x) => x.file + '#' + x.name));
  const added = res.dead.filter((x) => !baseline.has(x.file + '#' + x.name));
  const fixed = [...baseline].filter((k) => !now.has(k));
  // الفحص بيفشل على **حارس** ميت جديد (ملف بوابة/حارس) — تصدير مساعد ميت في موديول عادي
  // بيتسجل في التقرير بس مش بيوقف النشر. السبب: الحراس هي اللي بتوهم بحماية مش موجودة.
  const addedGuards = added.filter((x) => x.guardFile);
  return { added: added, added_guards: addedGuards, fixed: fixed, total_dead: res.dead.length, total_baseline: baseline.size };
}

module.exports = { strip, exportNames, isFunctionExport, callCount, walk, scan, loadBaseline, saveBaseline, compare, BASELINE_FILE: path.join(__dirname, 'deadguards-baseline.json') };

if (require.main === module) {
  const args = process.argv.slice(2);
  const root = __dirname;
  const res = scan(root);
  const bfile = module.exports.BASELINE_FILE;
  if (args.includes('--write-baseline')) { saveBaseline(bfile, res); console.log('DEADGUARDS baseline written: ' + res.dead.length + ' حراس ميتين في ' + res.scanned + ' موديول'); process.exit(0); }
  const base = loadBaseline(bfile);
  const cmp = compare(res, base);
  if (args.includes('--json')) { console.log(JSON.stringify(Object.assign({ scanned: res.scanned }, cmp), null, 2)); }
  else {
    console.log('DEADGUARDS scanned=' + res.scanned + ' dead=' + cmp.total_dead + ' baseline=' + cmp.total_baseline + ' new=' + cmp.added.length + ' new_guards=' + cmp.added_guards.length + ' fixed=' + cmp.fixed.length);
    for (const x of cmp.added_guards) console.log('  NEW DEAD GUARD ' + x.file + ' :: ' + x.name);
    for (const x of cmp.added.filter((y) => !y.guardFile).slice(0, 20)) console.log('  new dead export ' + x.file + ' :: ' + x.name);
    for (const k of cmp.fixed) console.log('  FIXED    ' + k);
  }
  process.exit(cmp.added_guards.length ? 1 : 0);
}
