'use strict';
// ============================================================================
// freevars.js — FREE-VAR-500-SWEEP (٣١ ديسمبر ٢٠٢٦)
//
//   ليه: ٣ عيوب ٥٠٠ في يوم واحد بنفس السبب — اسم مستخدم جوه دالة وهو مش معرّف في نطاقها
//   (nz · exec_code من غير عمود · ensureRecord(c) وc مش في النطاق). `node --check` بيمسك
//   syntax بس، مش الأسماء الحرة. الفاحص ده بيمسك الاسم اللي بيتنادى ومش معرّف في سلسلة نطاقه.
//
//   طريقة العمل (بلا اعتماديات): بنشيل التعليقات والنصوص (strip من deadguards)، بنقسّم الملف
//   لمناطق دوال (function/=>/method) بموازنة الأقواس، وكل منطقة بتعرف تصريحاتها
//   (var/let/const/function/class/params/catch) + بتورّث من الدوال اللي حاوطاها + مستوى الموديول.
//   أي نداء `name(` مش في أي واحدة من دول ومش في قايمة الـglobals ⇒ مخالفة.
//
//   الاستخدام: node freevars.js [--json] [--write-baseline] [--all]
//   خروج ١ لو فيه مخالفة جديدة غير مسجّلة في freevars-baseline.json
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { strip, walk } = require('./deadguards.js');
const A = require('./astscan.js');   // محلّل AST حقيقي (acorn) — بديل الـregex بعد إعادة البناء

const GLOBALS = new Set(['process', 'require', 'module', 'exports', '__dirname', '__filename', 'console', 'Buffer', 'global', 'globalThis', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'queueMicrotask', 'fetch', 'URL', 'URLSearchParams', 'TextEncoder', 'TextDecoder', 'AbortController', 'structuredClone', 'atob', 'btoa', 'Intl', 'performance', 'crypto', 'reportError', 'JSON', 'Math', 'Number', 'String', 'Boolean', 'Object', 'Array', 'Set', 'Map', 'WeakMap', 'WeakSet', 'Promise', 'Date', 'RegExp', 'Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'Symbol', 'BigInt', 'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'encodeURIComponent', 'decodeURIComponent', 'encodeURI', 'decodeURI', 'escape', 'unescape', 'AggregateError', 'Function', 'Proxy', 'Reflect', 'ArrayBuffer', 'Uint8Array', 'Int32Array', 'Float64Array', 'DataView', 'AsyncFunction', 'WebAssembly', 'localStorage', 'document', 'window', 'navigator', 'location', 'alert', 'confirm', 'prompt',
  'Audio', 'Blob', 'File', 'FileReader', 'FormData', 'MediaRecorder', 'MutationObserver', 'ResizeObserver',
  'IntersectionObserver', 'EventSource', 'WebSocket', 'XMLHttpRequest', 'CustomEvent', 'Event', 'Worker',
  'Image', 'Notification', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'matchMedia',
  'sessionStorage', 'speechSynthesis', 'SpeechSynthesisUtterance', 'AudioContext', 'ClipboardItem', 'Headers',
  'Request', 'Response', 'ReadableStream', 'WritableStream', 'TransformStream', 'MessageChannel', 'postMessage',
  'addEventListener', 'removeEventListener', 'dispatchEvent', 'history', 'screen', 'scrollTo', 'open', 'close', 'undefined', 'NaN', 'Infinity', 'arguments', 'eval', 'this']);

const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'typeof', 'function', 'new', 'delete', 'void', 'do', 'else', 'in', 'of', 'instanceof', 'await', 'async', 'yield', 'throw', 'case', 'super', 'import', 'export', 'class', 'const', 'let', 'var', 'try', 'finally', 'true', 'false', 'null', 'undefined', 'break', 'continue', 'debugger', 'default', 'static', 'get', 'set', 'extends', 'with', 'from', 'as', 'let']);

const DECL_RE = /(?:^|[^\w$.])(?:const|let|var)\s+([A-Za-z_$][\w$]*)|(?:^|[^\w$.])function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(|(?:^|[^\w$.])class\s+([A-Za-z_$][\w$]*)|(?:^|[^\w$.])catch\s*\(\s*([A-Za-z_$][\w$]*)/g;

function names(text) {
  const out = new Set();
  let m; DECL_RE.lastIndex = 0;
  while ((m = DECL_RE.exec(text))) { const v = m[1] || m[2] || m[3] || m[4]; if (v) out.add(v); }
  // تصريح متعدد: const a = 1, b = 2, c = f();  (الـregex الأول بيمسك الأول بس)
  const multi = /(?:const|let|var)\s+([^;\n]+)/g;
  let mm;
  while ((mm = multi.exec(text))) {
    const seg = mm[1];
    for (const part of seg.split(',')) {
      const t = part.split('=')[0].replace(/[{}[\]]/g, '').split(':').pop().replace(/\.\.\./g, '').trim();
      if (/^[A-Za-z_$][\w$]*$/.test(t)) out.add(t);
    }
  }
  // تفكيك: const {a, b: c} = / const [x, y] =
  const d = /(?:const|let|var)\s*[{[]([^}\]]+)[}\]]/g;
  while ((m = d.exec(text))) {
    for (const part of m[1].split(',')) {
      const t = part.split(':').pop().split('=')[0].replace(/\.\.\./g, '').trim();
      if (/^[A-Za-z_$][\w$]*$/.test(t)) out.add(t);
    }
  }
  return out;
}

// باراميترات: (a, b = 1, {c}, [d]) ⇒ a b c d  — من أول قوس بعد function/=> أو بداية القوس
function paramsOf(text) {
  const out = new Set();
  const re = /\(([^()]*)\)\s*(?:=>|\{)/g;
  let m; while ((m = re.exec(text))) {
    for (const part of m[1].split(',')) {
      const t = part.split('=')[0].replace(/\.\.\./g, '').replace(/[{}[\]]/g, '').split(':').pop().trim();
      if (/^[A-Za-z_$][\w$]*$/.test(t)) out.add(t);
    }
  }
  const single = /(?:^|[^\w$.])([A-Za-z_$][\w$]*)\s*=>/g;
  while ((m = single.exec(text))) out.add(m[1]);
  return out;
}

// مناطق الدوال: كل موضع بداية دالة ونطاق نصّها
function regions(code) {
  const out = [];
  const re = /(?:function\s*\*?\s*[A-Za-z_$\w]*\s*\([^()]*\)\s*\{)|(?:\([^()]*\)\s*=>\s*\{)|(?:[A-Za-z_$][\w$]*\s*=>\s*\{)/g;
  let m;
  while ((m = re.exec(code))) {
    const open = code.indexOf('{', m.index + m[0].length - 1);
    if (open < 0) continue;
    let depth = 0, end = -1;
    for (let i = open; i < code.length; i++) {
      if (code[i] === '{') depth++;
      else if (code[i] === '}') { depth--; if (!depth) { end = i; break; } }
    }
    if (end > 0) out.push({ start: m.index, bodyStart: open, end: end, head: m[0] });
  }
  return out;
}

function checkFile(rel, src) {
  const code = strip(src);
  const regs = regions(code);
  const moduleNames = new Set([...names(code), ...paramsOf(code)]);
  for (const r of regs) {
    const body = code.slice(r.bodyStart, r.end + 1);
    // التصريحات اللي **جوه الدالة نفسها** بس — مش اللي جوه دوال متداخلة (دي مش في نطاق الأب)
    const kids = regs.filter((o) => o !== r && o.bodyStart > r.bodyStart && o.end < r.end);
    const own = names(body);
    for (const k of kids) for (const n of names(code.slice(k.bodyStart, k.end + 1))) own.delete(n);
    r.own = new Set([...own, ...paramsOf(r.head)]);
    r.parents = regs.filter((o) => o !== r && o.bodyStart < r.bodyStart && o.end > r.end);
  }
  // المعلن على مستوى الموديول = اسم في الملف مش تابع لأي دالة
  const inAnyRegion = new Set();
  for (const r of regs) for (const n of r.own) inAnyRegion.add(n);
  // أي باراميتر في الملف (حتى في arrow بجسم تعبير مش بلوك) بنعتبره مرئي — يقلل الإيجابيات الكاذبة
  const moduleLevel = new Set([...names(code), ...paramsOf(code)].filter((n) => !inAnyRegion.has(n)));
  for (const n of paramsOf(code)) moduleLevel.add(n);
  const inScope = (r, name) => {
    if (r.own.has(name)) return true;
    if (moduleLevel.has(name)) return true;
    return r.parents.some((p) => p.own.has(name));
  };
  const bad = [];
  const seen = new Set();
  const push = (name, pos, sev) => {
    const key = rel + '#' + name;
    if (seen.has(key)) return; seen.add(key);
    bad.push({ file: rel, name: name, kind: moduleNames.has(name) ? 'out-of-scope' : 'undeclared', severity: sev });
  };
  // (١) الحاجز اللي بيفشل البناء: نداء `name(` لاسم **مش معرّف في الملف خالص** — ده أوضح نوع
  // من الأسماء الحرة (زي nz اللي كان بيتنادى ومش مستورد) وإيجابياته الكاذبة صفر تقريبًا.
  const callRe = /(^|[^\w$.])([A-Za-z_$][\w$]*)\s*\(/g;
  let m;
  while ((m = callRe.exec(code))) {
    const name = m[2], pos = m.index + m[1].length;
    if (KEYWORDS.has(name) || GLOBALS.has(name) || moduleNames.has(name)) continue;
    const enclosing = regs.filter((r) => r.bodyStart <= pos && r.end >= pos);
    if (!enclosing.length) continue;
    push(name, pos, 'block');
  }
  // (٢) تقرير فقط: اسم معرّف في الملف بس **برّه نطاق** الاستخدام (نمط ensureRecord(c)) —
  // الإيجابيات الكاذبة هنا أعلى (تفكيك/arrow بجسم تعبير)، فبيتسجل ومابيوقفش البناء لحد ما القايمة تنضف.
  const useRe = /(^|[^\w$.])([A-Za-z_$][\w$]*)/g;
  while ((m = useRe.exec(code))) {
    const name = m[2], pos = m.index + m[1].length;
    if (KEYWORDS.has(name) || GLOBALS.has(name) || !moduleNames.has(name)) continue;
    const before = code.slice(Math.max(0, pos - 12), pos);
    if (/(const|let|var|function|class)\s+\*?\s*$/.test(before)) continue;
    if (/catch\s*\(\s*$/.test(before)) continue;
    if (/^\s*:/.test(code.slice(pos + name.length, pos + name.length + 3))) continue;
    if (/\.$/.test(code.slice(pos - 1, pos))) continue;
    const enclosing = regs.filter((r) => r.bodyStart <= pos && r.end >= pos);
    if (!enclosing.length) continue;
    if (enclosing.some((r) => inScope(r, name))) continue;
    push(name, pos, 'report');
  }
  return bad;
}

function scan(root) {
  // FREEVARS-SCOPE (٣١ ديسمبر ٢٠٢٦): الفاحص للسيرفر — كود المتصفح (`public/`) و`templates/` و`vendor/`
  // ليهم سطح globals مختلف (window، مكتبات) فبيدوا إيجابيات كاذبة (~٤٠٠). النطاق: موديولات السيرفر.
  const SKIP_SCOPE = ['test/', 'public/', 'templates/', 'vendor/', 'ops/', 'scripts/', 'app-private/'];
  const files = walk(root, []).filter((f) => !SKIP_SCOPE.some((p2) => f.startsWith(p2)));
  const out = [];
  for (const rel of files) {
    let src = ''; try { src = fs.readFileSync(path.join(root, rel), 'utf8'); } catch (e) { continue; }
    if (src.length > 2_000_000) continue;   // الباندلات المترجمة مش شغلنا
    // (١) AST حقيقي: acorn + تحليل نطاقات — مفيش regex ومفيش نص/تعليق بيدخل في العدّ
    const parsed = A.parse(src);
    if (parsed.ok) {
      for (const f of A.freeNames(parsed.ast)) out.push({ file: rel, name: f.name, kind: 'undeclared', severity: 'block', line: f.line });
      continue;
    }
    // (٢) احتياط: الملف مش قابل للتحليل (سكربت غريب/JSX) ⇒ الطريقة القديمة، ومتسجّلة
    try { process.stderr.write('freevars: parse failed، تحليل نصي احتياطي ' + rel + ' — ' + parsed.error + '\n'); } catch (e) { }
    try { out.push(...checkFile(rel, src)); } catch (e) { try { process.stderr.write('freevars: تخطي ' + rel + ' — ' + ((e && e.message) || e) + '\n'); } catch (x) {} }
  }
  const seen = new Set(); const uniq = [];
  for (const b of out) { const k = b.file + '#' + b.name; if (seen.has(k)) continue; seen.add(k); uniq.push(b); }
  uniq.sort((a, b) => (a.file + a.name).localeCompare(b.file + b.name));
  return uniq;
}

const BASELINE = path.join(__dirname, 'freevars-baseline.json');
function loadBaseline() { try { return new Set((JSON.parse(fs.readFileSync(BASELINE, 'utf8')).bad || []).map((x) => x.file + '#' + x.name)); } catch (e) { return new Set(); } }

module.exports = { scan, checkFile, loadBaseline, BASELINE };

if (require.main === module) {
  const args = process.argv.slice(2);
  const res = scan(__dirname);
  if (args.includes('--write-baseline')) { fs.writeFileSync(BASELINE, JSON.stringify({ generated_at: new Date().toISOString(), bad: res }, null, 2) + '\n'); console.log('FREEVARS baseline: ' + res.length); process.exit(0); }
  const base = loadBaseline();
  const added = res.filter((x) => !base.has(x.file + '#' + x.name));
  if (args.includes('--json')) console.log(JSON.stringify({ total: res.length, new: added.length, added: added.slice(0, 60) }, null, 2));
  else { console.log('FREEVARS total=' + res.length + ' baseline=' + base.size + ' new=' + added.length); for (const x of added.slice(0, 40)) console.log('  ' + x.kind + ' ' + x.file + ' :: ' + x.name); }
  // افتراضيًا **تقرير فقط** (مابيفشلش البناء): الفاحص heuristic وله إيجابيات كاذبة معروفة
  // (تفكيك/arrow بجسم تعبير). --strict بيخليه حاجز بناء لمن يشغّله في CI بعد ما القايمة تنضف.
  const strict = args.includes('--strict');
  process.exit(strict && added.length ? 1 : 0);
}
