'use strict';
// ============================================================================
// scripts/silentcatch-sweep.js — تسجيل الـcatch الصامت على دفعات (بند SILENT-CATCH-4784)
//
//   node scripts/silentcatch-sweep.js server.js invoices.js paygate.js
//   node scripts/silentcatch-sweep.js --all            (كل الشجرة — بدون الملفات المولّدة)
//   node scripts/silentcatch-sweep.js --count server.js
//
// القاعدة (BR-85): كل catch يسجل — مفيش catch بيبلع الخطأ. السكربت بيحوّل:
//     catch (e) { }                      ⇒  catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:52' }); }
//     catch (e) { return null; }         ⇒  catch (e) { require('./procsafe').note(...); return null; }
//     catch { ... }                      ⇒  catch (e) { require('./procsafe').note(...); ... }
// ومابيلمسش أي catch فيه تسجيل/رمي/رد بالفعل (نفس تعريف الحارس test/silent-catch-budget.test.js).
//
// الـkind: 'swallowed_write' لو الـtry اللي قبله فيه كتابة (INSERT/UPDATE/DELETE/run/exec/audit/setSetting)،
// وإلا 'swallowed_read'. مكان التسجيل = الملف:سطر الـcatch — بيتقري من اللوج على طول.
//
// آمن: بعد أي دفعة شغّل `node --check` على كل ملف اتغيّر (السكربت بيعملها لوحده ويوقف لو فيه خطأ).
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'test', 'data', 'dist', 'build', '.testdata', 'public', 'app-private', 'domains', 'backups']);
const LOUD = /\bthrow\b|console\.|procsafe|D\.audit|\baudit\s*\(|notify\s*\(|\balert\s*\(|res\.status|res\.json|res\.send|gatefail|throwGate|logErr|sendError|\bfail\s*\(|loudread|tryRead|mustRead/;
const WRITEY = /\bINSERT\b|\bUPDATE\b|\bDELETE\b|\.run\s*\(|\.exec\s*\(|audit\s*\(|setSetting\s*\(|appendFile|writeFile/;

function walk(dir, out) {
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const d of ents) {
    if (SKIP_DIRS.has(d.name)) continue;
    const p = path.join(dir, d.name);
    if (d.isDirectory()) walk(p, out);
    else if (d.isFile() && d.name.endsWith('.js')) out.push(p);
  }
  return out;
}

// نهاية الكتلة اللي بتبدأ عند j (ج هو موضع '{') مع احترام النصوص والتعليقات
function blockEnd(s, j) {
  let k = j, depth = 0;
  while (k < s.length) {
    const c = s[k];
    if (c === '/' && s[k + 1] === '/') { while (k < s.length && s[k] !== '\n') k++; continue; }
    if (c === '/' && s[k + 1] === '*') { k += 2; while (k < s.length && !(s[k] === '*' && s[k + 1] === '/')) k++; k += 2; continue; }
    if (c === '"' || c === "'" || c === '`') { const q = c; k++; while (k < s.length && s[k] !== q) { if (s[k] === '\\') k++; k++; } k++; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (!depth) return k + 1; }
    k++;
  }
  return -1;
}

// موضع بداية الـtry اللي قبل الـcatch (لتصنيف قراءة/كتابة)
function tryBodyBefore(s, at) {
  let p = at - 1;
  while (p >= 0 && /\s/.test(s[p])) p--;
  if (s[p] !== '}') return '';
  let depth = 0, q = p;
  while (q >= 0) {
    const c = s[q];
    if (c === '}') depth++;
    else if (c === '{') { depth--; if (!depth) break; }
    q--;
  }
  return q > 0 ? s.slice(q, p + 1) : '';
}

function scan(s) {
  const out = [];
  const re = /\bcatch\b/g;
  let m;
  while ((m = re.exec(s))) {
    let j = m.index + m[0].length;
    while (j < s.length && /\s/.test(s[j])) j++;
    let hasBind = false, bindName = 'e', pstart = j;
    if (s[j] === '(') {
      hasBind = true;
      pstart = j + 1;
      let d = 0;
      while (j < s.length) { if (s[j] === '(') d++; else if (s[j] === ')') { d--; if (!d) { j++; break; } } j++; }
    }
    if (hasBind) {
      const raw = s.slice(pstart, j - 1).trim();
      const nm = raw.split(/[,\s=]/)[0].trim();
      if (/^[A-Za-z_$][\w$]*$/.test(nm)) bindName = nm;
    }
    while (j < s.length && /\s/.test(s[j])) j++;
    if (s[j] !== '{') continue;
    const end = blockEnd(s, j);
    if (end < 0) continue;
    out.push({ at: m.index, open: j, end, hasBind, bindName, inner: s.slice(j + 1, end - 1) });
  }
  return out;
}

// نص الـcatch من غير التعليقات — عشان catch (e) { /* شرح */ } يتحسب صامت
function stripComments(t) { return t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, ''); }
function lineOf(s, i) { return s.slice(0, i).split('\n').length; }

function transform(file, apply) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  let s = '';
  try { s = fs.readFileSync(file, 'utf8'); } catch (e) { return { rel, changed: 0, total: 0 }; }
  const blocks = scan(s);
  const edits = [];
  for (const b of blocks) {
    if (LOUD.test(stripComments(b.inner))) continue;
    const line = lineOf(s, b.at);
    const tryBody = tryBodyBefore(s, b.at);
    const kind = WRITEY.test(tryBody) ? 'swallowed_write' : 'swallowed_read';
    const note = " require('./procsafe').note('" + kind + "', " + b.bindName + ", { where: '" + rel + ':' + line + "' });";
    if (!b.hasBind) edits.push({ start: b.at, end: b.at + 5, text: 'catch (e)' });   // catch { ⇒ catch (e) {
    edits.push({ start: b.open + 1, end: b.open + 1, text: note });
  }
  if (!edits.length) return { rel, changed: 0, total: blocks.length };
  if (!apply) return { rel, changed: edits.length, total: blocks.length };
  edits.sort((a, b2) => b2.start - a.start);
  let out = s;
  for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  fs.writeFileSync(file, out);
  return { rel, changed: edits.length, total: blocks.length };
}

const args = process.argv.slice(2);
const apply = args.indexOf('--count') < 0;
const all = args.indexOf('--all') >= 0;
const names = args.filter((a) => a.indexOf('--') !== 0);
const files = all ? walk(ROOT, []) : names.map((n) => path.resolve(ROOT, n));

let totalChanged = 0; const changed = [];
for (const f of files) {
  const r = transform(f, apply);
  if (r.changed) { totalChanged += r.changed; changed.push(r.rel + ':' + r.changed); }
}
console.log((apply ? 'اتصلح ' : 'هيتصلح ') + totalChanged + ' catch في ' + changed.length + ' ملف');
if (changed.length) console.log(changed.join(' · '));
if (apply && totalChanged) {
  // فحص نحو لكل ملف اتغيّر — أي خطأ يوقف الدفعة
  const bad = [];
  for (const f of changed.map((x) => x.split(':')[0])) {
    try { execFileSync(process.execPath, ['--check', path.join(ROOT, f)], { stdio: 'pipe' }); }
    catch (e) { bad.push(f + ' :: ' + String(e.stderr || e.message).split('\n').slice(0, 3).join(' ')); }
  }
  if (bad.length) { console.log('SYNTAX FAIL:\n' + bad.join('\n')); process.exit(1); }
  console.log('node --check: كل الملفات سليمة');
}
