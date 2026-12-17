'use strict';
// فحص قبل النشر (2026-12-17، نصيحة محمد): الكود بيطلب حاجة مش موجودة؟
// اتعمل بعد ما 97cce41 وقع عند التشغيل: docsgate.checkColumns متعرّفة ومش متصدّرة.
//
// بيفحص ٣ أنواع عيوب في الشجرة كلها (من غير node_modules و.git):
//   missing_file    require('./x') أو require('../x') لملف مش موجود (x.js / x.json / x/index.js)
//                   — ستاتيك، من غير تحميل، على كل ملفات .js (الجذر + الفولدرات + test + tools)
//   missing_export  require('./m').name  أو  const { name } = require('./m')  و m مش بيصدّر name
//                   — بتحميل الموديول فعلًا، لملفات الجذر بس (موديولات التطبيق)
//   alias_member    const X = require('./m') وبعدين X.name و m مش بيصدّر name
//                   — نفس الفكرة بالاسم المستعار؛ ممكن يطلع فيه إنذار كاذب لو X اتعرّف تاني في نطاق تاني
//
// الدوال جوه try/catch بتفشل في الصمت (زي partnergrants.approves)، فدي بتتعد هنا كمان.
//
// التشغيل:
//   node tools/preflight/exports.js <مجلد الكود> --static [--json out.json]        ← من غير قاعدة (للبوابة)
//   node tools/preflight/exports.js <مجلد الكود> <DATA_DIR نسخة drill> [--json …]  ← بتحميل الموديولات فعلًا
//   node tools/preflight/exports.js <مجلد الكود> --public                          ← تقرير public/ بس، خروج 0 دايمًا
// المخرجات: سطر لكل عيب «TYPE  file:line  الطلب  — السبب»، وبعدين سطر ملخص، وآخر سطر
//   PREFLIGHT OK                       ← خروج 0
//   PREFLIGHT FAIL <العدد> (file=… export=… alias=…)   ← خروج 1
const fs = require('fs'), path = require('path');
const argv = process.argv.slice(2); const STATIC = argv.includes('--static'); const PUBLIC = argv.includes('--public');
const args = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--json'); const codeDir = path.resolve(args[0] || '.'); const dataDir = args[1];
const jsonOut = argv.indexOf('--json') >= 0 ? argv[argv.indexOf('--json') + 1] : null;
if (dataDir) process.env.DATA_DIR = dataDir; process.env.DZ_STAGING_NO_JOBS = '1';
const out = (s) => process.stdout.write(s + '\n');
const SKIP = new Set(['node_modules', '.git', 'public', 'incoming']);
function walk(d, acc) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (SKIP.has(e.name)) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p, acc); else if (e.name.endsWith('.js')) acc.push(p); } return acc; }
if (PUBLIC) {   // تقرير بس: روابط محلية مكسورة جوه public/ (html src/href + import في js). مش بوابة: الخروج 0 دايمًا.
  const pub = path.join(codeDir, 'public'); const all = []; const PUB_SKIP = /^site-preview/;   // نسخ الموقع الستاتيك: مساراتها على جذر تاني (قرار محمد 2026-12-17)
  (function w(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (d === pub && PUB_SKIP.test(e.name)) continue; const p2 = path.join(d, e.name); if (e.isDirectory()) w(p2); else all.push(p2); } })(pub);
  const exists = (p2) => { try { fs.statSync(p2); return true; } catch (e) { try { fs.lstatSync(p2); return 'link'; } catch (e2) { return false; } } };
  const bad = []; let refs = 0, links = 0;
  const check = (file, line, ref) => { let r = ref.split('#')[0].split('?')[0]; if (!r || /^(https?:|data:|mailto:|tel:|blob:|javascript:|\/\/|\/api\/|\/t\/|\/__)/i.test(r) || /[${}<>]/.test(r)) return;
    if (!/\.(m?js|css|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|otf|json|wasm|mp3|mp4|pdf|apk|webmanifest)$/i.test(r)) return;   // مسارات صفحات من غير امتداد بيخدمها السيرفر — مش ملفات
    refs++;
    let target; if (r.startsWith('/')) { const seg = r.replace(/^\/+/, ''); target = path.join(pub, seg); if (!exists(target) && exists(path.join(pub, seg.split('/').slice(1).join('/')))) return; } else target = path.resolve(path.dirname(file), r);
    if (r.endsWith('/')) target = path.join(target, 'index.html'); const e = exists(target); if (e === 'link') { links++; return; } if (!e && !exists(target + '.js') && !exists(target + '.html')) bad.push(path.relative(codeDir, file).split(path.sep).join('/') + ':' + line + '  ' + ref); };
  for (const f of all) { if (!/\.(html|js|mjs|css)$/.test(f) || /\.(broken|snapshot)/.test(f) || /\.min\.js$/.test(f)) continue; const t = fs.readFileSync(f, 'utf8'); if (t.length > 3e6) continue; const ln = (i) => t.slice(0, i).split('\n').length;
    if (f.endsWith('.html')) for (const m of t.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/g)) check(f, ln(m.index), m[1]);
    if (/\.m?js$/.test(f)) for (const m of t.matchAll(/(?:\bimport\s*(?:[\w*{}\s,]+from\s*)?|\bimport\s*\()\s*["'](\.{0,2}\/[^"']+)["']/g)) check(f, ln(m.index), m[1]);
    if (f.endsWith('.css')) for (const m of t.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) check(f, ln(m.index), m[1]); }
  for (const b of bad) out('public_broken  ' + b);
  out(''); out('mode=public (من غير public/site-preview*) files=' + all.length + ' local_refs=' + refs + ' symlinks_unresolved=' + links); out('PUBLIC REPORT ' + bad.length + ' broken (تقرير بس — مش بوابة)'); process.exit(0);
}
const files = walk(codeDir, []);
const rel = (p) => path.relative(codeDir, p).split(path.sep).join('/');
const resolveLocal = (from, spec) => { const b = path.resolve(path.dirname(from), spec); for (const c of [b, b + '.js', b + '.json', path.join(b, 'index.js')]) { try { if (fs.statSync(c).isFile()) return c; } catch (e) {} } return null; };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, a) => a + ' '.repeat(m.length - a.length));
const findings = [];
const add = (type, file, line, what, why) => findings.push({ type, at: rel(file) + ':' + line, what, why });
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;
const exportUses = [];   // {file, line, mod(abs), name, type}
for (const f of files) {
  const raw = fs.readFileSync(f, 'utf8'); const src = strip(raw); const isRoot = path.dirname(f) === codeDir;
  for (const m of src.matchAll(/require\(\s*(['"])(\.{1,2}\/[^'"]+)\1\s*\)/g)) {
    const r = resolveLocal(f, m[2]); if (!r) add('missing_file', f, lineOf(src, m.index), m[2], 'الملف مش موجود في الشجرة');
  }
  if (!isRoot) continue;
  for (const m of src.matchAll(/require\(\s*(['"])(\.\/[^'"]+)\1\s*\)\s*\.\s*([A-Za-z_$][\w$]*)/g)) { const r = resolveLocal(f, m[2]); if (r && r.endsWith('.js')) exportUses.push({ f, line: lineOf(src, m.index), mod: r, name: m[3], type: 'missing_export' }); }
  for (const m of src.matchAll(/(?:const|let|var)\s*\{([^}]*)\}\s*=\s*require\(\s*(['"])(\.\/[^'"]+)\2\s*\)/g)) { const r = resolveLocal(f, m[3]); if (!r || !r.endsWith('.js')) continue; for (const part of m[1].split(',')) { const n = part.split(':')[0].trim(); if (/^[A-Za-z_$][\w$]*$/.test(n)) exportUses.push({ f, line: lineOf(src, m.index), mod: r, name: n, type: 'missing_export' }); } }
  // الاسم المستعار: بس لو اتعرّف في أول السطر (مستوى الملف) ومش متعرّف تاني في أي مكان في الملف (const/let/var/function/باراميتر)
  for (const m of src.matchAll(/^(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\(\s*(['"])(\.\/[^'"]+)\2\s*\)\s*[;,\n]/gm)) {
    const r = resolveLocal(f, m[3]); if (!r || !r.endsWith('.js')) continue; const X = m[1]; const xe = X.replace(/\$/g, '\\$');
    const redecl = (src.match(new RegExp('(?:\\b(?:const|let|var|function)\\s+|[(,]\\s*)' + xe + '\\s*[=,)]', 'g')) || []).length;
    if (redecl > 1) continue;
    const re = new RegExp('(^|[^\\w$.])' + X.replace(/\$/g, '\\$') + '\\s*\\.\\s*([A-Za-z_$][\\w$]*)', 'g');
    for (const u of src.matchAll(re)) exportUses.push({ f, line: lineOf(src, u.index + u[1].length), mod: r, name: u[2], type: 'alias_member', alias: X });
  }
}
// --static: التصدير بيتستنتج من نص الملف من غير تحميل (مفيش قاعدة ولا DATA_DIR):
//   module.exports = { a, b: x, 'c': y, d() {}, ...require('./m') }  +  module.exports.x = / exports.x =  +  Object.assign(module.exports, {...})
// أي شكل تاني (module.exports = function / class / متغير) = «opaque»: الاستخدامات بتاعته بتتعد في الملخص ومبتتحسبش عيب.
function topSplit(body) { const parts = []; let d = 0, q = null, cur = ''; for (let i = 0; i < body.length; i++) { const c = body[i];
  if (q) { cur += c; if (c === '\\') { cur += body[++i] || ''; continue; } if (c === q) q = null; continue; }
  if (c === '"' || c === "'" || c === '`') { q = c; cur += c; continue; }
  if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--;
  if (c === ',' && d === 0) { parts.push(cur); cur = ''; } else cur += c; } if (cur.trim()) parts.push(cur); return parts; }
function braceBody(src, at) { let d = 0, q = null; for (let i = at; i < src.length; i++) { const c = src[i]; if (q) { if (c === '\\') { i++; continue; } if (c === q) q = null; continue; } if (c === '"' || c === "'" || c === '`') { q = c; continue; } if (c === '{') d++; else if (c === '}') { d--; if (!d) return src.slice(at + 1, i); } } return null; }
const staticCache = new Map();
function staticExports(file, stack = new Set()) {
  if (staticCache.has(file)) return staticCache.get(file); if (stack.has(file)) return { opaque: true }; stack.add(file);
  const src = strip(fs.readFileSync(file, 'utf8')); const names = new Set(); let opaque = false, sawObj = false;
  const take = (body) => { for (const part of topSplit(body)) { const t = part.trim(); if (!t) continue;
    if (t.startsWith('...')) { const r = /^\.\.\.\s*require\(\s*(['"])(\.{1,2}\/[^'"]+)\1\s*\)\s*$/.exec(t); const f2 = r && resolveLocal(file, r[2]); if (f2) { const sub = staticExports(f2, stack); if (sub.opaque) opaque = true; else sub.names.forEach((n) => names.add(n)); } else opaque = true; continue; }
    const m = /^(?:async\s+)?(?:get\s+|set\s+)?\*?\s*(?:(['"])([^'"]+)\1|([A-Za-z_$][\w$]*)|\[)/.exec(t); if (!m) { opaque = true; continue; } if (t.startsWith('[')) { opaque = true; continue; } names.add(m[2] || m[3]); } };
  for (const m of src.matchAll(/module\.exports\s*=\s*(?=\{)/g)) { const b = braceBody(src, m.index + m[0].length); if (b == null) opaque = true; else { take(b); sawObj = true; } }
  // module.exports = <اسم دالة/متغير> (زي demomode.js: module.exports = install): الأسماء = اللي بيتحط على module.exports.x أو على <الاسم>.x
  //   + خصائص الدوال الأساسية. أي شكل تاني (module.exports = function(){} / class / factory()) يفضل opaque.
  for (const m of src.matchAll(/module\.exports\s*=(?!=)\s*(?=[^\s{])/g)) { const rest = src.slice(m.index + m[0].length);
    if (/^module\.exports\b/.test(rest)) continue;
    const id = /^([A-Za-z_$][\w$]*)\s*[;\n]/.exec(rest); const decl = id && new RegExp('(?:function\\s+' + id[1] + '\\s*\\(|(?:const|let|var)\\s+' + id[1] + '\\s*=\\s*(?:async\\s*)?(?:function\\b|\\([^)]*\\)\\s*=>|[A-Za-z_$][\\w$]*\\s*=>))').test(src);
    if (!decl) { opaque = true; continue; }
    sawObj = true; for (const a of src.matchAll(new RegExp('\\b' + id[1] + '\\.([A-Za-z_$][\\w$]*)\\s*=(?!=)', 'g'))) names.add(a[1]); }
  for (const m of src.matchAll(/Object\.assign\(\s*module\.exports\s*,\s*(?=\{)/g)) { const b = braceBody(src, m.index + m[0].length); if (b == null) opaque = true; else { take(b); sawObj = true; } }
  for (const m of src.matchAll(/(?:module\.)?exports\.([A-Za-z_$][\w$]*)\s*=(?!=)/g)) names.add(m[1]);
  for (const m of src.matchAll(/(?:module\.)?exports\[['"]([^'"]+)['"]\]\s*=(?!=)/g)) names.add(m[1]);
  if (!sawObj && !names.size && !/module\.exports|exports\./.test(src)) { /* مفيش تصدير خالص = {} */ }
  const r = { opaque, names }; staticCache.set(file, r); stack.delete(file); return r;
}
const loaded = new Map(); const loadErr = []; let opaqueUses = 0; const opaqueMods = new Set();
const quiet = () => { const o = {}; for (const k of ['log', 'warn', 'error', 'info']) { o[k] = console[k]; console[k] = () => {}; } return () => Object.assign(console, o); };
const builtinsOK = new Set(['toString', 'hasOwnProperty', 'constructor', 'call', 'apply', 'bind', 'length', 'name', 'prototype']);   // خصائص أي دالة/كائن
const seen = new Set();
for (const u of exportUses) {
  if (builtinsOK.has(u.name)) continue; let has;
  if (STATIC) { const se = staticExports(u.mod); if (se.opaque) { opaqueUses++; opaqueMods.add(rel(u.mod)); continue; } has = se.names.has(u.name); loaded.set(u.mod, { ok: true }); }
  else {
  if (!loaded.has(u.mod)) { const restore = quiet(); try { loaded.set(u.mod, { ok: true, m: require(u.mod) }); } catch (e) { loaded.set(u.mod, { ok: false, err: String(e && e.message || e).split('\n')[0].slice(0, 160) }); loadErr.push({ mod: rel(u.mod), err: loaded.get(u.mod).err }); } restore(); }
  const L = loaded.get(u.mod); if (!L.ok) continue;
  const m = L.m;
  has = m != null && (typeof m === 'object' || typeof m === 'function') && (u.name in m); }
  if (has) continue;
  const key = u.type + '|' + rel(u.f) + '|' + u.line + '|' + u.name; if (seen.has(key)) continue; seen.add(key);
  add(u.type, u.f, u.line, (u.alias ? u.alias + ' = ' : '') + rel(u.mod).replace(/\.js$/, '') + '.' + u.name, 'الموديول مش بيصدّر الاسم ده');
}
findings.sort((a, b) => a.type.localeCompare(b.type) || a.at.localeCompare(b.at, undefined, { numeric: true }));
for (const x of findings) out(x.type.padEnd(15) + x.at.padEnd(34) + x.what + '  — ' + x.why);
for (const e of loadErr) out('load_error     ' + e.mod.padEnd(34) + e.err);
const cnt = (t) => findings.filter((x) => x.type === t).length;
out('');
out('mode=' + (STATIC ? 'static' : 'load') + ' files=' + files.length + ' export_uses=' + exportUses.length + ' modules=' + loaded.size + ' load_errors=' + loadErr.length + (STATIC ? ' opaque_modules=' + opaqueMods.size + ' opaque_uses=' + opaqueUses : ''));
if (STATIC && opaqueMods.size) out('opaque (مش متفحوصة): ' + [...opaqueMods].sort().join(' '));
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ findings, load_errors: loadErr }, null, 1));
if (findings.length) { out('PREFLIGHT FAIL ' + findings.length + ' (file=' + cnt('missing_file') + ' export=' + cnt('missing_export') + ' alias=' + cnt('alias_member') + ')'); process.exit(1); }
out('PREFLIGHT OK'); process.exit(0);
