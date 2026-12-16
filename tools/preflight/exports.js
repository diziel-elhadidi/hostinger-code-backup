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
// التشغيل (على نسخة قاعدة في مجلد drill، مش القاعدة الحية — تحميل الموديولات بيفتح DATA_DIR):
//   node tools/preflight/exports.js <مجلد الكود> <DATA_DIR نسخة> [--json out.json]
// المخرجات: سطر لكل عيب «TYPE  file:line  الطلب  — السبب»، وبعدين سطر ملخص، وآخر سطر
//   PREFLIGHT OK                       ← خروج 0
//   PREFLIGHT FAIL <العدد> (file=… export=… alias=…)   ← خروج 1
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2); const codeDir = path.resolve(args[0] || '.'); const dataDir = args[1];
const jsonOut = args.indexOf('--json') >= 0 ? args[args.indexOf('--json') + 1] : null;
if (dataDir) process.env.DATA_DIR = dataDir; process.env.DZ_STAGING_NO_JOBS = '1';
const out = (s) => process.stdout.write(s + '\n');
const SKIP = new Set(['node_modules', '.git', 'public', 'incoming']);
function walk(d, acc) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (SKIP.has(e.name)) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p, acc); else if (e.name.endsWith('.js')) acc.push(p); } return acc; }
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
const loaded = new Map(); const loadErr = [];
const quiet = () => { const o = {}; for (const k of ['log', 'warn', 'error', 'info']) { o[k] = console[k]; console[k] = () => {}; } return () => Object.assign(console, o); };
const builtinsOK = new Set(['toString', 'hasOwnProperty', 'constructor', 'call', 'apply', 'bind', 'length', 'name', 'prototype']);
const seen = new Set();
for (const u of exportUses) {
  if (!loaded.has(u.mod)) { const restore = quiet(); try { loaded.set(u.mod, { ok: true, m: require(u.mod) }); } catch (e) { loaded.set(u.mod, { ok: false, err: String(e && e.message || e).split('\n')[0].slice(0, 160) }); loadErr.push({ mod: rel(u.mod), err: loaded.get(u.mod).err }); } restore(); }
  const L = loaded.get(u.mod); if (!L.ok) continue;
  const m = L.m; if (builtinsOK.has(u.name)) continue;
  const has = m != null && (typeof m === 'object' || typeof m === 'function') && (u.name in m);
  if (has) continue;
  const key = u.type + '|' + rel(u.f) + '|' + u.line + '|' + u.name; if (seen.has(key)) continue; seen.add(key);
  add(u.type, u.f, u.line, (u.alias ? u.alias + ' = ' : '') + rel(u.mod).replace(/\.js$/, '') + '.' + u.name, 'الموديول مش بيصدّر الاسم ده');
}
findings.sort((a, b) => a.type.localeCompare(b.type) || a.at.localeCompare(b.at, undefined, { numeric: true }));
for (const x of findings) out(x.type.padEnd(15) + x.at.padEnd(34) + x.what + '  — ' + x.why);
for (const e of loadErr) out('load_error     ' + e.mod.padEnd(34) + e.err);
const cnt = (t) => findings.filter((x) => x.type === t).length;
out('');
out('files=' + files.length + ' export_uses=' + exportUses.length + ' modules_loaded=' + loaded.size + ' load_errors=' + loadErr.length);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ findings, load_errors: loadErr }, null, 1));
if (findings.length) { out('PREFLIGHT FAIL ' + findings.length + ' (file=' + cnt('missing_file') + ' export=' + cnt('missing_export') + ' alias=' + cnt('alias_member') + ')'); process.exit(1); }
out('PREFLIGHT OK'); process.exit(0);
